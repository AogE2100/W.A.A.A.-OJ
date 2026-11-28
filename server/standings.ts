import { all, one } from "./store.ts";

export function standings(e: { id: number; start: number; end: number }, until = e.end) {
	const teams = all(
		"SELECT id,name FROM contest_entries WHERE contest=? AND id NOT IN (SELECT entry FROM registration_status) ORDER BY id",
		e.id,
	);
	type Cell = { wrong: number; minute: number | null; pending: number };
	const rows = teams.map((t) => ({
		entry: Number(t.id),
		name: String(t.name),
		place: 0,
		solved: 0,
		penalty: 0,
		last: 0,
		participated: false,
		firstACs: new Map<number, number>(),
		cells: {} as Record<number, Cell>,
	}));
	const byId = new Map(rows.map((row) => [row.entry, row]));
	const jobs = all(
		`SELECT cj.entry,j.user,cp.position,unixepoch(j.created) AS time,j.state,json_extract(j.result,'$.verdict') AS verdict
		FROM contest_entries e JOIN contest_jobs cj ON cj.entry=e.id JOIN jobs j ON j.id=cj.job
		JOIN contest_problems cp ON cp.contest=e.contest AND cp.problem=j.problem
		WHERE e.contest=? AND e.id NOT IN (SELECT entry FROM registration_status) AND j.kind='submit' AND unixepoch(j.created)<? ORDER BY j.created,j.id`,
		e.id,
		until,
	);
	for (const job of jobs) {
		const row = byId.get(Number(job.entry))!;
		if (job.state === "done" && job.verdict && !["JE", "SE", "SKIPPED"].includes(String(job.verdict)))
			row.participated = true;
		const cell = (row.cells[Number(job.position)] ??= { wrong: 0, minute: null, pending: 0 });
		if (cell.minute !== null) continue;
		if (job.state !== "done") {
			cell.pending++;
			continue;
		}
		if (job.verdict === "AC") {
			cell.minute = Math.floor((Number(job.time) - e.start) / 60);
			row.solved++;
			const uid = Number(job.user);
			row.firstACs.set(uid, (row.firstACs.get(uid) ?? 0) + 1);
			row.penalty += cell.minute + cell.wrong * 20;
			row.last = cell.minute;
		} else if (!["CE", "JE", "SE", "SKIPPED"].includes(String(job.verdict))) cell.wrong++;
	}
	const compare = (a: (typeof rows)[number], b: typeof a) =>
		b.solved - a.solved || a.penalty - b.penalty || a.last - b.last;
	rows.sort((a, b) => compare(a, b) || a.name.localeCompare(b.name, "zh"));
	for (const [i, row] of rows.entries())
		row.place = i && compare(row, rows[i - 1]) === 0 ? rows[i - 1].place : i + 1;
	return rows;
}
export function awaitingResults(id: number) {
	return !!one(
		`SELECT 1 FROM contest_entries e JOIN contest_jobs cj ON cj.entry=e.id JOIN jobs j ON j.id=cj.job
		JOIN contest_settings s ON s.contest=e.contest
		WHERE e.contest=? AND e.id NOT IN (SELECT entry FROM registration_status) AND j.kind='submit' AND unixepoch(j.created)<s.ends_at AND j.state<>'done' LIMIT 1`,
		id,
	);
}
