import { isPointNumber, type Draft } from "../shared/problem.ts";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const home = path.resolve(process.env.OJ_HOME || "instance");
mkdirSync(home, { recursive: true, mode: 0o700 });
export const db = new DatabaseSync(path.join(home, "oj.sqlite"));
db.exec("PRAGMA busy_timeout=15000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;");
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
	const version = one("PRAGMA user_version")!.user_version;
	if (version === 0 && !one("SELECT 1 FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*'"))
		db.exec(readFileSync(new URL("schema.sql", import.meta.url), "utf8"));
	else if (version !== 1) throw Error("数据库格式不匹配，请将 OJ_HOME 指向本站数据库或空目录");
	// Add the homepage board to existing format-1 databases as well as fresh installations.
	db.exec(`CREATE TABLE IF NOT EXISTS announcements(
		id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, body TEXT NOT NULL,
		published INTEGER NOT NULL DEFAULT (unixepoch()))`);
	if (!one("SELECT 1 FROM settings"))
		run("INSERT INTO settings VALUES(?)", randomBytes(48).toString("hex"));
	return String(one("SELECT secret FROM settings")!.secret);
});
export function verifiedVersion(pid: number, rev: number, reportId: number | null) {
	const report = one(
		`SELECT j.id,j.state,j.verified FROM jobs j JOIN problems p ON p.id=j.problem
		WHERE j.problem=? AND p.rev=? AND j.rev=p.rev AND j.kind='verify' ORDER BY j.id DESC LIMIT 1`,
		pid,
		rev,
	);
	if (
		!report ||
		report.state !== "done" ||
		!report.verified ||
		(reportId !== null && report.id !== reportId)
	)
		reject("只能发布当前草稿最新且已通过的验题报告", 409);
	const verified = String(report.verified);
	if (!Object.keys((JSON.parse(verified) as Draft).cases).every(isPointNumber))
		reject("测试点编号须为正整数");
	const existing = one("SELECT id FROM versions WHERE report=?", report.id);
	if (existing) return Number(existing.id);
	return Number(
		run("INSERT INTO versions(problem,rev,data,report) VALUES(?,?,?,?)", pid, rev, verified, report.id)
			.lastInsertRowid,
	);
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
