<script setup lang="ts">
import type { Pages } from "../types/page.ts";
import Form from "../components/ActionForm.vue";
defineProps<Pages["admin"]>();
</script>

<template>
	<h1 class="section-bar">站点管理</h1>
	<section class="sheet">
		<h2>单次邀请码</h2>
		<Form><button name="action" value="invite">创建邀请码</button></Form>
		<Form v-for="i in invites" :key="i.code"
			><code>{{ i.code }}</code><input type="hidden" name="code" :value="i.code" /><button
				name="action"
				value="revoke"
			>
				撤销
			</button></Form
		>
	</section>
	<section class="sheet">
		<h2>出题授权</h2>
		<Form v-for="u in users" :key="u.id"
			><input type="hidden" name="uid" :value="u.id" />{{ u.name }} ·
			{{ u.admin ? "管理员" : "普通用户" }}
			<button name="action" :value="u.author ? 'remove' : 'grant'">
				{{ u.author ? "撤回" : "授予" }}出题权限
			</button></Form
		>
	</section>
</template>
