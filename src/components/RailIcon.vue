<script setup lang="ts">
import { computed } from "vue";
import { visibleSkin } from "../theme/local.ts";
import menuIcons from "../assets/menu-icons-clean.svg?no-inline";

const symbols = {
	home: "future",
	contest: "past",
	library: "contact",
	list: "directive",
	submit: "investigate",
	author: "present",
} as const;

const props = defineProps<{ name: keyof typeof symbols | "help" | "options" | "teams" }>();
const image = computed(() => {
	const src = visibleSkin.value?.icons[props.name];
	return src?.startsWith("data:image/png;base64,") ? src : undefined;
});
</script>

<template>
	<img v-if="image" :src="image" class="rail-icon" alt="" />
	<svg v-else class="rail-icon" aria-hidden="true" focusable="false">
		<svg v-if="name === 'help'" viewBox="0 0 24 24" fill="currentColor">
			<path fill-rule="evenodd" d="M4 2h11l5 5v15H4zm10 2v5h5zM7 12v2h10v-2zm0 4v2h7v-2z" />
		</svg>
		<svg v-else-if="name === 'teams'" viewBox="0 0 24 24" fill="currentColor">
			<circle cx="9" cy="7" r="4" />
			<circle cx="18" cy="8" r="3" />
			<path d="M1 21v-2a8 8 0 0 1 16 0v2zm18 0v-2a10 10 0 0 0-2.2-6.3A6 6 0 0 1 24 19v2z" />
		</svg>
		<svg v-else-if="name === 'options'" viewBox="0 0 24 24" fill="currentColor">
			<circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="4" />
			<rect
				v-for="i in 8"
				:key="i"
				x="10"
				y="2"
				width="4"
				height="4"
				rx=".6"
				:transform="`rotate(${i * 45} 12 12)`"
			/>
		</svg>
		<use v-else :href="menuIcons + '#' + symbols[name]" />
	</svg>
</template>
