import type { Draft } from "../../shared/problem.ts";

type User = { id: number; name: string; admin: number; author: number };
type Problem = { id: number; published: number | null };
type Job = { id: number; problem: number; rev: number; state: string; version: number; kind: string };
type Result = {
	verdict?: string;
	detail?: string;
	passed?: boolean;
	rows?: { program: string; point: string; expected: string; actual: string; detail: string }[];
};
export type Pages = {
	home: Record<string, never>;
	index: {
		q: string;
		tag: string;
		progress: string;
		lang: string;
		tags: string[];
		total: number;
		pageNumber: number;
		pages: number;
		items: {
			id: number;
			title: string;
			tags: string[];
			solved: boolean;
			personalStatus: string | null;
			accepted: number;
			submissions: number;
		}[];
		owned: (Problem & { rev: number })[];
	};
	account: { mode: string };
	admin: { invites: { code: string }[]; users: User[] };
	studio: {
		p: Problem & { rev: number };
		d: Draft;
		reports: (Pick<Job, "id" | "rev" | "state"> & { passed: number })[];
	};
	problem: {
		lang: "zh" | "en";
		p: Problem;
		d: Pick<Draft, "sample_in" | "sample_out" | "sampleGrouping" | "memory" | "time">;
		t: Record<string, string>;
		preview?: boolean;
		info?: { provider: string | null; tags: string[]; submissions: number; accepted: number };
		recent?: (Pick<Job, "id" | "state"> & { created: string; verdict: string | null })[];
	};
	submit: { p: { id: number; published: number }; title: string; lang: string };
	history: { jobs: (Job & { created: string; verdict: string | null })[] };
	job: { j: Job; r: Result };
};
export type Page = { [K in keyof Pages]: { page: K; data: Pages[K] } }[keyof Pages] & {
	token: string;
	user: User | null;
};
