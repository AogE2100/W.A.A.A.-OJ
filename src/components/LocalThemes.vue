<script setup lang="ts">
import { ref } from "vue";
import { importSkin, library, preview, saveSelection } from "../theme/local.ts";
const error = ref("");
const busy = ref(false);
async function chooseFile(event: Event) {
	const input = event.currentTarget as HTMLInputElement;
	const file = input.files?.[0];
	if (!file) return;
	error.value = "";
	busy.value = true;
	try {
		preview.value = await importSkin(file);
	} catch (e) {
		error.value = "无法导入主题：" + (e instanceof Error ? e.message : "文件无效");
	} finally {
		input.value = "";
		busy.value = false;
	}
}
function select(name: string, apply = false, remove = false) {
	error.value = "";
	try {
		saveSelection(name, apply ? (preview.value ?? undefined) : undefined, remove);
	} catch {
		error.value = "浏览器无法保存主题，请检查本地存储空间或权限。";
	}
}
</script>
<template>
	<div class="local-themes">
		<label
			>本地主题<select
				:value="library.active"
				:disabled="busy || !!preview"
				@change="select(($event.target as HTMLSelectElement).value)"
			>
				<option value="">孤星（默认）</option>
				<option v-for="skin in library.skins" :key="skin.name" :value="skin.name">
					{{ skin.name }}
				</option>
			</select></label
		>
		<label>导入主题包<input type="file" accept=".zip" :disabled="busy" @change="chooseFile" /></label>
		<small>仅保存在此浏览器。<a href="/themes/example.zip" download>下载主题示例</a></small>
		<div v-if="preview">
			<p role="status">
				正在预览「{{ preview.name }}」<template
					v-if="library.skins.some((s) => s.name === preview?.name)"
					>，应用后将替换同名主题</template
				>。
			</p>
			<button type="button" :disabled="busy" @click="select(preview.name, true)">应用主题</button>
			<button type="button" class="quiet" @click="preview = null">取消预览</button>
		</div>
		<button
			v-else-if="library.active"
			type="button"
			class="quiet"
			@click="select(library.active, false, true)"
		>
			移除当前主题
		</button>
		<p v-if="error" role="alert">{{ error }}</p>
	</div>
</template>
<style scoped>
.local-themes > .quiet {
	display: block;
	margin-block: 8px;
}
</style>
