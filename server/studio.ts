import { randomBytes } from "node:crypto";
import type { Draft } from "../shared/problem.ts";
import { isPointNumber } from "../shared/problem.ts";
import { one, run, reject } from "./store.ts";

type Base = { id: number; rev: number; draft: string };
export function stagedDraft(base: Base, uid: number, stage?: string) {
	if (!stage) return base.draft;
	const row = one(
		"SELECT draft FROM studio_stages WHERE id=? AND problem=? AND owner=? AND rev=? AND expires>=unixepoch()",
		stage,
		base.id,
		uid,
		base.rev,
	);
	return String(row?.draft ?? reject("临时编辑已过期或不属于当前窗口，请重新打开工作台", 409));
}
export function stageEdit(base: Base, uid: number, d: Draft) {
	const stage = randomBytes(24).toString("hex");
	run(
		"INSERT INTO studio_stages VALUES(?,?,?,?,?,unixepoch()+86400)",
		stage,
		base.id,
		uid,
		base.rev,
		JSON.stringify(d),
	);
	return { stage, draft: d };
}
// Caller holds BEGIN IMMEDIATE from permission/revision checks through job creation.
export function commitDraft(base: Base, uid: number, raw: string, verify: boolean) {
	let snapshot = raw;
	if (verify) {
		const draft = JSON.parse(raw) as Draft;
		if (!Object.keys(draft.cases).every(isPointNumber)) reject("测试点编号须为正整数");
		if (draft.singleStatement) {
			// Keep the inactive translation in the author's draft only.
			draft[draft.default === "zh" ? "en" : "zh"] = {};
			snapshot = JSON.stringify(draft);
		}
	}
	if (!verify && base.draft === raw) return "/studio";
	const rev = base.rev + 1;
	run("UPDATE problems SET draft=?,rev=?,modified_at=unixepoch() WHERE id=?", raw, rev, base.id);
	if (!verify) return "/studio";
	const job = run(
		"INSERT INTO jobs(kind,problem,user,rev,payload) VALUES('verify',?,?,?,?)",
		base.id,
		uid,
		rev,
		snapshot,
	);
	return "/jobs/" + job.lastInsertRowid;
}
