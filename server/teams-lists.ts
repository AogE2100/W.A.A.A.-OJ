import { personalRating, memberAverage } from "./rating.ts";
import { Router, type Response } from "express";
import { all, one, reject, run, tx } from "./store.ts";
import { externalViewer, page, logged } from "./pages.ts";

export const teamsLists = Router();
export function title(value: unknown) {
	if (typeof value !== "string" || !value.trim() || value.trim().length > 100)
		reject("名称须为 1 至 100 个字符");
	return value.trim();
}
export function problemNumbers(value: unknown) {
	if (typeof value !== "string" || !value.trim()) reject("请按顺序填写题号");
	const ids = value
		.trim()
		.split(/[\s,，]+/)
		.map((part) => {
			if (!/^P?[1-9]\d*$/i.test(part)) reject("题号无效");
			return Number(part.replace(/^p/i, ""));
		});
	if (new Set(ids).size !== ids.length) reject("题号重复");
	return ids;
}
export const captainTeams = (uid: number) =>
	all("SELECT id,name FROM teams WHERE disbanded=0 AND captain=? ORDER BY id", uid);
const listsFrom = `FROM problem_lists l LEFT JOIN teams t ON t.id=l.team
	LEFT JOIN team_members m ON m.team=l.team AND m.user=? AND m.joined=1
	WHERE l.deleted=0 AND (l.team IS NULL OR (t.disbanded=0 AND (l.team_public=1 OR m.joined=1)))`;
export const versionTitle =
	"coalesce(nullif(json_extract(v.data,'$.' || json_extract(v.data,'$.default') || '.title'),''),nullif(json_extract(v.data,'$.zh.title'),''),json_extract(v.data,'$.en.title'))";
const membership = `FROM teams t JOIN team_members m ON m.team=t.id WHERE t.disbanded=0 AND m.user=?`;
function teamMembers(team: number) {
	return all(
		`SELECT u.id,u.name FROM team_members m JOIN users u ON u.id=m.user JOIN teams t ON t.id=m.team
		WHERE m.team=? AND m.joined=1 ORDER BY (u.id=t.captain) DESC,u.id`,
		team,
	);
}
function withMembers(team: NonNullable<ReturnType<typeof one>>) {
	const members = teamMembers(Number(team.id));
	return { ...team, members, rating: memberAverage(members.map((m) => personalRating(Number(m.id)))) };
}
teamsLists.get("/teams", (_req, res) => {
	const uid = logged(res);
	page(res, "teams", {
		uid,
		teams: all(`SELECT t.id,t.name,t.captain,m.joined ${membership} ORDER BY t.id`, uid).map(withMembers),
	});
});
teamsLists.get("/teams/:tid", (req, res) => {
	const uid = logged(res),
		id = Number(req.params.tid);
	const team =
		one(`SELECT t.id,t.name,t.captain,m.joined ${membership} AND t.id=?`, uid, id) ??
		reject("队伍不存在", 404);
	const history = all(
		`SELECT c.id,c.name,c.starts_at AS start,s.ends_at AS ratedAt,avg(rc.rating_after) AS rating
		FROM contest_entries e JOIN contests c ON c.id=e.contest JOIN contest_settings s ON s.contest=c.id
		JOIN contest_roster r ON r.entry=e.id JOIN rating_changes rc ON rc.contest=c.id AND rc.user=r.user
		WHERE e.team=? GROUP BY c.id ORDER BY s.ends_at,c.id`,
		id,
	);
	if (history.length) {
		const first = history[0];
		const lineup = all(
			"SELECT r.user FROM contest_entries e JOIN contest_roster r ON r.entry=e.id WHERE e.contest=? AND e.team=?",
			first.id,
			id,
		);
		history.unshift({
			id: 0,
			name: "首次参赛",
			ratedAt: first.start,
			rating: memberAverage(lineup.map((r) => personalRating(Number(r.user), Number(first.start)))),
		});
	}
	page(res, "team", { uid, team: withMembers(team), history });
});
teamsLists.post(["/teams", "/teams/:tid"], (req, res) => {
	const uid = logged(res);
	const destination = tx(() => {
		const { action } = req.body;
		if (action === "create" && !req.params.tid) {
			const id = run(
				"INSERT INTO teams(name,captain) VALUES(?,?)",
				title(req.body.name),
				uid,
			).lastInsertRowid;
			run("INSERT INTO team_members VALUES(?,?,1)", id, uid);
			return "/teams/" + id;
		}
		const team =
			one("SELECT * FROM teams WHERE id=? AND disbanded=0", Number(req.params.tid ?? req.body.team)) ??
			reject("队伍不存在", 404);
		if (action === "disband") {
			if (team.captain !== uid) reject("仅队长可以解散队伍", 403);
			run("UPDATE teams SET disbanded=1 WHERE id=?", team.id);
			run("DELETE FROM team_members WHERE team=?", team.id);
			return "/teams";
		}
		if (action === "rename") {
			if (team.captain !== uid) reject("仅队长可以更改队名", 403);
			run("UPDATE teams SET name=? WHERE id=?", title(req.body.name), team.id);
		} else if (action === "invite") {
			if (team.captain !== uid) reject("只有队长可以邀请成员", 403);
			if (
				Number(one("SELECT count(*) AS n FROM team_members WHERE team=? AND joined=1", team.id)!.n) >=
				3
			)
				reject("队伍已有三人", 409);
			const user =
				one("SELECT id FROM users WHERE name=?", title(req.body.name)) ?? reject("账号不存在", 404);
			if (one("SELECT 1 FROM team_members WHERE team=? AND user=?", team.id, user.id))
				reject("该用户已在队中或已收到邀请", 409);
			run("INSERT INTO team_members VALUES(?,?,0)", team.id, user.id);
		} else if (action === "accept") {
			if (
				Number(one("SELECT count(*) AS n FROM team_members WHERE team=? AND joined=1", team.id)!.n) >=
				3
			)
				reject("队伍已有三人", 409);
			if (
				!run("UPDATE team_members SET joined=1 WHERE team=? AND user=? AND joined=0", team.id, uid)
					.changes
			)
				reject("没有待接受的邀请", 409);
		} else if (action === "decline") {
			run("DELETE FROM team_members WHERE team=? AND user=? AND joined=0", team.id, uid);
			return "/teams";
		} else if (action === "leave") {
			if (team.captain === uid) reject("队长不能退出自己的队伍");
			run("DELETE FROM team_members WHERE team=? AND user=?", team.id, uid);
		} else reject("未知队伍操作");
		return req.params.tid && action !== "leave" ? "/teams/" + team.id : "/teams";
	});
	res.redirect(303, destination);
});
function listAccess(res: Response, id: number) {
	const user = res.locals.g.user;
	const list =
		one(`SELECT l.*,t.name AS teamName,t.captain,m.joined ${listsFrom} AND l.id=?`, user?.id ?? 0, id) ??
		reject("题单不存在", 404);
	const owner = list.owner === user?.id;
	const canChangeVisibility = list.team != null && !!list.joined && owner;
	const canEdit =
		list.team != null
			? !!list.joined && (owner || list.captain === user?.id)
			: !!(user?.admin || (!externalViewer(res) && user?.author && owner));
	return { list, canEdit, canChangeVisibility };
}
function teamVisibility(value: unknown, current: number) {
	if (value === undefined) return current;
	if (value === "private") return 0;
	if (value === "public") return 1;
	return reject("题单可见范围无效");
}
function listProblemChoices(res: Response) {
	return all(
		`SELECT p.number AS id,p.number,${versionTitle} AS title FROM problems p JOIN versions v ON v.id=p.published
		WHERE (?=0 OR p.external_open=1) ORDER BY p.number`,
		Number(externalViewer(res)),
	);
}
teamsLists.get("/lists", (_req, res) => {
	const uid = logged(res);
	const teams = all(`SELECT t.id,t.name ${membership} AND m.joined=1 ORDER BY t.id`, uid);
	const canPublic = !externalViewer(res) && !!(res.locals.g.user?.author || res.locals.g.user?.admin);
	page(res, "lists", {
		teams,
		canPublic,
		problemChoices: canPublic || teams.length ? listProblemChoices(res) : [],
		items: all(
			`SELECT l.id,l.title,t.name AS team,l.team_public AS teamPublic,(SELECT count(*) FROM list_problems p JOIN problems item ON item.id=p.problem WHERE p.list=l.id AND (?=0 OR item.external_open=1)) AS total,
				(SELECT count(*) FROM list_problems p JOIN problems item ON item.id=p.problem WHERE p.list=l.id AND (?=0 OR item.external_open=1) AND EXISTS
					(SELECT 1 FROM jobs j WHERE j.problem=p.problem AND j.user=? AND j.kind='submit' AND j.state='done' AND json_extract(j.result,'$.verdict')='AC')) AS solved
				${listsFrom} ORDER BY l.id DESC`,
			Number(externalViewer(res)),
			Number(externalViewer(res)),
			uid,
			uid,
		),
	});
});
teamsLists.get("/lists/:lid", (req, res) => {
	const uid = logged(res);
	const { list, canEdit, canChangeVisibility } = listAccess(res, Number(req.params.lid));
	const problems = all(
		`SELECT p.number AS id,${versionTitle} AS title,p.difficulty,
		exists(SELECT 1 FROM jobs j WHERE j.problem=p.id AND j.user=? AND j.kind='submit' AND json_extract(j.result,'$.verdict')='AC') AS solved
		FROM list_problems lp JOIN problems p ON p.id=lp.problem JOIN versions v ON v.id=p.published WHERE lp.list=? AND (?=0 OR p.external_open=1) ORDER BY lp.position`,
		uid,
		list.id,
		Number(externalViewer(res)),
	);
	page(res, "list", {
		list,
		canEdit,
		canChangeVisibility,
		problems,
		problemChoices: canEdit ? listProblemChoices(res) : [],
	});
});
teamsLists.post(["/lists", "/lists/:lid"], (req, res) => {
	const uid = logged(res),
		user = res.locals.g.user;
	const destination = tx(() => {
		if (req.params.lid && req.body.action === "delete") {
			const { list, canEdit } = listAccess(res, Number(req.params.lid));
			if (!canEdit) reject("无权删除题单", 403);
			if (Number(req.body.rev) !== list.revision) reject("题单已更新，请刷新", 409);
			run("DELETE FROM list_problems WHERE list=?", list.id);
			run("UPDATE problem_lists SET deleted=1 WHERE id=?", list.id);
			return "/lists";
		}
		let lid: number;
		const name = title(req.body.title);
		const external = Number(externalViewer(res));
		const ids =
			typeof req.body.problems === "string" && !req.body.problems.trim()
				? []
				: problemNumbers(req.body.problems);
		if (req.params.lid) {
			lid = Number(req.params.lid);
			const { list, canEdit, canChangeVisibility } = listAccess(res, lid);
			if (!canEdit) reject("无权维护题单", 403);
			if (req.body.visibility !== undefined && !canChangeVisibility)
				reject("只有团队题单创建人可以修改可见范围", 403);
			if (
				!run(
					"UPDATE problem_lists SET title=?,team_public=?,revision=revision+1 WHERE id=? AND revision=?",
					name,
					teamVisibility(req.body.visibility, Number(list.team_public)),
					lid,
					Number(req.body.rev),
				).changes
			)
				reject("题单已更新，请刷新", 409);
		} else {
			const team = req.body.team ? Number(req.body.team) : null;
			if (team !== null) {
				if (!one(`SELECT t.id ${membership} AND m.joined=1 AND t.id=?`, uid, team))
					reject("只有已加入该队伍的成员可以创建团队题单", 403);
			} else {
				if (external || (!user.author && !user.admin)) reject("创建公共题单需要出题权限", 403);
				if (req.body.visibility !== undefined) reject("公开题单不设队内可见范围");
			}
			lid = Number(
				run(
					"INSERT INTO problem_lists(title,owner,team,team_public) VALUES(?,?,?,?)",
					name,
					uid,
					team,
					teamVisibility(req.body.visibility, 0),
				).lastInsertRowid,
			);
		}
		for (const [i, number] of ids.entries()) {
			const p = one(
				"SELECT id FROM problems WHERE number=? AND published IS NOT NULL AND (?=0 OR external_open=1)",
				number,
				external,
			);
			if (!p) reject("题库中没有 P" + number);
			ids[i] = Number(p.id);
		}
		if (req.params.lid) {
			// An external editor only submits the visible rows. Keep any school-only problems in place.
			if (external) {
				for (const row of all(
					"SELECT lp.problem,lp.position FROM list_problems lp JOIN problems p ON p.id=lp.problem WHERE lp.list=? AND p.external_open=0 ORDER BY lp.position",
					lid,
				))
					ids.splice(Number(row.position), 0, Number(row.problem));
			}
			run("DELETE FROM list_problems WHERE list=?", lid);
		}
		if (!ids.length) reject("请至少添加一道题目");
		for (const [i, pid] of ids.entries()) run("INSERT INTO list_problems VALUES(?,?,?)", lid, pid, i);
		return "/lists/" + lid;
	});
	res.redirect(303, destination);
});
