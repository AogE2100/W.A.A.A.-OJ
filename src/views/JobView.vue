<script setup lang="ts">
import { onMounted, onUnmounted } from "vue";
import { verdictClass, verdictLabel } from "../verdict.ts";
import ValidatorReport from "../components/ValidatorReport.vue";
import ResultCases from "../components/ResultCases.vue";
import Form from "../components/ActionForm.vue";
import type { Pages } from "../types/page.ts";
const props = defineProps<Pages["job"]>();
// Reload once the worker finishes so the spinning placeholders become the real grid.
let poll: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
	if (props.j.state === "done") return;
	poll = setInterval(async () => {
		try {
			const response = await fetch("/api/jobs/" + props.j.id);
			if (!response.ok) return;
			const payload = (await response.json()) as { data: { j: { state: string } } };
			if (payload.data.j.state === "done") {
				clearInterval(poll);
				location.reload();
			}
		} catch {
			// Keep polling through transient network errors.
		}
	}, 2000);
});
onUnmounted(() => clearInterval(poll));
</script>
<template>
	<p class="meta">{{ j.number ? "P" + j.number : "未发布草稿" }}</p>
	<h1 class="section-bar">
		{{ j.kind === "trial" ? "测试报告" : j.kind === "verify" ? "验题报告" : "提交结果" }} #{{ j.id }}
	</h1>
	<template v-if="j.state !== 'done'">
		<p role="status">
			{{ j.state === "queued" ? "排队中，等待 worker" : "评测中" }}
		</p>
		<ResultCases v-if="j.caseCount" pending :count="j.caseCount" :state="j.state" />
	</template>
	<template v-else-if="j.kind === 'verify' || j.kind === 'trial'"
		><h2 class="result" :class="r.verdict ? verdictClass(r.verdict) : r.passed ? 'good' : 'bad'">
			{{
				r.verdict ||
				(j.kind === "trial"
					? r.passed
						? "试跑完成"
						: "试跑异常"
					: r.passed
						? "验题通过"
						: "验题未通过")
			}}
		</h2>
		<p>{{ r.detail }}</p>
		<p v-if="r.passed && j.kind === 'verify'">
			<a :href="'/api/jobs/' + j.id + '/data'">查看验过的输入与标准输出</a>
		</p>
		<ValidatorReport v-if="r.insights" :key="j.id" :report="r.insights" :job="j.id" />
		<ul v-if="r.rows?.length" class="sheet report-results" aria-label="报告明细">
			<li v-for="(row, index) in r.rows" :key="index">
				<div class="result-line">
					<strong>{{ row.program }}</strong>
					<span v-if="row.toolTest">用例 {{ row.point }}</span>
					<span v-else-if="row.point !== '—'">{{
						/^\d+$/.test(row.point) ? "测试点 " + row.point : row.point
					}}</span>
					<span v-if="row.toolTest && row.program === 'validator'">{{
						row.group ? "分组 " + row.group : "无分组"
					}}</span>
					<span>预期 {{ row.expected }}</span>
					<span>实际 <b>{{ row.actual }}</b></span>
					<strong v-if="row.toolTest" :class="row.expected === row.actual ? 'good' : 'bad'">{{
						row.expected === row.actual ? "符合预期" : "与预期不符"
					}}</strong>
				</div>
				<p v-if="row.detail?.trimEnd()" class="diagnostic">{{ row.detail.trimEnd() }}</p>
			</li>
		</ul> </template
	><template v-else
		><h2 class="result" :class="verdictClass(r.verdict, r.scoring?.score)">
			{{ verdictLabel(r.verdict, r.failedCase) }}
		</h2>
		<p v-if="j.judgement">评测 #{{ j.judgement }}</p>
		<p v-if="r.scoring">得分 {{ r.scoring.score }} / {{ r.scoring.maximum }}</p>
		<template v-if="j.kind === 'selftest' && r.output !== undefined">
			<h3>程序输出</h3>
			<pre>{{ r.output }}</pre>
			<p v-if="r.truncated">
				输出预览已截断 · <a :href="'/api/jobs/' + j.id + '/output'">下载完整输出</a>
			</p>
		</template>
		<p v-if="r.run">CPU {{ Math.round(r.run.cpuSeconds * 1000) }} ms · 内存 {{ r.run.memoryKiB }} KiB</p>
		<ResultCases v-if="r.cases?.length" :cases="r.cases" :groups="r.groups" />
		<pre v-if="r.detail">{{ r.detail }}</pre>
	</template>
	<Form inline-feedback v-if="j.canRejudge" :target="'/jobs/' + j.id + '/rejudge'"
		><button>重新评测</button></Form
	>
	<a
		:href="
			j.kind === 'trial'
				? '/studio/' + j.problem + '#cases'
				: j.kind === 'verify'
					? '/studio/' + j.problem + '#verify'
					: '/p/' + j.number + (j.contest ? '?contest=' + j.contest : '')
		"
		>{{ ["verify", "trial"].includes(j.kind) ? "返回工作台" : "查看题目" }}</a
	>
</template>

<style scoped>
.report-results {
	list-style: none;
}
.report-results li {
	padding-block: 10px;
	border-bottom: 1px solid var(--line);
}
.report-results li:last-child {
	border-bottom: 0;
}
.result-line {
	display: flex;
	flex-wrap: wrap;
	gap: 4px 18px;
}
.result-line > :is(.good, .bad) {
	align-self: center;
	line-height: 1.35;
	padding-block: 0.25em 0;
	padding-inline: 8px;
}
.diagnostic {
	margin-block-start: 4px;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}
</style>
