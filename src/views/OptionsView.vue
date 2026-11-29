<script setup lang="ts">
import { ref } from "vue";
import LocalThemes from "../components/LocalThemes.vue";
import Form from "../components/ActionForm.vue";
import type { Pages } from "../types/page.ts";

const props = defineProps<Pages["options"] & { username?: string; admin: boolean }>();
const emit = defineEmits<{ renamed: []; avatarChanged: [] }>();
const name = ref(props.username ?? "");
const internalCode = ref(props.invite ?? "");
const externalCode = ref(props.externalInvite ?? "");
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
	<header><h1 class="section-bar">选项</h1></header>
	<div class="settings" :class="{ 'with-account': username }">
		<div v-if="username" class="settings-column">
			<section class="sheet">
				<header class="group-heading">
					<h2>账号</h2>
					<Form inline-feedback target="/account/logout"
						><button class="quiet">退出登录</button></Form
					>
				</header>
				<Form class="rename-form" target="/options/username" @submit.prevent="rename">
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
				<details v-if="info" class="account-settings">
					<summary>编辑个人资料</summary>
					<Form target="/options/profile" inline-feedback>
						<label>格言<input name="motto" maxlength="120" :value="info.motto" /></label>
						<label
							>邮箱<input type="email" name="email" maxlength="254" :value="info.email"
						/></label>
						<button>保存资料</button>
					</Form>
				</details>
				<details class="account-settings">
					<summary>更改头像</summary>
					<Form target="/options/avatar" inline-feedback @saved="emit('avatarChanged')">
						<label
							>头像图片<input
								type="file"
								name="avatar"
								accept="image/jpeg,image/png,image/webp"
								required
						/></label>
						<small>支持 JPG、PNG 和 WebP，最大 4 MiB。图片将居中裁剪为正方形。</small>
						<button>保存头像</button>
					</Form>
				</details>
				<details class="account-settings">
					<summary>更改密码</summary>
					<Form target="/options/password" inline-feedback>
						<label
							>当前密码<input
								type="password"
								name="currentPassword"
								autocomplete="current-password"
								required
								maxlength="256"
						/></label>
						<label
							>新密码<input
								type="password"
								name="newPassword"
								autocomplete="new-password"
								required
								minlength="8"
								maxlength="256"
						/></label>
						<label
							>确认新密码<input
								type="password"
								name="confirmPassword"
								autocomplete="new-password"
								required
								minlength="8"
								maxlength="256"
						/></label>
						<small>新密码为 8–256 个字符。保存后，所有设备都需要用新密码重新登录。</small>
						<button>保存新密码</button>
					</Form>
				</details>
			</section>
			<section v-if="admin" class="sheet group-heading">
				<h2>站点管理</h2>
				<a class="button secondary" href="/admin">管理用户</a>
			</section>
		</div>
		<div class="settings-column">
			<section class="sheet">
				<h2>外观与显示</h2>
				<label
					>显示模式
					<select v-model="theme">
						<option value="system">跟随系统</option>
						<option value="light">浅色模式</option>
						<option value="dark">深色模式</option>
					</select>
				</label>
				<LocalThemes />
				<label><input type="checkbox" v-model="showTags" /> 在题库显示题目标签</label>
			</section>
			<section v-if="invite && externalInvite" class="sheet">
				<h2>邀请码</h2>
				<Form target="/options/invites" inline-feedback>
					<input type="hidden" name="previousInvite" :value="invite" />
					<input type="hidden" name="previousExternalInvite" :value="externalInvite" />
					<label
						>内部邀请码<input
							name="invite"
							v-model="internalCode"
							required
							maxlength="128"
							spellcheck="false"
					/></label>
					<label
						>外部邀请码<input
							name="externalInvite"
							v-model="externalCode"
							required
							maxlength="128"
							spellcheck="false"
					/></label>
					<button>保存邀请码</button>
				</Form>
			</section>
		</div>
	</div>
</template>
<style scoped>
.settings,
.settings-column {
	display: grid;
	gap: 16px;
	align-items: start;
}
.settings {
	margin-top: 16px;
	max-width: 38rem;
}
.settings.with-account {
	max-width: none;
	grid-template-columns: repeat(2, minmax(0, 1fr));
}
.settings .sheet {
	min-width: 0;
}
.group-heading {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 12px;
}
.settings h2 {
	margin: 0;
}
.group-heading .quiet {
	font-size: 13px;
}
.account-settings {
	margin-top: 20px;
	padding-top: 16px;
	border-top: 1px solid var(--line);
}
.account-settings summary {
	width: fit-content;
	cursor: pointer;
	font-weight: 600;
}
.account-settings small {
	display: block;
	margin-bottom: 10px;
	color: var(--muted);
}
.settings input[name="invite"],
.settings input[name="externalInvite"] {
	font-family: var(--font-code, "IBM Plex Mono", ui-monospace, monospace);
}
.rename-form button:disabled {
	background: var(--surface);
	color: var(--muted);
	cursor: default;
}
@media (max-width: 820px) {
	.settings.with-account {
		grid-template-columns: minmax(0, 1fr);
	}
}
</style>
