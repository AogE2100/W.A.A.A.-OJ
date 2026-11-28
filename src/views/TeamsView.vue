<script setup lang="ts">
import { computed } from "vue";
import Form from "../components/ActionForm.vue";
import TeamMembers from "../components/TeamMembers.vue";
import type { Pages } from "../types/page.ts";
const props = defineProps<Pages["teams"]>();
const memberships = computed(() => props.teams.filter((team) => team.joined));
const invitations = computed(() => props.teams.filter((team) => !team.joined));
</script>
<template>
	<header class="page-heading"><h1>我的队伍</h1></header>
	<section v-if="memberships.length" class="sheet table-scroll activity-section">
		<table>
			<thead>
				<tr>
					<th>队名</th>
					<th>队员</th>
					<th>Rating</th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="t in memberships" :key="t.id">
					<td>
						<a :href="'/teams/' + t.id">{{ t.name }}</a>
					</td>
					<td><TeamMembers :captain="t.captain" :members="t.members" /></td>
					<td>{{ Math.round(t.rating) }}</td>
				</tr>
			</tbody>
		</table>
	</section>
	<p v-else class="sheet activity-section muted">暂无已加入的队伍</p>
	<section class="sheet activity-section" aria-labelledby="invitations-title">
		<h2 id="invitations-title">收到的邀请</h2>
		<ul v-if="invitations.length" class="team-invitations">
			<li v-for="team in invitations" :key="team.id">
				<div>
					<a :href="'/teams/' + team.id">{{ team.name }}</a>
					<TeamMembers :captain="team.captain" :members="team.members" />
				</div>
				<Form inline-feedback class="invitation-actions">
					<input type="hidden" name="team" :value="team.id" />
					<button name="action" value="accept">接受邀请</button>
					<button name="action" value="decline" class="secondary">拒绝邀请</button>
				</Form>
			</li>
		</ul>
		<p v-else class="muted">暂无待处理的邀请</p>
	</section>
	<details class="sheet activity-section">
		<summary>创建队伍</summary>
		<Form inline-feedback action-name="create">
			<label>队名<input name="name" required maxlength="100" /></label><button>创建队伍</button>
		</Form>
	</details>
</template>
<style scoped>
.team-invitations {
	margin: 0;
	padding: 0;
	list-style: none;
}
.team-invitations > li,
.invitation-actions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px;
}
.team-invitations > li {
	justify-content: space-between;
}
.team-invitations > li + li {
	margin-top: 12px;
	padding-top: 12px;
	border-top: 1px solid var(--line);
}
.team-invitations a {
	overflow-wrap: anywhere;
}
.team-invitations .team-members {
	margin-top: 4px;
	color: var(--muted);
}
</style>
