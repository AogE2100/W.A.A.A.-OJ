<script setup lang="ts">
import type { Pages } from "../types/page.ts";
import Form from "../components/ActionForm.vue";
defineProps<Pages["submit"]>();
</script>
<template>
	<p class="crumb">
		<a href="/">公共题库</a> /
		<a :href="'/p/' + p.id + (lang ? '?lang=' + lang : '')">P{{ p.id }} · {{ title }}</a>
	</p>
	<h1 class="section-bar">提交代码</h1>
	<section class="sheet submission">
		<h2>P{{ p.id }} · {{ title }}</h2>
		<p class="meta">C++17 · 正式版本 v{{ p.published }}</p>
		<Form :target="'/p/' + p.id" enctype="multipart/form-data">
			<input type="hidden" name="version" :value="p.published" />
			<label>源代码<textarea name="code" rows="14"></textarea></label>
			<label>或选择源文件<input type="file" name="cpp" /></label>
			<button>提交评测</button>
		</Form>
	</section>
</template>
