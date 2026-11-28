<script setup lang="ts">
import { ref } from "vue";
import LocalThemes from "../components/LocalThemes.vue";
import Form from "../components/ActionForm.vue";
import type { Pages } from "../types/page.ts";

const props = defineProps<Pages["options"] & { username?: string }>();
const emit = defineEmits<{ renamed: [] }>();
const name = ref(props.username ?? "");
const saving = ref(false);
const error = ref("");
const notice = ref("");
async function rename(event: SubmitEvent) {
	if (saving.value) return;
	const form = event.currentTarget as HTMLFormElement;
	saving.value = true;
	error.value = notice.value = "";
	try {
		const response = await fetch(form.action, { method: "POST", body: new FormData(form) });
		if (!response.ok) {
			error.value = await response.text();
			return;
		}
		name.value = (await response.json()).name;
		notice.value = "用户名已更新";
		emit("renamed");
	} catch {
		error.value = "无法保存，请重试";
	} finally {
		saving.value = false;
	}
}
const theme = defineModel<string>("theme", { required: true });
const showTags = defineModel<boolean>("showTags", { required: true });
</script>
<template>
	<header class="page-heading"><h1>选项</h1></header>
	<div class="sheet settings">
		<label
			>外观
			<select v-model="theme">
				<option value="system">跟随系统</option>
				<option value="light">浅色模式</option>
				<option value="dark">深色模式</option>
			</select>
		</label>
		<LocalThemes />
		<label><input type="checkbox" v-model="showTags" /> 在题库显示题目标签</label>
		<Form v-if="username" target="/options/username" @submit.prevent="rename">
			<label
				>用户名<input
					name="name"
					v-model="name"
					autocomplete="username"
					required
					maxlength="48"
					:readonly="saving"
					@input="error = notice = ''"
			/></label>
			<button :disabled="saving || name.trim() === username">更改用户名</button>
			<p v-if="error" role="alert">{{ error }}</p>
			<p v-if="notice" role="status">{{ notice }}</p>
		</Form>
		<label v-if="invite">内部邀请码<input readonly :value="invite" spellcheck="false" /></label>
		<label v-if="externalInvite"
			>外部邀请码<input readonly :value="externalInvite" spellcheck="false"
		/></label>
		<Form v-if="username" target="/account/logout"><button class="quiet">退出登录</button></Form>
	</div>
</template>
<style scoped>
.settings {
	max-width: 36rem;
}
.settings input[readonly] {
	font-family: "IBM Plex Mono", ui-monospace, monospace;
}
.settings form {
	margin-top: 20px;
}
</style>
