<script setup lang="ts">
import { computed, ref } from "vue";
import { isPointNumber, pointNumberPattern, type Point } from "../../shared/problem.ts";
import Form from "./ActionForm.vue";

const props = defineProps<{ cases: Record<string, Point>; problem: number; revision: number }>();
const rows = computed(() =>
	Object.entries(props.cases).sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true })),
);
const sources: Record<string, string> = { upload: "上传", zip: "导入", generated: "生成" };
type Part = "in" | "out";
type Panel = "preview" | "download" | "generator";
const panel = ref<{ id: string; mode: Panel }>();
const previews = ref<{ part: Part; text: string; truncated: boolean }[]>([]);
const error = ref("");
function parts(point: Point): Part[] {
	return point.out === undefined && !point.outFile ? ["in"] : ["in", "out"];
}
function url(id: string, part: Part) {
	return `/api/studio/${props.problem}/points/${encodeURIComponent(id)}/${part}?rev=${props.revision}`;
}
async function toggle(id: string, mode: Panel) {
	if (panel.value?.id === id && panel.value.mode === mode) {
		panel.value = undefined;
		return;
	}
	panel.value = { id, mode };
	const current = panel.value;
	if (mode !== "preview") return;
	previews.value = [];
	error.value = "";
	try {
		const result = await Promise.all(
			parts(props.cases[id]).map(async (part) => {
				const response = await fetch(url(id, part) + "&preview=1");
				if (!response.ok) throw new Error(await response.text());
				const { text, truncated } = await response.json();
				return { part, text, truncated };
			}),
		);
		if (panel.value === current) previews.value = result;
	} catch (e) {
		if (panel.value === current) error.value = e instanceof Error ? e.message : "预览失败";
	}
}
</script>
<template>
	<p v-if="!rows.length" class="muted">尚未添加测试点。</p>
	<table v-else class="studio-table" aria-label="测试点">
		<thead>
			<tr>
				<th scope="col">测试点编号</th>
				<th scope="col">来源</th>
				<th scope="col">操作</th>
			</tr>
		</thead>
		<tbody v-for="[id, point] in rows" :key="id">
			<tr>
				<td v-if="isPointNumber(id)">{{ id }}</td>
				<td v-else>
					<Form class="case-number-form" action-name="number_case" :revision="revision">
						<input type="hidden" name="key" :value="id" />
						<label
							>旧点 {{ id
							}}<input
								name="number"
								inputmode="numeric"
								:pattern="pointNumberPattern"
								required
								placeholder="新编号"
								title="不带前导零的正整数"
						/></label>
						<button class="quiet">设置编号</button>
					</Form>
				</td>
				<td>{{ sources[point.source] ?? point.source }}</td>
				<td>
					<div class="row-actions">
						<button
							v-if="point.source === 'generated'"
							type="button"
							:aria-expanded="panel?.id === id && panel.mode === 'generator'"
							@click="toggle(id, 'generator')"
						>
							生成参数
						</button>
						<template v-else>
							<button
								type="button"
								:aria-expanded="panel?.id === id && panel.mode === 'preview'"
								@click="toggle(id, 'preview')"
							>
								查看
							</button>
							<button
								type="button"
								:aria-expanded="panel?.id === id && panel.mode === 'download'"
								@click="toggle(id, 'download')"
							>
								下载
							</button>
						</template>
						<Form action-name="delete_case" :revision="revision"
							><button name="key" :value="id">删除</button></Form
						>
					</div>
				</td>
			</tr>
			<tr v-if="panel?.id === id">
				<td colspan="3">
					<template v-if="panel.mode === 'preview'">
						<p v-if="error" role="alert">{{ error }}</p>
						<p v-else-if="!previews.length" role="status">正在读取…</p>
						<div v-for="file in previews" :key="file.part" class="program-source">
							<strong>{{ id }}.{{ file.part }}</strong>
							<small v-if="file.truncated">（前 4 KiB）</small>
							<pre>{{ file.text }}</pre>
						</div>
						<small v-if="parts(point).length === 1">标准答案将在验题时生成。</small>
					</template>
					<div v-else-if="panel.mode === 'download'" class="case-downloads">
						<a
							v-for="part in parts(point)"
							:key="part"
							:href="url(id, part)"
							:download="id + '.' + part"
							>{{ id }}.{{ part }}</a
						>
					</div>
					<div v-else>
						生成器 {{ point.generator }} · 参数
						<code>{{ JSON.stringify(point.args ?? []) }}</code> · 种子 {{ point.seed }}
					</div>
				</td>
			</tr>
		</tbody>
	</table>
</template>
