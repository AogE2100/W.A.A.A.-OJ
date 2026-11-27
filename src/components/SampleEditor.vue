<script setup lang="ts">
import { ref } from "vue";
import type { PublicSample } from "../../shared/sample.ts";
import Form from "./ActionForm.vue";
import SampleNumbering from "./SampleNumbering.vue";

const props = defineProps<{ samples: PublicSample[]; revision: number }>();
const selected = ref<number | null>(null);
const input = ref("");
const output = ref("");
function select(index: number | null) {
	selected.value = index;
	const sample = index === null ? undefined : props.samples[index];
	input.value = sample?.input ?? "";
	output.value = sample?.output ?? "";
}
</script>
<template>
	<div class="work-split">
		<div>
			<h2>公共样例 <small>{{ samples.length }} 份</small></h2>
			<p v-if="!samples.length" class="muted">尚未添加公共样例。</p>
			<table v-else class="studio-table" aria-label="公共样例">
				<thead>
					<tr>
						<th scope="col">样例编号</th>
						<th scope="col">编号方式</th>
						<th scope="col">操作</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="(sample, index) in samples" :key="index">
						<td>样例 {{ index + 1 }}</td>
						<td>{{ sample.grouping ? "测试组号" : "行号" }}</td>
						<td>
							<div class="row-actions">
								<button type="button" @click="select(index)">编辑</button>
								<Form action-name="delete_sample" :revision="revision">
									<button name="index" :value="index">删除</button>
								</Form>
							</div>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
		<div class="work-side">
			<h2>{{ selected === null ? "添加公共样例" : "编辑样例 " + (selected + 1) }}</h2>
			<Form action-name="sample" :revision="revision" :key="selected ?? 'new'">
				<input v-if="selected !== null" type="hidden" name="index" :value="selected" />
				<label
					>公共样例输入<textarea name="sample_in" v-model="input" spellcheck="false"></textarea>
				</label>
				<label
					>公共样例输出<textarea name="sample_out" v-model="output" spellcheck="false"></textarea>
				</label>
				<SampleNumbering :grouping="selected === null ? undefined : samples[selected]?.grouping" />
				<button>{{ selected === null ? "添加样例" : "保存样例" }}</button>
				<button v-if="selected !== null" type="button" class="quiet" @click="select(null)">
					取消编辑
				</button>
			</Form>
		</div>
	</div>
</template>
