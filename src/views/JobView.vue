<script setup lang="ts">
import type { Pages } from "../types/page.ts";
defineProps<Pages["job"]>();
</script>
<template>
	<p class="meta">P{{ j.problem }} · 修订 r{{ j.rev }}</p>
	<h1 class="section-bar">{{ j.kind === "verify" ? "验题报告" : "提交结果" }} #{{ j.id }}</h1>
	<p v-if="j.state !== 'done'" role="status">
		{{ j.state === "queued" ? "排队中，等待 worker" : "评测中" }}
	</p>
	<template v-else-if="j.kind === 'verify'"
		><h2 class="result" :class="r.passed ? 'good' : 'bad'">{{ r.passed ? "验题通过" : "验题未通过" }}</h2>
		<p>{{ r.detail }}</p>
		<p v-if="r.passed"><a :href="'/api/jobs/' + j.id + '/data'">查看验过的输入与标准输出</a></p>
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
		><h2 class="result" :class="r.verdict === 'AC' ? 'good' : 'bad'">{{ r.verdict }}</h2>
		<p>正式版本 v{{ j.version }}</p>
		<pre v-if="r.detail">{{ r.detail }}</pre>
	</template>
	<a :href="(j.kind === 'verify' ? '/studio/' : '/p/') + j.problem">{{
		j.kind === "verify" ? "返回工作台" : "查看题目"
	}}</a>
</template>
