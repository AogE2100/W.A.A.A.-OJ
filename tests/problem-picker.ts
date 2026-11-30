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

	await page.goto("/p/1001");
	for (const scope of ["对外开放", "仅内部成员"]) {
		const access = page.getByRole("combobox", { name: "题目开放范围" });
		await access.click();
		await page.getByRole("option", { name: scope }).click();
		await page.getByRole("button", { name: "保存范围" }).click();
		await page.getByRole("alert").filter({ hasText: "题目开放范围已保存" }).waitFor();
		await page.reload();
		assert.equal((await access.innerText()).trim(), scope);
	}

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
	const baseURL = new URL(page.url()).origin;
	const token = (await (await page.request.get("/api/lists")).json()).token;
	const start = Math.floor(Date.now() / 1000) + 3600;
	const created = await page.request.post("/api/contests", {
		form: {
			token,
			name: "公开训练",
			starts: start,
			ends: start + 3600,
			problems: "1000",
			externalOpen: "1",
		},
		maxRedirects: 0,
	});
	assert.equal(created.status(), 303);
	run("UPDATE problems SET external_open=1 WHERE number=1000");
	const guest = await browser.newPage({ baseURL });
	await guest.goto("/contests");
	await guest.getByRole("link", { name: "公开训练" }).waitFor();
	assert.equal(await guest.getByRole("link", { name: "选题验收" }).count(), 0);
	assert.equal(await guest.getByRole("link", { name: "题单", exact: true }).count(), 0);
	assert.equal(await guest.getByRole("link", { name: "提交", exact: true }).count(), 0);
	await guest.getByRole("link", { name: "公开训练" }).click();
	await guest.getByRole("heading", { name: "公开训练" }).waitFor();
	assert.equal((await guest.request.get("/api/contests/1")).status(), 404);
	await guest.getByRole("link", { name: "题库", exact: true }).click();
	await guest.getByRole("link", { name: "潮汐", exact: true }).waitFor();
	assert.equal(await guest.getByRole("link", { name: "折线", exact: true }).count(), 0);
	assert.equal((await guest.request.get("/api/p/1001")).status(), 404);
	for (const path of ["/lists", "/lists/1", "/history"]) {
		assert.equal((await guest.request.get("/api" + path)).status(), 401);
		await guest.goto(path);
		await guest.waitForURL("**/account/login?reason=required");
	}
	run("INSERT INTO users(name,password,external) VALUES('reader',?,1)", passwordHash("reader-pass"));
	await guest.getByLabel("账号", { exact: true }).fill("reader");
	await guest.getByLabel("密码").fill("reader-pass");
	await guest.getByRole("button", { name: "确认" }).click();
	await guest.waitForURL("**/contests");
	await guest.getByRole("link", { name: "题单", exact: true }).click();
	await guest.getByRole("cell", { name: "公开", exact: true }).waitFor();
	await guest.getByRole("link", { name: "选题验收" }).click();
	await guest.getByRole("link", { name: "潮汐" }).waitFor();
	assert.equal(await guest.getByRole("link", { name: "距离" }).count(), 0);
	const readerToken = (await (await guest.request.get("/api/lists/1")).json()).token;
	const denied = await guest.request.post("/api/lists/1", {
		form: { token: readerToken, action: "delete", rev: 1 },
	});
	assert.equal(denied.status(), 403);
	await guest.close();

	const editList = page.getByText("编辑题单", { exact: true });
	await editList.click();
	const selected = page.locator("ol").getByRole("listitem");
	assert.deepEqual(await selected.locator(".selected-row > span").allTextContents(), [
		"P1002 距离",
		"P1000 潮汐",
	]);
	await selected.filter({ hasText: "潮汐" }).getByRole("button", { name: "删除" }).click();
	await page.getByRole("combobox", { name: "搜索题目" }).fill("折线");
	await page.getByRole("option", { name: /折线/ }).click();
	await selected.filter({ hasText: "折线" }).getByRole("button", { name: "上移" }).click();
	const save = page.getByRole("button", { name: "保存题单" });
	const saveBox = await save.boundingBox();
	const deleteBox = await page.getByRole("button", { name: "删除题单" }).boundingBox();
	assert.ok(
		saveBox &&
			deleteBox &&
			(deleteBox.x > saveBox.x + saveBox.width || deleteBox.y > saveBox.y + saveBox.height),
	);
	await save.click();
	await page.getByRole("link", { name: "折线" }).waitFor();
	assert.deepEqual(await page.getByRole("table").getByRole("link").allTextContents(), ["折线", "距离"]);
	await editList.click();
	page.once("dialog", (dialog) => dialog.dismiss());
	await page.getByRole("button", { name: "删除题单" }).click();
	const stale = await page.request.post("/api/lists/1", { form: { token, action: "delete", rev: 0 } });
	assert.equal(stale.status(), 409);
	assert.equal((await (await page.request.get("/api/lists/1")).json()).data.problems.length, 2);
	page.once("dialog", (dialog) => dialog.accept());
	await page.getByRole("button", { name: "删除题单" }).click();
	await page.waitForURL("**/lists");
	await page.getByText("暂无可查看的题单").waitFor();
	assert.equal((await page.request.get("/api/lists/1")).status(), 404);
	assert.equal((await page.request.get("/api/p/1000")).status(), 200);
	const replacement = await page.request.post("/api/lists", {
		form: { token, title: "新题单", problems: "1000" },
		maxRedirects: 0,
	});
	assert.equal(replacement.status(), 303);
	assert.equal((await page.request.get("/api/lists/1")).status(), 404);
	console.log("PASS 比赛与题单选题、访客可见范围、题单登录和删除");
} finally {
	await browser.close();
	server.closeAllConnections();
	await new Promise<void>((resolve) => server.close(() => resolve()));
	db.close();
	rmSync(home, { recursive: true, force: true });
}
