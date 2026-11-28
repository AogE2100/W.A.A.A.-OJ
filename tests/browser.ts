import { once } from "node:events";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";

async function site() {
	process.env.OJ_HOME = mkdtempSync(path.join(os.tmpdir(), "waaa-browser-test-"));
	const { app } = await import("../server/web.ts");
	const { passwordHash, run } = await import("../server/store.ts");
	run("INSERT INTO users(name,password,author) VALUES('author',?,1)", passwordHash("test-1234"));
	run("INSERT INTO users(name,password,admin) VALUES('inviter',?,1)", passwordHash("test-1234"));
	const server = app.listen(Number(process.env.OJ_TEST_PORT || 0), "127.0.0.1");
	await once(server, "listening");
	const address = server.address();
	assert(address && typeof address === "object");
	const base = "http://127.0.0.1:" + address.port;
	const worker = spawn(process.execPath, ["server/launch-worker.ts"], {
		env: process.env,
		stdio: "inherit",
	});
	return {
		base,
		async close() {
			worker.kill();
			if (worker.exitCode === null && worker.signalCode === null) await once(worker, "exit");
			server.closeAllConnections();
			server.close();
			rmSync(process.env.OJ_HOME!, { recursive: true, force: true });
		},
	};
}
const fixture = process.env.OJ_TEST_URL ? undefined : await site();
const base = process.env.OJ_TEST_URL ?? fixture!.base;
if (process.argv.includes("--serve")) {
	console.log(base);
	await Promise.race([once(process, "SIGTERM"), once(process, "SIGINT")]);
	await fixture!.close();
} else {
	const { chromium } = await import("playwright");
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		await page.goto(base + "/account/login");
		await page.getByLabel("账号", { exact: true }).fill("author");
		await page.getByLabel("密码").fill("test-1234");
		await page.getByRole("button", { name: "确认" }).click();
		await page.goto(base + "/teams");
		await page.locator("details summary").click();
		await page.getByLabel("队名", { exact: true }).fill("浏览器验收队");
		await page.getByRole("button", { name: "创建队伍", exact: true }).click();
		await page.getByRole("heading", { name: "浏览器验收队" }).waitFor();
		await page.getByRole("button", { name: "邀请", exact: true }).click();
		const teammate = page.getByLabel("队友账号");
		await teammate.fill("不存在的验收账号");
		await page.getByRole("button", { name: "发送邀请" }).click();
		await page.getByRole("alert").filter({ hasText: "账号不存在" }).waitFor();
		assert.equal(await teammate.inputValue(), "不存在的验收账号");
		await page.getByRole("button", { name: "取消", exact: true }).click();
		await page.getByRole("link", { name: "出题", exact: true }).click();
		await page.getByRole("button", { name: "新建题目" }).click();
		const studio = page.url();
		const form = (action: string) =>
			page
				.locator("form")
				.filter({ has: page.locator('input[name="action"][value="' + action + '"]') });
		const section = (name: string) =>
			page
				.getByRole("navigation", { name: "工作台章节" })
				.getByRole("link", { name, exact: true })
				.click();
		await section("题面");
		await form("statement").locator('[name="zh_title"]').fill("整数平方");
		await form("statement").locator('[name="zh_body"]').fill("输出 n 的平方。");
		assert.equal(await form("statement").locator("[name=sample_in], [name=sample_out]").count(), 0);
		await form("statement").locator('[name="zh_explanation"]').fill("七的平方是四十九。");
		await page.getByRole("button", { name: "English", exact: true }).click();
		await form("statement").locator('[name="en_explanation"]').fill("Seven squared equals forty-nine.");
		await form("statement").locator('[name="en_title"]').fill("Integer square");
		await form("statement").getByRole("button", { name: "保存题面与配置" }).click();
		await section("测试数据");
		await page.getByRole("link", { name: "公共样例", exact: true }).click();
		for (const [input, output] of [
			["7", "49"],
			["0", "0"],
		]) {
			await page.getByLabel("公共样例输入").fill(input);
			await page.getByLabel("公共样例输出").fill(output);
			await page.getByRole("button", { name: "添加样例" }).click();
		}
		await page.getByRole("cell", { name: "样例 2", exact: true }).waitFor();
		await section("出题程序");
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
		await form("program").locator("[name=role]").selectOption("AC");
		await form("program").locator("[name=key]").fill("split");
		await page.getByLabel("按文件名上传参考解").check();
		await form("program")
			.locator("input[name=sources]")
			.setInputFiles([
				{
					name: "solve.py",
					mimeType: "text/plain",
					buffer: Buffer.from("from helper import square\nprint(square(int(input())))"),
				},
				{
					name: "helper.py",
					mimeType: "text/plain",
					buffer: Buffer.from("def square(x): return x*x"),
				},
			]);
		await form("program").getByRole("button", { name: "保存或更新程序" }).click();
		await section("测试数据");
		await page.getByRole("group", { name: "添加方式" }).getByRole("button", { name: "导入 ZIP" }).click();
		await form("zip").locator("[name=archive]").setInputFiles("example/ordinary.zip");
		await form("zip").locator("button").click();
		await form("point").locator("[name=key]").fill("3");
		await form("point").locator("[name=input_file]").setInputFiles("example/invalid.in");
		await form("point").locator("button").click();
		const invalidRow = page
			.getByRole("row")
			.filter({ has: page.getByRole("cell", { name: "3", exact: true }) });
		await invalidRow.waitFor();
		async function verify(text: string) {
			await section("验题与发布");
			await form("verify").locator("button").click();
			await page.getByText(text, { exact: true }).first().waitFor({ timeout: 120000 });
			await page.getByRole("link", { name: "返回工作台" }).click();
		}
		await verify("输入非法");
		assert.equal(await form("publish").count(), 0);
		await section("测试数据");
		await invalidRow.getByRole("button", { name: "删除", exact: true }).click();
		await verify("覆盖不足");
		assert.equal(await form("publish").count(), 0);
		await section("测试数据");
		await page.getByRole("button", { name: "生成测试点", exact: true }).click();
		await form("generate").locator("[name=key]").fill("2");
		await form("generate").locator("[name=generator]").selectOption("gen");
		await form("generate").locator("[name=args]").fill('["0"]');
		await form("generate").locator("[name=seed]").fill("42");
		await form("generate").locator("button").click();
		await verify("验题通过");
		await form("publish").locator("button").click();
		const published = page.url();
		assert(published.includes("/p/"));
		const player = await browser.newPage();
		await player.goto(base + "/account/login");
		await player.getByLabel("账号", { exact: true }).fill("inviter");
		await player.getByLabel("密码").fill("test-1234");
		await player.getByRole("button", { name: "确认" }).click();
		await player.getByRole("link", { name: "选项", exact: true }).click();
		const invite = await player.getByLabel("内部邀请码").inputValue();
		await player.getByRole("button", { name: "退出登录" }).click();
		await player.goto(base + "/account/register");
		await player.getByLabel("账号", { exact: true }).fill("player");
		await player.getByLabel("密码").fill("test-5678");
		await player.getByLabel("邀请码").fill(invite);
		await player.getByRole("button", { name: "确认" }).click();
		await player.getByRole("link", { name: "整数平方" }).click();
		await player.getByText("七的平方是四十九。", { exact: true }).waitFor();
		const sampleBlock = player.locator(".sample-tests");
		assert.deepEqual(await sampleBlock.locator("h2").allTextContents(), ["样例 1", "样例 2"]);
		assert.deepEqual(await sampleBlock.locator(".sample-content pre:last-child").allTextContents(), [
			"7",
			"49",
			"0",
			"0",
		]);
		const chineseSamples = await sampleBlock.allInnerTexts();
		await player.getByText("English", { exact: true }).click();
		await player.getByRole("heading", { name: "Integer square" }).waitFor();
		await player.getByText("Seven squared equals forty-nine.", { exact: true }).waitFor();
		assert.deepEqual(await sampleBlock.allInnerTexts(), chineseSamples);
		await player.getByText("输出 n 的平方。", { exact: true }).waitFor();
		assert.equal(await player.locator("textarea").count(), 0);
		await player.getByRole("link", { name: "提交代码" }).click();
		await player.locator("input[type=file]").setInputFiles("example/main.cpp");
		await player.getByRole("button", { name: "提交评测" }).click();
		await player.getByRole("heading", { name: "AC", exact: true }).waitFor({ timeout: 120000 });
		await player.goto(published);
		await player.getByRole("link", { name: "提交代码" }).click();
		await player.getByLabel("提交方式").selectOption("files");
		await player.locator("input[name=sources]").setInputFiles([
			{
				name: "main.cpp",
				mimeType: "text/plain",
				buffer: Buffer.from(
					'#include "square.h"\n#include <iostream>\nint main(){long long x;std::cin>>x;std::cout<<square(x);}',
				),
			},
			{
				name: "square.h",
				mimeType: "text/plain",
				buffer: Buffer.from("long long square(long long x){return x*x;}"),
			},
		]);
		await player.getByRole("button", { name: "提交评测" }).click();
		await player.getByRole("heading", { name: "AC", exact: true }).waitFor({ timeout: 120000 });
		await page.goto(studio);
		await section("评测配置");
		const answers = page.getByRole("checkbox", { name: "提交答案题" });
		const languages = form("evaluation").locator("input[name^=allow_]");
		const python = form("evaluation").getByRole("checkbox", { name: "Python" });
		await python.uncheck();
		await answers.check();
		assert.equal(await languages.filter({ visible: true }).count(), await languages.count());
		assert.equal(
			await form("evaluation").locator("input[name^=allow_]:disabled").count(),
			await languages.count(),
		);
		assert(await form("evaluation").getByRole("status").isVisible());
		await answers.uncheck();
		assert(await python.isEnabled());
		assert.equal(await python.isChecked(), false);
		assert.equal(await form("evaluation").getByRole("status").count(), 0);
		await answers.check();
		await page.getByRole("button", { name: "保存评测配置" }).click();
		await verify("验题通过");
		await form("publish").locator("button").click();
		await player.goto(page.url());
		await player.getByRole("link", { name: "提交答案" }).click();
		await player.locator("input[name=answers]").setInputFiles([
			{ name: "1.out", mimeType: "application/octet-stream", buffer: Buffer.from("289\n") },
			{ name: "2.out", mimeType: "application/octet-stream", buffer: Buffer.from("0\n") },
		]);
		await player.getByRole("button", { name: "提交答案" }).click();
		await player.getByRole("heading", { name: "AC", exact: true }).waitFor({ timeout: 120000 });
		assert.equal((await player.goto(studio))?.status(), 403);
		console.log(
			"PASS Chromium 网页建题、双语预览、上传、两次拒发、生成补点、自助发布、多文件参考解、多文件选手提交和答案文件提交 AC",
		);
	} finally {
		await browser.close();
		await fixture?.close();
	}
}
