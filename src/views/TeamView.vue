<script setup lang="ts">
import { nextTick, ref } from "vue";
import RatingChart from "../components/RatingChart.vue";
import Form from "../components/ActionForm.vue";
import TeamMembers from "../components/TeamMembers.vue";
import type { Pages } from "../types/page.ts";
defineProps<Pages["team"]>();
const dialog = ref<HTMLDialogElement>();
const actions = {
	invite: { title: "邀请队友", submit: "发送邀请" },
	rename: { title: "更改队名", submit: "保存队名" },
	disband: { title: "解散队伍", submit: "确认解散" },
};
const action = ref<keyof typeof actions>();
async function openCard(value: keyof typeof actions) {
	action.value = value;
	await nextTick();
	dialog.value?.showModal();
}
</script>
<template>
	<a class="team-back" href="/teams">← 我的队伍</a>
	<header class="page-heading"><h1>{{ team.name }}</h1></header>
	<div class="team-layout">
		<section class="sheet roster">
			<h2>队伍成员</h2>
			<TeamMembers :captain="team.captain" :members="team.members" />
			<div class="team-actions">
				<template v-if="team.captain === uid">
					<button
						type="button"
						aria-haspopup="dialog"
						:disabled="team.members.length >= 3"
						@click="openCard('invite')"
					>
						邀请
					</button>
					<button
						type="button"
						class="secondary"
						aria-haspopup="dialog"
						@click="openCard('rename')"
					>
						更改队名
					</button>
					<button
						type="button"
						class="secondary"
						aria-haspopup="dialog"
						@click="openCard('disband')"
					>
						解散
					</button>
				</template>
				<Form v-if="!team.joined" inline-feedback action-name="accept"
					><button>接受邀请</button></Form
				>
				<Form
					v-if="team.captain !== uid"
					inline-feedback
					:action-name="team.joined ? 'leave' : 'decline'"
					><button class="secondary">{{ team.joined ? "退出队伍" : "拒绝邀请" }}</button></Form
				>
			</div>
		</section>
		<RatingChart
			show-baseline
			class="sheet"
			:rating="team.rating"
			:history="history"
			description="队伍历次计分赛的 Rating 走势"
		/>
	</div>
	<dialog
		v-if="team.captain === uid && action"
		@close="action = undefined"
		ref="dialog"
		aria-labelledby="team-card-title"
		class="team-dialog"
	>
		<h2 id="team-card-title">{{ actions[action].title }}</h2>
		<Form inline-feedback :action-name="action">
			<label v-if="action === 'invite'"
				>队友账号<input name="name" required maxlength="48" autocomplete="off" autofocus
			/></label>
			<label v-else-if="action === 'rename'"
				>新队名<input name="name" :value="team.name" required maxlength="100" autofocus
			/></label>
			<p v-else>确定解散「{{ team.name }}」？成员和待处理邀请将移除，已报名的比赛和历史成绩保留。</p>
			<div class="dialog-actions">
				<button type="button" class="secondary" @click="dialog?.close()">取消</button>
				<button>{{ actions[action].submit }}</button>
			</div>
		</Form>
	</dialog>
</template>
<style scoped>
.team-back {
	display: inline-block;
	margin-bottom: 12px;
}
.team-layout {
	display: grid;
	grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr);
	gap: 16px;
	margin-top: 18px;
}
.roster {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 16px;
}
.roster h2,
.team-dialog h2 {
	margin: 0;
}
.team-actions,
.dialog-actions {
	display: flex;
	gap: 10px;
	flex-wrap: wrap;
}
.team-actions {
	margin-top: auto;
	padding-top: 16px;
}
.team-dialog {
	width: min(26rem, calc(100% - 32px));
	padding: 24px;
	border: 1px solid var(--line);
	border-top: 3px solid var(--ink);
	color: var(--ink);
	background: var(--paper);
}
.team-dialog::backdrop {
	background: color-mix(in srgb, var(--charcoal) 58%, transparent);
}
.dialog-actions {
	justify-content: flex-end;
	margin-top: 20px;
}
@media (max-width: 750px) {
	.team-layout {
		grid-template-columns: minmax(0, 1fr);
	}
}
</style>
