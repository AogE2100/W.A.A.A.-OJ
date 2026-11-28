import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vite-plus/test";

const schema = readFileSync(new URL("../server/schema.sql", import.meta.url), "utf8");
test("迁移移除旧码，现有和新任管理员各有两个固定邀请码", () => {
	const db = new DatabaseSync(":memory:");
	try {
		db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT, password TEXT, admin INTEGER, author INTEGER);
			CREATE TABLE invites(code TEXT PRIMARY KEY);
			CREATE TABLE admin_invites(owner INTEGER PRIMARY KEY REFERENCES users(id),code TEXT UNIQUE DEFAULT (hex(randomblob(16))));
			INSERT INTO invites VALUES('old-code');
			INSERT INTO users(id,admin) VALUES(1,1),(2,0); INSERT INTO admin_invites VALUES(1,'waaa-original');`);
		db.exec(schema);
		const codes = () =>
			db
				.prepare(
					"SELECT owner,i.code,e.code AS external FROM admin_invites i JOIN admin_external_invites e USING(owner) ORDER BY owner",
				)
				.all();
		const original = codes();
		expect(original).toHaveLength(1);
		expect(original[0].code).toBe("waaa-original");
		expect(db.prepare("SELECT name FROM sqlite_schema WHERE name='invites'").get()).toBeUndefined();
		db.exec("UPDATE users SET admin=1 WHERE id=2; INSERT INTO users(id,admin) VALUES(3,1)");
		const assigned = codes();
		expect(assigned[0]).toEqual(original[0]);
		expect(new Set(assigned.flatMap((row) => [row.code, row.external])).size).toBe(6);
		db.exec("UPDATE users SET admin=0 WHERE id=2; UPDATE users SET admin=1 WHERE id=2");
		db.exec(schema);
		expect(codes()).toEqual(assigned);
	} finally {
		db.close();
	}
});
