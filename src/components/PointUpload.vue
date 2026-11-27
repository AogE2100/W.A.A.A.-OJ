<script setup lang="ts">
import { inject, ref, type ComputedRef } from "vue";
import { pointNumberPattern } from "../../shared/problem.ts";
const props = defineProps<{ problem: number; revision: number }>();
const token = inject<ComputedRef<string | undefined>>("csrf");
const error = ref("");
const busy = ref(false);
async function upload(event: SubmitEvent) {
	const form = event.currentTarget as HTMLFormElement;
	busy.value = true;
	error.value = "";
	try {
		const response = await fetch("/api/studio/" + props.problem + "/points", {
			method: "POST",
			headers: { "X-CSRF-Token": token?.value ?? "" },
			body: new FormData(form),
		});
		if (!response.ok) throw new Error(await response.text());
		location.reload();
	} catch (e) {
		error.value = String(e);
	} finally {
		busy.value = false;
	}
}
</script>
<template>
	<form @submit.prevent="upload">
		<input type="hidden" name="action" value="point" /><input
			type="hidden"
			name="rev"
			:value="revision"
		/>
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
		<button :disabled="busy">{{ busy ? "上传中" : "保存测试点" }}</button>
		<p v-if="error" role="alert">{{ error }}</p>
	</form>
</template>
