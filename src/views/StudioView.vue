<script setup lang="ts">
import { verdictClass, verdictLabel } from "../verdict.ts";
import { computed, onMounted, onUnmounted, ref, watch, watchEffect } from "vue";
import type { Pages } from "../types/page.ts";
import {
	builtinCheckers,
	difficulties,
	pointNumberPattern,
	problemLanguages,
	acceptedSourceExtensions,
	sourceLanguage,
} from "../../shared/problem.ts";
import CaseTable from "../components/CaseTable.vue";
import ProgramTable from "../components/ProgramTable.vue";
import SourceFiles from "../components/SourceFiles.vue";
import PointUpload from "../components/PointUpload.vue";
import icpc from "../../judge/presets/icpc.yaml?raw";
import oi from "../../judge/presets/oi.yaml?raw";
import ioi from "../../judge/presets/ioi.yaml?raw";
import Form from "../components/ActionForm.vue";
import SampleEditor from "../components/SampleEditor.vue";
import { publicSamples } from "../../shared/sample.ts";
const props = defineProps<Pages["studio"]>();
const answerDraft = computed(() => props.d.submissionType === "answers" || !!props.d.answerProgram);
const answerOnly = ref(answerDraft.value);
const presets = { icpc, oi, ioi };
const policy = ref("");
const policyInput = ref<HTMLTextAreaElement | null>(null);
watch(
	() => props.d.policy,
	(value) => {
		policy.value = value?.trim() ? value : icpc;
	},
	{ immediate: true },
);
watchEffect(() => {
	policyInput.value?.setCustomValidity(policy.value.trim() ? "" : "请填写评测与评分 YAML，或载入一个模板");
});
const editLanguage = ref(props.d.default);
const samples = computed(() => publicSamples(props.d));
const statements = ref({ zh: { ...props.d.zh }, en: { ...props.d.en } });
const bundle = ref(false);
const programRole = ref("main");
const referenceSolution = computed(
	() => !["interactor", "generator", "validator"].includes(programRole.value),
);
const sourceFile = ref<File>();
const pastedFilename = ref("main.cpp");
function checkSourceFile(event: Event) {
	const input = event.target as HTMLInputElement;
	sourceFile.value = input.files?.[0];
	const valid = !sourceFile.value || sourceLanguage(sourceFile.value.name);
	input.setCustomValidity(valid ? "" : "请选择以下后缀的源文件：" + acceptedSourceExtensions);
	if (!valid) input.reportValidity();
}
const dataModes = { point: "上传单点", zip: "导入 ZIP", generate: "生成测试点" };
const dataMode = ref<keyof typeof dataModes>("point");
const languages = { zh: "中文", en: "English" };
const fields = {
	title: "标题",
	body: "题目描述",
	input: "输入格式",
	output: "输出格式",
	explanation: "样例解释",
	attachments: "公开附件说明",
};
const roles = {
	main: "主标程",
	validator: "输入校验器",
	generator: "生成器",
	AC: "其他正确解",
	WA: "预期错误解",
	interactor: "交互器（testlib）",
	TLE: "预期超时解",
	RE: "预期运行错误解",
	PE: "预期格式错误解",
	POINTS: "预期部分分解",
};
const generators = computed(() =>
	Object.keys(props.d.programs).filter((k) => props.d.programs[k].role === "generator"),
);
const sections = {
	overview: "概览",
	statement: "题面",
	evaluation: "评测配置",
	programs: "出题程序",
	checker: "检查器",
	cases: "测试数据",
	verify: "验题与发布",
};
function readSection() {
	const key = location.hash.slice(1);
	if (key === "samples") return key;
	return Object.hasOwn(sections, key) ? (key as keyof typeof sections) : "overview";
}
const active = ref(readSection());
function syncSection() {
	active.value = readSection();
}
onMounted(() => window.addEventListener("hashchange", syncSection));
onUnmounted(() => window.removeEventListener("hashchange", syncSection));
function returnToSection(event: SubmitEvent) {
	const form = event.target;
	if (form instanceof HTMLFormElement && form.getAttribute("action") === "/api" + location.pathname) {
		form.setAttribute("action", "/api" + location.pathname + "?section=" + active.value);
	}
}
const currentReport = computed(() => props.reports.find((report) => report.rev === props.p.rev));
function reportStatus(report?: Pages["studio"]["reports"][number]) {
	if (!report) return "尚未验题";
	if (report.state === "done") return report.verdict || (report.passed ? "验题通过" : "验题未通过");
	return report.state === "queued" ? "排队中" : "运行中";
}
</script>
<template>
	<p class="crumb"><a href="/studio">出题</a> / 出题工作台</p>
	<div class="page-title section-bar">
		<div>
			<span class="meta">P{{ p.id }} · 草稿 r{{ p.rev }}</span>
			<h1>{{ d[d.default].title || "未命名题目" }}</h1>
		</div>
		<a class="button studio-preview" :href="'/studio/' + p.id + '/preview?lang=' + editLanguage">
			预览
		</a>
	</div>
	<div class="studio-layout">
		<nav class="chapter-nav" aria-label="工作台章节">
			<a
				v-for="(label, key) in sections"
				:key="key"
				:href="'#' + key"
				:aria-current="
					active === key || (key === 'cases' && active === 'samples') ? 'page' : undefined
				"
				>{{ label }}</a
			>
		</nav>
		<div class="studio-body" @submit.capture="returnToSection">
			<section v-show="active === 'overview'" class="sheet">
				<div class="work-split">
					<div>
						<h2>题目概览</h2>
						<dl class="overview-facts">
							<div>
								<dt><a href="#statement" @click="editLanguage = 'zh'">中文题面</a></dt>
								<dd>{{ d.zh.title || "待填写" }}</dd>
							</div>
							<div>
								<dt><a href="#statement" @click="editLanguage = 'en'">英文题面</a></dt>
								<dd>{{ d.en.title || "待填写" }}</dd>
							</div>
							<div>
								<dt><a href="#statement">资源限制</a></dt>
								<dd>{{ d.time }} 秒 / {{ d.memory }} MiB</dd>
							</div>
							<div>
								<dt><a href="#evaluation">提交内容</a></dt>
								<dd>{{ answerDraft ? "答案文件" : "1–10 个源文件" }}</dd>
							</div>
							<div>
								<dt><a href="#programs">出题程序</a></dt>
								<dd>{{ Object.keys(d.programs).length }} 份</dd>
							</div>
							<div>
								<dt><a href="#cases">测试数据</a></dt>
								<dd>{{ Object.keys(d.cases).length }} 个测试点</dd>
							</div>
							<div>
								<dt><a href="#checker">答案检查器</a></dt>
								<dd>{{ d.checker?.kind ?? "lcmp" }}</dd>
							</div>
						</dl>
					</div>
					<aside class="work-side release-summary">
						<h2>验题与发布</h2>
						<p class="meta">当前修订 r{{ p.rev }}</p>
						<strong :class="verdictClass(currentReport?.verdict)">{{
							reportStatus(currentReport)
						}}</strong>
						<p>正式版本 · {{ p.published ? "v" + p.published : "尚未发布" }}</p>
						<a class="button" href="#verify">进入验题与发布</a>
					</aside>
				</div>
			</section>
			<section v-show="active === 'statement'" class="sheet">
				<Form class="work-split" action-name="statement" :revision="p.rev">
					<div>
						<h2>编辑题面</h2>
						<div class="mode-switch" role="group" aria-label="编辑语言">
							<button
								v-for="(label, lang) in languages"
								:key="lang"
								type="button"
								:aria-pressed="editLanguage === lang"
								@click="editLanguage = lang"
							>
								{{ label }}
							</button>
						</div>
						<fieldset
							class="language-fields"
							v-for="(label, lang) in languages"
							:key="lang"
							v-show="editLanguage === lang"
						>
							<legend class="sr-only">{{ label }}</legend>
							<label v-for="(title, key) in fields" :key="key"
								>{{ title }}
								<input
									v-if="key === 'title'"
									:name="lang + '_title'"
									v-model="statements[lang].title"
								/>
								<textarea
									v-else
									:name="lang + '_' + key"
									v-model="statements[lang][key]"
								></textarea>
							</label>
						</fieldset>
					</div>
					<aside class="work-side">
						<h2>题面配置</h2>
						<label
							>默认语言<select name="default" :value="d.default">
								<option v-for="(label, lang) in languages" :key="lang" :value="lang">
									{{ label }}
								</option>
							</select></label
						>
						<label
							>难度<select name="difficulty" :value="d.difficulty ?? ''">
								<option value="">未分级</option>
								<option v-for="level in difficulties" :key="level">{{ level }}</option>
							</select></label
						>
						<label>标签<input name="tags" :value="d.tags" /></label>
						<div class="grid">
							<label
								>时限（秒）<input
									name="time"
									type="number"
									min="1"
									max="10"
									:value="d.time" /></label
							><label
								>内存（MiB）<input
									name="memory"
									type="number"
									min="32"
									max="512"
									:value="d.memory"
							/></label>
						</div>
						<button>保存题面与配置</button>
					</aside>
				</Form>
			</section>
			<section v-show="active === 'evaluation'" class="sheet">
				<h2>评测配置</h2>
				<Form action-name="evaluation" :revision="p.rev">
					<fieldset>
						<legend>允许的选手语言</legend>
						<div class="language-options">
							<label v-for="(label, id) in problemLanguages" :key="id">
								<input
									type="checkbox"
									:name="'allow_' + id"
									:checked="!d.languages || d.languages.includes(id)"
									:disabled="answerOnly"
								/>{{ label }}
							</label>
							<label class="answer-option">
								<input
									type="checkbox"
									name="submission_type"
									value="answers"
									v-model="answerOnly"
								/>
								提交答案题
							</label>
						</div>
						<p v-if="answerOnly" class="muted" role="status">
							发布后，各测试点的输入将公开。选手按点提交 .out 文件或上传 ZIP，由本题 checker
							逐点检查。
						</p>
					</fieldset>
					<label
						>评测与评分 YAML
						<textarea
							ref="policyInput"
							name="policy"
							rows="5"
							v-model="policy"
							required
						></textarea>
					</label>
					<button
						class="preset"
						v-for="(value, name) in presets"
						:key="name"
						type="button"
						@click="policy = value"
					>
						载入 {{ name.toUpperCase() }} 模板
					</button>
					<label v-if="!answerOnly"
						>最大运行轮数<input
							type="number"
							name="passes"
							min="1"
							max="64"
							:value="d.passes ?? 1"
					/></label>
					<label v-if="!answerOnly"
						>通信角色数<input type="number" name="roles" min="1" max="16" :value="d.roles ?? 1"
					/></label>
					<button>保存评测配置</button>
				</Form>
			</section>
			<section v-show="active === 'checker'" class="sheet">
				<h2>答案检查与工具测试</h2>
				<Form action-name="checker" :revision="p.rev" enctype="multipart/form-data">
					<label
						>答案检查方式<select name="checker" :value="d.checker?.kind ?? 'lcmp'">
							<option value="lcmp">逐行比较（行内按词）</option>
							<option value="yesno">YES / NO（忽略大小写）</option>
							<option v-for="name in builtinCheckers.slice(2)" :key="name" :value="name">
								{{ name }}
							</option>
							<option value="custom">自定义 C++ testlib checker</option>
						</select></label
					>
					<label>自定义 checker 源文件<input type="file" name="cpp" /></label>
					<label
						>或粘贴 checker 源码<textarea
							name="code"
							rows="4"
							:value="d.checker?.kind === 'custom' ? d.checker.code : ''"
						></textarea>
					</label>
					<button>保存答案检查方式</button>
				</Form>
				<details>
					<summary>校验器与 checker 的独立测试</summary>
					<Form action-name="tool_test" :revision="p.rev">
						<label>测试编号<input required name="key" /></label>
						<label
							>程序<select name="tool">
								<option>checker</option>
								<option>validator</option>
							</select></label
						>
						<label>输入<textarea name="input"></textarea></label>
						<label>选手输出<textarea name="output"></textarea></label>
						<label>标准答案<textarea name="answer"></textarea></label>
						<label
							>预期结果<select name="expected">
								<option
									v-for="value in ['AC', 'WA', 'PE', 'FAIL', 'POINTS', 'VALID', 'INVALID']"
									:key="value"
								>
									{{ value }}
								</option>
							</select></label
						>
						<label>预期原始分<input type="number" step="any" name="points" /></label>
						<button>保存程序测试</button>
					</Form>
					<Form
						v-for="(test, id) in d.toolTests"
						:key="id"
						action-name="delete_tool_test"
						:revision="p.rev"
					>
						{{ id }} · {{ test.tool }} · {{ test.expected }}
						<button name="key" :value="id">删除测试</button>
					</Form>
				</details>
			</section>
			<section v-show="active === 'programs'" class="sheet">
				<div class="work-split">
					<div>
						<h2>出题程序</h2>
						<ProgramTable :programs="d.programs" :roles="roles" :revision="p.rev" />
					</div>
					<div class="work-side">
						<h2>添加或更新程序</h2>
						<Form
							action-name="program"
							:target="'/studio/' + p.id + '/program?section=programs'"
							:revision="p.rev"
							enctype="multipart/form-data"
						>
							<label
								>用途<select name="role" v-model="programRole">
									<option v-for="(title, role) in roles" :key="role" :value="role">
										{{ title }}
									</option>
								</select></label
							>
							<label>程序名（主标程与校验器使用固定名称）<input name="key" /></label>
							<label v-if="referenceSolution"
								><input type="checkbox" v-model="bundle" /> 按文件名上传参考解（最多 10
								个）</label
							>
							<SourceFiles v-if="bundle && referenceSolution" />
							<template v-else
								><label
									>源文件（{{ acceptedSourceExtensions }}）<input
										type="file"
										name="cpp"
										:accept="acceptedSourceExtensions"
										@change="checkSourceFile"
								/></label>
								<div v-show="!sourceFile">
									<label
										>粘贴源码的文件名<input
											name="source_name"
											v-model="pastedFilename"
											:required="!sourceFile"
									/></label>
									<label>或粘贴源码<textarea name="code" rows="5"></textarea></label>
								</div>
							</template>
							<button>保存或更新程序</button>
						</Form>
					</div>
				</div>
			</section>
			<section v-show="active === 'cases' || active === 'samples'" class="sheet">
				<nav class="mode-switch" aria-label="测试数据分类">
					<a href="#samples" :aria-current="active === 'samples' ? 'page' : undefined">公共样例</a>
					<a href="#cases" :aria-current="active === 'cases' ? 'page' : undefined">评测测试点</a>
				</nav>
				<SampleEditor v-show="active === 'samples'" :samples="samples" :revision="p.rev" />
				<div v-show="active === 'cases'" class="work-split">
					<div>
						<h2>
							{{ answerDraft ? "公开输入与标准答案" : "隐藏测试数据" }}
							<small>{{ Object.keys(d.cases).length }} 个测试点</small>
						</h2>
						<CaseTable :cases="d.cases" :problem="p.id" :revision="p.rev" />
					</div>
					<div class="work-side">
						<h2>添加测试点</h2>
						<div class="mode-switch" role="group" aria-label="添加方式">
							<button
								type="button"
								v-for="(label, mode) in dataModes"
								:key="mode"
								:aria-pressed="dataMode === mode"
								@click="dataMode = mode"
							>
								{{ label }}
							</button>
						</div>
						<PointUpload v-show="dataMode === 'point'" :problem="p.id" :revision="p.rev" />

						<Form
							v-show="dataMode === 'zip'"
							action-name="zip"
							:revision="p.rev"
							enctype="multipart/form-data"
							><label
								>ZIP 根目录放置数字编号的 .in 和可选的 .out（如 1.in、1.out）<input
									required
									type="file"
									name="archive" /></label
							><button>导入 ZIP</button></Form
						>

						<Form v-show="dataMode === 'generate'" action-name="generate" :revision="p.rev">
							<label
								>测试点编号<input
									required
									name="key"
									inputmode="numeric"
									:pattern="pointNumberPattern"
									title="不带前导零的正整数" /></label
							><label
								>生成器<select name="generator" required>
									<option v-for="k in generators" :key="k">{{ k }}</option>
								</select></label
							>
							<label>参数（JSON 字符串数组）<input name="args" /></label
							><label
								>整数种子（最后一个参数）<input required name="seed" type="number"
							/></label>
							<label><input type="checkbox" name="replace" /> 替换同编号测试点</label
							><button>加入生成计划</button>
						</Form>
					</div>
				</div>
			</section>
			<section v-show="active === 'verify'" class="sheet">
				<h2>验题与发布</h2>
				<p v-if="answerDraft">
					校验器逐点验证公开输入，checker
					检查标准答案。每个点须提供标准答案或由主标程生成。可在检查器页添加预期错答测试。
				</p>
				<Form action-name="verify" :revision="p.rev"><button>验证 r{{ p.rev }}</button></Form>
				<template v-for="j in reports" :key="j.id"
					><p>
						<a :href="'/jobs/' + j.id">报告 #{{ j.id }} · r{{ j.rev }}</a> <span
							:class="verdictClass(j.verdict)"
							>{{ reportStatus(j) }}</span
						>
					</p>
					<Form v-if="j.passed && j.rev === p.rev" action-name="publish" :revision="p.rev"
						><input type="hidden" name="report" :value="j.id" /><button>
							发布 r{{ p.rev }}
						</button></Form
					>
				</template>
				<details v-if="submissions.length">
					<summary>最近提交与重评</summary>
					<div v-for="job in submissions" :key="job.id">
						提交 #{{ job.id }} ·
						<span class="status" :class="verdictClass(job.verdict, job.score)">{{
							verdictLabel(job.verdict, job.failedCase) ?? job.state
						}}</span>
						<Form
							v-if="job.state === 'done' && job.material"
							:target="'/jobs/' + job.id + '/rejudge'"
							><button>重新评测</button></Form
						>
					</div>
				</details>
			</section>
		</div>
	</div>
</template>
