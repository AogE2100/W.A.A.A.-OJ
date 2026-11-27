import yauzl from "yauzl";
import type { Draft, Point, Role } from "../shared/problem.ts";
import { sampleLines, type SampleGrouping } from "../shared/sample.ts";
import { fields, reject } from "./store.ts";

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
function key(s: string) {
	if (!/^[A-Za-z0-9_-]{1,48}$/.test(s) || s in Object.prototype || !s) reject("编号无效");
	return s;
}
function integer(s: string, min: number, max: number) {
	const n = Number(s);
	if (!s || !Number.isSafeInteger(n) || n < min || n > max) reject("整数超出范围");
	return n;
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
						const p = (points[key(m[1])] ??= { source: "zip" });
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
		return reject("ZIP 无效，请检查大小、重名及 .in/.out 配对");
	} finally {
		zip.close();
	}
}
function configureSamples(d: Draft, f: Record<string, string>) {
	if (f.sample_mode === "lines") {
		delete d.sampleGrouping;
		return;
	}
	let grouping: SampleGrouping | undefined = d.sampleGrouping;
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
	const inputs = sampleLines(d.sample_in);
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
	const outputs = sampleLines(d.sample_out);
	if (outputCount !== outputs.length)
		reject(`样例输出有 ${outputs.length} 行，分组配置共 ${outputCount} 行`);
	d.sampleGrouping = grouping;
}
export function edit(
	d: Draft,
	f: Record<string, string>,
	files: Record<string, Buffer>,
	zip?: Record<string, Point>,
) {
	const add = (id: string, p: Point, replace = false) => {
		key(id);
		if (id in d.cases && !replace) reject("同名点需要明确替换");
		d.cases[id] = p;
		if (Object.keys(d.cases).length > 64) reject("最多 64 个测试点");
	};
	switch (f.action) {
		case "statement":
			if (f.default !== "zh" && f.default !== "en") reject("默认语言无效");
			for (const lang of ["zh", "en"] as const)
				d[lang] = Object.fromEntries(fields.map((k) => [k, bounded(f[lang + "_" + k] ?? "").trim()]));
			Object.assign(d, {
				default: f.default,
				tags: bounded(f.tags),
				sample_in: bounded(f.sample_in),
				sample_out: bounded(f.sample_out),
				time: integer(f.time, 1, 10),
				memory: integer(f.memory, 32, 512),
			});
			configureSamples(d, f);
			break;
		case "point":
			add(
				f.key,
				{
					source: "upload",
					in: decode(files.input_file),
					...(files.output_file && { out: decode(files.output_file) }),
				},
				f.replace === "on",
			);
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
		case "program": {
			const role = f.role as Role;
			if (!["main", "validator", "generator", "AC", "WA"].includes(role)) reject("无效程序用途");
			const id = role === "main" || role === "validator" ? role : key(f.key);
			if (["main", "validator"].includes(id) && id !== role) reject("程序名保留");
			const code = files.cpp ? decode(files.cpp) : bounded(f.code);
			if (!code.trim()) reject("源码为空");
			d.programs[id] = { role, code };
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
