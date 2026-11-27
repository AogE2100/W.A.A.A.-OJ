import { Sandbox, type Verdict } from "./sandbox.ts";
import type { Draft, Point } from "../shared/problem.ts";

const normalized = (value: string) => value.trim().split(/\s+/u).join(" ");
function compare(output: Buffer, answer: string): Verdict {
	try {
		return normalized(new TextDecoder("utf8", { fatal: true }).decode(output)) === normalized(answer)
			? "AC"
			: "WA";
	} catch {
		return "WA";
	}
}
function checkOutput(box: Sandbox, checker: Buffer | undefined, point: Point, output: Buffer) {
	return checker
		? box.check(checker, point.in!, output, point.out!)
		: { status: compare(output, point.out!), detail: "" };
}
function judgeOne(box: Sandbox, binary: Buffer, point: Point, d: Draft, checker?: Buffer) {
	const r = box.run(binary, point.in!, d);
	return r.status === "OK" ? checkOutput(box, checker, point, r.out) : r;
}
export function submit(box: Sandbox, d: Draft, source: Parameters<Sandbox["compile"]>[0]) {
	const compiled = box.compile(source);
	if (compiled.status !== "OK")
		return { verdict: compiled.status, detail: compiled.status === "CE" ? compiled.detail : "" };
	const checker = d.checker && box.compileChecker(d.checker);
	if (checker && checker.status !== "OK") return { verdict: "JE", detail: "题目检查器编译失败" };
	const points = d.checker ? Object.keys(d.cases).sort() : Object.keys(d.cases);
	for (const key of points) {
		const { status: verdict } = judgeOne(box, compiled.out, d.cases[key], d, checker?.out);
		if (verdict !== "AC") return { verdict };
	}
	return { verdict: "AC" };
}
export function verify(box: Sandbox, d: Draft) {
	const rows: { program: string; point: string; expected: string; actual: string; detail: string }[] = [];
	const add = (program: string, point: string, expected: string, actual: string, detail = "") =>
		rows.push({ program, point, expected, actual, detail });
	const fail = (program: string, k: string, expected: string, actual: string, detail = "") => {
		add(program, k, expected, actual, detail);
		return { passed: false, rows };
	};
	if (
		!d[d.default].title ||
		!d[d.default].body ||
		!Object.keys(d.cases).length ||
		!d.programs.main ||
		!d.programs.validator ||
		!Object.values(d.programs).some((p) => p.role === "WA")
	)
		return fail("配置", "—", "可验题", "缺默认标题、题面、测试点、主标程、validator 或 WA 程序");
	const checker = d.checker && box.compileChecker(d.checker);
	if (checker && checker.status !== "OK")
		return fail("checker", "编译", "OK", checker.status, checker.detail);
	const bins: Record<string, Buffer> = {};
	for (const [id, p] of Object.entries(d.programs)) {
		const r = box.compile(p.code);
		if (r.status !== "OK") return fail(id, "编译", "OK", r.status, r.detail);
		bins[id] = r.out;
	}
	for (const [k, p] of Object.entries(d.cases)) {
		if (p.source === "generated") {
			const gen = p.generator!;
			if (d.programs[gen]?.role !== "generator") return fail(gen, k, "生成输入", "生成器缺失");
			const r = box.run(bins[gen], "", d, [...p.args!, p.seed!]);
			if (r.status !== "OK") return fail(gen, k, "OK", r.status, r.detail);
			try {
				p.in = new TextDecoder("utf8", { fatal: true }).decode(r.out);
			} catch {
				return fail(gen, k, "UTF-8", "编码错误");
			}
		}
		const check = box.run(bins.validator, p.in!, d);
		if (check.status !== "OK")
			return fail(
				"validator",
				k,
				"OK",
				check.status === "RE" ? "输入非法" : check.status,
				check.detail,
			);
		const r = box.run(bins.main, p.in!, d);
		if (r.status !== "OK") return fail("main", k, "AC", r.status, r.detail);
		if (p.out !== undefined) {
			const checked = checkOutput(box, checker?.out, p, r.out);
			if (checked.status !== "AC") return fail("main", k, "AC", checked.status, checked.detail);
		}
		try {
			p.out ??= new TextDecoder("utf8", { fatal: true }).decode(r.out);
		} catch {
			return fail("main", k, "UTF-8", "编码错误");
		}
	}
	let passed = true;
	for (const [id, p] of Object.entries(d.programs)) {
		if (p.role === "validator" || p.role === "generator") continue;
		const expected = p.role === "main" ? "AC" : p.role;
		let verdict: Verdict = "AC";
		for (const [k, point] of Object.entries(d.cases)) {
			const { status: actual, detail } = judgeOne(box, bins[id], point, d, checker?.out);
			add(id, k, expected, actual, detail);
			if (verdict === "AC" || (verdict === "WA" && actual !== "AC")) verdict = actual;
		}
		add(id, "整题", expected, verdict, expected === "WA" && verdict === "AC" ? "覆盖不足" : "");
		if (expected !== verdict) passed = false;
	}
	return { passed, rows };
}
