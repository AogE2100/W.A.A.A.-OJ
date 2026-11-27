// Full HTTP form workflow against the real worker. Uses a disposable site database.
import type { Page, Pages } from "../src/types/page.ts";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";

process.env.OJ_HOME = mkdtempSync(path.join(os.tmpdir(), "waaa-accept-"));
const { app } = await import("../server/web.ts");
const { passwordHash, run, one } = await import("../server/store.ts");
const { imageId } = await import("../server/sandbox.ts");
console.log("真实评测镜像", imageId());
run("INSERT INTO users(name,password,admin) VALUES('admin',?,1)", passwordHash("test-admin"));
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
assert(address && typeof address === "object");
const base = "http://127.0.0.1:" + address.port;
const worker = spawn(process.execPath, ["--import", "vite-plus/register", "server/worker.ts"], {
	stdio: "inherit",
	env: process.env,
});
const example = (file: string) => readFileSync(path.join("example", file), "utf8");
class Browser {
	cookies = new Map<string, string>();
	token = "";
	async request(url: string, form?: FormData | URLSearchParams) {
		if (form) form.set("token", this.token);
		const r = await fetch(base + "/api" + url, {
			method: form ? "POST" : "GET",
			body: form,
			redirect: "manual",
			headers: { cookie: [...this.cookies].map(([k, v]) => k + "=" + v).join("; ") },
		});
		for (const line of r.headers.getSetCookie()) {
			const v = line.split(";")[0],
				split = v.indexOf("=");
			this.cookies.set(v.slice(0, split), v.slice(split + 1));
		}
		const html = await r.text();
		if (!form && r.ok && !url.endsWith("/data")) this.token = JSON.parse(html).token;
		return { status: r.status, html, location: r.headers.get("location") ?? "" };
	}
	async get(url: string, status = 200) {
		const r = await this.request(url);
		assert.equal(r.status, status, url + " " + r.html.slice(0, 200));
		return r.html;
	}
	async view<K extends keyof Pages>(url: string, page: K): Promise<Pages[K]> {
		const payload: Page = JSON.parse(await this.get(url));
		assert.equal(payload.page, page);
		return payload.data as Pages[K];
	}
	async post(
		url: string,
		values: Record<string, string>,
		status = 303,
		files: Record<string, string> = {},
	) {
		let form: FormData | URLSearchParams;
		if (Object.keys(files).length) {
			form = new FormData();
			for (const [field, name] of Object.entries(files))
				form.set(field, new Blob([readFileSync("example/" + name)]), name);
			for (const [k, v] of Object.entries(values)) form.set(k, v);
		} else form = new URLSearchParams(values);
		const r = await this.request(url, form);
		assert.equal(r.status, status, url + " " + r.html.slice(0, 240));
		return r.location;
	}
}
const admin = new Browser(),
	author = new Browser(),
	player = new Browser();
async function report(browser: Browser, url: string) {
	for (let i = 0; i < 600; i++) {
		const data = await browser.view(url, "job");
		if (data.j.state === "done") return data.r;
		assert.equal(worker.exitCode, null, "worker exited");
		await sleep(250);
	}
	throw Error("评测未完成 " + url);
}
try {
	await admin.get("/account/login");
	await admin.post("/account/login", { name: "admin", password: "test-admin" });
	await admin.get("/admin");
	async function register(b: Browser, name: string) {
		await admin.post("/admin", { action: "invite" });
		const code = (await admin.view("/admin", "admin")).invites[0].code;
		await b.get("/account/register");
		await b.post("/account/register", { name, password: "test-user", invite: code });
		await b.get("/");
		await b.post("/account/register", { name: name + "2", password: "test-user", invite: code }, 400);
	}
	await register(author, "author");
	await register(player, "player");
	await author.post("/problems", {}, 403);
	const uid = String(one("SELECT id FROM users WHERE name='author'")!.id);
	await admin.post("/admin", { action: "grant", uid });
	await author.post("/problems", {});
	const studio = "/studio/1";
	const draft = async (
		action: string,
		values: Record<string, string> = {},
		files: Record<string, string> = {},
		status = 303,
	) => {
		const rev = String((await author.view(studio, "studio")).p.rev);
		return author.post(studio, { action, rev, ...values }, status, files);
	};
	const statement = {
		default: "zh",
		zh_title: "整数平方",
		zh_body: "给定整数 n，输出 n 的平方。",
		zh_input: "0 ≤ n ≤ 100000",
		en_title: "Integer square",
		tags: "基础",
		sample_in: "2",
		sample_out: "4",
		time: "2",
		memory: "128",
	};
	await draft("statement", statement);
	const preview = await author.get(studio + "/preview?lang=en");
	assert.match(preview, /Integer square/);
	assert.match(preview, /给定整数/);
	for (const [role, key, filename] of [
		["main", "main", "main.cpp"],
		["validator", "validator", "validator.cpp"],
		["AC", "alternative", "alternative.cpp"],
		["WA", "misses-zero", "misses-zero.cpp"],
		["generator", "gen", "generator.cpp"],
	])
		await draft("program", { role, key }, { cpp: filename });
	await draft("zip", {}, { archive: "ordinary.zip" });
	await draft("zip", {}, { archive: "ordinary.zip" }, 400);
	await draft("point", { key: "invalid" }, { input_file: "invalid.in" });
	await player.get("/p/1", 404);
	await player.get(studio, 403);
	const invalid = await draft("verify");
	const rejected = await report(author, invalid);
	assert(
		rejected.rows?.some(
			(row) => row.program === "validator" && row.point === "invalid" && row.actual === "输入非法",
		),
	);
	await draft("publish", { report: invalid.split("/").pop()! }, {}, 409);
	console.log("PASS 非法点 invalid 被 validator 拒绝");
	await draft("delete_case", { key: "invalid" });
	const weak = await draft("verify"),
		weakReport = await report(author, weak);
	assert(
		weakReport.rows?.some(
			(row) =>
				row.program === "misses-zero" &&
				row.point === "整题" &&
				row.expected === "WA" &&
				row.actual === "AC",
		),
	);
	await draft("publish", { report: weak.split("/").pop()! }, {}, 409);
	console.log("PASS 缺边界时错解 AC，发布被拒绝");
	await draft("generate", { key: "zero", generator: "gen", args: '["0"]', seed: "42" });
	const pass = await draft("verify"),
		verified = await report(author, pass);
	assert.equal(verified.passed, true);
	assert(
		verified.rows?.some(
			(row) =>
				row.program === "misses-zero" &&
				row.point === "zero" &&
				row.expected === "WA" &&
				row.actual === "WA",
		),
	);
	for (const name of ["main", "alternative"])
		assert(
			verified.rows?.some(
				(row) =>
					row.program === name &&
					row.point === "整题" &&
					row.expected === "AC" &&
					row.actual === "AC",
			),
		);
	await draft("publish", { report: pass.split("/").pop()! });
	console.log("PASS 生成 zero 后主标程、独立 AC 解通过，错解 WA，自助发布");
	const publicPage = await player.get("/p/1?lang=en");
	assert.match(publicPage, /Integer square/);
	for (const hidden of ["misses-zero", "positive.in", "validator", "289", "std::", "覆盖不足"])
		assert(!publicPage.includes(hidden));
	await player.get(pass, 403);
	await player.get(pass + "/data", 403);
	const frozen = JSON.parse(await author.get(pass + "/data"));
	assert.equal(frozen.zero.in.trim(), "0");
	assert.equal(frozen.zero.out.trim(), "0");
	await player.get(studio + "/preview", 403);
	await admin.post("/admin", {
		action: "grant",
		uid: String(one("SELECT id FROM users WHERE name='player'")!.id),
	});
	await player.get(studio, 403);
	await admin.post("/admin", { action: "invite" });
	const revoked = (await admin.view("/admin", "admin")).invites[0].code;
	await admin.post("/admin", { action: "revoke", code: revoked });
	await player.post("/account/register", { name: "invalid", password: "test-user", invite: revoked }, 400);
	const version = String(JSON.parse(publicPage).data.p.published);
	const submission = await player.post("/p/1", { version }, 303, { cpp: "main.cpp" });
	const wa = await player.post("/p/1", { version, code: example("misses-zero.cpp") });
	await draft("statement", { ...statement, zh_title: "草稿新标题", time: "3" });
	await draft("delete_case", { key: "zero" });
	await draft("publish", { report: pass.split("/").pop()! }, {}, 409);
	assert(!(await player.get("/p/1")).includes("草稿新标题"));
	assert.equal((await report(player, submission)).verdict, "AC");
	assert.equal((await report(player, wa)).verdict, "WA");
	// Publish v2 without the zero case. Old records must still describe v1.
	await draft("program", {
		role: "WA",
		key: "misses-zero",
		code: "#include <iostream>\nint main(){std::cout << 0;}",
	});
	const second = await draft("verify");
	assert.equal((await report(author, second)).passed, true);
	await draft("publish", { report: second.split("/").pop()! });
	const v2page = await player.get("/p/1");
	const v2 = String(JSON.parse(v2page).data.p.published);
	assert.notEqual(v2, version);
	await player.post("/p/1", { version, code: example("main.cpp") }, 409);
	assert.equal((await player.view(wa, "job")).j.version, Number(version));
	assert.equal((await player.view(wa, "job")).r.verdict, "WA");
	const newSubmission = await player.post("/p/1", { version: v2, code: example("misses-zero.cpp") });
	assert.equal((await report(player, newSubmission)).verdict, "AC");
	await author.get(submission, 403);
	assert.equal((await author.view("/history", "history")).jobs.length, 0);
	assert.equal((await player.view("/history", "history")).jobs.length, 3);
	await admin.post("/admin", { action: "remove", uid });
	await author.get(studio, 403);
	await author.get(pass, 403);
	console.log("PASS 选手真实 AC/WA，版本固定、旧报告拒发、隐藏数据与报告隔离、撤权与记录隔离");
} finally {
	worker.kill();
	if (worker.exitCode === null && worker.signalCode === null) await once(worker, "exit");
	server.closeAllConnections();
	server.close();
	rmSync(process.env.OJ_HOME!, { recursive: true, force: true });
}
