<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { ValidatorInsights } from "../types/page.ts";
import AppSelect from "./AppSelect.vue";

const props = defineProps<{ report: ValidatorInsights; job: number }>();
const point = ref(props.report.markup[0]?.point);
const group = ref(1);
const selected = computed(() => props.report.markup.find((item) => item.point === point.value));
watch(
	selected,
	(value) => {
		group.value = value?.ids?.[0] ?? 1;
	},
	{ immediate: true },
);
const hit = (id: string) => (id ? "测试点 " + id : "未命中");
function download() {
	if (
		selected.value &&
		Number.isInteger(group.value) &&
		group.value >= 1 &&
		(selected.value.ids ? selected.value.ids.includes(group.value) : group.value <= selected.value.groups)
	)
		window.location.assign(
			"/api/jobs/" + props.job + "/markup/" + selected.value.point + "/" + group.value,
		);
}
</script>
<template>
	<section>
		<h3>覆盖概览</h3>
		<p>已统计 {{ report.reported }} / {{ report.expected }} 个测试点。</p>
		<p v-if="report.partial">部分统计或分组标记不可用。</p>
		<p v-if="report.variables?.length">具名变量 · {{ report.variables.join("、") }}</p>
		<table v-if="report.bounds.length">
			<thead>
				<tr>
					<th>变量</th>
					<th>下界</th>
					<th>首次命中</th>
					<th>上界</th>
					<th>首次命中</th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="field in report.bounds" :key="JSON.stringify([field.name, field.low, field.high])">
					<th>{{ field.name }}</th>
					<td>{{ field.low }}</td>
					<td>{{ hit(field.lowHit) }}</td>
					<td>{{ field.high }}</td>
					<td>{{ hit(field.highHit) }}</td>
				</tr>
			</tbody>
		</table>
		<ul v-if="report.features.length">
			<li v-for="feature in report.features" :key="feature.name">
				{{ feature.name }} · {{ hit(feature.hit) }}
			</li>
		</ul>
		<template v-if="selected">
			<h3>提取组内输入</h3>
			<form @submit.prevent="download">
				<AppSelect
					label="测试点"
					:model-value="point"
					:options="report.markup.map((m) => m.point)"
					@update:model-value="point = $event"
				/>
				<AppSelect
					v-if="selected.ids"
					label="组号"
					:model-value="String(group)"
					:options="selected.ids.map(String)"
					@update:model-value="group = Number($event)"
				/>
				<label v-else
					>组号（共 {{ selected.groups }} 组）<input
						type="number"
						v-model.number="group"
						min="1"
						:max="selected.groups"
						required
				/></label>
				<button>下载原始输入</button>
			</form>
		</template>
	</section>
</template>
<style scoped>
section {
	margin-block: 1rem;
}
table {
	width: auto;
}
th,
td {
	text-align: left;
	padding-inline-end: 1.5rem;
}
form {
	display: flex;
	flex-wrap: wrap;
	align-items: end;
	gap: 1rem;
}
input {
	max-width: 9rem;
	display: block;
}
</style>
