<script setup lang="ts">
import AppSelect from "./AppSelect.vue";
import { ref } from "vue";
const props = defineProps<{ floatingFeedback?: boolean }>();
const names = ref<string[]>([]);
const entry = defineModel<string>("entry", { default: "" });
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
	if (props.floatingFeedback && error.value) input.reportValidity();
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
	<AppSelect v-if="names.length" label="入口文件" name="entry" v-model="entry" required :options="names" />
	<p v-if="error && !floatingFeedback" role="alert">{{ error }}</p>
</template>
