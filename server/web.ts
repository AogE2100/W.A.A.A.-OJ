import { personalRating, settleRatings } from "./rating.ts";
import { open } from "node:fs/promises";
import express, { type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import cookieSession from "cookie-session";
import { randomBytes } from "node:crypto";
import {
	contests,
	contestAccess,
	releaseContestProblems,
	reserved,
	finishedContests,
	problemAccessLocked,
	accessValue,
} from "./contests.ts";
import { teamsLists } from "./teams-lists.ts";
import { dist, logged, page, externalViewer } from "./pages.ts";
import { linkSync, mkdirSync, mkdtempSync, rmSync, unlinkSync } from "node:fs";
import path from "node:path";
import {
	submissionLanguages,
	allowedSubmissionLanguages,
	isPointNumber,
	type Draft,
} from "../shared/problem.ts";
import {
	all,
	blank,
	home,
	localized,
	matches,
	one,
	passwordHash,
	ProblemError,
	reject,
	run,
	secret,
	tx,
	verifiedVersion,
} from "./store.ts";
import { archive, bounded, decode, edit, key, namedSources, pointNumber } from "./data.ts";

import { publicSamples } from "../shared/sample.ts";
import { receiveAnswers } from "./answers.ts";

function sampleFields(d: Draft) {
	const samples = publicSamples(d);
	const first = samples[0];
	return {
		samples,
		sample_in: first?.input ?? "",
		sample_out: first?.output ?? "",
		sampleGrouping: first?.grouping,
	};
}

export const app = express();
app.disable("x-powered-by");

app.use(express.static(dist, { index: false, redirect: false, dotfiles: "deny" }));
const routes = express.Router();
app.use(
	cookieSession({ name: "oj", keys: [secret], sameSite: "strict", httpOnly: true, maxAge: 7 * 86400000 }),
);
app.use(express.urlencoded({ extended: false, limit: "2mb", parameterLimit: 64 }));
const multipart = multer({
	defParamCharset: "utf8",
	storage: multer.memoryStorage(),
	limits: { files: 2, fileSize: 4 * 1024 ** 2, fieldSize: 256 * 1024, parts: 64 },
});
const smallMultipart = multipart.fields(
	["archive", "input_file", "output_file", "cpp"].map((name) => ({ name, maxCount: 1 })),
);
const codeMultipart = multer({
	defParamCharset: "utf8",
	preservePath: true,
	storage: multer.memoryStorage(),
	limits: { files: 10, fileSize: 256 * 1024 + 1, fieldSize: 256 * 1024, fields: 8, parts: 20 },
}).fields([
	{ name: "sources", maxCount: 10 },
	{ name: "cpp", maxCount: 1 },
]);
const streamsPoint = (req: Request) =>
	/^\/(?:api\/)?(?:studio\/\d+\/points|p\/\d+\/answers\/\d+)\/?$/.test(req.path);
app.use((req, res, next) =>
	streamsPoint(req)
		? next()
		: /^\/(?:api\/)?(?:p\/\d+|studio\/\d+\/program)\/?$/.test(req.path)
			? codeMultipart(req, res, next)
			: smallMultipart(req, res, next),
);
app.use((req, res, next) => {
	req.session!.token ??= randomBytes(24).toString("hex");
	if (
		req.method === "POST" &&
		(streamsPoint(req) ? req.get("X-CSRF-Token") : req.body?.token) !== req.session!.token
	)
		reject("表单令牌无效", 403);
	res.locals.session = req.session;
	res.locals.g = {
		user: req.session!.uid
			? one("SELECT id,name,admin,author,external FROM users WHERE id=?", req.session!.uid)
			: null,
	};
	res.set({
		"Cache-Control": "no-store",
		"X-Content-Type-Options": "nosniff",
		"Content-Security-Policy":
			"default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; form-action 'self'",
	});
	next();
});
routes.use((req, res, next) => {
	if (!res.locals.g.user || !externalViewer(res)) return next();
	const path = req.path.replace(/\/$/, "");
	if (path === "/home" && (req.method === "GET" || req.method === "HEAD"))
		return res.redirect(302, req.baseUrl + "/contests");
	if (
		/^\/contests(?:\/|$)/.test(path) ||
		/^\/teams(?:\/\d+)?$/.test(path) ||
		["", "/profile", "/options", "/options/username"].includes(path) ||
		/^\/account\/(login|register|logout)$/.test(path)
	)
		return next();
	// Problem handlers validate the contest, its snapshot, the roster and the submission window.
	if (/^\/p\/\d+(?:\/submit|\/inputs\/\d+\/[^/]+|\/answers\/\d+)?$/.test(path)) return next();
	const job = /^\/jobs\/(\d+)(?:\/output)?$/.exec(path);
	if (
		job &&
		one(
			`SELECT 1 FROM jobs j JOIN problems p ON p.id=j.problem LEFT JOIN contest_jobs cj ON cj.job=j.id LEFT JOIN contest_entries e ON e.id=cj.entry LEFT JOIN contest_settings s ON s.contest=e.contest WHERE j.id=? AND j.kind IN ('submit','selftest') AND (s.external_open=1 OR (cj.job IS NULL AND p.external_open=1))`,
			job[1],
		)
	)
		return next();
	reject("外部成员可访问对外开放的比赛和题目", 403);
});
routes.use((_req, _res, next) => {
	releaseContestProblems();
	settleRatings();
	next();
});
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
const publicJob =
	"id NOT IN (SELECT cj.job FROM contest_jobs cj JOIN contest_entries e ON e.id=cj.entry JOIN contest_settings s ON s.contest=e.contest WHERE s.ends_at>unixepoch())";
const countedSubmissions = `kind='submit' AND state='done' AND json_extract(result,'$.verdict') NOT IN ('JE','SE') AND ${publicJob}`;
routes.get("/profile", (_req, res) => {
	const uid = logged(res);
	page(res, "profile", {
		rating: personalRating(uid),
		info: one("SELECT motto,email,blog FROM user_profiles WHERE user=?", uid) ?? {
			motto: "",
			email: "",
			blog: "",
		},
		problems: all(
			`SELECT p.id, json_extract(v.data,'$.difficulty') AS difficulty,
				max(CASE WHEN j.state='done' AND json_extract(j.result,'$.verdict')='AC' THEN 1 ELSE 0 END) AS solved
			FROM jobs j JOIN problems p ON p.id=j.problem JOIN versions v ON v.id=p.published
			WHERE j.user=? AND j.kind='submit' AND (?=0 OR p.external_open=1) GROUP BY p.id ORDER BY p.id`,
			uid,
			Number(externalViewer(res)),
		),
		contests: all(
			`SELECT c.id,c.name,c.starts_at AS started,c.starts_at AS ratedAt,r.place,r.rating_after AS rating,
				r.rating_after - lag(r.rating_after) OVER (PARTITION BY (r.rating_after IS NULL) ORDER BY c.starts_at,c.id) AS delta
			FROM contest_results r JOIN contests c ON c.id=r.contest WHERE r.user=? AND NOT EXISTS(SELECT 1 FROM contest_settings s WHERE s.contest=c.id)
			ORDER BY c.starts_at DESC,c.id DESC`,
			uid,
		)
			.concat(finishedContests(uid))
			.sort((a, b) => Number(b.started) - Number(a.started) || Number(b.id) - Number(a.id)),
	});
});
routes.post("/profile", (req, res) => {
	const uid = logged(res);
	const motto = bounded(req.body.motto).trim();
	const email = bounded(req.body.email).trim();
	const blog = bounded(req.body.blog).trim();
	if (motto.length > 120 || email.length > 254 || blog.length > 500) reject("资料内容过长");
	if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) reject("邮箱格式无效");
	if (blog && !["http:", "https:"].includes(URL.parse(blog)?.protocol ?? ""))
		reject("博客地址须为 HTTP 或 HTTPS 网址");
	run(
		`INSERT INTO user_profiles(user,motto,email,blog) VALUES(?,?,?,?)
		ON CONFLICT(user) DO UPDATE SET motto=excluded.motto,email=excluded.email,blog=excluded.blog`,
		uid,
		motto,
		email,
		blog,
	);
	res.redirect(303, "/profile");
});
function accountName(value: unknown) {
	const name = bounded(value).trim();
	if (!name || name.length > 48) reject("用户名须为 1 至 48 个字符");
	return name;
}
routes.post("/options/username", (req, res) => {
	const uid = logged(res);
	const name = accountName(req.body.name);
	if (!run("UPDATE OR IGNORE users SET name=? WHERE id=?", name, uid).changes)
		reject("用户名已被使用", 409);
	res.json({ name });
});
routes.get("/options", (_req, res) => {
	const user = res.locals.g.user;
	const codes = user?.admin
		? one(
				"SELECT i.code AS invite,e.code AS externalInvite FROM admin_invites i JOIN admin_external_invites e USING(owner) WHERE owner=?",
				user.id,
			)
		: {};
	page(res, "options", codes ?? {});
});
routes.get("/help", (_req, res) => page(res, "help", {}));
routes.use(contests, teamsLists);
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
			ELSE json_extract(latest.result,'$.verdict') END AS personal_status,
		CASE WHEN NOT mine.solved THEN json_extract(latest.result,'$.failedCase') END AS failedCase,
		json_extract(latest.result,'$.scoring.score') AS score
	FROM problems p JOIN versions v ON v.id=p.published LEFT JOIN submissions s ON s.problem=p.id
	LEFT JOIN mine ON mine.problem=p.id LEFT JOIN jobs latest ON latest.id=mine.latest_id
	WHERE ?=0 OR p.external_open=1 ORDER BY p.id`,
		uid,
		Number(externalViewer(res)),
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
			failedCase: row.failedCase,
			score: row.score,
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
	const name = accountName(req.body.name),
		password = bounded(req.body.password);
	if (password.length > 256) reject("密码长度无效");
	const destination = tx(() => {
		if (mode === "register") {
			if (password.length < 8) reject("密码至少 8 位");
			const code = bounded(req.body.invite ?? "").trim();
			const invite =
				one(
					`SELECT 0 AS external FROM admin_invites i JOIN users u ON u.id=i.owner WHERE i.code=? AND u.admin=1
				UNION ALL SELECT 1 FROM admin_external_invites i JOIN users u ON u.id=i.owner WHERE i.code=? AND u.admin=1`,
					code,
					code,
				) ?? reject("邀请码无效");
			if (one("SELECT id FROM users WHERE name=?", name)) reject("账号已存在", 409);
			run(
				"INSERT INTO users(name,password,external) VALUES(?,?,?)",
				name,
				passwordHash(password),
				invite.external,
			);
		}
		const u = one("SELECT * FROM users WHERE name=?", name);
		if (!u || !matches(password, String(u.password))) reject("账号或密码错误", 403);
		req.session = { uid: u.id, token: randomBytes(24).toString("hex") };
		return u.external && !u.admin ? "/contests" : "/";
	});
	res.redirect(303, destination);
});
routes.all("/admin", (req, res) => {
	if (!res.locals.g.user?.admin) reject("需要管理员权限", 403);
	if (req.method === "GET")
		return page(res, "admin", {
			users: all("SELECT id,name,admin,author,external FROM users"),
		});
	if (req.method !== "POST") reject("方法无效", 405);
	const f = req.body;
	if (f.action !== "grant" && f.action !== "remove") reject("未知操作");
	run("UPDATE users SET author=? WHERE id=?", Number(f.action === "grant"), f.uid);
	res.redirect(303, "/admin");
});
function authorId(res: Response) {
	const uid = logged(res);
	if (!res.locals.g.user.admin && !res.locals.g.user.author) reject("需要出题权限", 403);
	return uid;
}
routes.get("/studio", (_req, res) => {
	const uid = authorId(res);
	page(res, "author", {
		problems: all(
			`SELECT id, modified_at AS modifiedAt, coalesce(nullif(json_extract(draft, '$.' || json_extract(draft,'$.default') || '.title'), ''), nullif(json_extract(draft,'$.zh.title'), ''), nullif(json_extract(draft,'$.en.title'), ''), '未命名题目') AS title
			FROM problems WHERE owner=? OR ? ORDER BY id DESC`,
			uid,
			res.locals.g.user.admin,
		),
	});
});
routes.post("/problems", (req, res) => {
	const uid = authorId(res);
	const id = run(
		"INSERT INTO problems(owner,rev,draft,modified_at) VALUES(?,1,?,unixepoch())",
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
		submissions: all(
			"SELECT id,state,json_extract(result,'$.verdict') AS verdict, json_extract(result,'$.failedCase') AS failedCase, json_extract(result,'$.scoring.score') AS score, version IS NOT NULL AS material FROM jobs WHERE kind='submit' AND problem=? ORDER BY id DESC LIMIT 30",
			p.id,
		),
		reports: all(
			"SELECT id,rev,state,json_extract(result,'$.verdict') AS verdict, verified IS NOT NULL AS passed FROM jobs WHERE problem=? AND kind='verify' ORDER BY id DESC LIMIT 30",
			p.id,
		),
	});
});
routes.get("/studio/:pid/points/:id/:part", async (req, res) => {
	const pid = Number(req.params.pid);
	const p = problem(pid, res, true);
	if (String(p.rev) !== req.query.rev) reject("草稿已更新，请刷新", 409);
	const part = req.params.part;
	if (part !== "in" && part !== "out") reject("文件不存在", 404);
	const id = key(req.params.id);
	const point = draftOf(p.draft).cases[id];
	if (!point || point.source === "generated") reject("草稿没有该测试文件", 404);
	const ref = part === "in" ? point.inFile : point.outFile;
	const filename = id + "." + part;
	const preview = req.query.preview === "1";
	const limit = 4096;
	if (ref) {
		const location = path.join(home, "points", ref);
		if (!preview) return res.download(location, filename);
		const file = await open(location, "r");
		try {
			const bytes = Buffer.alloc(limit + 1);
			const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
			return res.json({
				text: bytes.toString("utf8", 0, Math.min(limit, bytesRead)),
				truncated: bytesRead > limit,
			});
		} finally {
			await file.close();
		}
	}
	const content = point[part];
	if (content === undefined) reject("文件不存在", 404);
	const bytes = Buffer.from(content);
	if (preview) return res.json({ text: bytes.toString("utf8", 0, limit), truncated: bytes.length > limit });
	res.attachment(filename).send(bytes);
});
const pointFiles = multer({
	storage: multer.diskStorage({
		destination(req, _file, done) {
			const dir = path.join(home, "points", String(Number(req.params.pid)));
			try {
				mkdirSync(dir, { recursive: true, mode: 0o700 });
				done(null, dir);
			} catch (e) {
				done(e as Error, dir);
			}
		},
		filename(_req, _file, done) {
			done(null, randomBytes(16).toString("hex"));
		},
	}),
	limits: { files: 2, fileSize: 8 * 1024 ** 3 + 1, fieldSize: 1024, fields: 4, parts: 7 },
}).fields([
	{ name: "input_file", maxCount: 1 },
	{ name: "output_file", maxCount: 1 },
]);
routes.post(
	"/studio/:pid/points",
	(req, res, next) => {
		problem(Number(req.params.pid), res, true);
		next();
	},
	pointFiles,
	(req, res) => {
		const pid = Number(req.params.pid);
		const uploads = req.files as Record<string, Express.Multer.File[]>;
		try {
			tx(() => {
				res.locals.g.user = one("SELECT id,author,admin FROM users WHERE id=?", logged(res));
				const problemRow = problem(pid, res, true);
				if (String(problemRow.rev) !== req.body.rev) reject("草稿已更新，请刷新", 409);
				const id = pointNumber(req.body.key);
				const d = draftOf(problemRow.draft);
				if (id in d.cases && req.body.replace !== "on") reject("同编号测试点需要明确替换", 409);
				const input = uploads.input_file?.[0] ?? reject("请选择输入文件");
				const output = uploads.output_file?.[0];
				if ([input, output].some((f) => f && f.size > 8 * 1024 ** 3)) reject("单个文件超过 8 GiB");
				d.cases[id] = {
					source: "upload",
					inFile: pid + "/" + input.filename,
					inBytes: input.size,
					...(output && { outFile: pid + "/" + output.filename, outBytes: output.size }),
				};
				for (const f of [input, output])
					if (f) run("INSERT INTO point_files(ref) VALUES(?)", pid + "/" + f.filename);
				const cases = Object.values(d.cases);
				if (
					cases.length > 200 ||
					cases.reduce(
						(sum, p) =>
							sum +
							(p.inBytes ?? Buffer.byteLength(p.in ?? "")) +
							(p.outBytes ?? Buffer.byteLength(p.out ?? "")),
						0,
					) >
						20 * 1024 ** 3
				)
					reject("每题限 200 个点、20 GiB 数据");
				run(
					"UPDATE problems SET draft=?,rev=rev+1,modified_at=unixepoch() WHERE id=?",
					JSON.stringify(d),
					pid,
				);
			});
		} catch (e) {
			for (const f of Object.values(uploads).flat()) unlinkSync(f.path);
			throw e;
		}
		res.sendStatus(204);
	},
);
routes.post(["/studio/:pid", "/studio/:pid/program"], async (req, res) => {
	const pid = Number(req.params.pid),
		f = req.body;
	problem(pid, res, true);
	if (req.path.replace(/\/$/, "").endsWith("/program") && f.action !== "program") reject("操作无效");
	const zip = f.action === "zip" ? await archive(file(req, "archive") ?? reject("请选择 ZIP")) : undefined;
	const dest = tx(() => {
		// Re-read authorization and revision after asynchronous ZIP decompression.
		res.locals.g.user = one("SELECT id,author,admin FROM users WHERE id=?", logged(res));
		const p = problem(pid, res, true);
		if (String(p.rev) !== f.rev) reject("草稿已更新，请刷新", 409);
		const d = draftOf(p.draft);
		if ((f.action === "verify" || f.action === "publish") && !Object.keys(d.cases).every(isPointNumber))
			reject("请先在测试数据页为旧名称测试点设置数字编号");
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
			if (!p.published && reserved(pid)) reject("赛题将在比赛结束后自动公开", 409);
			const version = verifiedVersion(pid, Number(p.rev), Number(f.report) || -1);
			run("UPDATE problems SET modified_at=unixepoch(),published=? WHERE id=?", version, pid);
			return "/p/" + pid;
		}

		const files = Object.fromEntries(Object.entries(req.files ?? {}).map(([k, v]) => [k, v[0]]));
		edit(d, f, files, zip, (req.files as Record<string, Express.Multer.File[]> | undefined)?.sources);
		run(
			"UPDATE problems SET draft=?,rev=rev+1,modified_at=unixepoch() WHERE id=?",
			JSON.stringify(d),
			pid,
		);
		const section = req.query.section;
		return (
			"/studio/" +
			pid +
			(typeof section === "string" && /^[a-z]{1,16}$/.test(section) ? "#" + section : "")
		);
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
			...sampleFields(d),
			...(d.submissionType === "answers" && { answerCases: Object.keys(d.cases).sort() }),
		},
		t: localized(d, req.query.lang),
		preview: true,
	});
});
routes.post("/p/:pid/access", (req, res) => {
	if (!res.locals.g.user?.admin) reject("只有管理员可以更改题目开放范围", 403);
	const pid = Number(req.params.pid);
	tx(() => {
		if (problemAccessLocked(pid)) reject("对外比赛结束前，赛题开放范围由比赛统一决定", 409);
		if (
			!run(
				"UPDATE problems SET external_open=? WHERE id=? AND published IS NOT NULL",
				accessValue(req.body.externalOpen),
				pid,
			).changes
		)
			reject("没有这道题", 404);
	});
	res.redirect(303, "/p/" + pid);
});
routes.get(["/p/:pid", "/p/:pid/submit"], (req, res) => {
	const p = problem(Number(req.params.pid), res);
	const submitting = req.path.replace(/\/$/, "").endsWith("/submit");
	const contest = contestAccess(req.query.contest, Number(p.id), res, submitting);
	if (contest) p.published = contest.version;
	if (!p.published) reject("题目未发布", 404);
	const d = draftOf(one("SELECT data FROM versions WHERE id=?", p.published)!.data);
	const t = localized(d, req.query.lang);
	const summary = {
		id: p.id,
		published: p.published,
		contest: contest?.id,
		archive: contest?.archive,
		canSubmit: contest?.canSubmit,
	};
	if (submitting) {
		logged(res);
		if (req.query.version !== undefined && req.query.version !== String(p.published))
			reject("题目已更新，请返回题目刷新后再提交", 409);
		const lang = req.query.lang === "en" || req.query.lang === "zh" ? req.query.lang : "";
		const languages = allowedSubmissionLanguages(d);
		return page(res, "submit", {
			p: summary,
			title: t.title,
			lang,
			languages,
			native: !!d.engine,
			...(d.submissionType === "answers" && { answerCases: Object.keys(d.cases).sort() }),
		});
	}
	page(res, "problem", {
		lang: req.query.lang === "zh" || req.query.lang === "en" ? req.query.lang : d.default,
		p: summary,
		info: contest
			? undefined
			: {
					provider: one("SELECT name FROM users WHERE id=?", p.owner)?.name ?? null,
					...(res.locals.g.user?.admin && {
						externalOpen: !!p.external_open,
						accessLocked: problemAccessLocked(Number(p.id)),
					}),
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
			...sampleFields(d),
			...(d.submissionType === "answers" && { answerCases: Object.keys(d.cases).sort() }),
		},
		t,
		recent: contest
			? []
			: res.locals.g.user
				? all(
						`SELECT id, state, strftime('%Y-%m-%dT%H:%M:%SZ', created) AS created, json_extract(result,'$.verdict') AS verdict, json_extract(result,'$.failedCase') AS failedCase, json_extract(result,'$.scoring.score') AS score FROM jobs
			WHERE user=? AND problem=? AND kind='submit' ORDER BY id DESC LIMIT 5`,
						res.locals.g.user.id,
						p.id,
					)
				: [],
	});
});
function publishedAnswers(pid: number, version: string, res: Response, req: Request) {
	const p = problem(pid, res);
	const contest = contestAccess(req.query.contest, pid, res, req.method === "POST");
	if (contest) p.published = contest.version;
	if (!p.published || String(p.published) !== version) reject("题目已更新或不存在", 409);
	const v = one("SELECT data,rev FROM versions WHERE id=?", p.published)!;
	const draft = draftOf(v.data);
	if (draft.submissionType !== "answers") reject("此题不接受答案文件", 404);
	return { draft, rev: v.rev, contest };
}
routes.get("/p/:pid/inputs/:version/:key", (req, res) => {
	const { draft } = publishedAnswers(Number(req.params.pid), req.params.version, res, req);
	const id = key(req.params.key);
	const point = draft.cases[id] ?? reject("测试点不存在", 404);
	if (point.inFile) return res.download(path.join(home, "points", point.inFile), id + ".in");
	res.attachment(id + ".in").send(Buffer.from(point.in ?? ""));
});
routes.post("/p/:pid/answers/:version", async (req, res) => {
	const uid = logged(res),
		pid = Number(req.params.pid),
		version = req.params.version;
	const { draft } = publishedAnswers(pid, version, res, req);
	const dir = path.join(home, "points", String(pid));
	mkdirSync(dir, { recursive: true, mode: 0o700 });
	const temp = mkdtempSync(path.join(dir, "upload-"));
	const linked: string[] = [];
	try {
		const files = await receiveAnswers(req, res, temp, Object.keys(draft.cases));
		const id = tx(() => {
			const { rev, contest } = publishedAnswers(pid, version, res, req);
			const answers: Record<string, { outFile: string }> = Object.create(null);
			for (const [name, file] of files) {
				const ref = pid + "/" + path.basename(file);
				const destination = path.join(home, "points", ref);
				linkSync(file, destination);
				linked.push(destination);
				run("INSERT INTO point_files(ref) VALUES(?)", ref);
				answers[name.slice(0, -4)] = { outFile: ref };
			}
			const job = run(
				"INSERT INTO jobs(kind,problem,user,rev,version,payload) VALUES('submit',?,?,?,?,?)",
				pid,
				uid,
				rev,
				Number(version),
				JSON.stringify({ answers }),
			).lastInsertRowid;
			if (contest) run("INSERT INTO contest_jobs VALUES(?,?)", job, contest.entry);
			return job;
		});
		linked.length = 0;
		res.status(201).json({ job: Number(id) });
	} finally {
		for (const f of linked) unlinkSync(f);
		rmSync(temp, { recursive: true, force: true });
	}
});
routes.post("/p/:pid", (req, res) => {
	const uid = logged(res);
	const id = tx(() => {
		const p = problem(Number(req.params.pid), res);
		const contest = contestAccess(req.query.contest, Number(p.id), res, true);
		if (contest) p.published = contest.version;
		if (!p.published) reject("题目未发布", 404);
		if (String(p.published) !== req.body.version) reject("题目已更新，请刷新", 409);
		const v = one("SELECT rev,data FROM versions WHERE id=?", p.published)!;
		const draft = draftOf(v.data);
		if (draft.submissionType === "answers") reject("此题请提交答案文件");
		const offered = allowedSubmissionLanguages(draft);
		const requested = req.body.language;
		// Resolve a family or an omitted choice to the primary runtime before persisting the job.
		const language =
			requested === undefined
				? offered[0]
				: offered.find((id) => id === requested || submissionLanguages[id].family === requested);
		if (!language) reject("本题未开放此语言");
		const selftest = req.body.operation === "selftest";
		if (selftest && !draft.engine) reject("此题未开放自测");
		const uploads = req.files as Record<string, Express.Multer.File[]> | undefined;
		const codeUpload = file(req, "cpp");
		let payload;
		if (uploads?.sources?.length) {
			if (req.body.code?.trim() || codeUpload) reject("请选择一种源码提交方式");
			payload = {
				language,
				files: namedSources(uploads.sources, submissionLanguages[language].family, req.body.entry),
			};
		} else {
			const source = codeUpload ? decode(codeUpload) : bounded(req.body.code);
			if (!source.trim()) reject("源码为空");
			payload = draft.engine ? { language, source } : source;
		}
		if (selftest && typeof payload !== "string")
			Object.assign(payload, { input: bounded(req.body.input ?? "") });
		const job = run(
			"INSERT INTO jobs(kind,problem,user,rev,version,payload) VALUES(?,?,?,?,?,?)",
			selftest ? "selftest" : "submit",
			p.id,
			uid,
			v.rev,
			p.published,
			JSON.stringify(payload),
		).lastInsertRowid;
		if (contest) run("INSERT INTO contest_jobs VALUES(?,?)", job, contest.entry);
		return job;
	});
	res.redirect(303, "/jobs/" + id);
});
routes.post("/jobs/:jid/rejudge", (req, res) => {
	const id = Number(req.params.jid);
	const pid = tx(() => {
		const job =
			one("SELECT problem,state,version,payload FROM jobs WHERE id=? AND kind='submit'", id) ??
			reject("无此提交", 404);
		problem(Number(job.problem), res, true);
		if (job.state !== "done") reject("此提交正在评测", 409);
		if (!job.version || job.payload === "null") reject("原始材料已到期", 410);
		run("UPDATE judgements SET current=0 WHERE submission_id=? AND current=1", id);
		run("INSERT INTO judgements(submission_id,state) VALUES(?,'queued')", id);
		run("UPDATE jobs SET result=NULL,state='queued' WHERE id=?", id);
		return job.problem;
	});
	res.redirect(303, "/studio/" + pid);
});
routes.get("/jobs/:jid", (req, res) => {
	const uid = logged(res);
	const j =
		one(
			"SELECT id,user,problem,kind,state,rev,version,result FROM jobs WHERE id=?",
			Number(req.params.jid),
		) ?? reject("无此记录", 404);
	const participation = one(
		"SELECT e.contest, EXISTS(SELECT 1 FROM contest_roster r WHERE r.entry=e.id AND r.user=?) AS member FROM contest_jobs cj JOIN contest_entries e ON e.id=cj.entry WHERE cj.job=?",
		uid,
		j.id,
	);
	if (j.kind === "verify") problem(Number(j.problem), res, true);
	else if (j.user !== uid && !(j.kind === "submit" && participation?.member))
		reject("只能查看自己的提交", 403);
	const { result, ...job } = j;
	const raw = JSON.parse(String(result ?? "{}"));
	const judgement = one("SELECT id FROM judgements WHERE submission_id=? AND current=1", j.id);
	const r =
		j.kind === "verify"
			? raw
			: {
					verdict: raw.verdict,
					failedCase: raw.failedCase,
					detail: raw.detail,
					scoring: raw.scoring && { score: raw.scoring.score, maximum: raw.scoring.maximum },
					...(j.kind === "selftest" && {
						output: raw.output,
						truncated: raw.truncated,
						run: process.env.OJ_SELFTEST_METRICS === "1" ? raw.run : undefined,
					}),
				};
	const owner = one("SELECT owner FROM problems WHERE id=?", j.problem);
	const maintain =
		!externalViewer(res) &&
		(res.locals.g.user.admin || (res.locals.g.user.author && owner?.owner === uid));
	page(res, "job", {
		j: {
			...job,
			contest: participation?.contest,
			judgement: judgement?.id,
			canRejudge: !!(j.kind === "submit" && j.state === "done" && j.version && maintain),
		},
		r,
	});
});
routes.get("/jobs/:jid/output", (req, res) => {
	const uid = logged(res);
	const j = one(
		"SELECT j.user,j.result,m.directory FROM jobs j JOIN judgements h ON h.submission_id=j.id AND h.current=1 LEFT JOIN judge_materials m ON m.judgement=h.id WHERE j.id=? AND j.kind='selftest' AND j.state='done'",
		Number(req.params.jid),
	);
	if (!j || j.user !== uid) reject("无此自测输出", 404);
	if (!j.directory || !JSON.parse(String(j.result)).outputFile) reject("无可用输出", 410);
	res.download(path.join(home, "artifacts", String(j.directory), "run", "stdout"), "stdout.txt");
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
			`SELECT j.id, j.problem, j.version, j.state, e.contest, strftime('%Y-%m-%dT%H:%M:%SZ', j.created) AS created,
				json_extract(j.result, '$.verdict') AS verdict, json_extract(j.result, '$.failedCase') AS failedCase, json_extract(j.result, '$.scoring.score') AS score,
				coalesce(nullif(json_extract(v.data, '$.' || json_extract(v.data, '$.default') || '.title'), ''),
					nullif(json_extract(v.data, '$.zh.title'), ''), nullif(json_extract(v.data, '$.en.title'), '')) AS title
			FROM jobs j LEFT JOIN versions v ON v.id=j.version LEFT JOIN contest_jobs cj ON cj.job=j.id LEFT JOIN contest_entries e ON e.id=cj.entry
			WHERE j.user=? AND j.kind='submit' ORDER BY created DESC, j.id DESC`,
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
