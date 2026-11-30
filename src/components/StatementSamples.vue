<script setup lang="ts">
import { computed, ref } from "vue";
import { sampleGutter, type SampleGrouping } from "../../shared/sample.ts";
import { statementLabels } from "../statement-markdown.ts";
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
async function copySample(kind: "input" | "output") {
	try {
		await navigator.clipboard.writeText(kind === "input" ? props.input : props.output);
		feedback.value = `已复制样例${kind === "input" ? "输入" : "输出"}`;
	} catch {
		feedback.value = "请选中样例文本后复制。";
	}
}
</script>
<template>
	<section :lang="lang" class="sample-tests">
		<h2>{{ number ? labels.sample + " " + number : labels.sample }}</h2>
		<div v-for="kind in ['input', 'output'] as const" :key="kind" class="sample-block">
			<div class="sample-label">
				<h3>{{ kind === "input" ? labels.sampleInput : labels.sampleOutput }}</h3>
				<button
					type="button"
					:aria-label="'复制样例' + (kind === 'input' ? '输入' : '输出')"
					@click="copySample(kind)"
				>
					复制
				</button>
			</div>
			<div class="sample-content">
				<pre class="sample-gutter" aria-hidden="true" :title="grouping ? '测试组号' : '行号'">{{
					gutters[kind]
				}}</pre>
				<pre>{{ kind === "input" ? input : output }}</pre>
			</div>
		</div>
		<small role="status">{{ feedback }}</small>
	</section>
</template>
