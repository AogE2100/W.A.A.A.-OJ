import { readFileSync } from "node:fs";
import { one, passwordHash, run, tx } from "./store.ts";

const name = process.argv[2];
if (!name || name.length > 48) throw Error("请提供 1–48 个字符的账号名");

const existing = tx(() => {
	const user = one("SELECT id,admin FROM users WHERE name=?", name);
	if (!user) return;
	if (user.admin) return "账号已是管理员";
	run("UPDATE users SET admin=1 WHERE id=?", user.id);
	return "已提升为管理员";
});

if (existing) {
	console.log(existing, name);
} else {
	const password = readFileSync(0, "utf8").replace(/\r?\n$/, "");
	if (password.length < 8 || password.length > 256) throw Error("请从标准输入提供 8–256 位密码");
	const created = run(
		"INSERT INTO users(name,password,admin) VALUES(?,?,1) ON CONFLICT(name) DO NOTHING",
		name,
		passwordHash(password),
	);
	if (!created.changes) throw Error("输入密码期间该账号已被创建，请核对账号后重新运行命令");
	console.log("已创建管理员", name);
}
