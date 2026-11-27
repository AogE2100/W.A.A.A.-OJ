<script setup lang="ts">
import { computed, onMounted, onUnmounted, provide, ref, shallowRef } from "vue";
import ProblemListView from "./views/ProblemListView.vue";
import AccountView from "./views/AccountView.vue";
import AdminView from "./views/AdminView.vue";
import HistoryView from "./views/HistoryView.vue";
import type { Page } from "./types/page.ts";
import RailIcon from "./components/RailIcon.vue";
import Form from "./components/ActionForm.vue";
import StudioView from "./views/StudioView.vue";
import ProblemView from "./views/ProblemView.vue";
import SubmitView from "./views/SubmitView.vue";
import JobView from "./views/JobView.vue";

const view = shallowRef<Page>();
const error = ref("");
const avatarInitial = computed(() => {
	const name = view.value?.user?.name ?? "";
	const [first] = new Intl.Segmenter().segment(name);
	return first?.segment ?? "";
});
provide(
	"csrf",
	computed(() => view.value?.token),
);
let timer: ReturnType<typeof setTimeout>;
const controller = new AbortController();
async function load() {
	try {
		const response = await fetch("/api" + location.pathname + location.search, {
			signal: controller.signal,
		});
		if (!response.ok) throw new Error(await response.text());
		const next: Page = await response.json();
		view.value = next;
		error.value = "";
		if (next.page === "job" && next.data.j.state !== "done") timer = setTimeout(load, 1500);
	} catch (e) {
		if (!controller.signal.aborted) error.value = e instanceof Error ? e.message : "加载失败";
	}
}
onMounted(load);
onUnmounted(() => {
	clearTimeout(timer);
	controller.abort();
});
</script>

<template>
	<a class="skip" href="#content">跳到主要内容</a>
	<nav class="site-rail" aria-label="主导航">
		<span class="rail-brand" title="W.A.A.A. OJ"
			><i aria-hidden="true">W</i><span class="sr-only">W.A.A.A. OJ</span></span
		>
		<a class="rail-item" href="/home" :aria-current="view?.page === 'home' ? 'page' : undefined"
			><RailIcon name="home" />主页</a
		>
		<button type="button" class="rail-item" disabled title="比赛暂未开放">
			<RailIcon name="contest" />比赛
		</button>
		<a
			class="rail-item"
			href="/"
			:aria-current="
				view &&
				(['index', 'problem', 'studio', 'submit'].includes(view.page) ||
					(view.page === 'job' && view.data.j.kind !== 'submit'))
					? 'page'
					: undefined
			"
			><RailIcon name="library" />题库</a
		>
		<button type="button" class="rail-item" disabled title="题单暂未开放">
			<RailIcon name="list" />题单
		</button>
		<a
			class="rail-item"
			:href="view?.user ? '/history' : '/account/login'"
			:aria-current="
				view?.page === 'history' || (view?.page === 'job' && view.data.j.kind === 'submit')
					? 'page'
					: undefined
			"
			><RailIcon name="submit" />提交</a
		>
		<div v-if="view" class="rail-account">
			<button
				type="button"
				class="account-avatar"
				popovertarget="account-panel"
				:aria-label="view.user ? '账号菜单，' + view.user.name : '访客账号菜单'"
				title="账号菜单"
			>
				<span aria-hidden="true">{{ view.user ? avatarInitial : "客" }}</span>
			</button>
			<div id="account-panel" class="account-panel" popover="auto" aria-label="账号菜单" role="group">
				<template v-if="view.user">
					<strong>{{ view.user.name }}</strong>
					<a
						v-if="view.user.admin"
						href="/admin"
						:aria-current="view.page === 'admin' ? 'page' : undefined"
						>站点管理</a
					>
					<Form target="/account/logout"><button class="quiet">退出登录</button></Form>
				</template>
				<template v-else>
					<a href="/account/login">登录</a>
					<a href="/account/register">邀请码注册</a>
				</template>
			</div>
		</div>
	</nav>
	<main id="content" :class="view && 'page-' + view.page">
		<p v-if="error" role="alert">{{ error }} <button @click="load">重新加载</button></p>
		<p v-else-if="!view">正在加载…</p>
		<template v-else-if="view.page === 'home'">
			<section class="home-cover">
				<p>校内 ICPC 在线评测系统</p>
				<h1>W.A.A.A. OJ</h1>
				<a class="button" href="/">进入公共题库</a>
			</section>
		</template>
		<ProblemListView
			v-else-if="view.page === 'index'"
			v-bind="view.data"
			:logged="!!view.user"
			:can-author="!!(view.user?.author || view.user?.admin)"
		/>
		<AccountView v-else-if="view.page === 'account'" v-bind="view.data" />
		<AdminView v-else-if="view.page === 'admin'" v-bind="view.data" />
		<StudioView v-else-if="view.page === 'studio'" v-bind="view.data" />
		<ProblemView v-else-if="view.page === 'problem'" v-bind="view.data" :logged="!!view.user" />
		<SubmitView v-else-if="view.page === 'submit'" v-bind="view.data" />
		<JobView v-else-if="view.page === 'job'" v-bind="view.data" />
		<HistoryView v-else-if="view.page === 'history'" v-bind="view.data" />
	</main>
</template>
