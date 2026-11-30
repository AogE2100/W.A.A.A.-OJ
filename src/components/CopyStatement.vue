<script setup lang="ts">
import { nextTick, ref } from "vue";
import type { Pages } from "../types/page.ts";
import { statementSource } from "../statement-markdown.ts";
import CopyButton from "./CopyButton.vue";

const props = defineProps<{ statement: Pages["problem"] }>();
const feedback = ref("");
const manual = ref("");
const sourceField = ref<HTMLTextAreaElement>();
async function copy() {
	const source = statementSource(props.statement, location.origin);
	try {
		await navigator.clipboard.writeText(source);
	} catch {
		manual.value = source;
		await nextTick();
		sourceField.value?.select();
		if (!document.execCommand("copy")) {
			feedback.value = "请复制下方已选中的 Markdown 题面。";
			return false;
		}
	}
	manual.value = "";
	feedback.value = "已复制 Markdown 题面";
	return true;
}
</script>
<template>
	<CopyButton label="复制题面" aria-label="复制题面" :copy="copy" />
	<span role="status" :class="manual ? 'meta' : 'sr-only'">{{ feedback }}</span>
	<textarea v-if="manual" ref="sourceField" aria-label="Markdown 题面" readonly :value="manual"></textarea>
</template>
