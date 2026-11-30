import { createHash, randomUUID } from "node:crypto";
import { crc32 } from "node:zlib";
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
import { fields, ProblemError, reject, run } from "./store.ts";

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
function validKey(s: string) {
	return typeof s === "string" && /^[A-Za-z0-9_-]{1,48}$/.test(s) && !(s in Object.prototype);
}
export function key(s: string) {
	if (!validKey(s)) reject("编号无效");
	return s;
}
function isFixedProgramName(name: string) {
	return name === "main" || name === "validator" || name === "interactor";
}
function programName(
	programs: Draft["programs"],
	role: Role,
	supplied: string | undefined,
	filename: string,
	updateNamed: boolean,
) {
	if (isFixedProgramName(role)) return role;
	if (supplied !== undefined && typeof supplied !== "string") reject("程序名须为文本");
	const name = supplied?.trim();
	if (name) {
		if (!validKey(name))
			reject("程序名须为 1–48 个英文字母、数字、下划线或短横线，且不能是系统保留名。可留空自动命名。");
		if (isFixedProgramName(name)) reject("程序名 " + name + " 已保留，可留空自动命名。");
		return name;
	}

	const stem = filename.slice(0, filename.lastIndexOf("."));
	if (
		updateNamed &&
		validKey(stem) &&
		programs[stem]?.role === role &&
		programs[stem].filename === filename
	)
		return stem;
	const base = validKey(stem) && !isFixedProgramName(stem) ? stem : role.toLowerCase();
	let id = base;
	for (let n = 2; Object.hasOwn(programs, id); n++) {
		const suffix = "-" + n;
		id = base.slice(0, 48 - suffix.length) + suffix;
	}
	return id;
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
function generatorSeed(value: string) {
	if (typeof value !== "string") reject("种子须为有符号 64 位整数");
	const text = value.trim();
	if (/^[+-]?\d+$/.test(text)) {
		const digits = text.replace(/^[+-]?0*/, "") || "0";
		if (digits.length <= 19) {
			const seed = BigInt((text.startsWith("-") ? "-" : "") + digits);
			if (BigInt.asIntN(64, seed) === seed) return seed.toString();
		}
	} else {
		// The original form also accepted alternate numeric spellings for 32-bit seeds.
		const n = Number(text);
		if (text && Number.isInteger(n) && n >= -2147483648 && n <= 2147483647) return String(n);
	}
	reject("种子须为有符号 64 位整数");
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
const zipEntryLimit = 2 * 1024 ** 2;
export const zipSizeLimit = 10 * 1024 ** 2;

export async function archive(buffer: Buffer): Promise<Record<string, Point>> {
	const zip = await yauzl
		.fromBufferPromise(buffer, { strictFileNames: true })
		.catch(() => reject("无效 ZIP 文件"));
	try {
		// Allow directory entries and Finder metadata alongside the 128 data files.
		if (zip.entryCount > 512) reject("ZIP 内条目过多");
		const points: Record<string, Point> = {};
		let folder: string | undefined;
		let count = 0;
		let total = 0;
		for await (const entry of zip.eachEntry()) {
			const name = entry.fileName;
			const parts = name.split("/");
			const filename = parts.pop()!;
			if (
				!filename ||
				parts.includes("__MACOSX") ||
				filename === ".DS_Store" ||
				filename.startsWith("._")
			)
				continue;
			const match = /^([0-9]+)\.(in|out)$/.exec(filename);
			if (!match || !isPointNumber(match[1]))
				reject("测试点文件名无效：" + name + "，请使用 1.in、1.out 这样的编号");
			const parent = parts.join("/");
			if (folder !== undefined && parent !== folder) reject("测试点文件须放在同一个目录：" + name);
			folder = parent;
			if (++count > 128) reject("ZIP 最多包含 128 个测试点文件");
			if (entry.uncompressedSize > zipEntryLimit) reject(name + " 解压后超过 2 MiB");
			if ((total += entry.uncompressedSize) > zipSizeLimit)
				reject("ZIP 解压后的测试数据总量超过 10 MiB");
			const point = (points[match[1]] ??= { source: "zip" });
			const part = match[2] as "in" | "out";
			if (point[part] !== undefined) reject("ZIP 包含重复测试点文件：" + name);
			const chunks: Buffer[] = [];
			const stream = await zip.openReadStreamPromise(entry);
			for await (const chunk of stream) chunks.push(chunk);
			const bytes = Buffer.concat(chunks);
			if (crc32(bytes) !== entry.crc32) reject("ZIP 文件校验失败：" + name);
			try {
				point[part] = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
			} catch {
				reject(name + " 不是有效的 UTF-8 文本");
			}
		}
		if (!count) reject("ZIP 中没有测试点文件");
		for (const [id, point] of Object.entries(points))
			if (point.in === undefined) reject("ZIP 缺少与 " + id + ".out 配对的 " + id + ".in");
		return points;
	} catch (error) {
		if (error instanceof ProblemError) throw error;
		return reject("无法读取测试点 ZIP，请检查压缩包是否损坏或加密");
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
		if (id in d.cases && !replace) reject("同编号测试点 " + id + " 已存在，请确认是否替换");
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
			if (file.buffer.length > 4 * 1024 ** 2) reject("附件超过 4 MiB");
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
				const match = /^(\S+)\s+(.*?)\s*>\s*(\$|[1-9]\d*|\[[\d$,\s]+\])$/.exec(line);
				if (!match) reject("第 " + (i + 1) + " 行格式错误");
				const generator = key(match[1]);
				if (d.programs[generator]?.role !== "generator") reject("没有生成器 " + generator);
				const argv = generatorTokens(match[2].trim(), i + 1);
				const seed = generatorSeed(argv.pop() ?? "");
				if (argv.length > 16 || argv.some((a) => a.length > 100 || a.includes("\0")))
					reject("生成参数无效");
				const multi = match[3].startsWith("[");
				const targets = multi
					? match[3]
							.slice(1, -1)
							.split(",")
							.map((s) => s.trim())
					: [match[3]];
				if (targets.length > 200 || targets.some((v) => v !== "$" && !isPointNumber(v)))
					reject("第 " + (i + 1) + " 行的目标须为测试点编号或 $");
				const batch = multi ? randomUUID() : undefined;
				for (const [index, value] of targets.entries()) {
					while (Object.hasOwn(d.cases, String(next))) next++;
					const target = value === "$" ? String(next) : value;
					add(
						target,
						{
							source: "generated",
							generator,
							args: argv,
							seed,
							...(batch && { batch, outputIndex: index + 1 }),
						},
						replaceable.delete(target),
					);
				}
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
				d[lang] = Object.fromEntries(
					fields.map((k) => {
						const value = bounded(f[lang + "_" + k] ?? "");
						return [k, k === "title" || !value.trim() ? value.trim() : value];
					}),
				);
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
			for (const [id, p] of Object.entries(zip!)) add(id, p, f.replace === "on");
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
					seed: generatorSeed(f.seed),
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
			const group = bounded(f.group ?? "");
			if (
				group &&
				(tool !== "validator" ||
					Buffer.byteLength(group) > 128 ||
					Array.from(group).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127))
			)
				reject("validator 测试分组须为 YAML 中的有效组名");
			d.toolTests ??= {};
			d.toolTests[key(f.key)] = {
				tool,
				input: bounded(f.input),
				output: tool === "checker" ? bounded(f.output) : "",
				answer: tool === "checker" ? bounded(f.answer) : "",
				...(group && { group }),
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
			let program: Draft["programs"][string];
			if (sources?.length) {
				if (files.cpp || f.code?.trim() || ["interactor", "validator", "generator"].includes(role))
					reject("多文件上传用于一份参考解");
				const language = sourceLanguage(f.entry);
				if (!language) reject("请选择参考解的入口文件");
				const [main, ...extraFiles] = namedSources(sources, language, f.entry);
				program = { role, language, filename: main.name, code: main.source, extraFiles };
			} else {
				const code = files.cpp ? decode(files.cpp.buffer) : bounded(f.code);
				if (!code.trim()) reject("源码为空");
				const filename = f.filename ?? files.cpp?.originalname ?? f.source_name;
				const language =
					sourceLanguage(filename) ??
					reject("程序名须包含有效的源文件名和后缀：" + acceptedSourceExtensions);
				if (files.cpp && sourceLanguage(files.cpp.originalname) !== language)
					reject("程序名与上传文件的语言后缀须一致");
				program = { role, code, language, filename };
			}
			const id = programName(d.programs, role, f.key, program.filename, f.update_named === "on");
			d.programs[id] = program;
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
	// Measure imported files as UTF-8 data, independently of JSON escaping and other draft material.
	let importedBytes = 0;
	const cases: Draft["cases"] = {};
	for (const [id, point] of Object.entries(d.cases)) {
		if (point.source === "zip") {
			importedBytes += Buffer.byteLength(point.in ?? "") + Buffer.byteLength(point.out ?? "");
			cases[id] = { ...point, in: undefined, out: undefined };
		} else cases[id] = point;
	}
	if (importedBytes > zipSizeLimit) reject("草稿中 ZIP 导入的测试数据总量超过 10 MiB");
	if (Buffer.byteLength(JSON.stringify({ ...d, cases })) > 8 * 1024 ** 2) reject("草稿超过 8 MiB");
}
