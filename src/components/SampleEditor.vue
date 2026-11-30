<script setup lang="ts">
import { computed, ref } from "vue";
import SampleNumbering from "./SampleNumbering.vue";
import type { PublicSample } from "../../shared/sample.ts";
const props = defineProps<{ canEdit: boolean; samples: PublicSample[] }>();
function row(sample?: PublicSample, original = -1) {
	return {
		original,
		input: sample?.input ?? "",
		output: sample?.output ?? "",
		mode: sample?.grouping ? "groups" : "lines",
		header: sample?.grouping?.countHeader ?? true,
		groups: sample?.grouping?.groups.map((g) => g.input + " " + g.output).join("\n") ?? "",
	};
}
const originals = props.samples.map(row);
const rows = ref(originals.map((r) => ({ ...r })));
const next = ref(row());
const selected = ref<number | null>(null);
const editing = computed(() => (selected.value === null ? next.value : rows.value[selected.value]));
function append() {
	rows.value.push(next.value);
	next.value = row();
	selected.value = null;
}
function remove(index: number) {
	rows.value.splice(index, 1);
	if (selected.value === index) selected.value = null;
	else if (selected.value !== null && selected.value > index) selected.value--;
}
function changes() {
	const operations: Record<string, string>[] = [];
	for (let i = originals.length - 1; i >= 0; i--)
		if (!rows.value.some((r) => r.original === i))
			operations.push({ action: "delete_sample", index: String(i) });
	for (const [index, r] of [...rows.value, next.value].entries()) {
		if (r.original >= 0 && JSON.stringify(r) === JSON.stringify(originals[r.original])) continue;
		if (index === rows.value.length && JSON.stringify(r) === JSON.stringify(row())) continue;
		const op: Record<string, string> = {
			action: "sample",
			sample_in: r.input,
			sample_out: r.output,
			sample_mode: r.mode,
			sample_groups: r.groups,
		};
		if (r.original >= 0) op.index = String(index);
		if (r.header) op.sample_count_header = "on";
		operations.push(op);
	}
	return operations;
}
defineExpose({ changes });
</script>
<template>
	<div :class="{ 'work-split': canEdit || selected !== null }">
		<div>
			<h2>公共样例 <small>{{ rows.length }} 份</small></h2>
			<p v-if="!rows.length" class="muted">尚未添加公共样例。</p>
			<table v-else class="studio-table" aria-label="公共样例">
				<thead>
					<tr>
						<th>样例编号</th>
						<th>编号方式</th>
						<th>操作</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="(r, i) in rows" :key="i">
						<td>样例 {{ i + 1 }}</td>
						<td>{{ r.mode === "groups" ? "测试组号" : "行号" }}</td>
						<td>
							<div class="row-actions">
								<button type="button" @click="selected = i">
									{{ canEdit ? "编辑" : "查看" }}
								</button>
								<button v-if="canEdit" type="button" @click="remove(i)">删除</button>
							</div>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
		<div v-if="canEdit || selected !== null" class="work-side">
			<h2>
				{{ selected === null ? "添加公共样例" : (canEdit ? "编辑样例 " : "样例 ") + (selected + 1) }}
			</h2>
			<label
				>公共样例输入<textarea
					:readonly="!canEdit"
					v-model="editing.input"
					spellcheck="false"
				></textarea>
			</label>
			<label
				>公共样例输出<textarea
					:readonly="!canEdit"
					v-model="editing.output"
					spellcheck="false"
				></textarea>
			</label>
			<SampleNumbering
				:disabled="!canEdit"
				v-model:mode="editing.mode"
				v-model:header="editing.header"
				v-model:groups="editing.groups"
			/>
			<button
				v-if="canEdit && selected === null"
				type="button"
				:disabled="!editing.input && !editing.output"
				@click="append"
			>
				添加样例
			</button>
			<button v-else-if="canEdit" type="button" @click="selected = null">保存样例</button>
		</div>
	</div>
</template>
