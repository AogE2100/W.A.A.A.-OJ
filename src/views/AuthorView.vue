<script setup lang="ts">
import type { Pages } from "../types/page.ts";
import Form from "../components/ActionForm.vue";
function confirmDelete(event: Event, title: string) {
	if (!window.confirm(`删除草稿「${title}」？删除后无法恢复。`)) {
		event.preventDefault();
		event.stopImmediatePropagation();
	}
}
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
		<Form inline-feedback target="/problems"><button>新建题目</button></Form>
	</div>
	<section class="sheet">
		<h2>题目列表</h2>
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
					<td>{{ p.number ? "P" + p.number : "未分配" }}</td>
					<td><a :href="'/studio/' + p.id">{{ p.title }}</a></td>
					<td class="modified">
						<time :datetime="new Date(p.modifiedAt * 1000).toISOString()">{{
							dateFormat.format(p.modifiedAt * 1000)
						}}</time>
					</td>
					<td>
						<div class="problem-actions">
							<a
								class="problem-action"
								:href="'/studio/' + p.id"
								:aria-label="(p.canEdit ? '编辑 ' : '查看 ') + p.title"
								><span>{{ p.canEdit ? "编辑" : "查看" }}</span></a
							>
							<Form
								v-if="!p.number"
								inline-feedback
								:target="'/studio/' + p.id + '/delete'"
								:revision="p.rev"
								@submit.capture="confirmDelete($event, p.title)"
							>
								<button
									class="problem-action delete-draft"
									:aria-label="'删除草稿 ' + p.title"
								>
									<span>删除</span>
								</button>
							</Form>
						</div>
					</td>
				</tr>
			</tbody>
		</table>
		<p v-else>暂无题目。</p>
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
.problem-actions {
	display: flex;
	align-items: flex-start;
	margin-inline-start: -10px;
}
.problem-action {
	display: flex;
	align-items: center;
	justify-content: center;
	width: max-content;
	min-width: 50px;
	min-height: 44px;
	border-radius: 2px;
	color: var(--ink);
	font: 500 15px/1.2 var(--font-heading);
	text-decoration: none;
}
.delete-draft {
	border: 0;
	padding: 0;
	background: transparent;
	color: var(--destructive-text);
	filter: none;
}
.problem-action span {
	padding: 4px 10px;
	border-radius: 2px;
	text-decoration: underline;
	text-decoration-color: #928b78;
	text-underline-offset: 4px;
}
.delete-draft span {
	text-decoration-color: currentColor;
}
@media (hover: hover) {
	.problem-action:hover span {
		background: light-dark(#e8dfc9, #383838);
	}
	.delete-draft:hover span {
		background: var(--destructive-background);
	}
}
.problem-action:active span {
	background: light-dark(#dfd5bc, #434343);
}
.delete-draft:active span {
	background: var(--destructive-background);
}
.problem-action:focus-visible {
	outline: 2px solid var(--ink);
	outline-offset: 2px;
}
</style>
