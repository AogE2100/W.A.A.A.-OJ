<script setup lang="ts">
import { computed } from "vue";
import type { Pages } from "../types/page.ts";
import Form from "../components/ActionForm.vue";
import SampleNumbering from "../components/SampleNumbering.vue";
const props = defineProps<Pages["studio"]>();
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
};
const generators = computed(() =>
	Object.keys(props.d.programs).filter((k) => props.d.programs[k].role === "generator"),
);
</script>
<template>
	<p class="crumb"><a href="/">公共题库</a> / 出题工作台</p>
	<div class="page-title section-bar">
		<div>
			<span class="meta">P{{ p.id }} · 草稿 r{{ p.rev }}</span>
			<h1>出题工作台</h1>
		</div>
		<div class="switches">
			<span>预览</span><a :href="'/studio/' + p.id + '/preview?lang=zh'">中文</a
			><a :href="'/studio/' + p.id + '/preview?lang=en'">English</a>
		</div>
	</div>
	<div class="studio-layout">
		<nav class="chapter-nav sheet" aria-label="工作台章节">
			<a href="#statement">题面与配置</a><a href="#programs">出题程序</a><a href="#cases">测试数据</a
			><a href="#verify">验题与发布</a>
		</nav>
		<div class="studio-body">
			<section id="statement" class="sheet">
				<h2>题面与评测配置</h2>
				<Form action-name="statement" :revision="p.rev">
					<div class="grid">
						<fieldset v-for="(label, lang) in languages" :key="lang">
							<legend>{{ label }}</legend>
							<label v-for="(title, key) in fields" :key="key"
								>{{ title
								}}<textarea :name="lang + '_' + key" :value="d[lang][key]"></textarea>
							</label>
						</fieldset>
					</div>
					<div class="grid">
						<label>公共样例输入<textarea name="sample_in" :value="d.sample_in"></textarea></label
						><label
							>公共样例输出<textarea name="sample_out" :value="d.sample_out"></textarea>
						</label>
					</div>
					<SampleNumbering :grouping="d.sampleGrouping" />
					<label
						>默认语言<select name="default" :value="d.default">
							<option v-for="(label, lang) in languages" :key="lang" :value="lang">
								{{ label }}
							</option>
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
				</Form>
			</section>
			<section id="programs" class="sheet">
				<h2>出题程序 · C++17</h2>
				<details v-for="(program, k) in d.programs" :key="k">
					<summary>{{ k }} · {{ program.role }}</summary>
					<pre>{{ program.code }}</pre>
					<Form action-name="delete_program" :revision="p.rev"
						><button name="key" :value="k">删除程序</button></Form
					>
				</details>
				<Form action-name="program" :revision="p.rev" enctype="multipart/form-data">
					<label
						>用途<select name="role">
							<option v-for="(title, role) in roles" :key="role" :value="role">
								{{ title }}
							</option>
						</select></label
					>
					<label>程序名（主标程与校验器使用固定名称）<input name="key" /></label
					><label>源文件<input type="file" name="cpp" /></label>
					<label>或粘贴源码<textarea name="code" rows="5"></textarea></label
					><button>保存或更新程序</button>
				</Form>
			</section>
			<section id="cases" class="sheet">
				<h2>隐藏测试数据</h2>
				<details v-for="(point, k) in d.cases" :key="k">
					<summary>
						{{ k }} · {{ point.source }} ·
						{{ point.out === undefined ? "验题时补答案" : "已提供答案" }}
					</summary>
					<pre>{{ JSON.stringify(point, null, 2) }}</pre>
					<Form action-name="delete_case" :revision="p.rev"
						><button name="key" :value="k">删除测试点</button></Form
					>
				</details>
				<h3>上传单点</h3>
				<Form action-name="point" :revision="p.rev" enctype="multipart/form-data">
					<label>编号<input required name="key" /></label
					><label>输入文件<input required type="file" name="input_file" /></label
					><label>输出文件（可选）<input type="file" name="output_file" /></label>
					<label><input type="checkbox" name="replace" /> 替换同名点</label
					><button>保存测试点</button>
				</Form>
				<h3>批量导入</h3>
				<Form action-name="zip" :revision="p.rev" enctype="multipart/form-data"
					><label
						>ZIP 根目录放置 编号.in 和可选的 编号.out<input
							required
							type="file"
							name="archive" /></label
					><button>导入 ZIP</button></Form
				>
				<h3>配置生成点</h3>
				<Form action-name="generate" :revision="p.rev">
					<label>目标点号<input required name="key" /></label
					><label
						>生成器<select name="generator" required>
							<option v-for="k in generators" :key="k">{{ k }}</option>
						</select></label
					>
					<label>参数（JSON 字符串数组）<input name="args" /></label
					><label>整数种子（最后一个参数）<input required name="seed" type="number" /></label>
					<label><input type="checkbox" name="replace" /> 替换同名点</label
					><button>加入生成计划</button>
				</Form>
			</section>
			<section id="verify" class="sheet">
				<h2>验题与发布</h2>
				<Form action-name="verify" :revision="p.rev"><button>验证 r{{ p.rev }}</button></Form>
				<template v-for="j in reports" :key="j.id"
					><p><a :href="'/jobs/' + j.id">报告 #{{ j.id }} · r{{ j.rev }}</a> {{ j.state }}</p>
					<Form v-if="j.passed && j.rev === p.rev" action-name="publish" :revision="p.rev"
						><input type="hidden" name="report" :value="j.id" /><button>
							发布 r{{ p.rev }}
						</button></Form
					>
				</template>
			</section>
		</div>
	</div>
</template>
