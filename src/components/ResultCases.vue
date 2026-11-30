<script setup lang="ts">
import { computed, ref } from "vue";
import { verdictClass } from "../verdict.ts";
import type { CaseGroup, CaseResult } from "../types/page.ts";

const props = defineProps<{ cases: CaseResult[]; groups?: CaseGroup[] }>();
const selected = ref("");
const selectedCase = computed(() => props.cases.find((point) => point.id === selected.value));
const passed = computed(() => props.cases.filter((point) => point.verdict === "AC").length);
// Keep the judge's own ordering; group only when the policy assigned subtasks.
const sections = computed(() => {
	const buckets = new Map<string, CaseResult[]>();
	for (const point of props.cases) {
		const key = point.group ?? "";
		const bucket = buckets.get(key);
		if (bucket) bucket.push(point);
		else buckets.set(key, [point]);
	}
	return [...buckets].map(([id, points]) => ({
		id,
		points,
		score: props.groups?.find((group) => group.id === id),
	}));
});
function verdictText(point: CaseResult) {
	return point.verdict === "SKIPPED" ? "未运行" : point.verdict;
}
function label(point: CaseResult) {
	const parts = ["测试点 " + point.id, verdictText(point)];
	if (point.cpuSeconds !== undefined) parts.push("用时 " + Math.round(point.cpuSeconds * 1000) + " ms");
	if (point.memoryKiB !== undefined) parts.push("内存 " + point.memoryKiB + " KiB");
	if (point.points !== undefined) parts.push("得分 " + point.points);
	return parts.join("，");
}
</script>

<template>
	<section class="case-details" aria-label="测试点详情">
		<h3>
			测试点
			<span class="muted">{{ passed }} / {{ cases.length }} 通过</span>
		</h3>
		<div v-for="section in sections" :key="section.id" class="case-section">
			<p v-if="section.id" class="case-section-head">
				<span>子任务 {{ section.id }}</span>
				<span v-if="section.score">{{ section.score.score }} / {{ section.score.maximum }}</span>
			</p>
			<ol class="case-grid" role="list">
				<li v-for="point in section.points" :key="point.id">
					<button
						type="button"
						class="case-block"
						:class="[
							verdictClass(point.verdict, point.points),
							{ current: point.id === selected },
						]"
						:aria-label="label(point)"
						:title="label(point)"
						@click="selected = point.id"
					>
						{{ point.id }}
					</button>
				</li>
			</ol>
		</div>
		<p v-if="selectedCase" class="case-readout" role="status">
			测试点 {{ selectedCase.id }} · {{ verdictText(selectedCase) }}
			<template v-if="selectedCase.cpuSeconds !== undefined">
				· 用时 {{ Math.round(selectedCase.cpuSeconds * 1000) }} ms · 内存
				{{ selectedCase.memoryKiB }} KiB
			</template>
			<template v-if="selectedCase.points !== undefined">· 得分 {{ selectedCase.points }}</template>
		</p>
		<p class="case-legend muted">
			<span class="case-block good" aria-hidden="true"></span>通过
			<span class="case-block warning" aria-hidden="true"></span>部分分 / 评测异常
			<span class="case-block bad" aria-hidden="true"></span>未通过
			<span class="case-block" aria-hidden="true"></span>未运行
		</p>
	</section>
</template>

<style scoped>
.case-details {
	margin-block-start: 20px;
}
.case-section + .case-section {
	margin-block-start: 14px;
}
.case-section-head {
	display: flex;
	justify-content: space-between;
	gap: 12px;
	margin: 0 0 6px;
}
.case-grid {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
	margin: 0;
	padding: 0;
	list-style: none;
}
.case-block {
	display: inline-grid;
	place-items: center;
	min-inline-size: 2.2rem;
	block-size: 2.2rem;
	padding-inline: 4px;
	border: 1px solid var(--line);
	border-radius: 3px;
	background: var(--surface);
	color: var(--ink);
	font: inherit;
	font-variant-numeric: tabular-nums;
	cursor: pointer;
}
.case-block.good {
	border-color: transparent;
	background: var(--mint);
	color: var(--on-accent);
}
.case-block.warning {
	border-color: transparent;
	background: var(--amber);
	color: var(--on-accent);
}
.case-block.bad {
	border-color: transparent;
	background: var(--brick);
	color: var(--ivory);
}
.case-block.current,
.case-block:focus-visible {
	outline: 2px solid var(--ink);
	outline-offset: 2px;
}
.case-readout {
	margin-block-start: 10px;
}
.case-legend {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px 10px;
	margin-block-start: 10px;
}
.case-legend .case-block {
	cursor: default;
}
</style>
