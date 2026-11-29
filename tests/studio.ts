// Browser and HTTP regressions using an isolated site database.
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import type { Draft } from "../shared/problem.ts";

const home = mkdtempSync(path.join(tmpdir(), "waaa-studio-"));
process.env.OJ_HOME = home;
const { app } = await import("../server/web.ts");
const { blank, db, run, one, passwordHash } = await import("../server/store.ts");
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
assert(address && typeof address !== "string");
const base = "http://127.0.0.1:" + address.port;
const browser = await chromium.launch();
try {
	const context = await browser.newContext();
	const page = await context.newPage();
	page.setDefaultTimeout(6000);
	const draft = () => one("SELECT draft,rev,published FROM problems WHERE id=1")!;
	const contents = () => JSON.parse(String(draft().draft)) as Draft;
	const workRevision = async () =>
		(await (await page.request.get(base + "/api/studio/1")).json()).data.p.revision;
	const count = () => Number(one("SELECT count(*) n FROM jobs WHERE kind='verify'")!.n);
	const section = (name: string) =>
		page.getByRole("navigation", { name: "工作台章节" }).getByRole("link", { name, exact: true }).click();
	const open = async () => {
		await page.goto(base + "/studio/1");
		await page.getByRole("link", { name: "退出", exact: true }).waitFor();
	};
	const field = (name: string) => page.locator(`[name="${name}"]`).filter({ visible: true });
	const exit = () => page.getByRole("link", { name: "退出", exact: true }).click();
	const old = blank();
	old.zh.title = "旧题";
	old.authorToolchain = "waaa-author-1";
	old.cases = { "1": { source: "upload", in: "old input", out: "old answer" } };
	const raw = JSON.stringify(old);
	run(
		"INSERT INTO users(id,name,password,admin,author) VALUES(1,'author',?,1,1)",
		passwordHash("studio-test"),
	);
	run("INSERT INTO problems(id,rev,draft,owner) VALUES(1,1,?,1)", raw);
	await page.goto(base + "/account/login");
	await page.getByLabel("账号", { exact: true }).fill("author");
	await page.getByLabel("密码").fill("studio-test");
	await page.getByRole("button", { name: "确认" }).click();
	await page.waitForURL(base + "/");
	await open();
	const token = String((await (await page.request.get(base + "/api/studio/1")).json()).token);
	async function post(url: string, form: Record<string, string | number>, status: number) {
		const r = await page.request.post(base + "/api" + url, { form: { token, ...form }, maxRedirects: 0 });
		assert.equal(r.status(), status, url + " " + (await r.text()).slice(0, 180));
		return r;
	}
	const publish = (report: number, status: number) =>
		post("/studio/1", { action: "publish", rev: Number(draft().rev), report }, status);
	const verify = async (rev: number, request = crypto.randomUUID()) => {
		const response = await post("/studio/1?response=json", { action: "verify", rev, request }, 200);
		return Number((await response.json()).destination.split("/").pop());
	};
	// Both reports belong to the SAME revision, which already has a published version and pinned consumers.
	const report = (snapshot: string) =>
		Number(
			run(
				"INSERT INTO jobs(kind,problem,user,rev,payload,state,verified) VALUES('verify',1,1,1,?,'done',?)",
				raw,
				snapshot,
			).lastInsertRowid,
		);
	const first = report(raw);
	run("INSERT INTO versions(id,problem,rev,data,report) VALUES(21,1,1,?,?)", raw, first);
	run("UPDATE problems SET published=21 WHERE id=1");
	await page.goto(base + "/p/1000");
	await page.getByRole("heading", { name: "旧题", exact: true }).waitFor();
	assert.equal(await page.getByRole("heading", { name: "题目背景" }).count(), 0);
	assert.equal(await page.getByRole("heading", { name: "样例说明" }).count(), 0);
	const submitOld = async () =>
		Number(
			(await post("/p/1000", { version: 21, code: "int main(){}" }, 303))
				.headers()
				.location.split("/")
				.pop(),
		);
	const history = await submitOld(),
		queued = await submitOld();
	run("UPDATE jobs SET state='done',result=? WHERE id=?", JSON.stringify({ verdict: "AC" }), history);
	await post(
		"/contests",
		{ name: "锁版本", starts: 2e9, ends: 2e9 + 7200, freeze: 0, externalOpen: "0", problems: "1000" },
		303,
	);
	const second = {
		...old,
		zh: {
			title: "新题",
			background: "运动会即将开始。",
			body: "计算两名队员的总用时。",
			input: "两个整数，分别表示两名队员的用时。",
			output: "输出总用时。",
			explanation: "两名队员各用时一分钟，总用时为两分钟。",
		},
		samples: [{ input: "1 1", output: "2" }],
		time: 4,
		checker: { kind: "yesno" },
		cases: { "1": { source: "upload", in: "second input", out: "second answer" } },
	};
	const latest = report(JSON.stringify(second));
	run("UPDATE jobs SET state='running',verified=NULL WHERE id=?", latest);
	await publish(first, 409);
	await publish(latest, 409);
	assert.equal(draft().published, 21);
	run("UPDATE jobs SET state='done',verified=? WHERE id=?", JSON.stringify(second), latest);
	await publish(first, 409);
	await publish(latest, 303);
	const published = Number(draft().published);
	assert.notEqual(published, 21);
	await publish(latest, 303);
	assert.equal(draft().published, published);
	const problem = (await (await page.request.get(base + "/api/p/1000")).json()).data;
	assert.equal(problem.t.title, "新题");
	await page.reload();
	await page.getByRole("heading", { name: "题目背景" }).waitFor();
	await page.getByText("运动会即将开始。", { exact: true }).waitFor();
	for (const name of ["题目描述", "输入格式", "输出格式", "样例输入", "样例输出", "样例说明"])
		await page.getByRole("heading", { name, exact: true }).waitFor();
	await page.getByText(second.zh.explanation, { exact: true }).waitFor();
	assert.equal(problem.d.time, 4);
	const newJob = Number(
		(await post("/p/1000", { version: published, code: "int main(){}" }, 303))
			.headers()
			.location.split("/")
			.pop(),
	);
	for (const [job, data, state] of [
		[history, raw, "done"],
		[queued, raw, "queued"],
		[newJob, JSON.stringify(second), "queued"],
	] as const) {
		const actual = one(
			"SELECT j.state,v.data FROM jobs j JOIN versions v ON v.id=j.version WHERE j.id=?",
			job,
		)!;
		assert.equal(actual.state, state);
		assert.equal(actual.data, data);
	}
	assert.equal(
		one("SELECT v.data FROM contest_problems c JOIN versions v ON v.id=c.version WHERE c.problem=1")!
			.data,
		raw,
	);
	// Unchanged exit does not POST. Section and language switches don't mutate the draft.
	await open();
	let posts = 0;
	page.on("request", (r) => {
		if (r.method() === "POST") posts++;
	});
	await exit();
	await page.waitForURL(base + "/studio");
	assert.equal(posts, 0);
	await open();
	await section("题面");
	await field("zh_title").fill("作者草稿");
	await field("zh_background").fill("校园运动会");
	await field("attachment").setInputFiles({
		name: "公开资料.txt",
		mimeType: "text/plain",
		buffer: Buffer.from("公开内容"),
	});
	await page.getByRole("button", { name: "English", exact: true }).click();
	await field("en_title").fill("English draft");
	await field("en_background").fill("School sports day");
	await section("评测配置");
	await field("passes").fill("3");
	await section("测试数据");
	await page.getByRole("link", { name: "公共样例", exact: true }).click();
	await page.getByLabel("公共样例输入").fill("2");
	await page.getByLabel("公共样例输出").fill("4");
	await page.getByRole("button", { name: "添加样例" }).click();
	await page.getByLabel("公共样例输入").fill("3");
	await page.getByLabel("公共样例输出").fill("9");
	await page.getByRole("button", { name: "编辑", exact: true }).click();
	await page.getByLabel("公共样例输出").fill("four");
	await page.getByRole("button", { name: "保存样例", exact: true }).click();
	await section("检查器");
	await page.getByRole("combobox", { name: "答案检查方式" }).click();
	await page.getByRole("option", { name: "YES / NO（忽略大小写）" }).click();
	await section("出题程序");
	await page.locator('form:has(input[value="program"]) [name="code"]').fill("int main(){}");
	await section("测试数据");
	await page.getByRole("button", { name: "上传单点", exact: true }).click();
	await page.locator('form:has(input[value="point"]) [name="key"]').fill("2");
	await page.getByRole("button", { name: "加入测试点" }).click();
	const banner = page.locator("body > .floating-notice[role=alert]");
	await banner.filter({ hasText: "请选择输入文件" }).waitFor();
	assert.equal(await page.locator('input[name="input_file"]:focus').count(), 1);
	await banner.waitFor({ state: "detached" });
	await field("input_file").setInputFiles({
		name: "2.in",
		mimeType: "text/plain",
		buffer: Buffer.from("file data"),
	});
	assert.equal(posts, 0);
	assert.equal(draft().rev, 1);
	const reminder = page.waitForEvent("dialog");
	await page.evaluate("setTimeout(() => location.reload(), 0)");
	const dialog = await reminder;
	assert.equal(dialog.type(), "beforeunload");
	await dialog.dismiss();
	assert.equal(posts, 0);
	// Simulate a commit failure after all hidden editors and the file were collected.
	await page.route("**/api/studio/1?**", async (route) => {
		if (route.request().url().includes("edit=stage")) return route.continue();
		await route.fulfill({ status: 503, body: "暂时无法保存" });
	});
	await exit();
	await banner.filter({ hasText: "暂时无法保存" }).waitFor();
	assert.equal(draft().rev, 1);
	assert.equal(contents().zh.title, "旧题");
	await page.unroute("**/api/studio/1?**");
	await page
		.getByRole("navigation", { name: "主导航" })
		.getByRole("link", { name: "题库", exact: true })
		.click();
	await page.waitForURL(base + "/problems");
	assert.equal(draft().rev, 2);
	assert.equal(count(), 2);
	assert.equal(await workRevision(), 2);
	const saved = contents();
	assert.equal(saved.zh.title, "作者草稿");
	assert.deepEqual(
		saved.publicFiles?.map((f) => f.name),
		["公开资料.txt"],
	);
	assert.equal(saved.en.title, "English draft");
	assert.equal(saved.zh.background, "校园运动会");
	assert.equal(saved.en.background, "School sports day");
	assert.equal(saved.passes, 3);
	assert.equal(saved.checker?.kind, "yesno");
	assert.equal(saved.programs.main.code, "int main(){}");
	assert.deepEqual(
		saved.samples?.map((s) => s.output),
		["four", "9"],
	);
	assert.equal(readFileSync(path.join(home, "points", saved.cases["2"].inFile!), "utf8"), "file data");
	await open();
	await section("题面");
	assert.equal(await field("zh_title").inputValue(), "作者草稿");
	await publish(latest, 409);
	// A staged file in the losing editor remains readable after another window commits.
	await section("测试数据");
	await page.getByRole("button", { name: "上传单点", exact: true }).click();
	const pointForm = page.locator('form:has(input[value="point"])');
	await pointForm.locator('[name="key"]').fill("7");
	await pointForm.locator('[name="input_file"]').setInputFiles({
		name: "7.in",
		mimeType: "text/plain",
		buffer: Buffer.from("local file"),
	});
	await pointForm.getByRole("button", { name: "加入测试点" }).click();
	const localRow = page
		.getByRole("row")
		.filter({ has: page.getByRole("cell", { name: "7", exact: true }) });
	await localRow.getByRole("button", { name: "测试" }).click();
	await page.getByRole("link", { name: "查看最近测试报告" }).waitFor();
	const trial = one("SELECT id,payload,verified FROM jobs WHERE kind='trial' ORDER BY id DESC")!;
	assert.equal(JSON.parse(String(trial.payload)).trialPoint, "7");
	assert.equal(trial.verified, null);
	assert.equal(draft().rev, 2);
	assert.equal(contents().cases["7"], undefined);
	// Reenter from a separate page so the open editor keeps its uncommitted point.
	const historyPage = await context.newPage();
	await historyPage.goto(base + "/studio/1#cases");
	const historyRow = historyPage
		.getByRole("list", { name: "单点测试报告" })
		.getByRole("listitem")
		.filter({ hasText: "测试点 7" });
	const [details] = await Promise.all([
		historyPage.waitForEvent("popup"),
		historyRow.getByRole("link", { name: "报告 #" + trial.id, exact: true }).click(),
	]);
	await details.getByRole("heading", { name: "测试报告 #" + trial.id }).waitFor();
	run(
		"UPDATE jobs SET state='done',result=? WHERE id=?",
		JSON.stringify({
			passed: true,
			rows: [{ program: "main", point: "7", expected: "AC", actual: "AC", detail: "" }],
		}),
		trial.id,
	);
	await details.getByRole("list", { name: "报告明细" }).getByText("实际 AC").waitFor();
	await details.close();
	await historyPage.close();

	await section("题面");
	// Both a repeat of the same intent and a simultaneous duplicate get the original job.
	const key = crypto.randomUUID();
	const [a, b] = await Promise.all([verify(2, key), verify(2, key)]);
	assert.equal(a, b);
	assert.equal(draft().rev, 3);
	assert.equal(count(), 3);
	run("UPDATE jobs SET state='done',verified=payload WHERE id=?", a);
	const c = await verify(3);
	assert.notEqual(a, c);
	assert.equal(draft().rev, 4);
	await publish(a, 409);
	await publish(c, 409);
	run("UPDATE jobs SET state='done',result=? WHERE id=?", JSON.stringify({ passed: false }), c);
	await publish(a, 409);
	await publish(c, 409);
	// Another window won. Losing form stays mounted with the user's content.
	await field("zh_title").fill("本页未保存");
	await exit();
	await page.getByRole("alert").waitFor();
	assert.equal(await field("zh_title").inputValue(), "本页未保存");
	assert.equal(contents().zh.title, "作者草稿");
	await section("测试数据");
	await localRow.getByRole("button", { name: "查看" }).click();
	await page.getByText("local file", { exact: true }).waitFor();
	assert.equal(contents().cases["7"], undefined);
	page.once("dialog", (dialog) => dialog.accept());
	await open();
	await section("题面");
	await field("zh_title").fill("新验题快照");
	await section("验题与发布");
	const before = count();
	const receipts = () => Number(one("SELECT count(*) n FROM studio_commits")!.n);
	const beforeReceipts = receipts();
	db.exec(
		"CREATE TRIGGER abort_save BEFORE UPDATE OF draft ON problems BEGIN SELECT RAISE(ABORT,'test save rollback'); END;",
	);
	await page.getByRole("button", { name: "验题", exact: true }).click();
	await page.getByRole("alert").waitFor();
	assert.equal(receipts(), beforeReceipts);
	assert.equal(count(), before);
	assert.equal(draft().rev, 4);
	assert.equal(contents().zh.title, "作者草稿");
	db.exec("DROP TRIGGER abort_save");
	db.exec(
		"CREATE TRIGGER abort_verify BEFORE INSERT ON jobs WHEN NEW.kind='verify' BEGIN SELECT RAISE(ABORT,'test enqueue rollback'); END;",
	);
	await page.getByRole("button", { name: "验题", exact: true }).click();
	await page.getByRole("alert").waitFor();
	assert.equal(count(), before);
	assert.equal(draft().rev, 4);
	assert.equal(contents().zh.title, "作者草稿");
	assert.equal(receipts(), beforeReceipts);
	db.exec("DROP TRIGGER abort_verify");
	await page.getByRole("button", { name: "验题", exact: true }).dblclick();
	await page.waitForURL(/\/jobs\/\d+$/);
	assert.equal(receipts(), beforeReceipts + 1);
	assert.equal(count(), before + 1);
	assert.equal(draft().rev, 5);
	const job = one("SELECT payload,rev FROM jobs WHERE kind='verify' ORDER BY id DESC LIMIT 1")!;
	assert.equal(job.rev, 5);
	assert.equal(await workRevision(), before + 1);
	assert.equal(job.payload, draft().draft);
	assert.equal(contents().zh.title, "新验题快照");
	// Leaving while an explicit upload is in flight must wait for the entry and the commit.
	await open();
	await section("测试数据");
	await page.getByRole("button", { name: "上传单点", exact: true }).click();
	const upload = page.locator('form:has(input[value="point"])');
	await upload.locator('[name="key"]').fill("3");
	await upload.locator('[name="input_file"]').setInputFiles({
		name: "3.in",
		mimeType: "text/plain",
		buffer: Buffer.from("pending"),
	});
	const received = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	await page.route("**/points?**", async (route) => {
		received.resolve();
		await release.promise;
		await route.continue();
	});
	await upload.getByRole("button", { name: "加入测试点" }).click();
	await received.promise;
	await exit();
	assert.equal(draft().rev, 5);
	release.resolve();
	await page.waitForURL(base + "/studio");
	assert.equal(draft().rev, 6);
	assert.equal(count(), before + 1);
	assert.equal(readFileSync(path.join(home, "points", contents().cases["3"].inFile!), "utf8"), "pending");
	// Write a point in the browser, correct a duplicate number, and save another with no answer.
	await open();
	await section("测试数据");
	await page.getByRole("button", { name: "单点编辑" }).click();
	const manual = page.locator('form:has(input[value="manual"])');
	const inputText = "  1 2\n\n3 4  \n";
	const outputText = "3\n7\n";
	await manual.getByLabel("测试点编号").fill("3");
	await manual.getByLabel("输入数据").fill(inputText);
	await manual.getByLabel("标准输出").fill(outputText);
	await manual.getByRole("button", { name: "加入测试点" }).click();
	await page.getByRole("alert").filter({ hasText: "同编号" }).waitFor();
	assert.equal(await manual.getByLabel("输入数据").inputValue(), inputText);
	await manual.getByLabel("测试点编号").fill("8");
	await manual.getByRole("button", { name: "加入测试点" }).click();
	const manualRow = page
		.getByRole("row")
		.filter({ has: page.getByRole("cell", { name: "8", exact: true }) });
	await manualRow.getByRole("button", { name: "查看" }).click();
	const previewFiles = page.locator(".program-source pre").filter({ visible: true });
	await previewFiles.nth(1).waitFor();
	assert.deepEqual(await previewFiles.allTextContents(), [inputText, outputText]);
	await manual.getByLabel("测试点编号").fill("9");
	await manual.getByLabel("输入数据").fill("5\n");
	await exit();
	await page.waitForURL(base + "/studio");
	const points = contents().cases;
	assert.equal(readFileSync(path.join(home, "points", points["3"].inFile!), "utf8"), "pending");
	assert.equal(readFileSync(path.join(home, "points", points["8"].outFile!), "utf8"), outputText);
	assert.equal(readFileSync(path.join(home, "points", points["9"].inFile!), "utf8"), "5\n");
	assert.equal(points["9"].outFile, undefined);
	// Use the normal registration and moderation screens with a disposable contest.
	const now = Math.floor(Date.now() / 1000);
	const created = await post(
		"/contests",
		{
			name: "报名页面回归",
			starts: now + 600,
			ends: now + 3600,
			freeze: 0,
			externalOpen: "0",
			moderated: "1",
			problems: "1000",
		},
		303,
	);
	const eventUrl = base + created.headers().location;
	await page.goto(eventUrl);
	await Promise.all([
		page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/register")),
		page.getByRole("button", { name: "确认报名" }).click(),
	]);
	const registration = async () =>
		(await (await page.request.get(base + "/api" + created.headers().location)).json()).data.mine.status;
	assert.equal(await registration(), "pending");
	await page.getByRole("link", { name: "报名管理" }).click();
	for (const [button, status] of [
		["批准", null],
		["取消报名", "cancelled"],
	] as const) {
		await Promise.all([
			page.waitForResponse(
				(r) => r.request().method() === "POST" && r.url().includes("/registrations/"),
			),
			page.getByRole("button", { name: button, exact: true }).click(),
		]);
		assert.equal(await registration(), status);
	}
	// Publish drafts out of creation order. Public routes and studio routes have separate identities.
	async function createDraft() {
		const result = await post("/problems", {}, 303);
		return Number(result.headers().location.split("/").pop());
	}
	const discard = await createDraft();
	const confidential = await createDraft();
	const library = await createDraft();
	function passedReport(id: number, title: string) {
		const d = blank();
		d.zh.title = title;
		const snapshot = JSON.stringify(d);
		run("UPDATE problems SET draft=? WHERE id=?", snapshot, id);
		return Number(
			run(
				"INSERT INTO jobs(kind,problem,user,rev,payload,state,verified) VALUES('verify',?,1,1,?,'done',?)",
				id,
				snapshot,
				snapshot,
			).lastInsertRowid,
		);
	}
	const verified = passedReport(library, "先发布的题");
	const publishForm = { action: "publish", rev: 1, report: verified };
	assert.equal((await post("/studio/" + library, publishForm, 303)).headers().location, "/p/1001");
	assert.equal((await post("/studio/" + library, publishForm, 303)).headers().location, "/p/1001");
	await page.goto(base + "/p/1001");
	await page.getByRole("heading", { name: "先发布的题" }).waitFor();
	// Public URLs and user-entered list numbers must refer to P1001 even though studio/2 is another draft.
	const read = async (url: string) => (await (await page.request.get(base + "/api" + url)).json()).data;
	const collection = await post("/lists", { title: "新发布的题", problems: "P1001" }, 303);
	assert.equal((await read(collection.headers().location)).problems[0].title, "先发布的题");
	const { p: released } = await read("/p/1001");
	const submit = await post("/p/1001", { version: released.published, code: "int main(){}" }, 303);
	assert.equal((await read(submit.headers().location)).j.problem, 1001);
	assert.equal((await read("/history")).jobs[0].title, "先发布的题");
	assert.equal((await read("/history")).jobs[0].problem, 1001);
	await post("/studio/" + library + "/delete", { rev: 1 }, 409);
	passedReport(confidential, "锁定的赛题");
	const locked = await post(
		"/contests",
		{
			name: "锁定新题",
			starts: now + 600,
			ends: now + 3600,
			externalOpen: "0",
			studioIds: String(confidential),
		},
		303,
	);
	const contest = locked.headers().location.split("/").pop();
	await page.goto(base + "/p/1002?contest=" + contest);
	await page.getByRole("heading", { name: "锁定的赛题" }).waitFor();
	await post("/studio/" + confidential + "/delete", { rev: 1 }, 409);
	await post("/studio/" + discard + "/delete", { rev: 0 }, 409);
	await page.goto(base + "/studio");
	const remove = page.getByRole("button", { name: "删除草稿" });
	page.once("dialog", (dialog) => dialog.dismiss());
	await remove.click();
	await remove.waitFor();
	page.once("dialog", (dialog) => dialog.accept());
	await remove.click();
	await remove.waitFor({ state: "detached" });
	assert.equal((await page.request.get(base + "/api/studio/" + discard)).status(), 404);
	const generation = "/studio/" + (await createDraft());
	const setup = blank();
	setup.cases = { "1": { source: "manual", in: "original" } };
	setup.programs.gen = { role: "generator", code: "int main(){}", language: "cpp", filename: "gen.cpp" };
	run("UPDATE problems SET draft=? WHERE id=?", JSON.stringify(setup), Number(generation.split("/").pop()));
	await page.goto(base + generation);
	await section("测试数据");
	await page.getByRole("button", { name: "生成测试点", exact: true }).click();
	const commands = page.getByLabel("生成命令");
	const plan = 'gen "small graph" 42 > $\ngen 99 > 1';
	await commands.fill(plan);
	await page.getByRole("button", { name: "加入生成计划" }).click();
	await page.getByRole("alert").filter({ hasText: "同编号" }).waitFor();
	assert.equal(await commands.inputValue(), plan);
	await page.getByLabel("允许替换指定编号的已有测试点").check();
	await exit();
	await page.waitForURL(base + "/studio");
	assert.deepEqual((await read(generation)).d.cases, {
		"1": { source: "generated", generator: "gen", args: [], seed: "99" },
		"2": { source: "generated", generator: "gen", args: ["small graph"], seed: "42" },
	});
	const bilingual = "/studio/" + (await createDraft());
	await page.goto(base + bilingual + "#statement");
	await field("zh_title").fill("中文草稿");
	await page.getByRole("button", { name: "English", exact: true }).click();
	await field("en_title").fill("English only");
	await page.getByRole("button", { name: "移除中文题面" }).click();
	await exit();
	await page.waitForURL(base + "/studio");
	const preview = await read(bilingual + "/preview?lang=zh");
	assert.equal(preview.lang, "en");
	assert.equal(preview.t.title, "English only");
	await page.goto(base + bilingual + "#verify");
	await page.getByRole("button", { name: "验题", exact: true }).click();
	await page.waitForURL(/\/jobs\/\d+$/);
	const snapshot = JSON.parse(
		String(one("SELECT payload FROM jobs WHERE id=?", Number(page.url().split("/").pop()))!.payload),
	);
	assert.deepEqual(snapshot.zh, {});
	assert.equal(snapshot.en.title, "English only");
	await page.goto(base + bilingual + "#statement");
	await page.getByRole("button", { name: "添加中文题面" }).click();
	assert.equal(await field("zh_title").inputValue(), "中文草稿");
	await exit();
	await page.waitForURL(base + "/studio");
	assert.equal((await read(bilingual + "/preview?lang=zh")).t.title, "中文草稿");
	await page.goto(base + "/p/1001");
	await page.getByRole("heading", { name: "先发布的题" }).waitFor();
	console.log(
		"PASS studio exit, cross-editor retention, conflicts, atomic verify and retries, latest report binding and pinned consumers",
	);
} finally {
	await browser.close();
	server.closeAllConnections();
	server.close();
	db.close();
	rmSync(home, { recursive: true, force: true });
}
