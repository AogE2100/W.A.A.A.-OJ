<script lang="ts">
import MarkdownIt from "markdown-it";

const markdown = new MarkdownIt({ html: false, breaks: true });
</script>
<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{ source: string }>();
const html = computed(() => markdown.render(props.source));
</script>
<template>
	<div class="statement-markdown" v-html="html"></div>
</template>
