<script setup lang="ts">
import { computed } from "vue";
const props = defineProps<{
	rating: number;
	history: { id: number; name: string; ratedAt: number; rating: number | null }[];
	description: string;
	showBaseline?: boolean;
}>();
const date = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
const chart = computed(() => {
	const rated = props.history
		.flatMap((c) => (c.rating == null ? [] : [{ ...c, rating: c.rating }]))
		.sort((a, b) => a.ratedAt - b.ratedAt || a.id - b.id);
	if (!rated.length && props.showBaseline)
		rated.push({ id: 0, name: "当前", ratedAt: 0, rating: props.rating });
	if (!rated.length) return null;
	const first = rated[0],
		last = rated[rated.length - 1];
	let min = first.rating,
		max = first.rating;
	for (const c of rated) {
		min = Math.min(min, c.rating);
		max = Math.max(max, c.rating);
	}
	const low = Math.floor((min - 10) / 50) * 50,
		high = Math.ceil((max + 10) / 50) * 50;
	const points = rated.map((c) => ({
		...c,
		x:
			last.ratedAt === first.ratedAt
				? 250
				: 8 + (484 * (c.ratedAt - first.ratedAt)) / (last.ratedAt - first.ratedAt),
		y: 12 + (112 * (high - c.rating)) / (high - low),
	}));
	return { points, line: points.map((p) => p.x + "," + p.y).join(" "), low, high, first, last };
});
</script>
<template>
	<section class="rating-panel">
		<div class="rating-heading">
			<h2>Rating 走势</h2>
			<strong aria-label="当前 Rating">{{ Math.round(rating) }}</strong>
		</div>
		<figure v-if="chart">
			<div class="plot">
				<div class="axis">
					<span>{{ chart.high }}</span><span>{{ (chart.high + chart.low) / 2 }}</span
					><span>{{ chart.low }}</span>
				</div>
				<svg viewBox="0 0 500 136" preserveAspectRatio="none" role="img" :aria-label="description">
					<path d="M0 12H500 M0 68H500 M0 124H500" class="guides" />
					<polyline :points="chart.line" />
					<circle v-for="p in chart.points" :key="p.id" :cx="p.x" :cy="p.y" r="3.5">
						<title>{{ p.name }} · {{ Math.round(p.rating) }}</title>
					</circle>
				</svg>
			</div>
			<figcaption v-if="history.some((c) => c.rating != null)">
				<span>{{ date.format(chart.first.ratedAt * 1000) }}</span
				><span v-if="chart.last.ratedAt !== chart.first.ratedAt">{{
					date.format(chart.last.ratedAt * 1000)
				}}</span>
			</figcaption>
			<figcaption v-else>暂无计分比赛记录</figcaption>
		</figure>
		<p v-else class="muted">暂无计分比赛记录</p>
	</section>
</template>
<style scoped>
.rating-panel {
	background: var(--paper);
	padding: clamp(16px, 2vw, 28px);
	min-width: 0;
}
.axis,
figcaption {
	color: var(--muted);
}
.rating-heading {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
}
.rating-heading strong {
	font: bold 26px/1 var(--font-reading);
}
figure {
	margin: 0;
}
.plot {
	display: grid;
	grid-template-columns: 4ch minmax(0, 1fr);
	gap: 10px;
}
.axis {
	display: flex;
	flex-direction: column;
	justify-content: space-between;
	text-align: right;
	padding: 4px 0;
	font-size: 12px;
}
svg {
	width: 100%;
	height: 136px;
}
.guides {
	fill: none;
	stroke: var(--line);
}
polyline {
	fill: none;
	stroke: light-dark(var(--charcoal), var(--mint));
	stroke-width: 2.5;
	vector-effect: non-scaling-stroke;
}
circle {
	fill: var(--mint);
	stroke: var(--charcoal);
	vector-effect: non-scaling-stroke;
}
figcaption {
	display: flex;
	justify-content: space-between;
	margin-left: 5ch;
	font-size: 12px;
}
</style>
