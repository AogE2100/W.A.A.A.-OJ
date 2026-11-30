<script setup lang="ts">
import { pointNumberPattern } from "../../shared/problem.ts";
import Form from "./ActionForm.vue";
defineProps<{ problem: number; revision: number; mode: "point" | "manual" }>();
</script>
<template>
	<Form
		:action-name="mode"
		:target="'/studio/' + problem + '/points'"
		:revision="revision"
		enctype="multipart/form-data"
	>
		<label
			>测试点编号<input
				required
				name="key"
				inputmode="numeric"
				:pattern="pointNumberPattern"
				title="不带前导零的正整数"
		/></label>
		<template v-if="mode === 'manual'">
			<label>输入数据<textarea name="input_text" rows="5" spellcheck="false"></textarea></label>
			<label
				>标准输出（留空由主标程生成）<textarea
					name="output_text"
					rows="5"
					spellcheck="false"
				></textarea>
			</label>
		</template>
		<template v-else>
			<label>输入文件<input required type="file" name="input_file" /></label>
			<label>输出文件（可选）<input type="file" name="output_file" /></label>
		</template>
		<p class="muted">输入和输出各限 10 MiB。</p>
		<label><input type="checkbox" name="replace" /> 替换同编号测试点</label>
		<button>加入测试点</button>
	</Form>
</template>
