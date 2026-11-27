<script setup lang="ts">
import { computed, ref } from "vue";
import { sampleGutter } from "../../shared/sample.ts";
import type { Pages } from "../types/page.ts";
const props = defineProps<Pages["problem"] & { logged: boolean }>();
const english = computed(() => props.lang === "en");
const submitUrl = computed(() => `/p/${props.p.id}/submit?version=${props.p.published}&lang=${props.lang}`);
const gutters = computed(() => ({
	input: sampleGutter(props.d.sample_in, "input", props.d.sampleGrouping),
	output: sampleGutter(props.d.sample_out, "output", props.d.sampleGrouping),
}));
const gutterTitle = computed(() =>
	props.d.sampleGrouping
		? english.value
			? "Test case number"
			: "测试组号"
		: english.value
			? "Line number"
			: "行号",
);
const feedback = ref("");
async function copySample(kind: "input" | "output") {
	try {
		await navigator.clipboard.writeText(kind === "input" ? props.d.sample_in : props.d.sample_out);
		feedback.value = english.value ? `Copied ${kind}` : `已复制样例${kind === "input" ? "输入" : "输出"}`;
	} catch {
		feedback.value = english.value ? "Select and copy the sample text." : "请选中样例文本后复制。";
	}
}
function paragraphs(text: string) {
	return text.split(/\r?\n[ \t]*\r?\n/);
}
</script>
<template>
	<div class="statement-tools">
		<p class="crumb">
			<a href="/">公共题库</a> / P{{ p.id }} · {{ preview ? "草稿预览" : "正式版本 v" + p.published }}
		</p>
		<div class="switches">
			<a href="?lang=zh">中文</a><a href="?lang=en">English</a>
			<a v-if="preview" :href="'/studio/' + p.id">返回工作台</a>
			<a v-else-if="logged" :href="submitUrl">提交代码</a>
		</div>
	</div>
	<div class="problem-layout" :class="{ 'preview-layout': preview }">
		<article class="statement" :lang="lang">
			<header class="statement-header">
				<h1>{{ t.title }}</h1>
				<div class="statement-properties">
					<span
						>{{ english ? "Time limit:" : "时间限制：" }} {{ d.time }}
						{{ english ? "s" : "秒" }}</span
					>
					<span>{{ english ? "Memory limit:" : "内存限制：" }} {{ d.memory }} MiB</span>
				</div>
				<div class="statement-properties">
					<span>{{ english ? "Input: standard input" : "输入：标准输入" }}</span>
					<span>{{ english ? "Output: standard output" : "输出：标准输出" }}</span>
				</div>
			</header>
			<template v-for="key in ['body', 'input', 'output'] as const" :key="key">
				<section v-if="t[key]">
					<h2 v-if="key === 'input'">{{ english ? "Input" : "输入" }}</h2>
					<h2 v-if="key === 'output'">{{ english ? "Output" : "输出" }}</h2>
					<p v-for="(line, i) in paragraphs(t[key])" :key="i">{{ line }}</p>
				</section>
			</template>
			<section v-if="d.sample_in || d.sample_out" class="sample-tests">
				<h2>{{ english ? "Examples" : "样例" }}</h2>
				<div v-for="kind in ['input', 'output'] as const" :key="kind" class="sample-block">
					<div class="sample-label">
						<h3>{{ english ? kind : kind === "input" ? "输入" : "输出" }}</h3>
						<button
							type="button"
							:aria-label="
								english ? 'Copy ' + kind : '复制样例' + (kind === 'input' ? '输入' : '输出')
							"
							@click="copySample(kind)"
						>
							{{ english ? "Copy" : "复制" }}
						</button>
					</div>
					<div class="sample-content">
						<pre class="sample-gutter" aria-hidden="true" :title="gutterTitle">{{
							gutters[kind]
						}}</pre>
						<pre>{{ kind === "input" ? d.sample_in : d.sample_out }}</pre>
					</div>
				</div>
				<small role="status">{{ feedback }}</small>
			</section>
			<section v-if="t.explanation">
				<h2>{{ english ? "Note" : "说明" }}</h2>
				<p v-for="(line, i) in paragraphs(t.explanation)" :key="i">{{ line }}</p>
			</section>
			<section v-if="t.attachments">
				<h2>{{ english ? "Attachments" : "附件" }}</h2>
				<p v-for="(line, i) in paragraphs(t.attachments)" :key="i">{{ line }}</p>
			</section>
		</article>
		<aside v-if="!preview" class="problem-aside">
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
							:href="'/?tag=' + encodeURIComponent(tag)"
							>{{ tag }}</a
						>
					</div>
				</details>
			</section>
			<section class="sheet">
				<h2>本题最近提交</h2>
				<p v-if="!logged"><a href="/account/login">登录</a>后可查看自己的提交。</p>
				<p v-else-if="!recent?.length" class="muted">你还没有提交过这道题。</p>
				<ul v-else>
					<li v-for="j in recent" :key="j.id">
						<div>
							<a :href="'/jobs/' + j.id">#{{ j.id }}</a
							><small class="meta">{{ j.created }} UTC</small>
						</div>
						<span
							class="status"
							:class="{ good: j.verdict === 'AC', bad: j.verdict && j.verdict !== 'AC' }"
							>{{ j.verdict || (j.state === "queued" ? "排队中" : "评测中") }}</span
						>
					</li>
				</ul>
			</section>
		</aside>
	</div>
</template>
