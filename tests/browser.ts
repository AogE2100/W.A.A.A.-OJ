import { chromium } from "playwright";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";

process.env.OJ_HOME = mkdtempSync(path.join(os.tmpdir(), "waaa-browser-test-"));
const { app } = await import("../server/web.ts");
const { passwordHash, run } = await import("../server/store.ts");
const { imageId } = await import("../server/sandbox.ts");
imageId();
run("INSERT INTO users(name,password,author) VALUES('author',?,1)", passwordHash("test-1234"));
run("INSERT INTO invites VALUES('browser-test')");
const browser = await chromium.launch();
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
assert(address && typeof address === "object");
const base = "http://127.0.0.1:" + address.port;
const worker = spawn(process.execPath, ["--import", "vite-plus/register", "server/worker.ts"], {
	env: process.env,
	stdio: "inherit",
});
try {
	const page = await browser.newPage();
	await page.goto(base + "/account/login");
	await page.getByLabel("账号", { exact: true }).fill("author");
	await page.getByLabel("密码").fill("test-1234");
	await page.getByRole("button", { name: "确认" }).click();
	await page.getByRole("button", { name: "新建题目" }).click();
	const studio = page.url();
	const form = (action: string) =>
		page.locator("form").filter({ has: page.locator('input[name="action"][value="' + action + '"]') });
	await form("statement").locator('[name="zh_title"]').fill("整数平方");
	await form("statement").locator('[name="zh_body"]').fill("输出 n 的平方。");
	await form("statement").locator('[name="en_title"]').fill("Integer square");
	await form("statement").locator("button").click();
	for (const [role, key, file] of [
		["main", "main", "main.cpp"],
		["validator", "validator", "validator.cpp"],
		["WA", "misses-zero", "misses-zero.cpp"],
		["AC", "other", "alternative.cpp"],
		["generator", "gen", "generator.cpp"],
	]) {
		await form("program").locator("[name=role]").selectOption(role);
		await form("program").locator("[name=key]").fill(key);
		await form("program")
			.locator("[name=cpp]")
			.setInputFiles("example/" + file);
		await form("program").locator("button").click();
	}
	await form("zip").locator("[name=archive]").setInputFiles("example/ordinary.zip");
	await form("zip").locator("button").click();
	await form("point").locator("[name=key]").fill("invalid");
	await form("point").locator("[name=input_file]").setInputFiles("example/invalid.in");
	await form("point").locator("button").click();
	async function verify(text: string) {
		await form("verify").locator("button").click();
		await page.getByText(text, { exact: true }).first().waitFor({ timeout: 120000 });
		await page.getByRole("link", { name: "返回工作台" }).click();
	}
	await verify("输入非法");
	assert.equal(await form("publish").count(), 0);
	await page
		.locator("details")
		.filter({ has: page.locator("summary", { hasText: "invalid · upload" }) })
		.locator("summary")
		.click();
	await form("delete_case").getByRole("button", { name: "删除测试点" }).filter({ visible: true }).click();
	await verify("覆盖不足");
	assert.equal(await form("publish").count(), 0);
	await form("generate").locator("[name=key]").fill("zero");
	await form("generate").locator("[name=generator]").selectOption("gen");
	await form("generate").locator("[name=args]").fill('["0"]');
	await form("generate").locator("[name=seed]").fill("42");
	await form("generate").locator("button").click();
	await verify("验题通过");
	await form("publish").locator("button").click();
	const published = page.url();
	assert(published.includes("/p/"));
	const player = await browser.newPage();
	await player.goto(base + "/account/register");
	await player.getByLabel("账号", { exact: true }).fill("player");
	await player.getByLabel("密码").fill("test-5678");
	await player.getByLabel("邀请码").fill("browser-test");
	await player.getByRole("button", { name: "确认" }).click();
	await player.getByRole("link", { name: "整数平方" }).click();
	await player.getByText("English", { exact: true }).click();
	await player.getByRole("heading", { name: "Integer square" }).waitFor();
	await player.getByText("输出 n 的平方。", { exact: true }).waitFor();
	assert.equal(await player.locator("textarea").count(), 0);
	await player.getByRole("link", { name: "提交代码" }).click();
	await player.locator("[name=cpp]").setInputFiles("example/main.cpp");
	await player.getByRole("button", { name: "提交评测" }).click();
	await player.getByRole("heading", { name: "AC", exact: true }).waitFor({ timeout: 120000 });
	assert.equal((await player.goto(studio))?.status(), 403);
	console.log("PASS Chromium 网页建题、双语预览、上传、两次拒发、生成补点、自助发布、选手注册并提交 AC");
} finally {
	await browser.close();
	worker.kill();
	if (worker.exitCode === null && worker.signalCode === null) await once(worker, "exit");
	server.closeAllConnections();
	server.close();
	rmSync(process.env.OJ_HOME!, { recursive: true, force: true });
}
