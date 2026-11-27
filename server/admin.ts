import { readFileSync } from "node:fs";
import { passwordHash, run } from "./store.ts";
const name = process.argv[2];
const password = readFileSync(0, "utf8").replace(/\r?\n$/, "");
if (!name || name.length > 48 || password.length < 8 || password.length > 256)
	throw Error("提供账号参数和 8–256 位标准输入密码");
run("INSERT INTO users(name,password,admin) VALUES(?,?,1)", name, passwordHash(password));
console.log("已创建管理员", name);
