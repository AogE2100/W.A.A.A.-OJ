<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { parse } from "yaml";
import type { Draft } from "../../shared/problem.ts";
import AppSelect from "./AppSelect.vue";
import Form from "./ActionForm.vue";

const props = defineProps<{
	policy: string;
	tests: NonNullable<Draft["toolTests"]>;
	canEdit: boolean;
	revision: number;
	editorKey: number;
}>();
const tool = ref("validator");
const group = ref("");
const expected = ref("VALID");
watch(tool, () => {
	expected.value = tool.value === "validator" ? "VALID" : "AC";
});
watch(
	() => props.editorKey,
	() => {
		group.value = "";
		expected.value = tool.value === "validator" ? "VALID" : "AC";
	},
);

const groups = computed(() => {
	try {
		// Keep scalar IDs such as 01 exactly as the worker reads them.
		const doc: unknown = parse(props.policy, { schema: "failsafe", mapAsMap: true });
		if (!(doc instanceof Map)) return [];
		const scoring = doc.get("scoring");
		const rules: unknown =
			scoring instanceof Map ? scoring.get("groups") : doc.get("evaluation")?.get("groups");
		const names: unknown[] =
			rules instanceof Map
				? [...rules.keys()]
				: Array.isArray(rules)
					? rules.map((entry) => (entry instanceof Map ? entry.get("id") : undefined))
					: [];
		return names.filter((name): name is string => typeof name === "string" && !!name);
	} catch {
		return null;
	}
});
const options = computed(() => {
	const names = groups.value ?? [];
	const values = [{ value: "", label: "无分组" }, ...names.map((value) => ({ value, label: value }))];
	if (group.value && !names.includes(group.value))
		values.push({ value: group.value, label: group.value + "（请核对 YAML）" });
	return values;
});
</script>
<template>
	<div class="tool-tests" :class="{ 'work-split': canEdit }">
		<div>
			<h3>已加入的用例</h3>
			<p v-if="!Object.keys(tests).length" class="muted">暂无用例。加入后会在整题验题时运行。</p>
			<table v-else class="studio-table">
				<thead>
					<tr>
						<th>用例</th>
						<th>程序</th>
						<th>分组</th>
						<th>预期</th>
						<th v-if="canEdit">操作</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="(test, id) in tests" :key="id">
						<td>
							<details>
								<summary>{{ id }}</summary>
								<pre>{{ test.input }}</pre>
							</details>
						</td>
						<td>{{ test.tool }}</td>
						<td>{{ test.group || "—" }}</td>
						<td>{{ test.expected }}</td>
						<td v-if="canEdit">
							<div class="row-actions">
								<Form action-name="delete_tool_test" :revision="revision"
									><button name="key" :value="id">删除</button></Form
								>
							</div>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
		<div v-if="canEdit" class="work-side">
			<h3>添加用例</h3>
			<Form :key="editorKey" action-name="tool_test" :revision="revision">
				<div class="grid">
					<label>用例编号<input required name="key" maxlength="48" /></label>
					<AppSelect label="程序" name="tool" v-model="tool" :options="['validator', 'checker']" />
				</div>
				<template v-if="tool === 'validator'">
					<AppSelect
						v-if="options.length > 1"
						label="测试分组"
						v-model="group"
						:options="options"
					/>
					<input v-if="group" type="hidden" name="group" :value="group" />
					<p v-if="groups === null" class="muted">请检查评测 YAML，当前无法读取分组。</p>
				</template>
				<label>输入<textarea name="input" rows="2"></textarea></label>
				<template v-if="tool === 'checker'">
					<label>选手输出<textarea name="output" rows="2"></textarea></label>
					<label>标准答案<textarea name="answer" rows="2"></textarea></label>
				</template>
				<AppSelect
					label="预期结果"
					name="expected"
					v-model="expected"
					:options="
						tool === 'validator' ? ['VALID', 'INVALID'] : ['AC', 'WA', 'PE', 'FAIL', 'POINTS']
					"
				/>
				<label v-if="expected === 'POINTS'"
					>预期原始分<input required type="number" step="any" name="points"
				/></label>
				<button>加入工具测试</button>
			</Form>
		</div>
	</div>
</template>
<style scoped>
.tool-tests {
	margin-block: 16px;
}
.tool-tests h3 {
	margin-block: 0 12px;
}
.tool-tests td {
	overflow-wrap: anywhere;
}
.tool-tests pre {
	white-space: pre-wrap;
}
</style>
