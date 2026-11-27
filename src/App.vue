<script setup lang="ts">
import { computed, onMounted, onUnmounted, provide, ref, shallowRef, watch } from "vue";
import ProblemListView from "./views/ProblemListView.vue";
import AccountView from "./views/AccountView.vue";
import AdminView from "./views/AdminView.vue";
import HistoryView from "./views/HistoryView.vue";
import type { Page } from "./types/page.ts";
import RailIcon from "./components/RailIcon.vue";
import Form from "./components/ActionForm.vue";
import AuthorView from "./views/AuthorView.vue";
import StudioView from "./views/StudioView.vue";
import ProblemView from "./views/ProblemView.vue";
import SubmitView from "./views/SubmitView.vue";
import HelpView from "./views/HelpView.vue";
import JobView from "./views/JobView.vue";

const view = shallowRef<Page>();
const authorActive = computed(() => {
	const page = view.value;
	return (
		page?.page === "author" ||
		page?.page === "studio" ||
		(page?.page === "problem" && page.data.preview) ||
		(page?.page === "job" && page.data.j.kind === "verify")
	);
});
const error = ref("");
const showTags = ref(true);
try {
	showTags.value = localStorage.getItem("oj.showTags") !== "false";
} catch {
	// Storage may be disabled by the browser.
}
watch(showTags, (visible) => {
	try {
		localStorage.setItem("oj.showTags", String(visible));
	} catch {
		// The preference still applies for this visit.
	}
});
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
				!authorActive &&
				(['index', 'problem', 'submit'].includes(view.page) ||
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
		<a
			v-if="view?.user?.author || view?.user?.admin"
			class="rail-item"
			href="/studio"
			:aria-current="authorActive ? 'page' : undefined"
		>
			<RailIcon name="author" />出题
		</a>
		<div class="rail-account">
			<a class="rail-item" href="/help" :aria-current="view?.page === 'help' ? 'page' : undefined">
				<RailIcon name="help" />帮助
			</a>
			<button type="button" class="rail-item" popovertarget="options-panel">
				<RailIcon name="options" />选项
			</button>
			<div
				id="options-panel"
				class="account-panel utility-panel options-panel"
				popover="auto"
				aria-labelledby="options-title"
			>
				<h2 id="options-title">选项</h2>
				<label><input type="checkbox" v-model="showTags" />在题库显示题目标签</label>
				<Form v-if="view?.user" target="/account/logout"
					><button class="quiet">退出登录</button></Form
				>
			</div>
			<template v-if="view">
				<button
					type="button"
					class="account-avatar"
					popovertarget="account-panel"
					:aria-label="view.user ? '账号菜单，' + view.user.name : '访客账号菜单'"
					title="账号菜单"
				>
					<span aria-hidden="true">{{ view.user ? avatarInitial : "客" }}</span>
				</button>
				<div
					id="account-panel"
					class="account-panel"
					popover="auto"
					aria-label="账号菜单"
					role="group"
				>
					<template v-if="view.user">
						<strong>{{ view.user.name }}</strong>
						<a
							v-if="view.user.admin"
							href="/admin"
							:aria-current="view.page === 'admin' ? 'page' : undefined"
							>站点管理</a
						>
					</template>
					<template v-else>
						<a href="/account/login">登录</a>
						<a href="/account/register">邀请码注册</a>
					</template>
				</div>
			</template>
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
		<HelpView v-else-if="view.page === 'help'" />
		<ProblemListView
			v-else-if="view.page === 'index'"
			v-bind="view.data"
			v-model:show-tags="showTags"
			:logged="!!view.user"
		/>
		<AccountView v-else-if="view.page === 'account'" v-bind="view.data" />
		<AdminView v-else-if="view.page === 'admin'" v-bind="view.data" />
		<AuthorView v-else-if="view.page === 'author'" v-bind="view.data" />
		<StudioView v-else-if="view.page === 'studio'" v-bind="view.data" />
		<ProblemView v-else-if="view.page === 'problem'" v-bind="view.data" :logged="!!view.user" />
		<SubmitView v-else-if="view.page === 'submit'" v-bind="view.data" />
		<JobView v-else-if="view.page === 'job'" v-bind="view.data" />
		<HistoryView v-else-if="view.page === 'history'" v-bind="view.data" />
	</main>
</template>
