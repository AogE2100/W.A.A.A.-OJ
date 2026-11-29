<script setup lang="ts">
import { loginRequiredPath } from "../../shared/account.ts";
import FloatingNotice from "./FloatingNotice.vue";
import { navigate } from "../router.ts";
import { inject, ref, type ComputedRef } from "vue";
const emit = defineEmits<{ saved: [] }>();
const props = defineProps<{
	target?: string;
	actionName?: string;
	revision?: number;
	inlineFeedback?: boolean;
	initialFeedback?: string;
	floatingFeedback?: boolean;
}>();
const pending = ref(false),
	feedback = ref(props.initialFeedback ?? "");
async function submit(event: SubmitEvent) {
	if (!props.inlineFeedback) return;
	event.preventDefault();
	if (pending.value) return;
	const form = event.currentTarget as HTMLFormElement;
	pending.value = true;
	feedback.value = "";
	try {
		const result = await fetch("/api" + (props.target ?? current), {
			method: "POST",
			body: new FormData(form, event.submitter),
		});
		if (result.status === 401) return await navigate(loginRequiredPath);
		if (!result.ok) throw new Error(await result.text());
		emit("saved");
		await navigate(result.url, true);
	} catch (error) {
		feedback.value = error instanceof Error ? error.message : "提交失败，请重试";
		pending.value = false;
	}
}
const token = inject<ComputedRef<string | undefined>>("csrf");
const current = location.pathname;
</script>

<template>
	<form
		@submit="submit"
		:aria-busy="pending || undefined"
		method="post"
		:action="'/api' + (target ?? current)"
	>
		<input type="hidden" name="token" :value="token" />
		<input v-if="actionName" type="hidden" name="action" :value="actionName" />
		<input v-if="revision !== undefined" type="hidden" name="rev" :value="revision" />
		<slot />
		<FloatingNotice v-if="feedback && floatingFeedback" :message="feedback" @dismiss="feedback = ''" />
		<p v-else-if="feedback" role="alert" class="form-feedback">{{ feedback }}</p>
	</form>
</template>
