<script setup lang="ts">
import { onBeforeUnmount, ref } from "vue";

const props = defineProps<{ label: string; copy: () => Promise<boolean> }>();
const copied = ref(false);
let reset: ReturnType<typeof setTimeout>;
async function activate() {
	const success = await props.copy();
	clearTimeout(reset);
	copied.value = success;
	if (success) reset = setTimeout(() => (copied.value = false), 1800);
}
onBeforeUnmount(() => clearTimeout(reset));
</script>

<template>
	<button type="button" class="copy-action" @click="activate">
		<Transition name="copy-fade" mode="out-in">
			<span :key="copied ? 'done' : 'ready'" class="copy-face" :class="{ copied }">
				<span class="copy-icon" aria-hidden="true"></span>
				<span class="copy-caption">{{ copied ? "已复制" : label }}</span>
			</span>
		</Transition>
	</button>
</template>

<style scoped>
.copy-action {
	min-height: 26px;
	padding: 0;
	border: 0;
	border-radius: 0;
	background: transparent;
	color: var(--ink);
	font: 600 13px/1.25 var(--font-ui);
}
.copy-face {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	min-height: 26px;
	padding: 2px 7px;
	white-space: nowrap;
}
.copy-fade-enter-active,
.copy-fade-leave-active {
	transition: opacity 120ms ease;
}
.copy-fade-enter-from,
.copy-fade-leave-to {
	opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
	.copy-fade-enter-active,
	.copy-fade-leave-active {
		transition: none;
	}
}
.copy-caption {
	position: relative;
	inset-block-start: 0.1em;
}
.copy-face:not(.copied) .copy-caption::after {
	content: "";
	position: absolute;
	inset-inline: 0;
	inset-block-start: 100%;
	block-size: 1px;
	background: color-mix(in srgb, var(--ink) 47%, transparent);
}
.copy-icon {
	position: relative;
	width: 14px;
	height: 14px;
	flex: none;
}
.copy-icon::before,
.copy-icon::after {
	content: "";
	position: absolute;
}
.copy-icon::before {
	inset: 1px 4px 4px 1px;
	border-top: 1.5px solid;
	border-left: 1.5px solid;
}
.copy-icon::after {
	inset: 4px 1px 1px 4px;
	border: 1.5px solid;
}
@media (hover: hover) {
	.copy-action:hover {
		filter: none;
	}
	.copy-action:hover .copy-face:not(.copied) {
		background: color-mix(in srgb, var(--ink) 9%, transparent);
	}
	.copy-action:hover .copy-caption::after {
		background: var(--signal);
	}
}
.copy-action:active .copy-face:not(.copied) {
	background: color-mix(in srgb, var(--ink) 15%, transparent);
}
.copy-action:focus-visible {
	outline: 2px solid var(--ink);
	outline-offset: 1px;
}
.copy-face.copied {
	background: color-mix(in srgb, var(--mint) 28%, transparent);
}
.copied .copy-icon::before {
	display: none;
}
.copied .copy-icon::after {
	inset: auto;
	left: 2px;
	top: 3px;
	width: 9px;
	height: 5px;
	border-width: 0 0 2px 2px;
	transform: rotate(-45deg);
}
</style>
