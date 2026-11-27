<script setup lang="ts">
import { ref } from "vue";
const names = ref<string[]>([]);
const entry = ref("");
const error = ref("");
function select(event: Event) {
	const input = event.target as HTMLInputElement;
	const files = Array.from(input.files ?? []);
	names.value = files.map((f) => f.name);
	entry.value = names.value.find((name) => !/\.h(h|pp|xx)?$/.test(name)) ?? "";
	error.value =
		files.length > 10
			? "每次最多提交 10 个源文件"
			: files.some((f) => f.size > 256 * 1024)
				? "单个源文件超过 256 KiB"
				: "";
	input.setCustomValidity(error.value);
}
</script>
<template>
	<label
		>源文件（1–10 个，每个最多 256 KiB）<input
			type="file"
			name="sources"
			multiple
			required
			@change="select"
	/></label>
	<label v-if="names.length"
		>入口文件<select name="entry" v-model="entry" required>
			<option v-for="name in names" :key="name">{{ name }}</option>
		</select></label
	>
	<p v-if="error" role="alert">{{ error }}</p>
</template>
