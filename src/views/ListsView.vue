<script setup lang="ts">
import DifficultyBadge from "../components/DifficultyBadge.vue";
import AppSelect from "../components/AppSelect.vue";
import { ref } from "vue";
import ProblemPicker from "../components/ProblemPicker.vue";
import Form from "../components/ActionForm.vue";
import type { Pages } from "../types/page.ts";
const props = defineProps<{ catalog?: Pages["lists"]; detail?: Pages["list"] }>();
const team = ref(props.catalog?.canPublic ? "" : String(props.catalog?.teams[0]?.id ?? ""));
const visibilityOptions = [
	{ value: "private", label: "队内私密" },
	{ value: "public", label: "对外公开" },
];
function scope(name: string | null, open: number) {
	return name === null ? "公开" : name + (open ? " · 公开" : " · 队内私密");
}
function confirmDelete(event: Event) {
	if (!window.confirm(`删除题单「${props.detail!.list.title}」？题库中的题目会保留。`)) {
		event.preventDefault();
		event.stopImmediatePropagation();
	}
}
</script>
<template>
	<header class="page-heading"><h1>{{ detail?.list.title ?? "题单" }}</h1></header>
	<template v-if="catalog">
		<details v-if="catalog.canPublic || catalog.teams.length" class="sheet activity-section">
			<summary>创建题单</summary>
			<Form inline-feedback>
				<label>题单名称<input name="title" required maxlength="100" /></label>
				<AppSelect
					label="题单归属"
					v-model="team"
					name="team"
					:options="[
						...(catalog.canPublic ? [{ value: '', label: '公开' }] : []),
						...catalog.teams.map((t) => ({ value: String(t.id), label: t.name })),
					]"
				/>
				<AppSelect v-if="team" label="可见范围" name="visibility" :options="visibilityOptions" />
				<ProblemPicker name="problems" label="题目" :choices="catalog.problemChoices" />
				<button>创建题单</button>
			</Form>
		</details>
		<section class="sheet table-scroll activity-section">
			<table v-if="catalog.items.length">
				<thead>
					<tr>
						<th>题单名称</th>
						<th>范围</th>
						<th>我的进度</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="l in catalog.items" :key="l.id">
						<td><a class="row-link" :href="'/lists/' + l.id">{{ l.title }}</a></td>
						<td>{{ scope(l.team, l.teamPublic) }}</td>
						<td>{{ l.solved }} / {{ l.total }}</td>
					</tr>
				</tbody>
			</table>
			<p v-else class="activity-empty">暂无可查看的题单</p>
		</section>
	</template>
	<template v-if="detail">
		<p>
			<a href="/lists">题单</a> / {{ scope(detail.list.teamName, detail.list.team_public) }} ·
			{{ detail.problems.length }} 题 · 已通过 {{ detail.problems.filter((p) => p.solved).length }} 题
		</p>
		<div class="sheet table-scroll">
			<table class="problem-table">
				<thead>
					<tr>
						<th class="difficulty-column">难度</th>
						<th>题号</th>
						<th>题目名称</th>
						<th>我的进度</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="p in detail.problems" :key="p.id">
						<td class="difficulty-column"><DifficultyBadge :difficulty="p.difficulty" /></td>
						<td class="problem-id">P{{ p.id }}</td>
						<td><a class="row-link" :href="'/p/' + p.id">{{ p.title }}</a></td>
						<td><span v-if="p.solved" class="status good">AC</span><span v-else>—</span></td>
					</tr>
				</tbody>
			</table>
		</div>
		<details v-if="detail.canEdit" class="sheet activity-section">
			<summary>编辑题单</summary>
			<Form id="edit-list" inline-feedback :revision="detail.list.revision">
				<label
					>题单名称<input name="title" :value="detail.list.title" required maxlength="100"
				/></label>
				<AppSelect
					v-if="detail.canChangeVisibility"
					label="可见范围"
					name="visibility"
					:default-value="detail.list.team_public ? 'public' : 'private'"
					:options="visibilityOptions"
				/>
				<ProblemPicker
					name="problems"
					label="题目"
					:choices="detail.problemChoices"
					:initial-selection="
						detail.problems.map((p) => ({ id: p.id, number: p.id, title: p.title }))
					"
				/>
			</Form>
			<div class="list-actions">
				<button type="submit" form="edit-list">保存题单</button>
				<Form
					inline-feedback
					action-name="delete"
					:revision="detail.list.revision"
					@submit.capture="confirmDelete"
				>
					<button>删除题单</button>
				</Form>
			</div>
		</details>
	</template>
</template>

<style scoped>
.problem-id {
	white-space: nowrap;
}
</style>
