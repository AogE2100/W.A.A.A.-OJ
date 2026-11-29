// Exercise the built forms without changing the local site's problem sets.
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const home = mkdtempSync(path.join(tmpdir(), "oj-problem-picker-"));
process.env.OJ_HOME = home;
const { app } = await import("../server/web.ts");
const { run, all, db, blank, passwordHash } = await import("../server/store.ts");
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const addr = server.address();
assert(addr && typeof addr === "object");
const browser = await chromium.launch();
try {
	run("INSERT INTO users(id,name,password,admin) VALUES(1,'admin',?,1)", passwordHash("picker-pass"));
	for (const [index, title] of ["潮汐", "折线", "距离"].entries()) {
		const data = JSON.stringify({ ...blank(), zh: { title } });
		const id = index + 1;
		run("INSERT INTO problems(id,owner,rev,draft) VALUES(?,1,1,?)", id, data);
		const report = run(
			"INSERT INTO jobs(kind,problem,user,rev,payload,state,verified) VALUES('verify',?,1,1,?,'done',?)",
			id,
			data,
			data,
		).lastInsertRowid;
		const version = run(
			"INSERT INTO versions(problem,rev,data,report) VALUES(?,1,?,?)",
			id,
			data,
			report,
		);
		run("UPDATE problems SET published=? WHERE id=?", version.lastInsertRowid, id);
	}
	const page = await browser.newPage({ baseURL: "http://127.0.0.1:" + addr.port });
	await page.goto("/account/login");
	await page.getByLabel("账号", { exact: true }).fill("admin");
	await page.getByLabel("密码").fill("picker-pass");
	await page.getByRole("button", { name: "确认" }).click();
	await page.waitForURL((url) => !url.pathname.startsWith("/account/login"));

	for (const kind of ["比赛", "题单"]) {
		const contest = kind === "比赛";
		const route = contest ? "/contests" : "/lists";
		await page.goto(route);
		await page
			.locator("summary")
			.filter({ hasText: "创建" + kind })
			.click();
		await page.getByLabel(kind + "名称").fill("选题验收");
		if (contest) {
			const year = new Date().getFullYear() + 1;
			await page.getByLabel("开始时间").fill(year + "-06-01T10:00");
			await page.getByLabel("结束时间").fill(year + "-06-01T12:00");
		}
		const search = page.getByRole("combobox", { name: contest ? "搜索赛题" : "搜索题目" });
		await search.fill("潮");
		await page.getByRole("option", { name: /潮汐/ }).click();
		await search.fill("P1001");
		await search.press("ArrowDown");
		await search.press("Enter");
		await search.fill("距离");
		await search.press("Escape");
		await search.press("ArrowDown");
		await search.press("Enter");
		await page
			.getByRole("listitem")
			.filter({ hasText: "折线" })
			.getByRole("button", { name: "删除" })
			.click();
		await page
			.getByRole("listitem")
			.filter({ hasText: "距离" })
			.getByRole("button", { name: "上移" })
			.click();
		await page.getByRole("button", { name: "创建" + kind, exact: true }).click();
		await page.waitForURL("**" + route + "/1");
		const table = contest ? "contest_problems" : "list_problems";
		assert.deepEqual(
			all("SELECT problem FROM " + table + " ORDER BY position").map((row) => row.problem),
			[3, 1],
		);
	}
	console.log("PASS 比赛和题单均按搜索、删除及调整后的顺序创建");
} finally {
	await browser.close();
	server.closeAllConnections();
	await new Promise<void>((resolve) => server.close(() => resolve()));
	db.close();
	rmSync(home, { recursive: true, force: true });
}
