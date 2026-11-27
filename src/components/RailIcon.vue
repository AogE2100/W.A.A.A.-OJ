<script setup lang="ts">
import menuIcons from "../assets/menu-icons-clean.svg?no-inline";

const symbols = {
	home: "future",
	contest: "past",
	library: "contact",
	list: "directive",
	submit: "investigate",
	author: "present",
} as const;

defineProps<{ name: keyof typeof symbols | "help" | "options" }>();
</script>

<template>
	<svg class="rail-icon" aria-hidden="true" focusable="false">
		<svg v-if="name === 'help'" viewBox="0 0 24 24" fill="currentColor">
			<path fill-rule="evenodd" d="M4 2h11l5 5v15H4zm10 2v5h5zM7 12v2h10v-2zm0 4v2h7v-2z" />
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
