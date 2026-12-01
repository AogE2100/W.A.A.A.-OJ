<script setup lang="ts">
import { computed, ref } from "vue";
import { sampleGutter, type SampleGrouping } from "../../shared/sample.ts";
import { statementLabels } from "../statement-markdown.ts";
import CopyButton from "./CopyButton.vue";
const props = defineProps<{
	lang: "en" | "zh";
	input: string;
	output: string;
	number?: number;
	grouping?: SampleGrouping;
}>();
const labels = computed(() => statementLabels(props.lang));
const gutters = computed(() => ({
	input: sampleGutter(props.input, "input", props.grouping),
	output: sampleGutter(props.output, "output", props.grouping),
}));
const feedback = ref("");
const failed = ref(false);
async function copySample(kind: "input" | "output") {
	try {
		await navigator.clipboard.writeText(kind === "input" ? props.input : props.output);
		feedback.value = `已复制样例${kind === "input" ? "输入" : "输出"}`;
		failed.value = false;
		return true;
	} catch {
		feedback.value = "请选中样例文本后复制。";
		failed.value = true;
		return false;
	}
}
</script>
<template>
	<section :lang="lang" class="sample-tests">
		<h2>{{ number ? labels.sample + " " + number : labels.sample }}</h2>
		<div v-for="kind in ['input', 'output'] as const" :key="kind" class="sample-block">
			<div class="sample-label">
				<h3>{{ kind === "input" ? labels.sampleInput : labels.sampleOutput }}</h3>
				<CopyButton
					label="复制"
					:aria-label="'复制样例' + (kind === 'input' ? '输入' : '输出')"
					:copy="() => copySample(kind)"
				/>
			</div>
			<div class="sample-content">
				<pre class="sample-gutter" aria-hidden="true" :title="grouping ? '测试组号' : '行号'">{{
					gutters[kind]
				}}</pre>
				<pre>{{ kind === "input" ? input : output }}</pre>
			</div>
		</div>
		<small role="status" :class="{ 'sr-only': !failed }">{{ feedback }}</small>
	</section>
</template>
