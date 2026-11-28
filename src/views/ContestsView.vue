<script setup lang="ts">
import { computed, ref } from "vue";
import Form from "../components/ActionForm.vue";
import type { Pages } from "../types/page.ts";
import { verdictClass, verdictLabel } from "../verdict.ts";
const props = defineProps<{ catalog?: Pages["contests"]; detail?: Pages["contest"]; logged: boolean }>();
const team = ref("");
const selectedTeam = computed(() => props.detail?.teams.find((t) => String(t.id) === team.value));
function phase(start: number, end: number, now: number) {
	return now < start ? "报名中" : now < end ? "进行中" : "已结束";
}
const start = ref(""),
	end = ref("");
const unix = (value: string) => Math.floor(new Date(value).getTime() / 1000);
const local = (seconds: number) =>
	new Date(seconds * 1000).toLocaleString("zh-CN", { dateStyle: "medium", timeStyle: "short" });
function elapsedTime(seconds: number | null) {
	if (seconds == null) return "—";
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	return [hours, minutes, seconds % 60].map((part) => String(part).padStart(2, "0")).join(":");
}
function letter(position: number): string {
	const digit = String.fromCharCode(65 + (position % 26));
	return position < 26 ? digit : letter(Math.floor(position / 26) - 1) + digit;
}
const signedRating = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0, signDisplay: "exceptZero" });
const phaseName = { before: "报名中", live: "进行中", after: "已结束" };
function cellText(cell: Pages["contest"]["standings"][number]["cells"][number] | undefined) {
	if (!cell) return "—";
	if (cell.minute !== null) return (cell.wrong ? "+" + cell.wrong : "+") + " · " + cell.minute;
	if (cell.pending) return "?" + (cell.wrong + cell.pending);
	return cell.wrong ? "−" + cell.wrong : "—";
}
</script>
<template>
	<header class="page-heading"><h1>{{ detail?.event.name ?? "比赛" }}</h1></header>
	<template v-if="catalog">
		<section class="sheet table-scroll activity-section">
			<table v-if="catalog.items.length" class="contest-index">
				<thead>
					<tr>
						<th>比赛名称</th>
						<th>状态</th>
						<th>开始时间</th>
						<th>结束时间</th>
						<th>报名数</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="c in catalog.items" :key="c.id">
						<td>
							<a :href="'/contests/' + c.id">{{ c.name }}</a> <small class="muted"
								>{{ c.externalOpen ? "对外开放" : "内部" }} ·
								{{ c.rated ? "计分" : "练习" }}</small
							>
						</td>
						<td>
							{{ phase(c.start, c.end, catalog.now) }}
						</td>
						<td>
							<span class="schedule-label" aria-hidden="true">开始</span
							><time :datetime="new Date(c.start * 1000).toISOString()">{{
								local(c.start)
							}}</time>
						</td>
						<td>
							<span class="schedule-label" aria-hidden="true">结束</span
							><time :datetime="new Date(c.end * 1000).toISOString()">{{ local(c.end) }}</time>
						</td>
						<td><span class="schedule-label" aria-hidden="true">报名数</span>{{ c.entries }}</td>
					</tr>
				</tbody>
			</table>
			<p v-else class="activity-empty">暂无比赛</p>
		</section>
		<details v-if="catalog.admin" class="sheet activity-section">
			<summary>创建比赛</summary>
			<Form inline-feedback>
				<label>比赛名称<input required name="name" maxlength="100" /></label>
				<label
					>比赛范围（发布后锁定）<select name="externalOpen" required>
						<option value="" disabled selected>请选择范围</option>
						<option value="0">仅内部成员</option>
						<option value="1">对外开放</option>
					</select></label
				>
				<label
					>报名方式<select name="moderated" required>
						<option value="" disabled selected>请选择报名方式</option>
						<option value="0">直接报名</option>
						<option value="1">管理员批准后参赛</option>
					</select></label
				>
				<label><input type="checkbox" name="rated" value="1" /> 计入 Rating（发布后锁定）</label>
				<div class="activity-times">
					<label>开始时间<input type="datetime-local" v-model="start" required /></label>
					<label>结束时间<input type="datetime-local" v-model="end" required /></label>
				</div>
				<input type="hidden" name="starts" :value="unix(start)" /><input
					type="hidden"
					name="ends"
					:value="unix(end)"
				/>
				<label
					>赛末封榜时长（分钟，0 表示全程公开）<input
						name="freeze"
						type="number"
						min="0"
						step="1"
						value="0"
						required
				/></label>
				<label
					>赛题编号（按顺序填写，可选公开题或已验题的新题）<textarea
						name="problems"
						rows="3"
						required
					></textarea></label
				><button>创建比赛</button>
			</Form>
		</details>
	</template>
	<template v-if="detail">
		<p>
			<a href="/contests">比赛</a> / {{ phaseName[detail.phase] }} · {{ local(detail.event.start) }} 至
			{{ local(detail.event.end) }}
		</p>
		<p>
			{{ detail.event.externalOpen ? "对外开放比赛" : "内部比赛" }} ·
			{{ detail.event.rated ? "计分赛" : "练习赛" }}
		</p>
		<p>
			{{ detail.event.moderated ? "报名需管理员批准" : "直接报名" }}
			<a v-if="detail.admin" :href="'/contests/' + detail.event.id + '/registrations'">报名管理</a>
		</p>
		<section v-if="detail.mine" class="sheet activity-section">
			<h2>我的报名</h2>
			<p>
				{{
					detail.mine.status === "pending"
						? "待批准"
						: detail.mine.status === "cancelled"
							? "已取消"
							: "已报名"
				}}
				· {{ detail.mine.name }} · {{ detail.members.map((m) => m.name).join("、") }}
			</p>
		</section>
		<section v-else-if="detail.phase === 'before'" class="sheet activity-section">
			<h2>报名</h2>
			<template v-if="logged"
				><Form inline-feedback :target="'/contests/' + detail.event.id + '/register'">
					<label
						>参赛身份<select name="team" v-model="team">
							<option value="">个人报名</option>
							<option v-for="t in detail.teams" :key="t.id" :value="String(t.id)">
								{{ t.name }} · 团队报名
							</option>
						</select></label
					>
					<template v-if="selectedTeam"
						><input
							type="hidden"
							name="roster"
							:value="selectedTeam.members.map((m) => m.id).join(',')"
						/>
						<p class="registration-roster">
							报名后锁定名单 · {{ selectedTeam.members.map((m) => m.name).join("、") }}
						</p></template
					>
					<div class="registration-actions">
						<button>确认报名</button>
					</div>
				</Form></template
			><a v-else href="/account/login">登录后报名</a>
		</section>
		<section v-if="detail.problems.length" class="sheet activity-section">
			<h2>赛题</h2>
			<ol type="A">
				<li v-for="p in detail.problems" :key="p.id" :value="p.position + 1">
					<a :href="'/p/' + p.id + '?contest=' + detail.event.id">{{ p.title }}</a>
				</li>
			</ol>
		</section>
		<section class="sheet table-scroll activity-section scoreboard">
			<h2>ICPC 榜单</h2>
			<p v-if="detail.awaitingResults" role="status">仍有提交等待判定，排名将自动更新。</p>
			<p v-else-if="detail.ratingPending" role="status">Rating 等待结算。</p>
			<p v-if="detail.frozen">已封榜，公开排名显示封榜前的提交。</p>
			<div
				v-if="detail.standings.length"
				class="table-scroll"
				tabindex="0"
				role="region"
				aria-label="ICPC 榜单"
			>
				<table>
					<thead>
						<tr>
							<th>排名</th>
							<th>参赛者</th>
							<th v-if="detail.event.rated">
								{{ detail.phase === "before" ? "当前 Rating" : "赛前 Rating" }}
							</th>
							<th v-if="detail.event.rated && detail.phase === 'after'">Rating 变化</th>
							<th>通过</th>
							<th>罚时</th>
							<th
								v-for="n in detail.problemCount"
								:key="n"
								:title="detail.problems.find((p) => p.position === n - 1)?.title"
							>
								{{ letter(n - 1) }}
							</th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="row in detail.standings" :key="row.entry">
							<td>{{ row.place }}</td>
							<th scope="row">{{ row.name }}</th>
							<td v-if="detail.event.rated">
								{{ row.rating == null ? "—" : Math.round(row.rating) }}
							</td>
							<td v-if="detail.event.rated && detail.phase === 'after'">
								{{
									row.delta == null || detail.ratingPending
										? "—"
										: signedRating.format(row.delta)
								}}
							</td>
							<td>{{ row.solved }}</td>
							<td>{{ row.penalty }}</td>
							<td v-for="n in detail.problemCount" :key="n">
								{{ cellText(row.cells[n - 1]) }}
							</td>
						</tr>
					</tbody>
				</table>
			</div>
			<p v-else class="activity-empty">暂无报名记录</p>
		</section>
		<section v-if="detail.mine && detail.phase !== 'before'" class="sheet table-scroll activity-section">
			<h2>本场提交</h2>
			<table v-if="detail.jobs.length">
				<thead>
					<tr>
						<th>提交编号</th>
						<th>距开赛</th>
						<th>题号</th>
						<th>提交人</th>
						<th>判定</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="j in detail.jobs" :key="j.id">
						<td><a :href="'/jobs/' + j.id">#{{ j.id }}</a></td>
						<td>{{ elapsedTime(j.elapsedSeconds) }}</td>
						<td>P{{ j.problem }}</td>
						<td>{{ j.name }}</td>
						<td>
							<span class="status" :class="verdictClass(j.verdict, j.score)">{{
								verdictLabel(j.verdict, j.failedCase) ??
								(j.state === "queued" ? "排队中" : "评测中")
							}}</span>
						</td>
					</tr>
				</tbody>
			</table>
			<p v-else class="activity-empty">暂无提交</p>
		</section>
	</template>
</template>
