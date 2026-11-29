<script setup lang="ts">
import Form from "../components/ActionForm.vue";
import type { Pages } from "../types/page.ts";
defineProps<Pages["announcement"] & { admin: boolean }>();
const time = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });
</script>

<template>
	<a href="/#announcements">返回首页公告</a>
	<article class="sheet activity-section">
		<h1>{{ title }}</h1>
		<time class="muted" :datetime="new Date(published * 1000).toISOString()">{{
			time.format(published * 1000)
		}}</time>
		<p class="body">{{ body }}</p>
		<details v-if="admin">
			<summary>删除公告</summary>
			<Form inline-feedback target="/announcements" action-name="delete">
				<input type="hidden" name="id" :value="id" />
				<button class="secondary">确认删除</button>
			</Form>
		</details>
	</article>
</template>

<style scoped>
article {
	overflow-wrap: anywhere;
}
h1 {
	margin-top: 0;
}
.body {
	white-space: pre-wrap;
}
</style>
