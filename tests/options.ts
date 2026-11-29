// Exercise account settings in a temporary site without a judge worker.
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const home = mkdtempSync(path.join(tmpdir(), "waaa-options-"));
process.env.OJ_HOME = home;
const { app } = await import("../server/web.ts");
const { db, one, run, passwordHash } = await import("../server/store.ts");
const password = "settings-pass";
const hash = passwordHash(password);
for (const name of ["owner", "other"])
	run("INSERT INTO users(name,password,admin) VALUES(?,?,1)", name, hash);
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
assert(address && typeof address === "object");
const browser = await chromium.launch();
try {
	const baseURL = "http://127.0.0.1:" + address.port;
	const owner = await browser.newPage({ baseURL });
	await owner.goto("/help?doc=participation");
	await owner.getByRole("heading", { name: "账号、题单与参赛" }).waitFor();
	await owner.getByRole("link", { name: "提交", exact: true }).click();
	await owner.waitForURL("**/account/login?reason=required");
	const requiredNotice = owner.getByRole("alert");
	await requiredNotice.waitFor();
	assert.equal(await requiredNotice.innerText(), "请先登录");
	assert.equal(await owner.locator('body > [role="alert"]').innerText(), "请先登录");
	await owner.goto("/profile");
	await owner.waitForURL("**/account/login?reason=required");
	await requiredNotice.waitFor();
	await requiredNotice.waitFor({ state: "hidden", timeout: 8000 });
	await owner.goto("/account/login");
	const defaultAvatar = await owner.getByRole("link", { name: "登录", exact: true }).screenshot();
	await owner.getByLabel("账号", { exact: true }).fill("owner");
	await owner.getByLabel("密码").fill("incorrect");
	await owner.getByRole("button", { name: "确认" }).click();
	const loginError = owner.getByRole("alert");
	await loginError.waitFor();
	assert.equal(await loginError.innerText(), "账号或密码错误");
	assert.equal(await owner.locator('body > [role="alert"]').innerText(), "账号或密码错误");
	assert.equal(new URL(owner.url()).pathname, "/account/login");
	await owner.getByLabel("密码").fill(password);
	await owner.getByRole("button", { name: "确认" }).click();
	await owner.getByRole("link", { name: "选项", exact: true }).click();
	const documents: string[] = [];
	owner.on("request", (req) => {
		if (req.isNavigationRequest() && req.resourceType() === "document") documents.push(req.url());
	});
	// The current page remains visible while the new page data is in flight.
	const gate = Promise.withResolvers<void>();
	await owner.route("**/api/admin", async (request) => {
		await gate.promise;
		await request.continue();
	});
	await Promise.all([
		owner.waitForRequest("**/api/admin"),
		owner.getByRole("link", { name: "管理用户" }).click(),
	]);
	try {
		assert.equal(await owner.getByRole("heading", { name: "选项", exact: true }).isVisible(), true);
	} finally {
		gate.resolve();
	}

	await owner.getByRole("heading", { name: "出题授权" }).waitFor();
	await owner.goBack();
	await owner.getByRole("heading", { name: "选项", exact: true }).waitFor();
	await owner.goForward();
	await owner.getByRole("heading", { name: "出题授权" }).waitFor();
	assert.deepEqual(documents, []);
	await owner
		.locator("form")
		.filter({ hasText: "owner" })
		.getByRole("button", { name: "撤回出题权限" })
		.click();
	await owner.locator('body > [role="alert"]').filter({ hasText: "不能撤销管理员的出题权限" }).waitFor();
	assert.equal((await owner.request.get("/api/studio")).status(), 200);
	// Opening an OJ link from another site must preserve the signed-in account.
	await owner.route("http://links.example.test/", (route) =>
		route.fulfill({
			contentType: "text/html; charset=utf-8",
			body: `<a href="${baseURL}/options">打开选项</a>`,
		}),
	);
	await owner.goto("http://links.example.test/");
	await owner.getByRole("link", { name: "打开选项" }).click();
	await owner.getByRole("link", { name: "owner的个人资料" }).waitFor();

	await owner.getByRole("link", { name: "选项", exact: true }).click();
	assert.deepEqual(await owner.getByRole("link", { name: "owner的个人资料" }).screenshot(), defaultAvatar);
	const internal = owner.getByLabel("内部邀请码");
	const external = owner.getByLabel("外部邀请码");
	const original = {
		previousInvite: await internal.inputValue(),
		previousExternalInvite: await external.inputValue(),
	};
	const settings = async () => (await (await owner.request.get("/api/options")).json()).data;
	// A cross-admin, cross-scope collision must not partially save the other field.
	const otherCode = String(
		one("SELECT external_code FROM admin_invites JOIN users ON users.id=owner WHERE name='other'")!
			.external_code,
	);
	await internal.fill(otherCode);
	await external.fill("visitors");
	await owner.getByRole("button", { name: "保存邀请码" }).click();
	await owner.getByRole("alert").waitFor();
	assert.equal((await settings()).externalInvite, original.previousExternalInvite);
	await internal.fill("campus");
	await Promise.all([owner.waitForNavigation(), owner.getByRole("button", { name: "保存邀请码" }).click()]);
	const form = { ...original, invite: "stale-campus", externalInvite: "stale-visitors" };
	const token = (await (await owner.request.get("/api/options")).json()).token;
	assert.equal(
		(await owner.request.post("/api/options/invites", { form: { ...form, token } })).status(),
		409,
	);

	const member = await browser.newPage({ baseURL });
	async function account(action: string, fields: Record<string, string>) {
		const { token } = await (await member.request.get("/api/options")).json();
		return member.request.post("/api/account/" + action, { form: { ...fields, token }, maxRedirects: 0 });
	}
	for (const invite of [original.previousInvite, original.previousExternalInvite]) {
		assert.equal((await account("register", { name: "unused", password, invite })).status(), 400);
	}
	for (const [name, invite, expectedExternal] of [
		["guest", "visitors", 1],
		["member", "campus", 0],
	] as const) {
		assert.equal((await account("register", { name, password, invite })).status(), 303);
		const session = await (await member.request.get("/api/options")).json();
		assert.equal(session.user.external, expectedExternal);
		assert.equal(
			(
				await member.request.post("/api/options/invites", {
					form: {
						...form,
						token: session.token,
						previousInvite: "campus",
						previousExternalInvite: "visitors",
					},
				})
			).status(),
			403,
		);
	}
	await owner.goto("/admin");
	const memberForm = owner.locator("form").filter({ hasText: "member" });
	await memberForm.getByRole("button", { name: "授予出题权限" }).click();
	await memberForm.getByRole("button", { name: "撤回出题权限" }).waitFor();
	assert.equal((await member.request.get("/api/studio")).status(), 200);
	await memberForm.getByRole("button", { name: "撤回出题权限" }).click();
	await memberForm.getByRole("button", { name: "授予出题权限" }).waitFor();
	assert.equal((await member.request.get("/api/studio")).status(), 403);
	await member.goto("/options");
	await member.getByLabel("用户名").waitFor();
	assert.equal(await member.getByRole("link", { name: "管理用户" }).count(), 0);
	await member.getByLabel("用户名").fill("owner");
	await member.getByRole("button", { name: "更改用户名" }).click();
	await member.getByRole("alert").waitFor();
	await member.getByLabel("用户名").fill("renamed");
	await member.getByRole("button", { name: "更改用户名" }).click();
	await member.getByRole("status").waitFor();
	const renamed = (await (await member.request.get("/api/options")).json()).user;
	assert.equal(renamed.name, "renamed");
	await account("logout", {});
	assert.equal((await account("login", { name: "member", password })).status(), 403);
	assert.equal((await account("login", { name: "renamed", password })).status(), 303);
	assert.equal((await (await member.request.get("/api/options")).json()).user.id, renamed.id);
	// Both independent sessions belong to the same external member.
	assert.equal((await account("login", { name: "guest", password })).status(), 303);
	const guest = await browser.newPage({ baseURL });
	await guest.goto("/account/login");
	await guest.getByLabel("账号", { exact: true }).fill("guest");
	await guest.getByLabel("密码", { exact: true }).fill(password);
	await guest.getByRole("button", { name: "确认" }).click();
	await guest.getByRole("link", { name: "选项", exact: true }).click();
	await guest.getByText("更改头像", { exact: true }).click();
	const avatarFile = guest.getByLabel("头像图片");
	const saveAvatar = guest.getByRole("button", { name: "保存头像" });
	const displayedAvatar = guest.getByRole("link", { name: "guest的个人资料" }).locator("img");
	let previousAvatar: Buffer | undefined;
	for (const filename of ["lone-trail-avatar.png", "guest-ecological-coupling.png"]) {
		await avatarFile.setInputFiles(path.resolve("src/assets", filename));
		await Promise.all([guest.waitForNavigation(), saveAvatar.click()]);
		await displayedAvatar.evaluate((image) => (image as { decode(): Promise<void> }).decode());
		const saved = await (await guest.request.get("/api/options/avatar")).body();
		if (previousAvatar) assert.notDeepEqual(saved, previousAvatar);
		previousAvatar = saved;
		await guest.getByText("更改头像", { exact: true }).click();
		await avatarFile.setInputFiles({
			name: "bad.png",
			mimeType: "image/png",
			buffer: Buffer.from("bad"),
		});
		await saveAvatar.click();
		await guest.getByRole("alert").waitFor();
		assert.deepEqual(await (await guest.request.get("/api/options/avatar")).body(), saved);
	}
	assert.equal((await owner.request.get("/api/options/avatar")).status(), 404);
	await guest.reload();
	await guest.getByText("更改密码", { exact: true }).click();
	const newPassword = "changed-visitor-pass";
	const change = guest.getByRole("button", { name: "保存新密码" });
	await guest.getByLabel("当前密码").fill("incorrect");
	await guest.getByLabel("新密码", { exact: true }).fill(newPassword);
	await guest.getByLabel("确认新密码").fill(newPassword);
	await change.click();
	await guest.getByRole("alert").waitFor();
	const getSession = async () => await (await member.request.get("/api/options")).json();
	const guestSession = await getSession();
	const postPassword = (fields: Record<string, string>, token: string) =>
		member.request.post("/api/options/password", { form: { ...fields, token }, maxRedirects: 0 });
	const fields = { currentPassword: password, newPassword, confirmPassword: newPassword };
	for (const invalid of [
		{ newPassword: "short", confirmPassword: "short" },
		{ confirmPassword: "mismatch" },
	]) {
		assert.equal((await postPassword({ ...fields, ...invalid }, guestSession.token)).status(), 400);
	}
	assert.equal((await account("login", { name: "guest", password })).status(), 303);
	await guest.getByLabel("当前密码").fill(password);
	await change.click();
	await guest.waitForURL("**/account/login?reason=required");
	const otherSession = await getSession();
	assert.equal(otherSession.user, null);
	assert.equal((await postPassword(fields, otherSession.token)).status(), 401);
	assert.equal((await account("login", { name: "guest", password })).status(), 403);
	assert.equal((await account("login", { name: "guest", password: newPassword })).status(), 303);
	assert.equal((await getSession()).user.id, guestSession.user.id);
	assert.equal((await account("login", { name: "renamed", password })).status(), 303);
	console.log("PASS 邀请码更新、冲突与权限，改名登录，改密拒绝无效输入、旧密码及旧会话");
} finally {
	await browser.close();
	server.closeAllConnections();
	server.close();
	db.close();
	rmSync(home, { recursive: true, force: true });
}
