<script setup lang="ts">
import { verdictClass, verdictLabel } from "../verdict.ts";
import Form from "../components/ActionForm.vue";
import type { Pages } from "../types/page.ts";
defineProps<Pages["job"]>();
</script>
<template>
	<p class="meta">{{ j.number ? "P" + j.number : "未发布草稿" }}</p>
	<h1 class="section-bar">
		{{ j.kind === "trial" ? "单点试跑报告" : j.kind === "verify" ? "验题报告" : "提交结果" }} #{{ j.id }}
	</h1>
	<p v-if="j.state !== 'done'" role="status">
		{{ j.state === "queued" ? "排队中，等待 worker" : "评测中" }}
	</p>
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
		<div class="sheet table-scroll">
			<table>
				<thead>
					<tr>
						<th>程序</th>
						<th>测试点</th>
						<th>整题预期</th>
						<th>实际</th>
						<th>诊断</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="row in r.rows" :key="JSON.stringify(row)">
						<td>{{ row.program }}</td>
						<td>{{ row.point }}</td>
						<td>{{ row.expected }}</td>
						<td>{{ row.actual }}</td>
						<td>{{ row.detail }}</td>
					</tr>
				</tbody>
			</table>
		</div> </template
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
