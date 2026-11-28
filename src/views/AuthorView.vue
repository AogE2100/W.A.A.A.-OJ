<script setup lang="ts">
import type { Pages } from "../types/page.ts";
import Form from "../components/ActionForm.vue";
defineProps<Pages["author"]>();
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
	hour: "2-digit",
	minute: "2-digit",
	hour12: false,
});
</script>

<template>
	<div class="page-title section-bar">
		<h1>出题</h1>
		<Form target="/problems"><button>新建题目</button></Form>
	</div>
	<section class="sheet">
		<h2>可维护的题目</h2>
		<table v-if="problems.length">
			<thead>
				<tr>
					<th>题号</th>
					<th>题目名称</th>
					<th>最后修改</th>
					<th>操作</th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="p in problems" :key="p.id">
					<td>P{{ p.id }}</td>
					<td><a :href="'/studio/' + p.id">{{ p.title }}</a></td>
					<td class="modified">
						<time
							v-if="p.modifiedAt != null"
							:datetime="new Date(p.modifiedAt * 1000).toISOString()"
							>{{ dateFormat.format(p.modifiedAt * 1000) }}</time
						><span v-else title="旧题目尚无修改时间记录">—</span>
					</td>
					<td>
						<a class="edit-link" :href="'/studio/' + p.id" :aria-label="'编辑 ' + p.title"
							><span>编辑</span></a
						>
					</td>
				</tr>
			</tbody>
		</table>
		<p v-else>暂无可维护的题目。</p>
	</section>
</template>

<style scoped>
@media (min-width: 601px) {
	th {
		padding-block: 14px 10px;
	}
	td:not(:last-child) {
		padding-block: 12px 8px;
	}
}
.modified {
	white-space: nowrap;
	font-variant-numeric: tabular-nums;
}
td:last-child {
	padding-block: 2px;
}
.edit-link {
	display: flex;
	align-items: center;
	justify-content: center;
	width: max-content;
	min-width: 50px;
	min-height: 44px;
	margin-inline-start: -10px;
	border-radius: 2px;
	color: var(--ink);
	font: 500 15px/1.2 var(--font-heading);
	text-decoration: none;
}
.edit-link span {
	padding: 4px 10px;
	border-radius: 2px;
	text-decoration: underline;
	text-decoration-color: #928b78;
	text-underline-offset: 4px;
}
@media (hover: hover) {
	.edit-link:hover span {
		background: light-dark(#e8dfc9, #383838);
	}
}
.edit-link:active span {
	background: light-dark(#dfd5bc, #434343);
}
.edit-link:focus-visible {
	outline: 2px solid var(--ink);
	outline-offset: 2px;
}
</style>
