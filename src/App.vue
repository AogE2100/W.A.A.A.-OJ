<script setup lang="ts">
import { computed, onMounted, onUnmounted, provide, ref, shallowRef, watch } from "vue";
import ProblemListView from "./views/ProblemListView.vue";
import TeamView from "./views/TeamView.vue";
import TeamsView from "./views/TeamsView.vue";
import ListsView from "./views/ListsView.vue";
import ContestsView from "./views/ContestsView.vue";
import ProfileView from "./views/ProfileView.vue";
import AccountView from "./views/AccountView.vue";
import AdminView from "./views/AdminView.vue";
import HistoryView from "./views/HistoryView.vue";
import type { Page } from "./types/page.ts";
import { useSkin } from "./theme/local.ts";
import RailIcon from "./components/RailIcon.vue";
import OptionsView from "./views/OptionsView.vue";
import AuthorView from "./views/AuthorView.vue";
import StudioView from "./views/StudioView.vue";
import ProblemView from "./views/ProblemView.vue";
import SubmitView from "./views/SubmitView.vue";
import HelpView from "./views/HelpView.vue";
import JobView from "./views/JobView.vue";

const view = shallowRef<Page>();
const fullAccess = computed(() => !!view.value && (!view.value.user?.external || !!view.value.user.admin));
const contestActive = computed(() => {
	const v = view.value;
	if (!v) return false;
	if (v.page === "problem" || v.page === "submit") return !!v.data.p.contest;
	if (v.page === "job") return !!v.data.j.contest;
	return v.page === "contest" || v.page === "contests";
});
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
const theme = ref(document.documentElement.dataset.theme ?? "system");
useSkin(theme);
watch(theme, (value) => {
	document.documentElement.dataset.theme = value;
	try {
		localStorage.setItem("oj.theme", value);
	} catch {
		// The selected theme still applies on this page.
	}
});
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
		if (
			next.page === "contest" &&
			(next.data.phase !== "after" || next.data.awaitingResults || next.data.ratingPending)
		)
			timer = setTimeout(load, 15000);
		if (next.page === "contests") {
			const change = Math.min(
				...next.data.items.flatMap((c) => [c.start, c.end]).filter((t) => t > next.data.now),
			);
			if (Number.isFinite(change))
				timer = setTimeout(load, Math.min(2147483647, (change - next.data.now) * 1000));
		}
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
		<a
			v-if="fullAccess"
			class="rail-item"
			href="/home"
			:aria-current="view?.page === 'home' ? 'page' : undefined"
			><RailIcon name="home" />主页</a
		>
		<a class="rail-item" href="/contests" :aria-current="contestActive ? 'page' : undefined">
			<RailIcon name="contest" />比赛
		</a>
		<a
			class="rail-item"
			href="/"
			:aria-current="
				view &&
				!authorActive &&
				!contestActive &&
				(['index', 'problem', 'submit'].includes(view.page) ||
					(view.page === 'job' && view.data.j.kind !== 'submit'))
					? 'page'
					: undefined
			"
			><RailIcon name="library" />题库</a
		>
		<a
			v-if="fullAccess"
			class="rail-item"
			href="/lists"
			:aria-current="view?.page === 'lists' || view?.page === 'list' ? 'page' : undefined"
		>
			<RailIcon name="list" />题单
		</a>
		<a
			v-if="fullAccess"
			class="rail-item"
			:href="view?.user ? '/history' : '/account/login'"
			:aria-current="
				view?.page === 'history' ||
				(view?.page === 'job' && !contestActive && view.data.j.kind === 'submit')
					? 'page'
					: undefined
			"
			><RailIcon name="submit" />提交</a
		>
		<a
			v-if="fullAccess && (view?.user?.author || view?.user?.admin)"
			class="rail-item"
			href="/studio"
			:aria-current="authorActive ? 'page' : undefined"
		>
			<RailIcon name="author" />出题
		</a>
		<div class="rail-account">
			<a
				v-if="view?.user"
				class="rail-item"
				href="/teams"
				:aria-current="view.page === 'teams' || view.page === 'team' ? 'page' : undefined"
			>
				<RailIcon name="teams" />队伍
			</a>
			<a
				v-if="fullAccess"
				class="rail-item"
				href="/help"
				:aria-current="view?.page === 'help' ? 'page' : undefined"
			>
				<RailIcon name="help" />帮助
			</a>
			<a
				class="rail-item"
				href="/options"
				:aria-current="view?.page === 'options' ? 'page' : undefined"
			>
				<RailIcon name="options" />选项
			</a>
			<a
				v-if="view"
				class="account-avatar"
				:href="view.user ? '/profile' : '/account/login'"
				:aria-label="view.user ? view.user.name + '的个人资料' : '登录'"
				:title="view.user ? '个人资料' : '登录'"
				:aria-current="view.page === 'profile' ? 'page' : undefined"
			>
				<span aria-hidden="true">{{ view.user ? avatarInitial : "客" }}</span>
			</a>
		</div>
	</nav>
	<main id="content" :class="view && 'page-' + view.page">
		<p v-if="error" role="alert">{{ error }} <button @click="load">重新加载</button></p>
		<p v-else-if="!view">正在加载…</p>
		<template v-else-if="view.page === 'home'">
			<section class="home-cover">
				<p>校内 ICPC 在线评测系统</p>
				<h1>W.A.A.A. OJ</h1>
				<a class="button" href="/">进入题库</a>
			</section>
		</template>
		<ContestsView v-else-if="view.page === 'contests'" :catalog="view.data" :logged="!!view.user" />
		<ContestsView v-else-if="view.page === 'contest'" :detail="view.data" :logged="!!view.user" />
		<ListsView v-else-if="view.page === 'lists'" :catalog="view.data" :logged="!!view.user" />
		<ListsView v-else-if="view.page === 'list'" :detail="view.data" :logged="!!view.user" />
		<TeamsView v-else-if="view.page === 'teams'" v-bind="view.data" />
		<TeamView v-else-if="view.page === 'team'" v-bind="view.data" />
		<OptionsView
			v-else-if="view.page === 'options'"
			v-bind="view.data"
			:username="view.user?.name"
			@renamed="load"
			v-model:theme="theme"
			v-model:show-tags="showTags"
		/>
		<HelpView v-else-if="view.page === 'help'" />
		<ProblemListView
			v-else-if="view.page === 'index'"
			v-bind="view.data"
			v-model:show-tags="showTags"
			:logged="!!view.user"
		/>
		<ProfileView v-else-if="view.page === 'profile' && view.user" :user="view.user" v-bind="view.data" />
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
