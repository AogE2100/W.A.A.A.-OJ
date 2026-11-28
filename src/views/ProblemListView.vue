<script setup lang="ts">
import { verdictClass, verdictLabel } from "../verdict.ts";
import type { Pages } from "../types/page.ts";

const props = defineProps<Pages["index"] & { logged: boolean }>();
const showTags = defineModel<boolean>("showTags", { required: true });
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
			<label
				>题目标签<select name="tag" :value="tag">
					<option value="">全部标签</option>
					<option v-if="tag && !tags.includes(tag)">{{ tag }}</option>
					<option v-for="t in tags" :key="t">{{ t }}</option>
				</select></label
			>
			<label v-if="logged"
				>个人状态<select name="progress" :value="progress">
					<option value="">全部状态</option>
					<option lang="en" value="solved">Solved</option>
					<option lang="en" value="unsolved">Unsolved</option>
				</select></label
			>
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
		<table>
			<thead>
				<tr>
					<th>题号</th>
					<th>题目名称</th>
					<th v-if="logged">我的状态</th>
					<th title="AC 次数 / 已完成的有效提交数，排除系统错误与出题试评">通过率</th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="item in items" :key="item.id">
					<td class="mono">P{{ item.id }}</td>
					<td>
						<a class="problem-link" :href="'/p/' + item.id">{{ item.title }}</a>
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
			<a v-if="pageNumber > 1" :href="link({ page: String(pageNumber - 1) })">上一页</a
			><span>第 {{ pageNumber }} / {{ pages }} 页</span
			><a v-if="pageNumber < pages" :href="link({ page: String(pageNumber + 1) })">下一页</a>
		</nav>
	</section>
</template>
<style scoped>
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
.finder-fields label {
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
.library-table td:first-child,
.library-table th:first-child {
	padding-left: var(--table-inset);
}
.library-table th:nth-child(2) {
	width: 55%;
}
.row-tags {
	display: inline-flex;
	gap: 4px;
	flex-wrap: wrap;
	margin-left: 10px;
}
.row-tags a {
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
	padding: 12px 20px;
	justify-content: flex-end;
	border-top: 1px solid var(--line);
	font-size: 14px;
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
	.library-table th:nth-child(2) {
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
