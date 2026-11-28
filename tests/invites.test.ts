import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vite-plus/test";

const schema = readFileSync(new URL("../server/schema.sql", import.meta.url), "utf8");
test("创建及提升管理员均生成两个固定邀请码", () => {
	const db = new DatabaseSync(":memory:");
	try {
		db.exec(schema);
		db.exec("INSERT INTO users(id,name,password,admin) VALUES(1,'a','hash',1),(2,'b','hash',0)");
		const codes = () =>
			db.prepare("SELECT owner,code,external_code AS external FROM admin_invites ORDER BY owner").all();
		const original = codes();
		expect(original).toHaveLength(1);
		db.exec(
			"UPDATE users SET admin=1 WHERE id=2; INSERT INTO users(id,name,password,admin) VALUES(3,'c','hash',1)",
		);
		const assigned = codes();
		expect(assigned[0]).toEqual(original[0]);
		expect(new Set(assigned.flatMap((row) => [row.code, row.external])).size).toBe(6);
		db.exec("UPDATE users SET admin=0 WHERE id=2; UPDATE users SET admin=1 WHERE id=2");
		expect(codes()).toEqual(assigned);
	} finally {
		db.close();
	}
});

test("管理员命令可创建账号或直接提升原账号，重复执行保留凭据和邀请码", () => {
	const home = mkdtempSync(path.join(tmpdir(), "waaa-admin-"));
	const admin = (name: string, input = "") =>
		spawnSync(process.execPath, ["server/admin.ts", name], {
			env: { ...process.env, OJ_HOME: home },
			input,
			encoding: "utf8",
		});
	try {
		expect(admin("alice", "short").status).not.toBe(0);
		const created = admin("alice", "first-password\n");
		expect(created.status, created.stderr).toBe(0);
		const db = new DatabaseSync(path.join(home, "oj.sqlite"));
		try {
			const original = db.prepare("SELECT password,admin FROM users WHERE name='alice'").get()!;
			expect(original.admin).toBe(1);
			const member = db
				.prepare("INSERT INTO users(name,password) VALUES('bob',?)")
				.run(original.password);
			const promoted = admin("bob");
			expect(promoted.status, promoted.stderr).toBe(0);
			expect(db.prepare("SELECT id,password,admin FROM users WHERE name='bob'").get()).toEqual({
				id: member.lastInsertRowid,
				password: original.password,
				admin: 1,
			});
			const invites = db.prepare("SELECT code,external_code FROM admin_invites WHERE owner=?");
			const issued = invites.get(member.lastInsertRowid);
			expect(issued).toBeDefined();
			const repeated = admin("bob", "different-password\n");
			expect(repeated.status, repeated.stderr).toBe(0);
			expect(db.prepare("SELECT password FROM users WHERE name='bob'").get()?.password).toBe(
				original.password,
			);
			expect(invites.get(member.lastInsertRowid)).toEqual(issued);
		} finally {
			db.close();
		}
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});
