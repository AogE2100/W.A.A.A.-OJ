<script setup lang="ts">
import { ref, watch } from "vue";

const props = defineProps<{ message: string }>();
const emit = defineEmits<{ dismiss: [] }>();
const visible = ref(true);
watch(
	() => props.message,
	(_message, _previous, onCleanup) => {
		visible.value = true;
		const timer = window.setTimeout(() => {
			visible.value = false;
		}, 3000);
		onCleanup(() => window.clearTimeout(timer));
	},
	{ immediate: true },
);
</script>

<template>
	<Teleport to="body">
		<Transition name="notice" @after-leave="emit('dismiss')">
			<p v-show="visible" class="floating-notice" role="alert">{{ message }}</p>
		</Transition>
	</Teleport>
</template>

<style scoped>
.notice-leave-active {
	transition: opacity 240ms ease-out;
}
.notice-leave-to {
	opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
	.notice-leave-active {
		transition: none;
	}
}
.floating-notice {
	position: fixed;
	z-index: 10;
	top: calc(env(safe-area-inset-top, 0px) + 16px);
	left: 50%;
	transform: translateX(-50%);
	width: max-content;
	min-width: min(12rem, calc(100% - 32px));
	max-width: calc(100% - 32px);
	margin: 0;
	--stripe-width: 18px;
	padding: 10px 16px 10px calc(16px + var(--stripe-width));
	background: var(--heading-stripes) left center / var(--stripe-width) 100% no-repeat var(--band);
	text-align: center;
	color: var(--on-band);
	font: 600 16px/1.5 var(--font-heading);
	overflow-wrap: anywhere;
	pointer-events: none;
}
</style>
