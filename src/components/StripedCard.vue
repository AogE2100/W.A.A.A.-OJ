<script setup lang="ts">
import { ref } from "vue";

defineProps<{ as?: "div" | "dialog" | "aside" }>();
const card = ref<HTMLElement>();
defineExpose({
	showModal() {
		if (card.value instanceof HTMLDialogElement) card.value.showModal();
	},
	close() {
		if (card.value instanceof HTMLDialogElement) card.value.close();
	},
});
</script>

<template>
	<component :is="as ?? 'div'" ref="card" class="sheet striped-card">
		<slot />
	</component>
</template>

<style scoped>
.striped-card {
	color: var(--ink);
	border-color: transparent;
	border-top-width: 9px;
	background:
		linear-gradient(to bottom, var(--mint) 0 3px, var(--amber) 3px 6px, var(--brick) 6px 9px) top / 100%
			9px no-repeat border-box,
		linear-gradient(var(--paper), var(--paper)) padding-box,
		var(--line) border-box;
}
div.striped-card {
	width: min(100%, 420px);
	padding: 32px;
}
dialog.striped-card {
	width: min(var(--dialog-width, 420px), calc(100% - 32px));
	padding: 24px;
}
dialog::backdrop {
	background: color-mix(in srgb, var(--charcoal) 58%, transparent);
}
:slotted(h1) {
	font-size: 32px;
}
:slotted(h2) {
	margin: 0;
}
@media (max-width: 600px) {
	div.striped-card {
		padding: 23px;
	}
}
</style>
