<script setup lang="ts">
import type { Pages } from "../types/page.ts";
defineProps<Pages["history"]>();
</script>

<template>
	<h1 class="section-bar">我的提交</h1>
	<div class="sheet table-scroll">
		<table>
			<thead>
				<tr>
					<th>提交</th>
					<th>题号</th>
					<th>版本</th>
					<th>时间（UTC）</th>
					<th>状态</th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="j in jobs" :key="j.id">
					<td><a :href="'/jobs/' + j.id">#{{ j.id }}</a></td>
					<td>P{{ j.problem }}</td>
					<td>v{{ j.version }}</td>
					<td>{{ j.created }}</td>
					<td>
						<span
							class="status"
							:class="{ good: j.verdict === 'AC', bad: j.verdict && j.verdict !== 'AC' }"
							>{{ j.verdict || j.state }}</span
						>
					</td>
				</tr>
			</tbody>
		</table>
		<p v-if="!jobs.length" class="empty">暂无提交记录 <a href="/">前往题库</a></p>
	</div>
</template>
