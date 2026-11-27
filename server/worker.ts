import { DatabaseSync } from "node:sqlite";
import { setTimeout as sleep } from "node:timers/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Draft } from "../shared/problem.ts";
import { home, one, run, tx } from "./store.ts";
import { verify, submit } from "./judge.ts";
import { Sandbox, imageId } from "./sandbox.ts";

const legacyFilter =
	" AND kind='submit' AND version IN (SELECT id FROM versions WHERE json_extract(data,'$.engine') IS NULL)";
export function processOne() {
	const j = tx(() => {
		const job = one("SELECT * FROM jobs WHERE state='queued'" + legacyFilter + " ORDER BY id LIMIT 1");
		if (job) run("UPDATE jobs SET state='running' WHERE id=?", job.id);
		return job;
	});
	if (!j) return false;
	let result: object,
		verified = null;
	try {
		if (j.kind === "verify") {
			const d: Draft = JSON.parse(String(j.payload));
			d.image = imageId();
			d.checker ??= { kind: "lcmp" };
			const report = verify(new Sandbox(d.image), d);
			result = report;
			if (report.passed) verified = JSON.stringify(d);
		} else {
			const v = one("SELECT data FROM versions WHERE id=?", j.version)!;
			const d: Draft = JSON.parse(String(v.data));
			result = submit(new Sandbox(d.image!), d, JSON.parse(String(j.payload)));
		}
	} catch (e) {
		console.error("job", j.id, e);
		result = { verdict: "JE", detail: "评测基础设施异常" };
	}
	run(
		"UPDATE jobs SET state='done',result=?,verified=? WHERE id=?",
		JSON.stringify(result),
		verified,
		j.id,
	);
	return true;
}
if (path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	// A separate SQLite file provides an OS-released singleton lock across crashes.
	const lock = new DatabaseSync(path.join(home, "worker-lock.sqlite"));
	lock.exec("BEGIN EXCLUSIVE");
	try {
		imageId();
		run("UPDATE jobs SET state='queued' WHERE state='running'" + legacyFilter);
		while (true) if (!processOne()) await sleep(400);
	} finally {
		lock.close();
	}
}
