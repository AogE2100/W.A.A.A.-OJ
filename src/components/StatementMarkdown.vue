<script lang="ts">
import { katex } from "@mdit/plugin-katex";
import MarkdownIt from "markdown-it";

const markdown = new MarkdownIt({ html: false, breaks: true }).use(katex, { output: "mathml" });
</script>
<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{ source: string }>();
const html = computed(() => markdown.render(props.source));
</script>
<template>
	<div class="statement-markdown" v-html="html"></div>
</template>
