import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const home = mkdtempSync(path.join(tmpdir(), "waaa-announcements-"));
process.env.OJ_HOME = home;
const { app } = await import("../server/web.ts");
const { db, run, passwordHash } = await import("../server/store.ts");
const password = "announcement-test";
for (const [name, admin] of [
	["admin", 1],
	["reader", 0],
] as const)
	run("INSERT INTO users(name,password,admin) VALUES(?,?,?)", name, passwordHash(password), admin);
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
assert(address && typeof address === "object");
const baseURL = "http://127.0.0.1:" + address.port;
const browser = await chromium.launch();
try {
	const admin = await browser.newPage({ baseURL });
	const reader = await browser.newPage({ baseURL });
	await admin.goto("/account/login");
	await admin.getByLabel("账号", { exact: true }).fill("admin");
	await admin.getByLabel("密码").fill(password);
	await admin.getByRole("button", { name: "确认" }).click();
	await admin.getByRole("link", { name: "主页", exact: true }).click();
	await admin.getByText("发布公告", { exact: true }).click();
	await admin.getByLabel("标题", { exact: true }).fill("周末训练安排");
	await admin.getByLabel("正文", { exact: true }).fill("   ");
	await admin.getByRole("button", { name: "发布", exact: true }).click();
	await admin.getByRole("alert").waitFor();
	await admin.getByLabel("正文", { exact: true }).fill("请在九点前完成报名。");
	await admin.getByRole("button", { name: "发布", exact: true }).click();
	await admin.getByText("周末训练安排").click();
	await reader.goto("/");
	await reader.getByText("周末训练安排").click();
	await reader.getByText("请在九点前完成报名。").waitFor();
	const api = reader.request;
	const session = async () => await (await api.get("/api/")).json();
	const id = (await session()).data.announcements.items[0].id;
	for (const name of ["", "reader"]) {
		if (name)
			await api.post("/api/account/login", {
				form: { name, password, token: (await session()).token },
			});
		const { token, user } = await session();
		assert.equal(user?.name ?? "", name);
		for (const action of ["publish", "delete"])
			assert.equal(
				(
					await api.post("/api/announcements", {
						form: { action, id, title: "未授权", body: "未授权", token },
					})
				).status(),
				403,
			);
		assert.deepEqual(
			(await session()).data.announcements.items.map((a: { title: string }) => a.title),
			["周末训练安排"],
		);
	}
	await admin.getByText("删除公告", { exact: true }).click();
	await admin.getByRole("button", { name: "确认删除" }).click();
	await admin.getByText("暂无已发布的公告。").waitFor();
	await reader.reload();
	await reader.getByText("暂无已发布的公告。").waitFor();
	console.log("公告发布、读取、无效输入恢复、权限与删除通过");
} finally {
	await browser.close();
	server.closeAllConnections();
	await new Promise<void>((resolve) => server.close(() => resolve()));
	db.close();
	rmSync(home, { recursive: true, force: true });
}
