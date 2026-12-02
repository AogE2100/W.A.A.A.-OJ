<script setup lang="ts">
import { onMounted } from "vue";

// These HTML fragments are maintained in the repository and bundled with the site.
const files = import.meta.glob<string>("../help/*.html", {
	eager: true,
	query: "?raw",
	import: "default",
});
// Reading order for the nav; unknown pages follow alphabetically.
const readingOrder = ["judging", "csitest", "participation", "themes"];
const guides = Object.entries(files)
	.map(([path, html]) => {
		const id = path.slice(path.lastIndexOf("/") + 1, -".html".length);
		const title = new DOMParser()
			.parseFromString(html, "text/html")
			.querySelector("h1")
			?.textContent?.trim();
		return {
			id,
			title: title || id,
			html,
			href: id === "judging" ? "/help" : "/help?doc=" + encodeURIComponent(id),
		};
	})
	.sort((left, right) => {
		const a = readingOrder.indexOf(left.id);
		const b = readingOrder.indexOf(right.id);
		return (
			(a < 0 ? readingOrder.length : a) - (b < 0 ? readingOrder.length : b) ||
			left.title.localeCompare(right.title)
		);
	});
const requested = new URLSearchParams(location.search).get("doc") ?? "judging";
const guide = guides.find(({ id }) => id === requested);
onMounted(() => {
	document.title = (guide?.title ?? "找不到这份帮助文档") + " · W.A.A.A. OJ";
	// The API response mounts this page after the browser's initial fragment navigation.
	if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
});
</script>

<template>
	<div class="help">
		<nav class="chapter-nav" aria-label="帮助文档">
			<a
				v-for="item in guides"
				:key="item.id"
				:href="item.href"
				:aria-current="item.id === requested ? 'page' : undefined"
				>{{ item.title }}</a
			>
		</nav>
		<div v-if="guide" class="help-body" v-html="guide.html"></div>
		<section v-else>
			<h1 class="section-bar">找不到这份帮助文档</h1>
			<p>请选择上方的文档继续阅读。</p>
		</section>
	</div>
</template>

<style scoped>
.help {
	max-width: 850px;
	margin-inline: auto;
	min-width: 0;
}
.help-body {
	line-height: 1.75;
	overflow-wrap: anywhere;
}
.help-body :deep(nav) {
	display: flex;
	flex-wrap: wrap;
	gap: 8px 20px;
	padding-block: 12px;
	border-bottom: 1px solid var(--line);
}
.help-body :deep(h2) {
	margin: 32px 0 8px;
	scroll-margin-top: 20px;
}
.help-body :deep(p) {
	margin: 8px 0;
}
.help-body :deep(dl) {
	display: grid;
	grid-template-columns: auto minmax(0, 1fr);
	gap: 6px 18px;
	margin: 12px 0;
}
.help-body :deep(dt) {
	font-weight: bold;
}
.help-body :deep(dd) {
	margin: 0;
}
.help-body :deep(pre) {
	tab-size: 4;
	max-width: 100%;
	overflow-x: auto;
}
</style>
