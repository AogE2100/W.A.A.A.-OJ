<script setup lang="ts">
import { computed, ref } from "vue";
import { strToU8, zipSync } from "fflate";
import { sourceExtensions, type Draft, type Role } from "../../shared/problem.ts";
import Form from "./ActionForm.vue";

const props = defineProps<{ programs: Draft["programs"]; roles: Record<Role, string>; revision: number }>();
const openKey = ref<string>();
const rows = computed(() =>
	Object.entries(props.programs).map(([key, program]) => {
		const language = program.language ?? "cpp";
		const extension = Object.entries(sourceExtensions).find(([, id]) => id === language)?.[0] ?? "";
		const name = program.filename ?? program.uploadName ?? key + extension;
		const files = [{ name, source: program.code }, ...(program.extraFiles ?? [])];
		return {
			key,
			name,
			role: props.roles[program.role],
			files,
		};
	}),
);

function download(row: (typeof rows.value)[number]) {
	const bundle = row.files.length > 1;
	const blob = bundle
		? new Blob(
				[
					zipSync(Object.fromEntries(row.files.map((file) => [file.name, strToU8(file.source)])), {
						level: 0,
					}).slice().buffer,
				],
				{ type: "application/zip" },
			)
		: new Blob([row.files[0].source], { type: "text/plain;charset=utf-8" });
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = bundle ? row.key + ".zip" : row.name;
	link.click();
	window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
</script>
<template>
	<p v-if="!rows.length" class="muted">尚未添加程序。</p>
	<table v-else class="studio-table" aria-label="出题程序">
		<thead>
			<tr>
				<th scope="col">文件名</th>
				<th scope="col">文件类型</th>
				<th scope="col">操作</th>
			</tr>
		</thead>
		<tbody v-for="row in rows" :key="row.key">
			<tr>
				<td>{{ row.name }}</td>
				<td>{{ row.role }}</td>
				<td>
					<div class="row-actions">
						<button
							type="button"
							:aria-expanded="openKey === row.key"
							:aria-controls="'source-' + row.key"
							@click="openKey = openKey === row.key ? undefined : row.key"
						>
							查看
						</button>
						<button type="button" @click="download(row)">下载</button>
						<Form action-name="delete_program" :revision="revision"
							><button name="key" :value="row.key">删除</button></Form
						>
					</div>
				</td>
			</tr>
			<tr v-if="openKey === row.key" :id="'source-' + row.key">
				<td colspan="3">
					<div class="program-source">
						<small>程序名 · {{ row.key }}</small>
						<div v-for="(file, i) in row.files" :key="file.name">
							<strong v-if="row.files.length > 1"
								>{{ file.name }}{{ i === 0 ? "（入口）" : "" }}</strong
							>
							<pre>{{ file.source }}</pre>
						</div>
					</div>
				</td>
			</tr>
		</tbody>
	</table>
</template>
