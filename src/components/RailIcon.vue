<script setup lang="ts">
import menuIcons from "../assets/menu-icons-clean.svg?no-inline";

const symbols = {
	home: "future",
	contest: "past",
	library: "contact",
	list: "directive",
	submit: "investigate",
} as const;

defineProps<{ name: keyof typeof symbols }>();
</script>

<template>
	<svg class="rail-icon" aria-hidden="true" focusable="false">
		<use :href="menuIcons + '#' + symbols[name]" />
	</svg>
</template>
