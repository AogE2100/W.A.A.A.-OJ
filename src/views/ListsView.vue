<script setup lang="ts">
import { ref } from "vue";
import Form from "../components/ActionForm.vue";
import type { Pages } from "../types/page.ts";
const props = defineProps<{ catalog?: Pages["lists"]; detail?: Pages["list"]; logged: boolean }>();
const team = ref(props.catalog?.canPublic ? "" : (props.catalog?.teams[0]?.id ?? ""));
function scope(name: string | null, open: number) {
	return name === null ? "站点公共" : name + (open ? " · 公开" : " · 队内私密");
}
</script>
<template>
	<header class="page-heading"><h1>{{ detail?.list.title ?? "题单" }}</h1></header>
	<template v-if="catalog">
		<section class="sheet table-scroll activity-section">
			<table v-if="catalog.items.length">
				<thead>
					<tr>
						<th>题单名称</th>
						<th>范围</th>
						<th>{{ logged ? "我的进度" : "题数" }}</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="l in catalog.items" :key="l.id">
						<td><a :href="'/lists/' + l.id">{{ l.title }}</a></td>
						<td>{{ scope(l.team, l.teamPublic) }}</td>
						<td><template v-if="logged">{{ l.solved }} / </template>{{ l.total }}</td>
					</tr>
				</tbody>
			</table>
			<p v-else class="activity-empty">暂无可查看的题单</p>
		</section>
		<details v-if="catalog.canPublic || catalog.teams.length" class="sheet activity-section">
			<summary>创建题单</summary>
			<Form inline-feedback>
				<label>题单名称<input name="title" required maxlength="100" /></label>
				<label
					>题单归属<select name="team" v-model="team">
						<option v-if="catalog.canPublic" value="">站点公共</option>
						<option v-for="t in catalog.teams" :key="t.id" :value="t.id">
							{{ t.name }}
						</option>
					</select></label
				>
				<label v-if="team"
					>可见范围<select name="visibility">
						<option value="private">队内私密</option>
						<option value="public">对外公开</option>
					</select></label
				>
				<label
					>题号（按顺序填写，空格分隔）<textarea
						name="problems"
						rows="3"
						required
					></textarea></label
				><button>创建题单</button>
			</Form>
		</details>
	</template>
	<template v-if="detail">
		<p>
			<a href="/lists">题单</a> / {{ scope(detail.list.teamName, detail.list.team_public) }} ·
			{{ detail.problems.length }} 题<span v-if="logged">
				· 已通过 {{ detail.problems.filter((p) => p.solved).length }} 题</span
			>
		</p>
		<div class="sheet table-scroll">
			<table>
				<thead>
					<tr>
						<th>题号</th>
						<th>题目名称</th>
						<th v-if="logged">我的进度</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="p in detail.problems" :key="p.id">
						<td>P{{ p.id }}</td>
						<td><a :href="'/p/' + p.id">{{ p.title }}</a></td>
						<td v-if="logged">
							<span v-if="p.solved" class="status good">AC</span><span v-else>—</span>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
		<details v-if="detail.canEdit" class="sheet activity-section">
			<summary>编辑题单</summary>
			<Form inline-feedback :revision="detail.list.revision">
				<label
					>题单名称<input name="title" :value="detail.list.title" required maxlength="100"
				/></label>
				<label v-if="detail.canChangeVisibility"
					>可见范围<select
						name="visibility"
						:value="detail.list.team_public ? 'public' : 'private'"
					>
						<option value="private">队内私密</option>
						<option value="public">对外公开</option>
					</select></label
				>
				<label
					>题号（按顺序填写，空格分隔）<textarea
						name="problems"
						rows="3"
						:value="detail.problems.map((p) => p.id).join(' ')"
						:required="detail.problems.length > 0"
					></textarea>
				</label>
				<button>保存题单</button>
			</Form>
		</details>
	</template>
</template>
