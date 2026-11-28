<script setup lang="ts">
import RatingChart from "../components/RatingChart.vue";
import { computed } from "vue";
import { difficulties } from "../../shared/problem.ts";
import Form from "../components/ActionForm.vue";
import type { Pages, User } from "../types/page.ts";

const props = defineProps<Pages["profile"] & { user: User }>();
function groupProblems(problems: Pages["profile"]["problems"]) {
	const buckets = new Map<string, number[]>();
	for (const problem of problems) {
		const level = problem.difficulty ?? "未分级";
		const group = buckets.get(level);
		if (group) group.push(problem.id);
		else buckets.set(level, [problem.id]);
	}
	return [...difficulties, "未分级"]
		.filter((level) => buckets.has(level))
		.map((level) => ({
			level,
			ids: buckets.get(level)!,
		}));
}
const sections = computed(() => [
	{
		title: "已通过的题目",
		empty: "暂无通过的题目",
		groups: groupProblems(props.problems.filter((p) => p.solved)),
	},
	{
		title: "尝试过的题目",
		empty: "暂无尝试后尚未通过的题目",
		groups: groupProblems(props.problems.filter((p) => !p.solved)),
	},
]);
const ratingChange = new Intl.NumberFormat("zh-CN", {
	signDisplay: "exceptZero",
	maximumFractionDigits: 0,
	useGrouping: false,
});
const date = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
</script>

<template>
	<header class="page-heading"><h1>个人资料</h1></header>
	<div class="profile-overview">
		<section class="identity">
			<h2>{{ user.name }}</h2>
			<small
				>UID {{ user.id }} · {{ user.external ? "外部成员" : "内部成员"
				}}<span v-if="user.admin"> · 管理权限</span
				><span v-if="user.author && (!user.external || user.admin)"> · 出题权限</span></small
			>
			<p v-if="info.motto">{{ info.motto }}</p>
			<div v-if="info.email || info.blog" class="contacts">
				<a v-if="info.email" :href="'mailto:' + info.email">{{ info.email }}</a>
				<a v-if="info.blog" :href="info.blog">个人博客 ↗</a>
			</div>
			<details>
				<summary>编辑资料</summary>
				<Form>
					<label>格言<input name="motto" maxlength="120" :value="info.motto" /></label>
					<label>邮箱<input type="email" name="email" maxlength="254" :value="info.email" /></label>
					<label>博客地址<input type="url" name="blog" maxlength="500" :value="info.blog" /></label>
					<button>保存</button>
				</Form>
			</details>
			<a v-if="user.admin" href="/admin">站点管理</a>
		</section>
		<RatingChart
			:rating="rating"
			:history="contests"
			description="按比赛时间排列的赛后 Rating，具体分数见下方参赛记录"
		/>
	</div>
	<section v-for="section in sections" :key="section.title" class="profile-section">
		<h2>{{ section.title }}</h2>
		<dl v-if="section.groups.length" class="solved">
			<div v-for="g in section.groups" :key="g.level">
				<dt>{{ g.level }}</dt>
				<dd><a v-for="id in g.ids" :key="id" :href="'/p/' + id">P{{ id }}</a></dd>
			</div>
		</dl>
		<p v-else class="muted">{{ section.empty }}</p>
	</section>
	<section class="profile-section">
		<h2>参赛记录</h2>
		<table v-if="contests.length">
			<thead>
				<tr>
					<th scope="col">日期</th>
					<th scope="col">比赛</th>
					<th scope="col">名次</th>
					<th scope="col">赛后 Rating</th>
					<th scope="col">Rating 变化</th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="c in contests" :key="c.id">
					<td>{{ date.format(c.started * 1000) }}</td>
					<td>{{ c.name }}</td>
					<td>{{ c.place ?? "—" }}</td>
					<td>{{ c.rating == null ? "—" : Math.round(c.rating) }}</td>
					<td>{{ c.delta == null ? "—" : ratingChange.format(c.delta) }}</td>
				</tr>
			</tbody>
		</table>
		<p v-else class="muted">暂无参赛记录</p>
	</section>
</template>

<style scoped>
.profile-overview {
	display: grid;
	grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
	gap: 2px;
	margin: 18px 0 28px;
}
.identity {
	background: var(--paper);
	padding: clamp(16px, 2vw, 28px);
}
.identity {
	overflow-wrap: anywhere;
}
.identity h2 {
	margin: 0;
	font-size: 28px;
}
.identity small {
	color: var(--muted);
}
.identity p,
.contacts,
details {
	margin-top: 12px;
}
.contacts {
	display: grid;
	gap: 4px;
}
summary {
	cursor: pointer;
	width: fit-content;
}
.profile-section {
	margin: 24px 0;
	font-variant-numeric: tabular-nums;
}
.profile-section h2 {
	margin: 0;
	padding-bottom: 8px;
	border-bottom: 2px solid var(--ink);
}
.profile-section p,
.solved > div {
	padding: 12px 0;
}
.solved {
	margin: 0;
}
.solved > div {
	display: grid;
	grid-template-columns: 5em 1fr;
	border-bottom: 1px solid var(--line);
}
.solved dt {
	font-weight: 600;
}
.solved dd {
	display: flex;
	flex-wrap: wrap;
	gap: 4px 16px;
	margin: 0;
}
.profile-section table {
	background: var(--paper);
}
.profile-section td {
	overflow-wrap: anywhere;
}
@media (max-width: 700px) {
	.profile-overview {
		grid-template-columns: 1fr;
	}
	.profile-section th,
	.profile-section td {
		padding: 8px 4px;
	}
}
</style>
