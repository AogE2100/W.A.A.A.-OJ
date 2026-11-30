<script setup lang="ts">
import { computed, nextTick, ref, useId } from "vue";
import type { ProblemChoice } from "../types/page.ts";

const props = defineProps<{
	choices: ProblemChoice[];
	name: string;
	label: string;
	initialSelection?: ProblemChoice[];
}>();
const id = useId();
const query = ref("");
const focused = ref(false);
const active = ref(-1);
const selected = ref<ProblemChoice[]>([...(props.initialSelection ?? [])]);
const matches = computed(() => {
	const term = query.value.trim().toLowerCase();
	if (!term) return [];
	const added = new Set(selected.value.map((problem) => problem.id));
	return props.choices
		.filter(
			({ id, number, title }) =>
				!added.has(id) &&
				((number !== null && ("p" + number).includes(term)) || title?.toLowerCase().includes(term)),
		)
		.slice(0, 10);
});
const open = computed(() => focused.value && !!query.value.trim());
function choose(problem: ProblemChoice) {
	selected.value.push(problem);
	query.value = "";
	active.value = -1;
}
function navigate(event: KeyboardEvent) {
	if (event.isComposing || event.keyCode === 229) return;
	if (event.key === "Enter") {
		event.preventDefault();
		const candidate = matches.value[Math.max(active.value, 0)];
		if (open.value && candidate) choose(candidate);
	} else if (event.key === "Escape" && open.value) {
		event.preventDefault();
		focused.value = false;
	} else if (["ArrowDown", "ArrowUp"].includes(event.key) && matches.value.length) {
		event.preventDefault();
		focused.value = true;
		const last = matches.value.length - 1;
		active.value =
			event.key === "ArrowDown"
				? Math.min(active.value + 1, last)
				: active.value < 0
					? last
					: Math.max(0, active.value - 1);
		void nextTick(() =>
			document.getElementById(id + "-" + active.value)?.scrollIntoView({ block: "nearest" }),
		);
	}
}
function resetSearch() {
	focused.value = true;
	active.value = -1;
}
function move(index: number, offset: number) {
	const [problem] = selected.value.splice(index, 1);
	selected.value.splice(index + offset, 0, problem);
}
</script>

<template>
	<div class="search">
		<label :for="id">搜索{{ label }}</label>
		<input
			:id="id"
			v-model="query"
			type="search"
			role="combobox"
			autocomplete="off"
			placeholder="输入题号或标题"
			aria-autocomplete="list"
			:aria-expanded="open"
			:aria-controls="id + '-list'"
			:aria-activedescendant="open && matches[active] ? id + '-' + active : undefined"
			@input="resetSearch"
			@focus="resetSearch"
			@blur="focused = false"
			@keydown="navigate"
		/>
		<div v-show="open" class="candidates">
			<ul :id="id + '-list'" role="listbox" :aria-label="label + '候选项'">
				<li
					v-for="(problem, index) in matches"
					:id="id + '-' + index"
					:key="problem.id"
					role="option"
					:aria-selected="active === index"
					@pointermove="active = index"
					@mousedown.prevent
					@click="choose(problem)"
				>
					{{ problem.number ? "P" + problem.number : "未发布草稿" }} {{ problem.title }}
				</li>
			</ul>
			<p v-if="!matches.length" role="status" class="muted">没有可添加的匹配题目</p>
		</div>
	</div>
	<h3>已选{{ label }}</h3>
	<p v-if="!selected.length" class="muted empty-selection">请至少添加一道{{ label }}。</p>
	<ol v-else :type="name === 'studioIds' ? 'A' : '1'">
		<li v-for="(problem, index) in selected" :key="problem.id">
			<div class="selected-row">
				<span>{{ problem.number ? "P" + problem.number : "未发布草稿" }} {{ problem.title }}</span>
				<div class="row-actions">
					<button type="button" :disabled="index === 0" @click="move(index, -1)">上移</button>
					<button type="button" :disabled="index === selected.length - 1" @click="move(index, 1)">
						下移
					</button>
					<button type="button" class="delete-action" @click="selected.splice(index, 1)">
						删除
					</button>
				</div>
			</div>
		</li>
	</ol>
	<input type="hidden" :name="name" :value="selected.map((p) => p.id).join(',')" />
</template>

<style scoped>
.search {
	position: relative;
	margin-block: 12px;
}
.search label {
	margin: 0;
}
.search input[role="combobox"] {
	border-radius: 0;
}
.candidates {
	position: absolute;
	top: 100%;
	inset-inline: 0;
	z-index: 2;
	max-height: 14rem;
	overflow-y: auto;
	border: 1px solid var(--control-border);
	border-top: 0;
	background: var(--paper);
	color: var(--ink);
}
.candidates ul {
	margin: 0;
	padding: 0;
	list-style: none;
}
.candidates li,
.candidates p {
	margin: 0;
	padding: 8px 12px;
}
.candidates li {
	cursor: pointer;
}
.candidates li[aria-selected="true"] {
	background: var(--surface);
}
.empty-selection {
	margin-block-end: 16px;
}
.selected-row {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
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
