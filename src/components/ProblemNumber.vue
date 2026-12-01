<script setup lang="ts">
import DifficultyBadge from "./DifficultyBadge.vue";
defineProps<{ number: number; difficulty: string | null }>();
</script>

<template>
	<span class="problem-number">
		<DifficultyBadge :difficulty="difficulty" />
		<span>P{{ number }}</span>
	</span>
</template>

<style scoped>
.problem-number {
	display: inline-flex;
	align-items: center;
	gap: 0.5em;
	white-space: nowrap;
}
</style>
