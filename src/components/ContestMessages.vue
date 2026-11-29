<script setup lang="ts">
import AppSelect from "./AppSelect.vue";
import { computed, ref, watch } from "vue";
import StripedCard from "./StripedCard.vue";
import Form from "./ActionForm.vue";
import type { Pages } from "../types/page.ts";

const props = defineProps<{
	detail: Pages["contest"];
	letter: (position: number) => string;
}>();
function formatLocalTime(seconds: number) {
	const date = new Date(seconds * 1000);
	const pad = (value: number) => String(value).padStart(2, "0");
	const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join("-");
	const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(":");
	return day + "\n" + time;
}
const target = computed(() => "/contests/" + props.detail.event.id + "/messages");
const notification = ref("");
const questionDialog = ref<InstanceType<typeof StripedCard>>();
const canAsk = computed(
	() => props.detail.mine && !props.detail.mine.status && props.detail.phase === "live",
);
const messages = computed(() => {
	const { notices, questions } = props.detail;
	const answeredNotices = new Set(questions.map((question) => question.publicNotice));
	return [
		...notices
			.filter((notice) => !answeredNotices.has(notice.id))
			.map((notice) => ({ ...notice, kind: "notice" as const, updated: notice.created })),
		...questions.map((question) => ({
			...question,
			kind: "question" as const,
			updated: question.answered ?? question.created,
		})),
	].sort((a, b) => b.updated - a.updated);
});
watch(
	() => props.detail,
	(next, previous) => {
		if (next.event.id !== previous.event.id) return;
		if (next.notices[0] && next.notices[0].id !== previous.notices[0]?.id)
			notification.value = "新公告 · " + next.notices[0].title;
		else if (next.admin && next.questions[0] && next.questions[0].id !== previous.questions[0]?.id)
			notification.value = "收到新的参赛提问";
		else {
			const pending = new Set(previous.questions.filter((q) => !q.answer).map((q) => q.id));
			if (next.questions.some((q) => q.answer && pending.has(q.id)))
				notification.value = "比赛提问有新答复";
		}
	},
);
</script>

<template>
	<section class="sheet activity-section" aria-labelledby="contest-messages">
		<header class="question-heading">
			<h2 id="contest-messages" tabindex="-1">提问与公告</h2>
			<button v-if="canAsk" type="button" aria-haspopup="dialog" @click="questionDialog?.showModal()">
				提问
			</button>
		</header>
		<details v-if="detail.admin">
			<summary>发布公告</summary>
			<Form inline-feedback :target="target" action-name="announce">
				<label>公告标题<input required name="title" maxlength="100" /></label>
				<label>公告正文<textarea required name="body" maxlength="4000"></textarea></label>
				<button>发布到本场比赛</button>
			</Form>
		</details>
		<StripedCard
			as="dialog"
			v-if="canAsk"
			ref="questionDialog"
			class="question-dialog"
			aria-labelledby="question-title"
		>
			<h2 id="question-title">提问</h2>
			<Form inline-feedback :target="target" action-name="ask" @saved="questionDialog?.close()">
				<AppSelect
					label="相关赛题"
					name="position"
					:options="[
						{ value: '', label: '整场比赛' },
						...detail.problems.map((p) => ({
							value: String(p.position),
							label: letter(p.position) + ' · ' + p.title,
						})),
					]"
				/>
				<label>问题内容<textarea required rows="6" name="body" maxlength="4000"></textarea></label>
				<div class="question-actions">
					<button type="button" class="secondary" @click="questionDialog?.close()">取消</button
					><button>提交提问</button>
				</div>
			</Form>
		</StripedCard>
		<div class="table-scroll message-list">
			<table aria-labelledby="contest-messages">
				<thead>
					<tr>
						<th scope="col">赛题</th>
						<th scope="col">提问 / 公告标题</th>
						<th scope="col">裁判答复 / 公告正文</th>
						<th scope="col">时间</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="message in messages" :key="message.kind + message.id">
						<td>{{ message.position === null ? "/" : letter(message.position) }}</td>
						<td>
							<p>{{ message.kind === "notice" ? message.title : message.body }}</p>
							<small class="muted">{{
								message.kind === "notice" ? "全场公告" : message.team
							}}</small>
						</td>
						<td>
							<p v-if="message.kind === 'notice'">{{ message.body }}</p>
							<template v-else-if="message.answer">
								<p>{{ message.answer }}</p>
								<small class="muted">{{
									message.publicNotice ? "全场澄清" : "队内答复"
								}}</small>
							</template>
							<details v-else-if="detail.admin">
								<summary>答复</summary>
								<Form inline-feedback :target="target" action-name="reply">
									<input type="hidden" name="question" :value="message.id" />
									<label
										>答复内容<textarea required name="answer" maxlength="4000"></textarea>
									</label>
									<AppSelect
										label="可见范围"
										name="scope"
										:options="[
											{ value: 'team', label: '仅向提问方答复' },
											{ value: 'contest', label: '向全场发布答复正文' },
										]"
									/>
									<button>发送答复</button>
								</Form>
							</details>
							<span v-else class="muted">待答复</span>
						</td>
						<td class="message-time">
							<span>{{ formatLocalTime(message.created) }}</span>
							<small v-if="message.kind === 'question' && message.answered" class="muted">
								{{ "答复于 " + formatLocalTime(message.answered) }}
							</small>
						</td>
					</tr>
					<tr v-if="!messages.length">
						<td colspan="4" class="muted">暂无提问或公告</td>
					</tr>
				</tbody>
			</table>
		</div>
	</section>
	<Teleport to="body">
		<StripedCard v-if="notification" as="aside" class="contest-notification">
			<p role="status">{{ notification }}</p>
			<button type="button" @click="notification = ''">关闭</button>
		</StripedCard>
	</Teleport>
</template>

<style scoped>
.message-list {
	margin-top: 12px;
}
.message-list table {
	min-width: 42rem;
}
.message-list :is(th, td):first-child:not([colspan]) {
	padding-inline: 10px;
	white-space: nowrap;
}
.message-list th:first-child,
.message-list th:last-child {
	width: 1%;
}
.message-list th:nth-child(2) {
	width: 30%;
}
.message-time > * {
	white-space: pre;
}
.message-list td {
	vertical-align: top;
}
.message-list p {
	margin: 0;
	white-space: pre-wrap;
}
.message-list small {
	display: block;
	margin-top: 4px;
}
.question-dialog {
	--dialog-width: 640px;
}
.question-heading,
.question-actions {
	display: flex;
	align-items: center;
	gap: 12px;
}
.question-heading {
	justify-content: space-between;
}
.question-heading h2 {
	margin: 0;
}
.question-actions {
	justify-content: flex-end;
	margin-top: 16px;
}
.contest-notification {
	position: fixed;
	z-index: 10;
	top: 16px;
	right: 16px;
	width: min(360px, calc(100% - 32px));
	padding: 16px;
	overflow-wrap: anywhere;
}
.contest-notification p {
	margin-top: 0;
}
</style>
