import { createHash } from "node:crypto";
import yauzl from "yauzl";
import {
	builtinCheckers,
	difficulties,
	isPointNumber,
	acceptedSourceExtensions,
	sourceLanguage,
	problemLanguages,
	type ProblemLanguage,
	type Draft,
	type Point,
	type Role,
} from "../shared/problem.ts";
import { sampleLines, type PublicSample, type SampleGrouping } from "../shared/sample.ts";
import { fields, reject, run } from "./store.ts";

export const limit = 256 * 1024;
export function bounded(s: unknown) {
	if (typeof s !== "string" || Buffer.byteLength(s) > limit) reject("文本无效或超过 256 KiB");
	return s;
}
export function decode(buffer: Buffer) {
	if (!buffer) reject("请选择文件");
	try {
		return bounded(new TextDecoder("utf-8", { fatal: true }).decode(buffer));
	} catch {
		return reject("文件须为 UTF-8 且不超过 256 KiB");
	}
}
export function namedSources(uploads: Express.Multer.File[], language: ProblemLanguage, entry?: string) {
	const extensions = {
		cpp: ["cpp", "cc", "cxx", "c", "h", "hh", "hpp", "hxx"],
		c: ["c", "h"],
		java: ["java"],
		kotlin: ["kt"],
		python3: ["py"],
	};
	const seen = new Set<string>();
	if (uploads.length > 10) reject("每次最多提交 10 个源文件");
	const files = uploads.map((file) => {
		const name = file.originalname;
		const extension = name.split(".").at(-1)!;
		if (
			!/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,95}$/.test(name) ||
			!name.includes(".") ||
			!extensions[language].includes(extension) ||
			seen.has(name)
		)
			reject("源文件名无效、重复或与所选语言不符");
		seen.add(name);
		return { name, source: decode(file.buffer) };
	});
	const first = entry
		? files.find((f) => f.name === entry)
		: files.find((f) => !/\.h(h|pp|xx)?$/.test(f.name));
	if (!first || /\.h(h|pp|xx)?$/.test(first.name)) reject("请选择包含程序入口的源文件");
	if (!files.some((f) => f.source.trim())) reject("源码为空");
	return [first, ...files.filter((f) => f !== first)];
}
export function key(s: string) {
	if (!/^[A-Za-z0-9_-]{1,48}$/.test(s) || s in Object.prototype || !s) reject("编号无效");
	return s;
}
export function pointNumber(value: string) {
	if (typeof value !== "string" || !isPointNumber(value)) reject("测试点编号须为不带前导零的正整数");
	return value;
}
function integer(s: string, min: number, max: number) {
	const n = Number(s);
	if (!s || !Number.isSafeInteger(n) || n < min || n > max) reject("整数超出范围");
	return n;
}
function generatorTokens(text: string, line: number) {
	const tokens: string[] = [];
	const word = /("(?:[^"\\]|\\.)*"|[^\s"]\S*)(?:\s+|$)/y;
	while (word.lastIndex < text.length) {
		const match = word.exec(text);
		if (!match) reject("第 " + line + " 行的参数引号无效");
		const token = match[1];
		try {
			tokens.push(token.startsWith('"') ? JSON.parse(token) : token);
		} catch {
			reject("第 " + line + " 行的参数转义无效");
		}
	}
	return tokens;
}
export async function archive(buffer: Buffer): Promise<Record<string, Point>> {
	const zip = await new Promise<yauzl.ZipFile>((resolve, fail) =>
		yauzl.fromBuffer(buffer, { lazyEntries: true }, (e, z) =>
			e ? fail(new Error("invalid ZIP")) : resolve(z!),
		),
	).catch(() => reject("无效 ZIP 文件"));
	try {
		if (!zip.entryCount || zip.entryCount > 128) reject("ZIP 限 1–128 个文件");
		const points: Record<string, Point> = {};
		let total = 0;
		await new Promise<void>((resolve, fail) => {
			zip.on("end", resolve)
				.on("error", fail)
				.on("entry", async (e: yauzl.Entry) => {
					try {
						const m = /^([A-Za-z0-9_-]{1,48})\.(in|out)$/.exec(e.fileName);
						if (!m || e.uncompressedSize > limit || (total += e.uncompressedSize) > 4 * 1024 ** 2)
							reject("ZIP 文件名或大小无效");
						const p = (points[pointNumber(m[1])] ??= { source: "zip" });
						const part = m[2] as "in" | "out";
						if (p[part] !== undefined) reject("ZIP 包含同名数据");
						const stream = await new Promise<NodeJS.ReadableStream>((ok, no) =>
							zip.openReadStream(e, (err, s) => (err ? no(err) : ok(s!))),
						);
						const chunks: Buffer[] = [];
						let actual = 0;
						for await (const chunk of stream) {
							if ((actual += chunk.length) > limit) reject("解压大小超限");
							chunks.push(Buffer.from(chunk));
						}
						p[part] = decode(Buffer.concat(chunks));
						zip.readEntry();
					} catch (err) {
						fail(err);
					}
				});
			zip.readEntry();
		});
		if (Object.values(points).some((p) => p.in === undefined)) reject("缺少对应输入");
		return points;
	} catch {
		return reject("ZIP 须使用数字编号.in 和可选的同编号.out，请检查编号、大小及配对");
	} finally {
		zip.close();
	}
}
function readGrouping(sample: PublicSample, f: Record<string, string>, grouping?: SampleGrouping) {
	if (f.sample_mode === "lines") return undefined;
	if (f.sample_mode === "groups") {
		const groups = sampleLines(bounded(f.sample_groups).trim()).map((row, i) => {
			const pair = /^(\d+)\s+(\d+)$/.exec(row.trim());
			if (!pair) reject(`请填写第 ${i + 1} 组的输入行数和输出行数`);
			const input = Number(pair[1]),
				output = Number(pair[2]);
			if (!Number.isSafeInteger(input) || !Number.isSafeInteger(output) || input + output === 0)
				reject(`第 ${i + 1} 组的行数无效`);
			return { input, output };
		});
		if (!groups.length) reject("请至少配置一组样例");
		grouping = { groups, countHeader: f.sample_count_header === "on" };
	} else if (f.sample_mode !== undefined) reject("样例编号模式无效");
	if (!grouping) return;
	const inputs = sampleLines(sample.input);
	if (grouping.countHeader) {
		const first = inputs[0]?.trim() ?? "";
		if (!/^\d+$/.test(first) || Number(first) !== grouping.groups.length)
			reject("样例输入首行的组数与配置不一致");
	}
	const inputCount = grouping.groups.reduce(
		(sum, group) => sum + group.input,
		Number(grouping.countHeader),
	);
	const outputCount = grouping.groups.reduce((sum, group) => sum + group.output, 0);
	if (inputCount !== inputs.length) reject(`样例输入有 ${inputs.length} 行，分组配置共 ${inputCount} 行`);
	const outputs = sampleLines(sample.output);
	if (outputCount !== outputs.length)
		reject(`样例输出有 ${outputs.length} 行，分组配置共 ${outputCount} 行`);
	return grouping;
}

function updateSample(d: Draft, f: Record<string, string>) {
	const samples = d.samples;
	const index = f.index === undefined ? samples.length : integer(f.index, 0, samples.length - 1);
	if (f.action === "delete_sample") {
		if (f.index === undefined) reject("请选择要删除的样例");
		samples.splice(index, 1);
	} else {
		const sample: PublicSample = { input: bounded(f.sample_in), output: bounded(f.sample_out) };
		if (sample.input || sample.output) {
			sample.grouping = readGrouping(sample, f, samples[index]?.grouping);
			samples[index] = sample;
		} else reject("请填写样例输入或输出");
	}
}
export function edit(
	d: Draft,
	f: Record<string, string>,
	files: Record<string, { buffer: Buffer; originalname: string }>,
	zip?: Record<string, Point>,
	sources?: Express.Multer.File[],
) {
	const add = (id: string, p: Point, replace = false) => {
		pointNumber(id);
		if (id in d.cases && !replace) reject("同编号测试点需要明确替换");
		d.cases[id] = p;
		if (Object.keys(d.cases).length > 200) reject("最多 200 个测试点");
	};
	switch (f.action) {
		case "delete_attachment":
			d.publicFiles = (d.publicFiles ?? []).filter((a) => a.name !== f.name);
			break;
		case "attachment": {
			const file = files.attachment;
			if (
				!file?.originalname ||
				/[\\/]/.test(file.originalname) ||
				/\p{Cc}/u.test(file.originalname) ||
				file.originalname.length > 160
			)
				reject("附件文件名无效");
			const entries = (d.publicFiles ??= []);
			if (entries.some((a) => a.name === file.originalname)) reject("已有同名附件，请先移除旧文件");
			if (entries.length >= 16) reject("每题最多 16 个附件");
			const digest = createHash("sha256").update(file.buffer).digest("hex");
			run("INSERT OR IGNORE INTO attachment_blobs VALUES(?,?)", digest, file.buffer);
			entries.push({ name: file.originalname, digest });
			break;
		}
		case "move_case": {
			const id = pointNumber(f.key),
				target = pointNumber(f.target);
			const ids = Object.keys(d.cases)
				.filter(isPointNumber)
				.sort((a, b) => a.length - b.length || a.localeCompare(b));
			const from = ids.indexOf(id),
				to = ids.indexOf(target);
			if (from < 0 || to < 0) reject("只能移动到已有测试点的位置");
			const ordered = ids.map((k) => d.cases[k]);
			ordered.splice(to, 0, ordered.splice(from, 1)[0]);
			ids.forEach((key, i) => {
				d.cases[key] = ordered[i];
			});
			break;
		}
		case "generate_script": {
			let next = 1;
			const replaceable = new Set(f.replace === "on" ? Object.keys(d.cases) : []);
			const lines = bounded(f.script)
				.split(/\r?\n/)
				.map((s) => s.trim())
				.filter(Boolean);
			if (!lines.length || lines.length > 200) reject("请填写 1–200 行生成命令");
			for (const [i, line] of lines.entries()) {
				const match = /^(\S+)\s+(.*?)\s*>\s*(\$|[1-9]\d*)$/.exec(line);
				if (!match) reject("第 " + (i + 1) + " 行格式错误");
				const generator = key(match[1]);
				if (d.programs[generator]?.role !== "generator") reject("没有生成器 " + generator);
				const argv = generatorTokens(match[2].trim(), i + 1);
				const seed = String(integer(argv.pop() ?? "", -2147483648, 2147483647));
				if (argv.length > 16 || argv.some((a) => a.length > 100 || a.includes("\0")))
					reject("生成参数无效");
				while (Object.hasOwn(d.cases, String(next))) next++;
				const target = match[3] === "$" ? String(next) : match[3];
				add(
					target,
					{
						source: "generated",
						generator,
						args: argv,
						seed,
					},
					replaceable.delete(target),
				);
			}
			break;
		}
		case "statement":
			if (f.difficulty !== undefined) {
				const level = difficulties.find((name) => name === f.difficulty);
				if (f.difficulty && !level) reject("难度无效");
				d.difficulty = level;
			}
			if (f.default !== "zh" && f.default !== "en") reject("默认语言无效");
			if (f.statementLanguages !== undefined) {
				if (f.statementLanguages === "both") delete d.singleStatement;
				else if (f.statementLanguages === f.default) d.singleStatement = true;
				else reject("默认语言须为已提供的题面语言");
			}
			for (const lang of ["zh", "en"] as const)
				d[lang] = Object.fromEntries(fields.map((k) => [k, bounded(f[lang + "_" + k] ?? "").trim()]));
			Object.assign(d, {
				default: f.default,
				tags: bounded(f.tags),
				time: integer(f.time, 1, 10),
				memory: integer(f.memory, 32, 512),
			});
			break;
		case "sample":
		case "delete_sample":
			updateSample(d, f);
			break;
		case "zip":
			for (const [id, p] of Object.entries(zip!)) add(id, p);
			break;
		case "generate": {
			// Parameters are JSON strings, passed as separate argv elements without a shell.
			let args;
			try {
				args = JSON.parse(f.args || "[]");
			} catch {
				reject("参数须为 JSON 字符串数组");
			}
			if (
				!Array.isArray(args) ||
				args.length > 16 ||
				args.some((a) => typeof a !== "string" || a.length > 100 || a.includes("\0"))
			)
				reject("生成参数无效");
			add(
				f.key,
				{
					source: "generated",
					generator: key(f.generator),
					args,
					seed: String(integer(f.seed, -2147483648, 2147483647)),
				},
				f.replace === "on",
			);
			break;
		}
		case "evaluation": {
			const languages = Object.keys(problemLanguages).filter((id) => f["allow_" + id] === "on");
			const type = f.submission_type ?? "source";
			if (type !== "source" && type !== "answers") reject("提交类型无效");
			d.submissionType = type;
			if (type === "source" && !languages.length) reject("至少选择一种提交语言");
			d.roles = type === "answers" ? 1 : integer(f.roles || "1", 1, 16);
			d.passes = type === "answers" ? 1 : integer(f.passes || "1", 1, 64);
			if (type === "source") d.languages = languages as ProblemLanguage[];
			const policy = bounded(f.policy ?? "").trim();
			if (!policy) reject("请填写评测与评分 YAML，或载入一个模板");
			if (Buffer.byteLength(policy) > 65536) reject("评测配置超过 64 KiB");
			d.policy = policy;
			break;
		}
		case "tool_test": {
			const tool = f.tool,
				expected = f.expected;
			if (tool !== "checker" && tool !== "validator") reject("请选择出题程序");
			if (
				!(tool === "checker" ? ["AC", "WA", "PE", "FAIL", "POINTS"] : ["VALID", "INVALID"]).includes(
					expected,
				)
			)
				reject("预期结果不适用于此出题程序");
			const points = Number(f.points);
			if (expected === "POINTS" && (!f.points?.trim() || !Number.isFinite(points)))
				reject("请填写预期原始分");
			d.toolTests ??= {};
			d.toolTests[key(f.key)] = {
				tool,
				input: bounded(f.input),
				output: bounded(f.output),
				answer: bounded(f.answer),
				expected,
				...(expected === "POINTS" && { points }),
			};
			break;
		}
		case "delete_tool_test":
			if (d.toolTests) delete d.toolTests[key(f.key)];
			break;
		case "checker": {
			if (f.checker === "custom") {
				const code = files.cpp ? decode(files.cpp.buffer) : bounded(f.code);
				if (!code.trim()) reject("checker 源码为空");
				d.checker = { kind: "custom", code };
			} else if (builtinCheckers.some((k) => k === f.checker)) {
				d.checker = { kind: builtinCheckers.find((k) => k === f.checker)! };
			} else reject("未知答案检查方式");
			break;
		}
		case "program": {
			const role = f.role as Role;
			if (
				![
					"main",
					"validator",
					"generator",
					"AC",
					"WA",
					"interactor",
					"TLE",
					"RE",
					"PE",
					"POINTS",
				].includes(role)
			)
				reject("无效程序用途");
			const id = ["main", "validator", "interactor"].includes(role) ? role : key(f.key);
			if (["main", "validator", "interactor"].includes(id) && id !== role) reject("程序名保留");
			if (sources?.length) {
				if (files.cpp || f.code?.trim() || ["interactor", "validator", "generator"].includes(role))
					reject("多文件上传用于一份参考解");
				const language = sourceLanguage(f.entry);
				if (!language) reject("请选择参考解的入口文件");
				const [main, ...extraFiles] = namedSources(sources, language, f.entry);
				d.programs[id] = { role, language, filename: main.name, code: main.source, extraFiles };
			} else {
				const code = files.cpp ? decode(files.cpp.buffer) : bounded(f.code);
				if (!code.trim()) reject("源码为空");
				const filename = files.cpp ? files.cpp.originalname : f.source_name;
				const language =
					sourceLanguage(filename) ?? reject("出题程序仅支持这些后缀：" + acceptedSourceExtensions);
				d.programs[id] = { role, code, language, filename };
			}
			if (Object.keys(d.programs).length > 16) reject("最多 16 份程序");
			break;
		}
		case "delete_case":
			delete d.cases[key(f.key)];
			break;
		case "delete_program":
			delete d.programs[key(f.key)];
			break;
		default:
			reject("未知操作");
	}
	if (Buffer.byteLength(JSON.stringify(d)) > 8 * 1024 ** 2) reject("草稿超过 8 MiB");
}
