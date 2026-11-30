import type { Pages } from "./types/page.ts";

type Statement = Pages["problem"];

const labels = {
	zh: {
		background: "题目背景",
		body: "题目描述",
		input: "输入格式",
		output: "输出格式",
		explanation: "样例说明",
		attachments: "附件",
		sample: "样例",
		sampleInput: "样例输入",
		sampleOutput: "样例输出",
		inputFiles: "测试点输入",
		outputOnly: "提交答案题",
	},
	en: {
		background: "Background",
		body: "Description",
		input: "Input Format",
		output: "Output Format",
		explanation: "Sample Explanation",
		attachments: "Attachments",
		sample: "Sample",
		sampleInput: "Sample Input",
		sampleOutput: "Sample Output",
		inputFiles: "Input files",
		outputOnly: "Output-only problem",
	},
};
export const statementLabels = (lang: Statement["lang"]) => labels[lang];
export const mainSections = ["background", "body", "input", "output"] as const;

export function attachmentPath({ p, preview }: Statement, file: { name: string; digest: string }) {
	const path = preview ? `/api/studio/${p.id}/attachments` : `/api/p/${p.id}/attachments/${p.published}`;
	const query = new URLSearchParams({ name: file.name });
	if (p.contest) query.set("contest", String(p.contest));
	return `${path}/${file.digest}?${query}`;
}

export function inputPath({ p }: Statement, id: string) {
	return `/api/p/${p.id}/inputs/${p.published}/${id}` + (p.contest ? "?contest=" + p.contest : "");
}

function literal(text: string) {
	return text.replace(/[\\`*_{}[\]()<>#!|~]/g, "\\$&");
}

function codeBlock(text: string) {
	let width = 3;
	for (const match of text.matchAll(/`+/g)) width = Math.max(width, match[0].length + 1);
	const fence = "`".repeat(width);
	return fence + "\n" + text + (!text || text.endsWith("\n") ? "" : "\n") + fence;
}

export function statementSource(statement: Statement, origin: string) {
	const { t, d, lang, preview } = statement;
	const label = statementLabels(lang);
	const blocks = ["# " + literal(t.title)];
	const link = (name: string, path: string) => `[${literal(name)}](<${new URL(path, origin).href}>)`;
	if (d.answerCases) {
		blocks.push(
			label.outputOnly,
			"## " + label.inputFiles,
			d.answerCases
				.map(
					(id) =>
						"- " +
						(preview ? id + ".in" : link(id + ".in", inputPath(statement, id))) +
						" → " +
						id +
						".out",
				)
				.join("\n"),
		);
	} else {
		blocks.push(
			lang === "en"
				? `Time limit: ${d.time} s · Memory limit: ${d.memory} MiB\n\nInput: standard input · Output: standard output`
				: `时间限制：${d.time} 秒 · 内存限制：${d.memory} MiB\n\n输入：标准输入 · 输出：标准输出`,
		);
	}
	for (const key of mainSections) {
		if (!t[key]) continue;
		if (key !== "body" || t.background) blocks.push("## " + label[key]);
		blocks.push(t[key]);
	}
	for (const [index, sample] of d.samples.entries()) {
		blocks.push(
			"## " + label.sample + (d.samples.length > 1 ? " " + (index + 1) : ""),
			"### " + label.sampleInput,
			codeBlock(sample.input),
			"### " + label.sampleOutput,
			codeBlock(sample.output),
		);
	}
	if (t.explanation) blocks.push("## " + label.explanation, t.explanation);
	if (t.attachments || d.publicFiles?.length) {
		blocks.push("## " + label.attachments);
		if (t.attachments) blocks.push(t.attachments);
		if (d.publicFiles?.length)
			blocks.push(
				d.publicFiles
					.map((file) => "- " + link(file.name, attachmentPath(statement, file)))
					.join("\n"),
			);
	}
	return blocks.join("\n\n") + "\n";
}
