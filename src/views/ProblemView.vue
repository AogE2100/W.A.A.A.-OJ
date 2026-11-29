<script setup lang="ts">
import AppSelect from "../components/AppSelect.vue";
import { loginRequiredPath } from "../../shared/account.ts";
import { verdictClass, verdictLabel } from "../verdict.ts";
import { submissionClock, submissionDate } from "../submission-time.ts";
import { computed } from "vue";
import Form from "../components/ActionForm.vue";
import StatementSamples from "../components/StatementSamples.vue";
import type { Pages } from "../types/page.ts";
const props = defineProps<Pages["problem"] & { logged: boolean }>();
const english = computed(() => props.lang === "en");
const eventQuery = computed(() => (props.p.contest ? "&contest=" + props.p.contest : ""));
const submitUrl = computed(() => `/p/${props.p.id}/submit?lang=${props.lang}${eventQuery.value}`);
function paragraphs(text: string) {
	return text.split(/\r?\n[ \t]*\r?\n/);
}
</script>
<template>
	<div class="statement-tools">
		<p class="crumb">
			<a v-if="p.contest" :href="'/contests/' + p.contest">比赛</a
			><a v-else :href="preview ? '/studio' : '/problems'">{{ preview ? "出题" : "题库" }}</a> /
			<template v-if="preview">{{ p.number ? "P" + p.number + " · " : "" }}草稿预览</template>
			<template v-else>P{{ p.id }}</template>
		</p>
		<div class="switches">
			<template v-if="!singleStatement">
				<a :href="'?lang=zh' + eventQuery">中文</a><a :href="'?lang=en' + eventQuery">English</a>
			</template>
			<a v-if="preview" :href="'/studio/' + p.id">返回工作台</a>
			<a v-else-if="p.archive" :href="'/p/' + p.id">前往题库练习</a>
			<a v-else-if="logged && p.canSubmit !== false" :href="submitUrl">{{
				d.answerCases ? "提交答案" : "提交代码"
			}}</a>
		</div>
	</div>
	<div class="problem-layout" :class="{ 'preview-layout': preview || p.contest }">
		<article class="statement" :lang="lang">
			<header class="statement-header">
				<h1>{{ t.title }}</h1>
				<div v-if="!d.answerCases" class="statement-properties">
					<span
						>{{ english ? "Time limit:" : "时间限制：" }} {{ d.time }}
						{{ english ? "s" : "秒" }}</span
					>
					<span>{{ english ? "Memory limit:" : "内存限制：" }} {{ d.memory }} MiB</span>
				</div>
				<div v-if="!d.answerCases" class="statement-properties">
					<span>{{ english ? "Input: standard input" : "输入：标准输入" }}</span>
					<span>{{ english ? "Output: standard output" : "输出：标准输出" }}</span>
				</div>
				<div v-if="d.answerCases">{{ english ? "Output-only problem" : "提交答案题" }}</div>
			</header>
			<section v-if="d.answerCases">
				<h2>{{ english ? "Input files" : "测试点输入" }}</h2>
				<ul>
					<li v-for="id in d.answerCases" :key="id">
						<span v-if="preview">{{ id }}.in</span
						><a
							v-else
							:href="
								'/api/p/' +
								p.id +
								'/inputs/' +
								p.published +
								'/' +
								id +
								(p.contest ? '?contest=' + p.contest : '')
							"
							>{{ id }}.in</a
						>
						→ {{ id }}.out
					</li>
				</ul>
			</section>
			<template v-for="key in ['background', 'body', 'input', 'output'] as const" :key="key">
				<section v-if="t[key]">
					<h2 v-if="key === 'background'">{{ english ? "Background" : "题目背景" }}</h2>
					<h2 v-if="key === 'body' && t.background">{{ english ? "Description" : "题目描述" }}</h2>
					<h2 v-if="key === 'input'">{{ english ? "Input Format" : "输入格式" }}</h2>
					<h2 v-if="key === 'output'">{{ english ? "Output Format" : "输出格式" }}</h2>
					<p v-for="(line, i) in paragraphs(t[key])" :key="i">{{ line }}</p>
				</section>
			</template>
			<StatementSamples
				v-for="(sample, index) in d.samples"
				:key="index"
				v-bind="sample"
				:number="d.samples.length > 1 ? index + 1 : undefined"
			/>
			<section v-if="t.explanation">
				<h2>{{ english ? "Sample Explanation" : "样例说明" }}</h2>
				<p v-for="(line, i) in paragraphs(t.explanation)" :key="i">{{ line }}</p>
			</section>
			<section v-if="t.attachments || d.publicFiles?.length">
				<h2>{{ english ? "Attachments" : "附件" }}</h2>
				<p v-for="(line, i) in paragraphs(t.attachments || '')" :key="i">{{ line }}</p>
				<ul v-if="d.publicFiles?.length">
					<li v-for="file in d.publicFiles" :key="file.name">
						<a
							:download="file.name"
							:href="
								(preview
									? '/api/studio/' + p.id + '/attachments/'
									: '/api/p/' + p.id + '/attachments/' + p.published + '/') +
								file.digest +
								'?name=' +
								encodeURIComponent(file.name) +
								eventQuery
							"
							>{{ file.name }}</a
						>
					</li>
				</ul>
			</section>
		</article>
		<aside v-if="!preview && !p.contest" class="problem-aside">
			<section v-if="info" class="sheet">
				<h2>题目信息</h2>
				<dl class="problem-facts">
					<dt>题目编号</dt>
					<dd>P{{ p.id }}</dd>
					<template v-if="info.provider"
						><dt>提供者</dt>
						<dd>{{ info.provider }}</dd></template
					>
					<dt>提交次数</dt>
					<dd>{{ info.submissions }}</dd>
					<dt>通过次数</dt>
					<dd>{{ info.accepted }}</dd>
					<dt>通过率</dt>
					<dd>
						{{
							info.submissions
								? Math.round((100 * info.accepted) / info.submissions) + "%"
								: "—"
						}}
					</dd>
				</dl>
				<details v-if="info.tags.length" class="problem-tags">
					<summary>题目标签</summary>
					<div>
						<a
							v-for="tag in info.tags"
							:key="tag"
							class="tag"
							:href="'/problems?tag=' + encodeURIComponent(tag)"
							>{{ tag }}</a
						>
					</div>
				</details>
			</section>
			<section class="sheet">
				<h2>本题最近提交</h2>
				<p v-if="!logged"><a :href="loginRequiredPath">登录</a>后可查看自己的提交。</p>
				<p v-else-if="!recent?.length" class="muted">你还没有提交过这道题。</p>
				<ul v-else>
					<li v-for="j in recent" :key="j.id">
						<div>
							<a :href="'/jobs/' + j.id">#{{ j.id }}</a
							><small class="meta"
								><time v-if="j.created" :datetime="j.created"
									>{{ submissionDate.format(new Date(j.created)) }}
									{{ submissionClock.format(new Date(j.created)) }}</time
								><template v-else>日期未知</template></small
							>
						</div>
						<span class="status" :class="verdictClass(j.verdict, j.score)">{{
							verdictLabel(j.verdict, j.failedCase) ||
							(j.state === "queued" ? "排队中" : "评测中")
						}}</span>
					</li>
				</ul>
			</section>
			<section v-if="info?.externalOpen !== undefined" class="sheet">
				<h2 id="problem-access-heading">题目开放范围</h2>
				<p v-if="info.accessLocked">赛题开放范围由对外比赛统一决定，赛后可调整。</p>
				<Form v-else :target="'/p/' + p.id + '/access'" inline-feedback class="problem-access-form">
					<AppSelect
						label="题目开放范围"
						hide-label
						name="externalOpen"
						:default-value="info.externalOpen ? '1' : '0'"
						:options="[
							{ value: '0', label: '仅内部成员' },
							{ value: '1', label: '对外开放' },
						]"
					/>
					<button>保存范围</button>
				</Form>
			</section>
		</aside>
	</div>
</template>

<style scoped>
.problem-access-form {
	display: grid;
	gap: 12px;
}
.problem-access-form button {
	justify-self: start;
}
</style>
