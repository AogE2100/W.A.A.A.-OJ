import express, { type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import cookieSession from "cookie-session";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { Draft } from "../shared/problem.ts";
import {
	all,
	blank,
	localized,
	matches,
	one,
	passwordHash,
	ProblemError,
	reject,
	run,
	secret,
	tx,
} from "./store.ts";
import { archive, bounded, decode, edit } from "./data.ts";

export const app = express();
app.disable("x-powered-by");
const dist = fileURLToPath(new URL("../dist/", import.meta.url));
app.use(express.static(dist, { index: false, redirect: false, dotfiles: "deny" }));
const routes = express.Router();
function page(res: Response, name: string, data: object) {
	if (res.req.baseUrl === "/api")
		return res.json({ page: name, data, token: res.locals.session.token, user: res.locals.g.user });
	return res.sendFile(path.join(dist, "index.html"));
}
app.use(
	cookieSession({ name: "oj", keys: [secret], sameSite: "strict", httpOnly: true, maxAge: 7 * 86400000 }),
);
app.use(express.urlencoded({ extended: false, limit: "2mb", parameterLimit: 64 }));
const multipart = multer({
	storage: multer.memoryStorage(),
	limits: { files: 2, fileSize: 4 * 1024 ** 2, fieldSize: 256 * 1024, parts: 64 },
});
app.use(
	multipart.fields(["archive", "input_file", "output_file", "cpp"].map((name) => ({ name, maxCount: 1 }))),
);
app.use((req, res, next) => {
	req.session!.token ??= randomBytes(24).toString("hex");
	if (req.method === "POST" && req.body?.token !== req.session!.token) reject("表单令牌无效", 403);
	res.locals.session = req.session;
	res.locals.g = {
		user: req.session!.uid
			? one("SELECT id,name,admin,author FROM users WHERE id=?", req.session!.uid)
			: null,
	};
	res.set({
		"Cache-Control": "no-store",
		"X-Content-Type-Options": "nosniff",
		"Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'; form-action 'self'",
	});
	next();
});
function logged(res: Response): number {
	return res.locals.g.user?.id ?? reject("请先登录", 403);
}
function problem(pid: number, res: Response, privateView = false) {
	const p = one("SELECT * FROM problems WHERE id=?", pid) ?? reject("没有这道题", 404);
	if (privateView) {
		const uid = logged(res),
			u = res.locals.g.user;
		if (!u.admin && !(u.author && uid === p.owner)) reject("无权维护此题", 403);
	}
	return p;
}
function file(req: Request, name: string) {
	return (req.files as Record<string, Express.Multer.File[]> | undefined)?.[name]?.[0]?.buffer;
}
function draftOf(raw: unknown): Draft {
	return JSON.parse(String(raw));
}
function problemTags(tags: unknown) {
	if (typeof tags !== "string") return [];
	return [
		...new Set(
			tags
				.split(/[,，;；、\n]+/)
				.map((label) => label.trim())
				.filter(Boolean),
		),
	];
}
const countedSubmissions = "kind='submit' AND state='done' AND json_extract(result,'$.verdict')!='SE'";
routes.get("/home", (_req, res) => page(res, "home", {}));
routes.get("/", (req, res) => {
	const value = (name: string) => (typeof req.query[name] === "string" ? req.query[name].trim() : "");
	const q = value("q"),
		keyword = q.toLowerCase(),
		tag = value("tag"),
		lang = value("lang");
	const uid = res.locals.g.user?.id ?? 0;
	const progress = uid && ["solved", "unsolved"].includes(value("progress")) ? value("progress") : "";
	const tags = new Set<string>();
	const items = [];
	const rows = all(
		`WITH submissions AS (
		SELECT problem, count(*) AS total, sum(json_extract(result,'$.verdict')='AC') AS accepted
		FROM jobs WHERE ${countedSubmissions}
		GROUP BY problem
	), mine AS (
		SELECT problem, max(id) AS latest_id,
			max(state='done' AND json_extract(result,'$.verdict')='AC') AS solved
		FROM jobs WHERE user=? AND kind='submit' GROUP BY problem
	)
	SELECT p.id, json_extract(v.data,'$.zh.title') AS zh, json_extract(v.data,'$.en.title') AS en,
		json_extract(v.data,'$.default') AS defaultLang, json_extract(v.data,'$.tags') AS tags,
		s.total, s.accepted, mine.solved,
		CASE WHEN mine.solved THEN 'AC'
			WHEN latest.state='queued' THEN 'Queued'
			WHEN latest.state='running' THEN 'Running'
			ELSE json_extract(latest.result,'$.verdict') END AS personal_status
	FROM problems p JOIN versions v ON v.id=p.published LEFT JOIN submissions s ON s.problem=p.id
	LEFT JOIN mine ON mine.problem=p.id LEFT JOIN jobs latest ON latest.id=mine.latest_id
	ORDER BY p.id`,
		uid,
	);
	for (const row of rows) {
		const labels = problemTags(row.tags);
		for (const label of labels) tags.add(label);
		if (tag && !labels.includes(tag)) continue;
		if ((progress === "solved" && !row.solved) || (progress === "unsolved" && row.solved)) continue;
		const id = Number(row.id);
		if (
			/^p\d+$/i.test(q)
				? id !== Number(q.slice(1))
				: ![String(id), row.zh, row.en, ...labels].some((v) =>
						String(v ?? "")
							.toLowerCase()
							.includes(keyword),
					)
		)
			continue;
		const fallback = row.defaultLang === "en" ? row.en : row.zh;
		const title = String((lang === "en" ? row.en : lang === "zh" ? row.zh : fallback) || fallback || "");
		items.push({
			id,
			title,
			tags: labels,
			solved: Boolean(row.solved),
			personalStatus: row.personal_status,
			accepted: Number(row.accepted ?? 0),
			submissions: Number(row.total ?? 0),
		});
	}
	const size = 30,
		pages = Math.max(1, Math.ceil(items.length / size));
	const requested = Number(value("page"));
	const pageNumber = Number.isSafeInteger(requested) ? Math.min(pages, Math.max(1, requested)) : 1;
	page(res, "index", {
		q,
		tag,
		progress,
		lang,
		tags: [...tags].sort((a, b) => a.localeCompare(b, "zh")),
		total: items.length,
		pageNumber,
		pages,
		items: items.slice((pageNumber - 1) * size, pageNumber * size),
		owned:
			res.locals.g.user?.author || res.locals.g.user?.admin
				? all(
						"SELECT id,rev,published FROM problems WHERE owner=? OR ? ORDER BY id DESC",
						uid,
						res.locals.g.user?.admin ?? 0,
					)
				: [],
	});
});
routes.all("/account/:mode", (req, res) => {
	const mode = req.params.mode;
	if (!["login", "register", "logout"].includes(String(mode))) reject("无此操作", 404);
	if (req.method === "GET") return page(res, "account", { mode });
	if (req.method !== "POST") reject("方法无效", 405);
	if (mode === "logout") {
		req.session = null;
		return res.redirect(303, "/");
	}
	const name = bounded(req.body.name).trim(),
		password = bounded(req.body.password);
	if (!name || name.length > 48 || password.length > 256) reject("账号或密码长度无效");
	tx(() => {
		if (mode === "register") {
			if (password.length < 8) reject("密码至少 8 位");
			if (!run("DELETE FROM invites WHERE code=?", req.body.invite ?? "").changes) reject("邀请码无效");
			if (one("SELECT id FROM users WHERE name=?", name)) reject("账号已存在", 409);
			run("INSERT INTO users(name,password) VALUES(?,?)", name, passwordHash(password));
		}
		const u = one("SELECT * FROM users WHERE name=?", name);
		if (!u || !matches(password, String(u.password))) reject("账号或密码错误", 403);
		req.session = { uid: u.id, token: randomBytes(24).toString("hex") };
	});
	res.redirect(303, "/");
});
routes.all("/admin", (req, res) => {
	if (!res.locals.g.user?.admin) reject("需要管理员权限", 403);
	if (req.method === "GET")
		return page(res, "admin", {
			users: all("SELECT id,name,admin,author FROM users"),
			invites: all("SELECT code FROM invites"),
		});
	if (req.method !== "POST") reject("方法无效", 405);
	const f = req.body;
	switch (f.action) {
		case "invite":
			run("INSERT INTO invites VALUES(?)", randomBytes(16).toString("hex"));
			break;
		case "revoke":
			run("DELETE FROM invites WHERE code=?", f.code);
			break;
		case "grant":
		case "remove":
			run("UPDATE users SET author=? WHERE id=?", Number(f.action === "grant"), f.uid);
			break;
		default:
			reject("未知操作");
	}
	res.redirect(303, "/admin");
});
routes.post("/problems", (req, res) => {
	const uid = logged(res);
	if (!res.locals.g.user.admin && !res.locals.g.user.author) reject("需要出题权限", 403);
	const id = run(
		"INSERT INTO problems(owner,rev,draft) VALUES(?,1,?)",
		uid,
		JSON.stringify(blank()),
	).lastInsertRowid;
	res.redirect(303, "/studio/" + id);
});
routes.get("/studio/:pid", (req, res) => {
	const p = problem(Number(req.params.pid), res, true);
	page(res, "studio", {
		p: { id: p.id, rev: p.rev, published: p.published },
		d: draftOf(p.draft),
		reports: all(
			"SELECT id,rev,state,verified IS NOT NULL AS passed FROM jobs WHERE problem=? AND kind='verify' ORDER BY id DESC LIMIT 30",
			p.id,
		),
	});
});
routes.post("/studio/:pid", async (req, res) => {
	const pid = Number(req.params.pid),
		f = req.body;
	problem(pid, res, true);
	const zip = f.action === "zip" ? await archive(file(req, "archive") ?? reject("请选择 ZIP")) : undefined;
	const dest = tx(() => {
		// Re-read authorization and revision after asynchronous ZIP decompression.
		res.locals.g.user = one("SELECT id,author,admin FROM users WHERE id=?", logged(res));
		const p = problem(pid, res, true);
		if (String(p.rev) !== f.rev) reject("草稿已更新，请刷新", 409);
		if (f.action === "verify") {
			const j = run(
				"INSERT INTO jobs(kind,problem,user,rev,payload) VALUES('verify',?,?,?,?)",
				pid,
				logged(res),
				p.rev,
				p.draft,
			);
			return "/jobs/" + j.lastInsertRowid;
		}
		if (f.action === "publish") {
			const j = one(
				"SELECT verified FROM jobs WHERE id=? AND problem=? AND rev=? AND kind='verify' AND verified IS NOT NULL",
				f.report,
				pid,
				p.rev,
			);
			if (!j) reject("报告未通过或与草稿修订不符", 409);
			run("INSERT OR IGNORE INTO versions(problem,rev,data) VALUES(?,?,?)", pid, p.rev, j.verified);
			run(
				"UPDATE problems SET published=(SELECT id FROM versions WHERE problem=? AND rev=?) WHERE id=?",
				pid,
				p.rev,
				pid,
			);
			return "/p/" + pid;
		}
		const d = draftOf(p.draft);
		const files = Object.fromEntries(Object.entries(req.files ?? {}).map(([k, v]) => [k, v[0].buffer]));
		edit(d, f, files, zip);
		run("UPDATE problems SET draft=?,rev=rev+1 WHERE id=?", JSON.stringify(d), pid);
		return "/studio/" + pid;
	});
	res.redirect(303, dest);
});
routes.get("/studio/:pid/preview", (req, res) => {
	const p = problem(Number(req.params.pid), res, true),
		d = draftOf(p.draft);
	page(res, "problem", {
		lang: req.query.lang === "zh" || req.query.lang === "en" ? req.query.lang : d.default,
		p: { id: p.id, published: p.published },
		d: {
			time: d.time,
			memory: d.memory,
			sample_in: d.sample_in,
			sample_out: d.sample_out,
			sampleGrouping: d.sampleGrouping,
		},
		t: localized(d, req.query.lang),
		preview: true,
	});
});
routes.get(["/p/:pid", "/p/:pid/submit"], (req, res) => {
	const p = problem(Number(req.params.pid), res);
	if (!p.published) reject("题目未发布", 404);
	const d = draftOf(one("SELECT data FROM versions WHERE id=?", p.published)!.data);
	const t = localized(d, req.query.lang);
	const summary = { id: p.id, published: p.published };
	if (req.path.replace(/\/$/, "").endsWith("/submit")) {
		logged(res);
		if (req.query.version !== undefined && req.query.version !== String(p.published))
			reject("正式版本已更新，请返回题目刷新后再提交", 409);
		const lang = req.query.lang === "en" || req.query.lang === "zh" ? req.query.lang : "";
		return page(res, "submit", { p: summary, title: t.title, lang });
	}
	page(res, "problem", {
		lang: req.query.lang === "zh" || req.query.lang === "en" ? req.query.lang : d.default,
		p: summary,
		info: {
			provider: one("SELECT name FROM users WHERE id=?", p.owner)?.name ?? null,
			tags: problemTags(d.tags),
			...one(
				`SELECT count(*) AS submissions, count(*) FILTER (WHERE json_extract(result,'$.verdict')='AC') AS accepted
				FROM jobs WHERE problem=? AND ${countedSubmissions}`,
				p.id,
			),
		},
		d: {
			time: d.time,
			memory: d.memory,
			sample_in: d.sample_in,
			sample_out: d.sample_out,
			sampleGrouping: d.sampleGrouping,
		},
		t,
		recent: res.locals.g.user
			? all(
					`SELECT id, state, created, json_extract(result,'$.verdict') AS verdict FROM jobs
			WHERE user=? AND problem=? AND kind='submit' ORDER BY id DESC LIMIT 5`,
					res.locals.g.user.id,
					p.id,
				)
			: [],
	});
});
routes.post("/p/:pid", (req, res) => {
	const uid = logged(res),
		code = file(req, "cpp") ? decode(file(req, "cpp")!) : bounded(req.body.code);
	if (!code.trim()) reject("源码为空");
	const id = tx(() => {
		const p = problem(Number(req.params.pid), res);
		if (!p.published) reject("题目未发布", 404);
		if (String(p.published) !== req.body.version) reject("正式版本已更新，请刷新", 409);
		const v = one("SELECT rev FROM versions WHERE id=?", p.published)!;
		return run(
			"INSERT INTO jobs(kind,problem,user,rev,version,payload) VALUES('submit',?,?,?,?,?)",
			p.id,
			uid,
			v.rev,
			p.published,
			JSON.stringify(code),
		).lastInsertRowid;
	});
	res.redirect(303, "/jobs/" + id);
});
routes.get("/jobs/:jid", (req, res) => {
	const uid = logged(res);
	const j =
		one(
			"SELECT id,user,problem,kind,state,rev,version,result FROM jobs WHERE id=?",
			Number(req.params.jid),
		) ?? reject("无此记录", 404);
	if (j.kind === "verify") problem(Number(j.problem), res, true);
	else if (j.user !== uid) reject("只能查看自己的提交", 403);
	page(res, "job", { j, r: JSON.parse(String(j.result ?? "{}")) });
});
routes.get("/jobs/:jid/data", (req, res) => {
	const j = one("SELECT problem,kind,verified FROM jobs WHERE id=?", Number(req.params.jid));
	if (!j || j.kind !== "verify") reject("无此报告", 404);
	problem(Number(j.problem), res, true);
	if (!j.verified) reject("没有验过的数据快照", 404);
	res.json(draftOf(j.verified).cases);
});
routes.get("/history", (req, res) =>
	page(res, "history", {
		jobs: all(
			"SELECT id,problem,version,state,created,json_extract(result,'$.verdict') AS verdict FROM jobs WHERE user=? AND kind='submit' ORDER BY id DESC",
			logged(res),
		),
	}),
);
app.use("/api", routes);
app.use(routes);
app.use((err: Error, _req: Request, res: Response, next: NextFunction) => {
	if (res.headersSent) return next(err);
	const status = err instanceof ProblemError ? err.status : err instanceof multer.MulterError ? 400 : 500;
	if (status === 500) console.error(err);
	res.status(status)
		.type("text")
		.send(status === 500 ? "服务异常" : err.message);
});
if (import.meta.main)
	app.listen(Number(process.env.PORT ?? 8080), "127.0.0.1", () =>
		console.log("OJ http://127.0.0.1:" + (process.env.PORT ?? 8080)),
	);
