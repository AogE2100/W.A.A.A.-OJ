import { createRouter, createWebHistory } from "vue-router";
import { loginRequiredPath } from "../shared/account.ts";
import type { Page } from "./types/page.ts";

type PageResult = { page?: Page; error?: string };
declare module "vue-router" {
	interface RouteMeta {
		result?: PageResult;
	}
}

export const router = createRouter({
	history: createWebHistory(),
	// Express resolves the URL and returns the page and its authorized data together.
	routes: [{ path: "/:pathMatch(.*)*", component: () => import("./App.vue") }],
	scrollBehavior(to, _from, saved) {
		if (saved) return saved;
		const el = to.hash && document.getElementById(to.hash.slice(1));
		if (el) el.focus({ preventScroll: true });
		return el ? { el } : { top: 0 };
	},
});

export async function fetchPage(path: string, signal: AbortSignal) {
	const response = await fetch("/api" + path, { signal });
	if (response.status === 401) return { path: loginRequiredPath };
	if (!response.ok) throw new Error(await response.text());
	const url = new URL(response.url);
	return {
		page: (await response.json()) as Page,
		path: response.redirected ? url.pathname.slice(4) + url.search : path,
	};
}

let request: AbortController | undefined;
router.beforeResolve(async (to, from) => {
	request?.abort();
	const path = to.fullPath.split("#")[0];
	if (from.meta.result && to.hash !== from.hash && path === from.fullPath.split("#")[0]) {
		to.meta.result = from.meta.result;
		return;
	}
	const controller = new AbortController();
	request = controller;
	try {
		const result = await fetchPage(path, controller.signal);
		if (controller.signal.aborted) return false;
		if (!result.page) return result.path;
		if (result.path !== path) return result.path + to.hash;
		to.meta.result = { page: result.page };
	} catch (e) {
		if (controller.signal.aborted) return false;
		to.meta.result = { error: e instanceof Error ? e.message : "加载失败" };
	}
});

export function navigate(href: string, refreshCurrent = false) {
	const url = new URL(href, location.href);
	const path = url.pathname + url.search + url.hash;
	if (url.origin !== location.origin || url.pathname.startsWith("/api/")) {
		location.assign(url.href);
		return;
	}
	if (refreshCurrent && path === router.currentRoute.value.fullPath) {
		return router.replace({
			path: url.pathname,
			query: router.currentRoute.value.query,
			hash: url.hash,
			force: true,
		});
	}
	return router.push(path);
}

// Delegation also handles links in the bundled HTML help documents.
export function followLink(event: MouseEvent) {
	if (
		event.defaultPrevented ||
		event.button ||
		event.metaKey ||
		event.ctrlKey ||
		event.shiftKey ||
		event.altKey
	)
		return;
	const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
	if (
		!(link instanceof HTMLAnchorElement) ||
		link.hasAttribute("download") ||
		(link.target && link.target !== "_self") ||
		link.origin !== location.origin ||
		link.pathname.startsWith("/api/")
	)
		return;
	event.preventDefault();
	void navigate(link.href);
}

export function submitSearch(event: SubmitEvent) {
	const form = event.target;
	if (event.defaultPrevented || !(form instanceof HTMLFormElement) || form.method !== "get") return;
	const url = new URL(form.action);
	if (url.origin !== location.origin || form.target) return;
	url.search = "";
	for (const [key, value] of new FormData(form, event.submitter)) {
		if (typeof value === "string") url.searchParams.append(key, value);
	}
	event.preventDefault();
	void navigate(url.href);
}
