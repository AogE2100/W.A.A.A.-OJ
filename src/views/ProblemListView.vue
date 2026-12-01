<script setup lang="ts">
import DifficultyBadge from "../components/DifficultyBadge.vue";
import { computed } from "vue";
import AppSelect from "../components/AppSelect.vue";
import { verdictClass, verdictLabel } from "../verdict.ts";
import type { Pages } from "../types/page.ts";

const props = defineProps<Pages["index"] & { logged: boolean }>();
const showTags = defineModel<boolean>("showTags", { required: true });
const pageNumbers = computed(() => {
	const { pageNumber, pages } = props;
	if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
	if (pageNumber <= 4) return [1, 2, 3, 4, 5, "right-gap", pages];
	if (pageNumber >= pages - 3) return [1, "left-gap", pages - 4, pages - 3, pages - 2, pages - 1, pages];
	return [1, "left-gap", pageNumber - 1, pageNumber, pageNumber + 1, "right-gap", pages];
});
function link(changes: Record<string, string>) {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries({
		q: props.q,
		tag: props.tag,
		progress: props.progress,
		lang: props.lang,
		...changes,
	}))
		if (value) params.set(key, value);
	return params.size ? "/problems?" + params.toString() : "/problems";
}
</script>
<template>
	<header class="page-heading">
		<h1>题库</h1>
	</header>
	<form class="finder sheet" action="/problems">
		<input v-if="lang" type="hidden" name="lang" :value="lang" />
		<div class="finder-fields">
			<label>关键词<input type="search" name="q" :value="q" placeholder="题号、标题或标签" /></label>
			<AppSelect
				label="题目标签"
				name="tag"
				:default-value="tag"
				:options="[
					{ value: '', label: '全部标签' },
					...(tag && !tags.includes(tag) ? [tag] : []),
					...tags,
				]"
			/>
			<AppSelect
				v-if="logged"
				label="个人状态"
				name="progress"
				:default-value="progress"
				:options="[
					{ value: '', label: '全部状态' },
					{ value: 'solved', label: 'Solved' },
					{ value: 'unsolved', label: 'Unsolved' },
				]"
			/>
		</div>
		<div class="finder-actions">
			<strong>共 {{ total }} 道题</strong
			><a v-if="q || tag || progress" :href="link({ q: '', tag: '', progress: '' })">清除筛选</a
			><button>搜索</button>
		</div>
	</form>
	<section class="sheet library-table">
		<div class="table-caption">
			<h2>题目列表</h2>
			<label><input type="checkbox" v-model="showTags" /> 显示标签</label>
		</div>
		<table class="problem-table">
			<thead>
				<tr>
					<th class="difficulty-column">难度</th>
					<th>题号</th>
					<th class="title-column">题目名称</th>
					<th v-if="logged">我的状态</th>
					<th title="AC 次数 / 已完成的有效提交数，排除系统错误与出题试评">通过率</th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="item in items" :key="item.id">
					<td class="difficulty-column"><DifficultyBadge :difficulty="item.difficulty" /></td>
					<td class="problem-id mono">P{{ item.id }}</td>
					<td>
						<a class="problem-link row-link" :href="'/p/' + item.id">{{ item.title }}</a>
						<div v-if="showTags && item.tags.length" class="row-tags">
							<a v-for="t in item.tags" :key="t" class="tag" :href="link({ tag: t })">{{
								t
							}}</a>
						</div>
					</td>
					<td v-if="logged">
						<span
							v-if="item.personalStatus"
							lang="en"
							class="status"
							:class="verdictClass(item.personalStatus, item.score)"
							>{{ verdictLabel(item.personalStatus, item.failedCase) }}</span
						>
						<span v-else class="muted" aria-label="尚未提交">—</span>
					</td>
					<td class="rate">
						<span v-if="item.submissions"
							>{{ Math.round((100 * item.accepted) / item.submissions) }}%</span
						>
						<span v-else class="muted" aria-label="暂无有效提交">—</span>
						<small>{{ item.accepted }} / {{ item.submissions }}</small>
					</td>
				</tr>
			</tbody>
		</table>
		<div v-if="!items.length" class="empty">
			<strong>{{ q || tag || progress ? "没有匹配的题目" : "暂无已发布题目" }}</strong
			><a v-if="q || tag || progress" :href="link({ q: '', tag: '', progress: '' })">查看全部题目</a>
		</div>
		<nav v-if="pages > 1" aria-label="题库分页" class="pager">
			<a
				class="chevron"
				rel="prev"
				aria-label="上一页"
				title="上一页"
				:href="pageNumber > 1 ? link({ page: String(pageNumber - 1) }) : undefined"
				:aria-disabled="pageNumber === 1 || undefined"
			></a>
			<template v-for="item in pageNumbers" :key="item">
				<a
					v-if="typeof item === 'number'"
					:href="link({ page: String(item) })"
					:aria-label="'第 ' + item + ' 页'"
					:aria-current="item === pageNumber ? 'page' : undefined"
					>{{ item }}</a
				>
				<span v-else aria-hidden="true">…</span>
			</template>
			<a
				class="chevron"
				rel="next"
				aria-label="下一页"
				title="下一页"
				:href="pageNumber < pages ? link({ page: String(pageNumber + 1) }) : undefined"
				:aria-disabled="pageNumber === pages || undefined"
			></a>
		</nav>
	</section>
</template>
<style scoped>
.problem-id {
	white-space: nowrap;
}
.finder-actions,
.table-caption,
.pager {
	display: flex;
	align-items: center;
	gap: 14px;
	flex-wrap: wrap;
}
.table-caption {
	justify-content: space-between;
}
.finder {
	margin-top: 18px;
	padding: 16px 22px 12px;
}
.finder-fields {
	display: flex;
	align-items: end;
	gap: 18px;
	flex-wrap: wrap;
}
.finder-fields > label,
.finder-fields > .app-select {
	margin: 0;
	flex: 1;
	min-width: 120px;
}
.finder-fields label:first-child {
	flex: 2;
}
.finder-actions {
	border-top: 1px solid var(--line);
	padding-top: 10px;
	margin-top: 14px;
	font-size: 14px;
}
.finder-actions strong {
	margin-right: auto;
	font-weight: 500;
	color: var(--muted);
}
.library-table {
	margin-top: 18px;
	padding: 0;
	border: 0;
	border-radius: 0;
	overflow: hidden;
}
.table-caption {
	background: var(--canvas);
	padding-bottom: 8px;
	border-bottom: 2px solid var(--ink);
	margin-bottom: var(--table-heading-gap);
}
.table-caption h2,
.table-caption label {
	margin: 0;
}
.table-caption label {
	font-weight: 400;
	color: var(--muted);
}
.library-table th,
.library-table td {
	padding: 9px 16px;
}
@media (min-width: 601px) {
	.library-table tbody tr {
		height: 52px;
	}
	.library-table td {
		padding-top: 10px;
		padding-bottom: 8px;
	}
}
.library-table tbody tr:last-child td {
	border-bottom: 1px solid transparent;
}
.library-table th.title-column {
	width: 55%;
}
.row-tags {
	display: inline-flex;
	gap: 4px;
	flex-wrap: wrap;
	margin-left: 10px;
}
.row-tags a {
	position: relative;
	z-index: 2;
	text-decoration: none;
}
.row-tags a:hover {
	text-decoration: underline;
}
.rate,
.library-table th:last-child {
	text-align: right;
	font-variant-numeric: tabular-nums;
}
.rate {
	line-height: 1.1;
	white-space: nowrap;
}
.rate > span,
.rate small {
	display: block;
}
.rate small {
	color: var(--muted);
	font-size: 11px;
}
.pager {
	padding: 12px;
	gap: 2px;
	justify-content: flex-end;
	border-top: 1px solid var(--line);
	font-size: 14px;
}
.pager a {
	display: grid;
	place-items: center;
	min-width: 30px;
	padding-inline: 4px;
	height: 36px;
	text-decoration: none;
	font-variant-numeric: tabular-nums;
}
.pager a[aria-current="page"] {
	color: var(--on-band);
	background: var(--band);
	font-weight: bold;
}
.pager [rel="prev"]::after {
	transform: rotate(135deg);
}
.pager [rel="next"]::after {
	transform: rotate(-45deg);
}
.pager a[href]:not([aria-current]):hover {
	background: var(--surface);
}
.pager [aria-disabled="true"] {
	opacity: 0.35;
}
@media (max-width: 600px) {
	.finder {
		padding: 14px;
	}
	.finder-fields {
		gap: 8px;
	}
	.finder-fields label:first-child {
		flex-basis: 100%;
	}
	.row-tags {
		display: flex;
		margin: 3px 0 0;
	}
	.library-table th,
	.library-table td {
		padding: 8px;
		font-size: 13px;
	}
	.library-table th.title-column {
		width: auto;
	}
	.library-table th {
		white-space: nowrap;
	}
	.rate small {
		white-space: nowrap;
	}
}
</style>
