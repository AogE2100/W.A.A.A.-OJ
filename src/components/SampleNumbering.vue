<script setup lang="ts">
import { ref } from "vue";
import type { SampleGrouping } from "../../shared/sample.ts";
const props = defineProps<{ grouping?: SampleGrouping }>();
const sampleMode = ref(props.grouping ? "groups" : "lines");
const countHeader = ref(props.grouping?.countHeader ?? true);
const groupRows = ref(props.grouping?.groups.map((g) => g.input + " " + g.output).join("\n") ?? "");
</script>
<template>
	<label
		>样例左侧编号<select v-model="sampleMode" name="sample_mode">
			<option value="lines">行号</option>
			<option value="groups">测试组号</option>
		</select></label
	>
	<fieldset v-if="sampleMode === 'groups'">
		<legend>多组样例</legend>
		<label
			><input type="checkbox" name="sample_count_header" v-model="countHeader" /> 输入首行是总组数
			T（该行不编号）</label
		>
		<label
			>每组的输入行数和输出行数
			<textarea
				name="sample_groups"
				rows="3"
				required
				placeholder="2 1&#10;3 2"
				aria-describedby="sample-group-help"
				v-model="groupRows"
			></textarea>
		</label>
		<p id="sample-group-help">每行配置一组，两个数用空格分开。例如 2 1 表示该组占两行输入、一行输出。</p>
	</fieldset>
</template>
