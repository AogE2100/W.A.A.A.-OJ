import { isPointNumber, type Draft } from "../shared/problem.ts";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const home = path.resolve(process.env.OJ_HOME || "instance");
mkdirSync(home, { recursive: true, mode: 0o700 });
export const db = new DatabaseSync(path.join(home, "oj.sqlite"));
db.exec("PRAGMA busy_timeout=15000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;");
db.exec(readFileSync(new URL("schema.sql", import.meta.url), "utf8"));
export function tx<T>(work: () => T): T {
	db.exec("BEGIN IMMEDIATE");
	try {
		const value = work();
		db.exec("COMMIT");
		return value;
	} catch (e) {
		db.exec("ROLLBACK");
		throw e;
	}
}
export const one = (sql: string, ...args: SQLInputValue[]) => db.prepare(sql).get(...args);
export const all = (sql: string, ...args: SQLInputValue[]) => db.prepare(sql).all(...args);
export const run = (sql: string, ...args: SQLInputValue[]) => db.prepare(sql).run(...args);
export const secret = tx(() => {
	for (const [table, column] of [
		["problems", "external_open"],
		["teams", "disbanded"],
		["contest_settings", "external_open"],
		["contest_settings", "released"],
	]) {
		if (!one("SELECT 1 FROM pragma_table_info(?) WHERE name=?", table, column))
			db.exec(
				`ALTER TABLE ${table} ADD COLUMN ${column} INTEGER NOT NULL DEFAULT 0 CHECK(${column} IN (0,1))`,
			);
	}
	if (!one("SELECT 1 FROM pragma_table_info('users') WHERE name='external'"))
		db.exec("ALTER TABLE users ADD COLUMN external INTEGER NOT NULL DEFAULT 0 CHECK(external IN (0,1))");
	if (!one("SELECT 1 FROM pragma_table_info('problems') WHERE name='modified_at'"))
		db.exec("ALTER TABLE problems ADD COLUMN modified_at INTEGER");
	// A new draft revision requires a fresh verification before public inputs can be released.
	run(`UPDATE problems SET draft=json_set(json_remove(draft,'$.answerProgram'),'$.submissionType','answers'),
		rev=rev+1 WHERE json_extract(draft,'$.answerProgram')=1 AND json_extract(draft,'$.submissionType') IS NULL`);
	if (!one("SELECT 1 FROM settings"))
		run("INSERT INTO settings VALUES(?)", randomBytes(48).toString("hex"));
	return String(one("SELECT secret FROM settings")!.secret);
});
export function verifiedVersion(pid: number, rev: number, reportId: number | null) {
	const report = one(
		`SELECT verified FROM jobs WHERE problem=? AND rev=? AND kind='verify' AND verified IS NOT NULL
		AND (? IS NULL OR id=?) ORDER BY id DESC LIMIT 1`,
		pid,
		rev,
		reportId,
		reportId,
	);
	if (!report) reject("P" + pid + " 的验题报告未通过或与当前修订不符", 409);
	const verified = String(report.verified);
	if (!Object.keys((JSON.parse(verified) as Draft).cases).every(isPointNumber))
		reject("请先在测试数据页为旧名称测试点设置数字编号");
	run("INSERT OR IGNORE INTO versions(problem,rev,data) VALUES(?,?,?)", pid, rev, verified);
	return Number(one("SELECT id FROM versions WHERE problem=? AND rev=?", pid, rev)!.id);
}
export function passwordHash(password: string, salt = randomBytes(16).toString("hex")) {
	return salt + ":" + scryptSync(password, salt, 64).toString("hex");
}
export function matches(password: string, hash: string) {
	return timingSafeEqual(Buffer.from(hash), Buffer.from(passwordHash(password, hash.split(":")[0])));
}
const icpcPolicy = readFileSync(new URL("../judge/presets/icpc.yaml", import.meta.url), "utf8");
export const blank = (): Draft => ({
	policy: icpcPolicy,
	default: "zh",
	zh: {},
	en: {},
	tags: "",
	samples: [],
	time: 2,
	memory: 128,
	programs: {},
	cases: {},
});
export const fields = ["title", "body", "input", "output", "explanation", "attachments"];
export function localized(d: Draft, lang: unknown) {
	const first = d[lang === "en" || lang === "zh" ? lang : d.default];
	return Object.fromEntries(fields.map((k) => [k, first[k] || d[d.default][k] || ""]));
}
export class ProblemError extends Error {
	status: number;
	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}
export function reject(message: string, status = 400): never {
	throw new ProblemError(status, message);
}
