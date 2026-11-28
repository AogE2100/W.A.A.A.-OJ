<script setup lang="ts">
import { ref } from "vue";
import Form from "./ActionForm.vue";
import type { Pages } from "../types/page.ts";
defineProps<{ board: Pages["home"]["announcements"]; admin: boolean }>();
const time = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });
const composing = ref(false);
const target = "/announcements";
</script>

<template>
	<section id="announcements" aria-labelledby="announcement-heading">
		<header class="section-head">
			<h2 id="announcement-heading">站点公告</h2>
			<button
				v-if="admin"
				type="button"
				class="compose-toggle"
				aria-controls="compose-announcement"
				:aria-expanded="composing"
				@click="composing = !composing"
			>
				{{ composing ? "收起发布表单" : "发布公告" }}
			</button>
		</header>
		<Form
			v-if="admin"
			v-show="composing"
			id="compose-announcement"
			inline-feedback
			:target="target"
			action-name="publish"
		>
			<label>标题<input name="title" required maxlength="100" /></label>
			<label>正文<textarea name="body" required maxlength="10000" rows="4"></textarea></label>
			<button>发布</button>
		</Form>
		<p v-if="!board.items.length" class="empty-note">暂无已发布的公告。</p>
		<details v-for="item in board.items" :key="item.id" class="notice">
			<summary>
				<strong>{{ item.title }}</strong>
				<time :datetime="new Date(item.published * 1000).toISOString()">{{
					time.format(item.published * 1000)
				}}</time>
			</summary>
			<p class="body">{{ item.body }}</p>
			<details v-if="admin">
				<summary>删除公告</summary>
				<Form inline-feedback :target="target" action-name="delete">
					<input type="hidden" name="id" :value="item.id" />
					<button class="secondary">确认删除</button>
				</Form>
			</details>
		</details>
		<nav v-if="board.pages > 1" aria-label="公告分页">
			<a v-if="board.page > 1" :href="'/?announcements=' + (board.page - 1) + '#announcements'"
				>上一页</a
			>
			<span>{{ board.page }} / {{ board.pages }}</span>
			<a
				v-if="board.page < board.pages"
				:href="'/?announcements=' + (board.page + 1) + '#announcements'"
				>下一页</a
			>
		</nav>
	</section>
</template>

<style scoped>
.compose-toggle {
	padding: 0;
	border: 0;
	background: transparent;
	font-family: inherit;
	text-decoration: underline;
}
summary {
	cursor: pointer;
}
.notice {
	padding-block: 12px;
	border-bottom: 1px solid var(--line);
	overflow-wrap: anywhere;
}
time {
	display: inline-block;
	margin-inline-start: 0.75em;
	color: var(--muted);
	font-size: 13px;
}
.body {
	white-space: pre-wrap;
	margin-block: 12px;
}
form,
nav,
.notice details {
	margin-block-start: 12px;
}
nav {
	display: flex;
	align-items: center;
	gap: 12px;
}
</style>
