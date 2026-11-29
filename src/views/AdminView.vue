<script setup lang="ts">
import type { Pages } from "../types/page.ts";
import Form from "../components/ActionForm.vue";
defineProps<Pages["admin"]>();
</script>

<template>
	<h1 class="section-bar">站点管理</h1>
	<section class="sheet">
		<h2>出题授权</h2>
		<Form inline-feedback :floating-feedback="!!u.admin" v-for="u in users" :key="u.id"
			><input type="hidden" name="uid" :value="u.id" />{{ u.name }} ·
			{{ u.admin ? "管理员" : u.external ? "外部成员" : "内部成员" }}
			<button name="action" :value="u.author ? 'remove' : 'grant'">
				{{ u.author ? "撤回" : "授予" }}出题权限
			</button></Form
		>
	</section>
</template>
