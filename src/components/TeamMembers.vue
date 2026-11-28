<script setup lang="ts">
defineProps<{ captain: number; members: { id: number; name: string }[] }>();
</script>
<template>
	<ul class="team-members" aria-label="队伍成员">
		<li v-for="m in members" :key="m.id">
			<span v-if="m.id === captain" class="captain-mark" role="img" aria-label="队长" title="队长"
				>★</span
			>{{ m.name }}
		</li>
	</ul>
</template>
<style scoped>
.team-members {
	display: flex;
	gap: 0.5rem 1.15rem;
	align-items: baseline;
	flex-wrap: wrap;
	list-style: none;
	margin: 0;
	padding: 0;
}
.team-members li {
	overflow-wrap: anywhere;
}
.captain-mark {
	color: var(--ink);
	margin-right: 0.3em;
}
</style>
