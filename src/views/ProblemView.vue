<script setup lang="ts">
import ProblemNumber from "../components/ProblemNumber.vue";
import { difficulties } from "../../shared/problem.ts";
import AppSelect from "../components/AppSelect.vue";
import { loginRequiredPath } from "../../shared/account.ts";
import { verdictClass, verdictLabel } from "../verdict.ts";
import { submissionClock, submissionDate } from "../submission-time.ts";
import { computed } from "vue";
import Form from "../components/ActionForm.vue";
import StatementMarkdown from "../components/StatementMarkdown.vue";
import CopyStatement from "../components/CopyStatement.vue";
import { mainSections, statementLabels, attachmentPath, inputPath } from "../statement-markdown.ts";
import StatementSamples from "../components/StatementSamples.vue";
import type { Pages } from "../types/page.ts";
const emit = defineEmits<{ settingsSaved: [] }>();
const props = defineProps<Pages["problem"] & { logged: boolean }>();
const english = computed(() => props.lang === "en");
const eventQuery = computed(() => (props.p.contest ? "&contest=" + props.p.contest : ""));
const submitUrl = computed(() => `/p/${props.p.id}/submit?lang=${props.lang}${eventQuery.value}`);
const labels = computed(() => statementLabels(props.lang));
</script>
<template>
	<div class="statement-tools">
		<p class="crumb">
			<a v-if="p.contest" :href="'/contests/' + p.contest">比赛</a
			><a v-else :href="preview ? '/studio' : '/problems'">{{ preview ? "出题" : "题库" }}</a> /
			<template v-if="preview">{{ p.number ? "P" + p.number + " · " : "" }}草稿预览</template>
			<ProblemNumber v-else-if="info" :number="p.id" :difficulty="info.difficulty" />
			<template v-else>P{{ p.id }}</template>
		</p>
		<div class="switches">
			<CopyStatement
				v-if="!preview"
				:key="[p.id, p.published, p.contest, lang].join('-')"
				:statement="props"
			/>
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
						><a v-else :href="inputPath(props, id)">{{ id }}.in</a> → {{ id }}.out
					</li>
				</ul>
			</section>
			<template v-for="key in mainSections" :key="key">
				<section v-if="t[key]">
					<h2 v-if="key !== 'body' || t.background">{{ labels[key] }}</h2>
					<StatementMarkdown :source="t[key]" />
				</section>
			</template>
			<StatementSamples
				v-for="(sample, index) in d.samples"
				:key="index"
				v-bind="sample"
				:lang="lang"
				:number="d.samples.length > 1 ? index + 1 : undefined"
			/>
			<section v-if="t.explanation">
				<h2>{{ labels.explanation }}</h2>
				<StatementMarkdown :source="t.explanation" />
			</section>
			<section v-if="t.attachments || d.publicFiles?.length">
				<h2>{{ labels.attachments }}</h2>
				<StatementMarkdown v-if="t.attachments" :source="t.attachments" />
				<ul v-if="d.publicFiles?.length">
					<li v-for="file in d.publicFiles" :key="file.name">
						<a :download="file.name" :href="attachmentPath(props, file)">{{ file.name }}</a>
					</li>
				</ul>
			</section>
		</article>
		<aside v-if="!preview && !p.contest" class="problem-aside">
			<section v-if="info" class="sheet">
				<h2>题目信息</h2>
				<dl class="problem-facts">
					<dt>题目编号</dt>
					<dd><ProblemNumber :number="p.id" :difficulty="info.difficulty" /></dd>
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
							<a :href="'/submit/' + j.submissionNumber">#{{ j.submissionNumber }}</a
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
				<h2>题目管理</h2>
				<Form
					:target="'/p/' + p.id + '/access'"
					inline-feedback
					floating-feedback
					class="problem-settings-form"
					@saved="emit('settingsSaved')"
				>
					<AppSelect
						label="难度"
						name="difficulty"
						:default-value="info.difficulty ?? ''"
						:options="[{ value: '', label: '未分级' }, ...difficulties]"
					/>
					<label
						>标签<input
							name="tags"
							:value="info.tags.join('，')"
							placeholder="多个标签用逗号分隔"
					/></label>
					<AppSelect
						label="开放范围"
						:disabled="info.accessLocked"
						name="externalOpen"
						:default-value="info.externalOpen ? '1' : '0'"
						:options="[
							{ value: '0', label: '仅内部成员' },
							{ value: '1', label: '对外开放' },
						]"
					/>
					<p v-if="info.accessLocked">赛题开放范围由对外比赛统一决定，赛后可调整。</p>
					<button>保存设置</button>
				</Form>
			</section>
		</aside>
	</div>
</template>

<style scoped>
.problem-settings-form {
	display: grid;
	gap: 12px;
}
.problem-settings-form > label,
.problem-settings-form :deep(.app-select) {
	margin: 0;
}
.problem-settings-form > button {
	justify-self: start;
}
</style>
