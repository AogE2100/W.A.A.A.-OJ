<script setup lang="ts">
import type { Pages } from "../types/page.ts";
import Form from "../components/ActionForm.vue";
defineProps<Pages["account"]>();
</script>

<template>
	<div class="account-box sheet">
		<h1>{{ mode === "register" ? "邀请码注册" : "登录" }}</h1>
		<Form class="account-form" inline-feedback
			><label>账号<input required name="name" maxlength="48" /></label
			><label>密码<input required name="password" type="password" /></label
			><label v-if="mode === 'register'">邀请码<input required name="invite" /></label
			><button>确认</button></Form
		>
		<a :href="mode === 'register' ? '/account/login' : '/account/register'">{{
			mode === "register" ? "已有账号，去登录" : "使用邀请码注册"
		}}</a>
	</div>
</template>
