<script setup lang="ts">
import AppSelect from "./AppSelect.vue";
defineProps<{ disabled?: boolean }>();
const sampleMode = defineModel<string>("mode", { required: true });
const countHeader = defineModel<boolean>("header", { required: true });
const groupRows = defineModel<string>("groups", { required: true });
</script>
<template>
	<AppSelect
		:disabled="disabled"
		label="样例左侧编号"
		name="sample_mode"
		v-model="sampleMode"
		:options="[
			{ value: 'lines', label: '行号' },
			{ value: 'groups', label: '测试组号' },
		]"
	/>
	<fieldset v-if="sampleMode === 'groups'">
		<legend>多组样例</legend>
		<label
			><input type="checkbox" name="sample_count_header" :disabled="disabled" v-model="countHeader" />
			输入首行是总组数 T（该行不编号）</label
		>
		<label
			>每组的输入行数和输出行数
			<textarea
				name="sample_groups"
				rows="3"
				required
				placeholder="2 1&#10;3 2"
				aria-describedby="sample-group-help"
				:readonly="disabled"
				v-model="groupRows"
			></textarea>
		</label>
		<p id="sample-group-help">每行配置一组，两个数用空格分开。例如 2 1 表示该组占两行输入、一行输出。</p>
	</fieldset>
</template>
