<script setup lang="ts">
import type { Pages } from "../types/page.ts";
import StripedCard from "../components/StripedCard.vue";
import Form from "../components/ActionForm.vue";
defineProps<Pages["account"]>();
</script>

<template>
	<StripedCard>
		<h1>{{ mode === "register" ? "邀请码注册" : "登录" }}</h1>
		<Form
			class="account-form"
			inline-feedback
			:floating-feedback="mode === 'login'"
			:initial-feedback="loginRequired ? '请先登录' : undefined"
			><label>账号<input required name="name" maxlength="48" /></label
			><label>密码<input required name="password" type="password" /></label
			><label v-if="mode === 'register'">邀请码<input required name="invite" /></label
			><button>确认</button></Form
		>
		<a v-if="mode === 'login'" class="button secondary register-link" href="/account/register">注册</a>
		<a v-else href="/account/login">已有账号，去登录</a>
	</StripedCard>
</template>

<style scoped>
.register-link {
	width: 100%;
}
</style>
