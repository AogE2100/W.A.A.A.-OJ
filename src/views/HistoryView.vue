<script setup lang="ts">
import { verdictClass, verdictLabel } from "../verdict.ts";
import { submissionClock, submissionDate } from "../submission-time.ts";
import { computed } from "vue";
import type { Pages } from "../types/page.ts";

const props = defineProps<Pages["history"]>();
const days = computed(() => {
	const groups = new Map<string, Pages["history"]["jobs"]>();
	for (const job of props.jobs) {
		const label = job.created ? submissionDate.format(new Date(job.created)) : "日期未知";
		const rows = groups.get(label);
		if (rows) rows.push(job);
		else groups.set(label, [job]);
	}
	return groups;
});
const states: Record<string, string> = { queued: "排队中", running: "评测中", done: "已完成" };
</script>

<template>
	<header class="page-heading">
		<h1>我的提交</h1>
	</header>
	<template v-if="jobs.length">
		<h2 class="history-caption">提交记录</h2>
		<div class="history-days">
			<section v-for="[day, rows] in days" :key="day" class="history-day">
				<h3>{{ day }}</h3>
				<ul>
					<li v-for="job in rows" :key="job.id">
						<time v-if="job.created" :datetime="job.created">{{
							submissionClock.format(new Date(job.created))
						}}</time>
						<span v-else>—</span>
						<div class="subject">
							<a :href="'/p/' + job.problem + (job.contest ? '?contest=' + job.contest : '')">{{
								job.title || "P" + job.problem
							}}</a>
							<small v-if="job.title">P{{ job.problem }}</small>
						</div>
						<span class="status" :class="verdictClass(job.verdict, job.score)">
							{{ verdictLabel(job.verdict, job.failedCase) || states[job.state] || job.state }}
						</span>
						<a
							class="detail"
							:href="'/submit/' + job.submissionNumber"
							:aria-label="'查看提交 #' + job.submissionNumber + ' 的详情'"
							>#{{ job.submissionNumber }} ↗</a
						>
					</li>
				</ul>
			</section>
		</div>
	</template>
	<div v-else class="history-empty">
		<h2>暂无提交记录</h2>
		<a href="/problems">前往题库</a>
	</div>
</template>

<style scoped>
.history-caption {
	margin: 30px 0 0;
	padding-bottom: 8px;
	border-bottom: 2px solid var(--ink);
}
.history-days {
	display: grid;
	grid-template-columns: max-content minmax(0, 1fr);
}
.history-day {
	display: grid;
	grid-column: 1 / -1;
	grid-template-columns: subgrid;
	border-bottom: 1px solid var(--line);
}
.history-day h3 {
	margin: 0;
	padding: 16px 20px 8px 0;
}
.history-day ul {
	margin: 0;
	padding: 0;
	list-style: none;
	background: var(--paper);
}
.history-day li {
	display: grid;
	grid-template-columns: 5em minmax(0, 1fr) clamp(8.5em, 17%, 13em) 6em;
	align-items: center;
	gap: 12px;
	padding: 11px 18px;
	font-variant-numeric: tabular-nums;
}
.history-day li + li {
	border-top: 1px solid var(--line);
}
.subject a {
	font-weight: 650;
	color: var(--ink);
	text-decoration: none;
	overflow-wrap: anywhere;
}
.subject a:hover {
	text-decoration: underline;
}
.subject small {
	display: block;
	font-size: 13px;
}
.subject small,
time {
	color: var(--muted);
}
.status {
	justify-self: start;
}
.detail {
	justify-self: end;
	font-size: 14px;
}
.history-empty {
	padding: 36px 20px;
	text-align: center;
	background: var(--paper);
}
@media (max-width: 780px) {
	.history-days {
		grid-template-columns: 1fr;
	}
}
@media (max-width: 600px) {
	.history-day li {
		grid-template-columns: minmax(0, 1fr) 6.75em;
		gap: 6px 12px;
		padding: 10px 12px;
	}
	.subject {
		grid-area: 1 / 1;
	}
	.status {
		grid-area: 1 / 2;
	}
	.history-day time {
		font-size: 14px;
	}
}
</style>
