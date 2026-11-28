import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vite-plus/test";

test("空目录首次建库，重启保留数据，格式不符时拒绝启动", () => {
	const home = mkdtempSync(path.join(tmpdir(), "waaa-format-"));
	const start = () =>
		spawnSync(process.execPath, ["--input-type=module", "-e", 'import "./server/store.ts"'], {
			env: { ...process.env, OJ_HOME: home },
			encoding: "utf8",
		});
	try {
		expect(start().status).toBe(0);
		const db = new DatabaseSync(path.join(home, "oj.sqlite"));
		try {
			const secret = db.prepare("SELECT secret FROM settings").get();
			db.exec("INSERT INTO users(name,password) VALUES('member','hash')");
			expect(start().status).toBe(0);
			expect(db.prepare("SELECT secret FROM settings").all()).toEqual([secret]);
			for (const version of [0, 2]) {
				db.exec("PRAGMA user_version=" + version);
				const result = start();
				expect(result.status).not.toBe(0);
				expect(db.prepare("PRAGMA user_version").get()?.user_version).toBe(version);
				expect(db.prepare("SELECT name FROM users").all()).toEqual([{ name: "member" }]);
			}
		} finally {
			db.close();
		}
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});
