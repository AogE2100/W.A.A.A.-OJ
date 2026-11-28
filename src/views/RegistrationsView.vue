<script setup lang="ts">
import Form from "../components/ActionForm.vue";
import type { Pages } from "../types/page.ts";
defineProps<Pages["registrations"]>();
</script>
<template>
	<p><a :href="'/contests/' + event.id">{{ event.name }}</a> / 报名管理</p>
	<h1 class="section-bar">报名管理</h1>
	<p v-if="!entries.length">暂无报名。</p>
	<table v-else class="studio-table">
		<thead>
			<tr>
				<th>参赛单位</th>
				<th>报名成员</th>
				<th>状态</th>
				<th>操作</th>
			</tr>
		</thead>
		<tbody>
			<tr v-for="e in entries" :key="e.id">
				<td>{{ e.name }}</td>
				<td>{{ e.roster }}</td>
				<td>
					{{ e.status === "pending" ? "待批准" : e.status === "cancelled" ? "已取消" : "已报名" }}
				</td>
				<td>
					<Form
						v-if="!closed && e.status !== 'cancelled'"
						inline-feedback
						:target="'/contests/' + event.id + '/registrations/' + e.id"
					>
						<button v-if="e.status === 'pending'" name="action" value="approve">批准</button>
						<button name="action" value="cancel">取消报名</button>
					</Form>
				</td>
			</tr>
		</tbody>
	</table>
</template>
