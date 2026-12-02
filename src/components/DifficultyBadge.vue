<script setup lang="ts">
defineProps<{ difficulty: string | null }>();
</script>

<template>
	<span class="difficulty" :data-level="difficulty" title="题目难度">{{ difficulty || "未分级" }}</span>
</template>

<style scoped>
.difficulty {
	display: inline-grid;
	white-space: nowrap;
	place-items: center;
	min-width: 3.8em;
	padding: 2px 5px;
	border-radius: 2px;
	font: 600 12px/1.4 var(--font-ui);
	color: light-dark(#565962, #c3c6cd);
	background: color-mix(in srgb, currentColor 13%, var(--paper));
}
.difficulty[data-level="入门"] {
	color: light-dark(#216549, #90ddb4);
}
.difficulty[data-level="简单"] {
	color: light-dark(#215e8f, #94cdf5);
}
.difficulty[data-level="中等"] {
	color: light-dark(#825306, #f4c56e);
}
.difficulty[data-level="困难"] {
	color: light-dark(#a03236, #ffa6a6);
}
.difficulty[data-level="挑战"] {
	color: light-dark(#71409a, #d5acf5);
}
</style>
