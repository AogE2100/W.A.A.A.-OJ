<script setup lang="ts">
import type { Pages } from "../types/page.ts";
import { computed, inject, ref, type ComputedRef } from "vue";
import { submissionLanguages } from "../../shared/problem.ts";
import SourceFiles from "../components/SourceFiles.vue";
import Form from "../components/ActionForm.vue";
const props = defineProps<Pages["submit"]>();
const contestQuery = computed(() => (props.p.contest ? "?contest=" + props.p.contest : ""));
const groups = computed(() =>
	[
		{
			label: "世界总决赛版本",
			options: props.languages.filter((id) => submissionLanguages[id].tier === "primary"),
		},
		{
			label: "其他可选版本",
			options: props.languages.filter((id) => submissionLanguages[id].tier === "extra"),
		},
	].filter((group) => group.options.length),
);
const csrf = inject<ComputedRef<string | undefined>>("csrf");
const method = ref<"editor" | "files">("editor");
async function submitAnswers(event: SubmitEvent) {
	const form = event.currentTarget as HTMLFormElement;
	loading.value = true;
	fileError.value = "";
	try {
		const response = await fetch(
			"/api/p/" + props.p.id + "/answers/" + props.p.published + contestQuery.value,
			{
				method: "POST",
				headers: { "X-CSRF-Token": csrf?.value ?? "" },
				body: new FormData(form),
			},
		);
		if (!response.ok) throw new Error(await response.text());
		location.assign("/jobs/" + (await response.json()).job);
	} catch (e) {
		fileError.value = e instanceof Error ? e.message : String(e);
	} finally {
		loading.value = false;
	}
}
const source = ref("");
const loading = ref(false);
const fileError = ref("");
let selection = 0;
async function loadSource(event: Event) {
	const file = (event.target as HTMLInputElement).files?.[0];
	const selected = ++selection;
	fileError.value = "";
	loading.value = !!file;
	if (!file) return;
	try {
		if (file.size > 256 * 1024) throw new Error("源文件超过 256 KiB");
		const code = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
		if (selected === selection) source.value = code;
	} catch (e) {
		if (selected === selection) fileError.value = e instanceof TypeError ? "源文件须为 UTF-8" : String(e);
	} finally {
		if (selected === selection) loading.value = false;
	}
}
</script>
<template>
	<p class="crumb">
		<a v-if="p.contest" :href="'/contests/' + p.contest">比赛</a><a v-else href="/">题库</a> /
		<a :href="'/p/' + p.id + ('?lang=' + lang + (p.contest ? '&contest=' + p.contest : ''))"
			>P{{ p.id }} · {{ title }}</a
		>
	</p>
	<h1 class="section-bar">{{ answerCases ? "提交答案" : "提交代码" }}</h1>
	<section class="sheet submission">
		<h2>P{{ p.id }} · {{ title }}</h2>
		<form v-if="answerCases" @submit.prevent="submitAnswers">
			<p>每个测试点提交同名 .out 文件，可多选或上传一个 ZIP。缺交的测试点按空文件交给 checker。</p>
			<ul>
				<li v-for="id in answerCases" :key="id">
					<a :href="'/api/p/' + p.id + '/inputs/' + p.published + '/' + id + contestQuery"
						>{{ id }}.in</a
					>
					→ {{ id }}.out
				</li>
			</ul>
			<label
				>答案文件或 ZIP<input type="file" name="answers" accept=".out,.zip" multiple required
			/></label>
			<p v-if="fileError" role="alert">{{ fileError }}</p>
			<button :disabled="loading">{{ loading ? "上传中" : "提交答案" }}</button>
		</form>
		<Form v-else :target="'/p/' + p.id + contestQuery" enctype="multipart/form-data">
			<input type="hidden" name="version" :value="p.published" />
			<label
				>提交语言<select name="language">
					<option v-if="!native" value="cpp">{{ submissionLanguages.cpp.label }}</option>
					<optgroup v-for="group in groups" :key="group.label" :label="group.label">
						<option v-for="id in group.options" :key="id" :value="id">
							{{ submissionLanguages[id].label }}
						</option>
					</optgroup>
				</select></label
			>
			<label
				>提交方式<select
					v-model="method"
					@change="
						fileError = '';
						selection++;
						loading = false;
					"
				>
					<option value="editor">编辑单份源码</option>
					<option value="files">按文件名上传（1–10 个）</option>
				</select></label
			>
			<template v-if="method === 'editor'">
				<label
					>源代码<textarea
						v-model="source"
						@input="fileError = ''"
						:readonly="loading"
						name="code"
						rows="14"
					></textarea>
				</label>
				<label>或选择源文件<input type="file" @change="loadSource" /></label>
			</template>
			<SourceFiles v-else />
			<p v-if="fileError" role="alert">{{ fileError }}</p>
			<button :disabled="loading || !!fileError">提交评测</button>
			<details v-if="native">
				<summary>自测</summary>
				<label>标准输入<textarea name="input" rows="3"></textarea></label>
				<button :disabled="loading || !!fileError" name="operation" value="selftest">运行自测</button>
			</details>
		</Form>
	</section>
</template>
