<script setup lang="ts">
import { inject, type ComputedRef } from "vue";
defineProps<{ target?: string; actionName?: string; revision?: number }>();
const token = inject<ComputedRef<string | undefined>>("csrf");
const current = location.pathname;
</script>

<template>
	<form method="post" :action="'/api' + (target ?? current)">
		<input type="hidden" name="token" :value="token" />
		<input v-if="actionName" type="hidden" name="action" :value="actionName" />
		<input v-if="revision !== undefined" type="hidden" name="rev" :value="revision" />
		<slot />
	</form>
</template>
