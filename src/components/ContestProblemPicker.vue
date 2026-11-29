<script setup lang="ts">
import { computed, ref } from "vue";
import type { Pages } from "../types/page.ts";

type Problem = Pages["contests"]["problemChoices"][number];
const props = defineProps<{ choices: Problem[] }>();
const query = ref("");
const selected = ref<Problem[]>([]);
const matches = computed(() => {
	const term = query.value.trim().toLowerCase();
	const added = new Set(selected.value.map((problem) => problem.id));
	return props.choices.filter(
		({ id, number, title }) =>
			!added.has(id) &&
			((number !== null && ("p" + number).includes(term)) || title?.toLowerCase().includes(term)),
	);
});
function move(index: number, offset: number) {
	const [problem] = selected.value.splice(index, 1);
	selected.value.splice(index + offset, 0, problem);
}
</script>

<template>
	<label
		>搜索赛题<input v-model="query" type="search" placeholder="输入题号或标题" @keydown.enter.prevent
	/></label>
	<div class="choices">
		<button
			v-for="problem in matches.slice(0, 10)"
			:key="problem.id"
			type="button"
			class="quiet"
			@click="selected.push(problem)"
		>
			添加 {{ problem.number ? "P" + problem.number : "未发布草稿" }} {{ problem.title }}
		</button>
	</div>
	<small v-if="matches.length > 10" class="muted">显示前 10 道，输入更完整的题号或标题可缩小范围。</small>
	<small v-else-if="!matches.length" class="muted">没有可添加的匹配题目</small>
	<h3>已选赛题</h3>
	<p v-if="!selected.length" class="muted">请至少添加一道赛题。</p>
	<ol v-else type="A">
		<li v-for="(problem, index) in selected" :key="problem.id">
			<div class="selected-row">
				<span>{{ problem.number ? "P" + problem.number : "未发布草稿" }} {{ problem.title }}</span>
				<div class="row-actions">
					<button type="button" :disabled="index === 0" @click="move(index, -1)">上移</button>
					<button type="button" :disabled="index === selected.length - 1" @click="move(index, 1)">
						下移
					</button>
					<button type="button" @click="selected.splice(index, 1)">删除</button>
				</div>
			</div>
		</li>
	</ol>
	<input type="hidden" name="studioIds" :value="selected.map((p) => p.id).join(',')" />
</template>

<style scoped>
.choices,
.selected-row {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
}
.selected-row {
	justify-content: space-between;
	border-bottom: 1px solid var(--line);
	padding: 4px 0;
	overflow-wrap: anywhere;
}
button:disabled {
	opacity: 0.4;
	cursor: default;
}
</style>
