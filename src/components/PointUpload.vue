<script setup lang="ts">
import { pointNumberPattern } from "../../shared/problem.ts";
import Form from "./ActionForm.vue";
defineProps<{ problem: number; revision: number }>();
</script>
<template>
	<Form
		action-name="point"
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
		<label>输入文件<input required type="file" name="input_file" /></label>
		<label>输出文件（可选）<input type="file" name="output_file" /></label>
		<label><input type="checkbox" name="replace" /> 替换同编号测试点</label>
		<button>加入测试点</button>
	</Form>
</template>
