<script setup lang="ts">
import ProblemNumber from "../components/ProblemNumber.vue";
import { loginRequiredPath } from "../../shared/account.ts";
import HomeAnnouncements from "../components/HomeAnnouncements.vue";
import type { Pages } from "../types/page.ts";
import { verdictClass, verdictLabel } from "../verdict.ts";
defineProps<Pages["home"] & { logged: boolean; admin: boolean }>();
const date = new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric" });
const clock = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const states: Record<string, string> = { queued: "排队中", running: "评测中", done: "已完成" };
</script>

<template>
	<header class="home-cover">
		<svg class="home-flight" aria-hidden="true" focusable="false">
			<defs>
				<linearGradient
					id="flight-light"
					x1="0"
					y1="0"
					x2="0.8"
					y2="1"
					gradientUnits="objectBoundingBox"
					gradientTransform="translate(-.015 0) rotate(-2 .532 .665)"
				>
					<stop offset=".17" stop-color="#151615" />
					<stop offset=".545" stop-color="#39382e" />
					<stop offset=".785" stop-color="#a59977" />
					<stop offset="1" stop-color="#e9dfbe" />
				</linearGradient>
				<linearGradient id="flight-edge">
					<stop stop-color="white" stop-opacity="0" />
					<stop offset=".32" stop-color="white" />
				</linearGradient>
				<mask
					id="flight-background-mask"
					maskUnits="userSpaceOnUse"
					x="0"
					y="0"
					width="100%"
					height="100%"
				>
					<rect width="100%" height="100%" fill="url(#flight-edge)" />
				</mask>
				<linearGradient
					id="flight-amber"
					gradientUnits="userSpaceOnUse"
					x1="-16"
					x2="192"
					y1="211"
					y2="211"
				>
					<stop
						stop-color="color-mix(in srgb, var(--amber) 79%, var(--charcoal))"
						stop-opacity="0"
					/>
					<stop
						offset="63.46%"
						stop-color="color-mix(in srgb, var(--amber) 79%, var(--charcoal))"
					/>
					<stop offset="1" stop-color="var(--amber)" />
				</linearGradient>
				<linearGradient
					id="flight-brick"
					gradientUnits="userSpaceOnUse"
					x1="329"
					y1="175"
					x2="329"
					y2="251"
				>
					<stop stop-color="var(--brick)" />
					<stop offset="1" stop-color="color-mix(in srgb, var(--brick) 79%, var(--charcoal))" />
				</linearGradient>
				<linearGradient
					id="flight-mint"
					gradientUnits="userSpaceOnUse"
					x1="466"
					y1="211"
					x2="542"
					y2="211"
				>
					<stop stop-color="var(--mint)" />
					<stop offset="1" stop-color="color-mix(in srgb, var(--mint) 79%, var(--charcoal))" />
				</linearGradient>
				<pattern id="flight-print" width="4" height="4" patternUnits="userSpaceOnUse">
					<circle cx="1" cy="1" r=".7" fill="#171815" opacity=".36" />
				</pattern>
			</defs>
			<g mask="url(#flight-background-mask)">
				<svg viewBox="0 0 600 280" preserveAspectRatio="none">
					<path fill="url(#flight-light)" d="M0 0h600v280H0z" />
					<path fill="url(#flight-print)" d="M0 0h600v280H0z" />
				</svg>
				<svg x="53.5%" y="34.286%" overflow="visible">
					<g class="flight-tilt">
						<ellipse rx="44.167%" ry="24.643%" fill="none" stroke="#f5eeda" opacity=".52" />
						<!-- Anchor the satellite 30 degrees along the ring. -->
						<svg
							x="38.25%"
							y="12.3215%"
							viewBox="0 0 600 220"
							preserveAspectRatio="xMinYMin meet"
							overflow="visible"
						>
							<g transform="rotate(-12) scale(1.18)" fill="#eee5c9">
								<path d="M-21 -3h14v6h-14zm28 0h14v6H7zM-4 -5h8v10h-8z" />
								<path d="M-10 0h20" stroke="#eee5c9" />
							</g>
						</svg>
					</g>
				</svg>
				<svg
					x="51%"
					y="26.3%"
					viewBox="0 0 420 280"
					preserveAspectRatio="xMinYMin meet"
					overflow="visible"
				>
					<ellipse
						class="flight-tilt"
						rx="173"
						ry="147.76"
						fill="none"
						stroke="#f5eeda"
						stroke-width="1.2"
						opacity=".52"
						vector-effect="non-scaling-stroke"
					/>
				</svg>
			</g>
			<svg viewBox="0 0 600 280" preserveAspectRatio="none" overflow="visible">
				<g fill="none" stroke-width="16">
					<path
						stroke="url(#flight-amber)"
						d="M301 -10v76c0 98-60 145-170 145 M126 211h-5 M116 211H-16"
					/>
					<path stroke="url(#flight-brick)" d="M329 -10V234 M329 239v7 M329 251V280" />
					<path
						stroke="url(#flight-mint)"
						d="M357 -10v76c0 98 60 145 170 145 M532 211h5 M542 211h58"
					/>
				</g>
			</svg>
		</svg>
		<h1>
			<span class="sr-only">W.A.A.A. OJ</span>
			<svg viewBox="0 0 699 100" fill="currentColor" aria-hidden="true" focusable="false">
				<defs>
					<rect id="wordmark-dot" y="81" width="19" height="19" />
					<g id="wordmark-a-dot">
						<path d="M0 100 67 0H93V100H68V43L31 100Z" />
						<use href="#wordmark-dot" x="98" />
					</g>
				</defs>
				<path d="M0 0H26L39 62 56 0H78L95 62 108 0H134L109 100H84L67 45 50 100H25Z" />
				<use href="#wordmark-dot" x="122" />
				<use href="#wordmark-a-dot" x="147" />
				<use href="#wordmark-a-dot" x="270" />
				<use href="#wordmark-a-dot" x="393" />
				<path
					fill-rule="evenodd"
					d="M534 50a50 50 0 1 0 100 0 50 50 0 1 0-100 0ZM558 50a26 28 0 1 0 52 0 26 28 0 1 0-52 0Z"
				/>
				<path d="M674 0H699V67Q699 100 666 100Q636 100 635 70H658Q659 79 666 79Q674 79 674 68Z" />
			</svg>
		</h1>
		<form class="home-search" action="/problems" role="search">
			<label class="sr-only" for="home-query">搜索题库</label>
			<input id="home-query" type="search" name="q" placeholder="题号、题名或标签" />
			<button>搜索题库</button>
		</form>
	</header>
	<div class="home-columns">
		<div>
			<HomeAnnouncements v-if="announcements" :board="announcements" :admin="admin" />
			<section aria-labelledby="home-contests">
				<header class="section-head">
					<h2 id="home-contests">比赛日程</h2>
					<a href="/contests">全部比赛 ↗</a>
				</header>
				<ul v-if="contests.length" class="rows">
					<li v-for="c in contests" :key="c.id" class="event-row">
						<time :datetime="new Date(c.start * 1000).toISOString()">
							<strong>{{ date.format(c.start * 1000) }}</strong>
							<span>{{ clock.format(c.start * 1000) }}</span>
						</time>
						<a :href="'/contests/' + c.id">{{ c.name }}</a>
						<span class="phase" :class="{ live: c.start <= now }">{{
							c.start <= now ? "进行中" : "报名中"
						}}</span>
					</li>
				</ul>
				<p v-else class="empty-note">暂无进行中或即将开始的比赛。</p>
			</section>
		</div>
		<div>
			<section aria-labelledby="home-problems">
				<header class="section-head">
					<h2 id="home-problems">近期上架</h2>
					<a href="/problems">全部题目 ↗</a>
				</header>
				<ul v-if="problems.length" class="rows">
					<li v-for="p in problems" :key="p.id" class="problem-row">
						<ProblemNumber class="number" :number="p.id" :difficulty="p.difficulty" />
						<a :href="'/p/' + p.id">{{ p.title || "P" + p.id }}</a>
					</li>
				</ul>
				<p v-else class="empty-note">暂无可练习的已发布题目。</p>
			</section>
			<section aria-labelledby="home-history">
				<header class="section-head">
					<h2 id="home-history">我的提交</h2>
					<a v-if="logged" href="/history">全部记录 ↗</a>
				</header>
				<ul v-if="jobs.length" class="rows">
					<li v-for="j in jobs" :key="j.id" class="job-row">
						<a :href="'/submit/' + j.submissionNumber"
							><small>#{{ j.submissionNumber }} · P{{ j.problem }}</small
							>{{ j.title || "P" + j.problem }}</a
						>
						<span class="status" :class="verdictClass(j.verdict, j.score)">{{
							verdictLabel(j.verdict, j.failedCase) || states[j.state] || j.state
						}}</span>
					</li>
				</ul>
				<p v-else-if="logged" class="empty-note">暂无正式提交记录。</p>
				<p v-else class="empty-note">
					<a :href="loginRequiredPath">登录</a>后查看最近提交和评测结果。
				</p>
			</section>
		</div>
	</div>
</template>

<style scoped>
.flight-tilt {
	transform-origin: 0 0;
	transform: rotate(-11deg);
}
.home-search {
	display: flex;
	width: min(100%, 26rem);
}
@media (min-width: 651px) {
	.home-search {
		width: min(50%, 26rem);
	}
}
.home-search input[type="search"] {
	margin: 0;
	padding-block: 11px 7px;
	border: 0;
	border-radius: 0;
}
.home-search button {
	flex: none;
	padding-block: 8px 6px;
	font-size: 16px;
	border-radius: 0;
	background: var(--signal);
	color: var(--on-accent);
}
.home-columns {
	display: grid;
	grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr);
	align-items: start;
	gap: 28px clamp(24px, 4vw, 56px);
	margin-top: 30px;
}
.home-columns > div {
	display: grid;
	row-gap: 28px;
}
.home-columns :deep(.section-head h2) {
	margin: 0;
	font-size: 23px;
}
.home-columns :deep(.section-head) {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 12px;
	padding-bottom: 8px;
	border-bottom: 2px solid var(--ink);
}
.home-columns :deep(.section-head button) {
	min-height: auto;
	padding: 0;
	border: 0;
	background: transparent;
	filter: none;
}
.home-columns :deep(.section-head a),
.home-columns :deep(.section-head button) {
	color: var(--muted);
	font: inherit;
	font-size: 14px;
	text-decoration: underline;
	text-underline-offset: 4px;
}
.rows {
	padding: 0;
	margin: 0;
	list-style: none;
}
.rows li {
	display: grid;
	align-items: center;
	gap: 14px;
	padding: 12px 0;
	border-bottom: 1px solid var(--line);
}
.rows a {
	text-decoration: none;
	font-weight: 600;
	overflow-wrap: anywhere;
}
.rows a:hover {
	text-decoration: underline;
}
.problem-row {
	grid-template-columns: max-content minmax(0, 1fr);
}
.event-row {
	grid-template-columns: 5rem minmax(0, 1fr) auto;
}
.event-row time {
	display: grid;
	line-height: 1.35;
}
.event-row time span,
.number,
.rows small {
	color: var(--muted);
}
.event-row time span,
.phase,
.rows small {
	font-size: 13px;
}
.phase.live {
	padding: 2px 8px;
	background: var(--control-accent);
	color: var(--on-accent);
}
.job-row {
	grid-template-columns: minmax(0, 1fr) auto;
}
.job-row small {
	display: block;
	font-weight: 400;
}
.home-columns :deep(.empty-note) {
	color: var(--muted);
	padding: 16px 0;
}
@media (max-width: 760px) {
	.home-columns {
		grid-template-columns: 1fr;
	}
}
</style>
