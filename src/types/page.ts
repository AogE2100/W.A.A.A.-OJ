import type { PublicSample } from "../../shared/sample.ts";
import type { Draft, SubmissionLanguage } from "../../shared/problem.ts";

type User = { id: number; name: string; admin: number; author: number };
type Problem = { id: number; published: number | null };
type Job = {
	judgement?: number;
	canRejudge?: boolean;
	id: number;
	problem: number;
	rev: number;
	state: string;
	version: number;
	kind: string;
};
type Result = {
	verdict?: string;
	detail?: string;
	passed?: boolean;
	scoring?: { score: number; maximum: number };
	output?: string;
	truncated?: boolean;
	run?: { cpuSeconds: number; memoryKiB: number };
	rows?: { program: string; point: string; expected: string; actual: string; detail: string }[];
};
export type Pages = {
	home: Record<string, never>;
	help: Record<string, never>;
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
	};
	account: { mode: string };
	admin: { invites: { code: string }[]; users: User[] };
	author: { problems: { id: number; title: string; modifiedAt: number | null }[] };
	studio: {
		p: Problem & { rev: number };
		d: Draft;
		submissions: { id: number; state: string; verdict: string | null; material: number }[];
		reports: (Pick<Job, "id" | "rev" | "state"> & { passed: number })[];
	};
	problem: {
		lang: "zh" | "en";
		p: Problem;
		d: Pick<Draft, "memory" | "time"> & {
			samples: PublicSample[];
			answerCases?: string[];
		};
		t: Record<string, string>;
		preview?: boolean;
		info?: { provider: string | null; tags: string[]; submissions: number; accepted: number };
		recent?: (Pick<Job, "id" | "state"> & { created: string; verdict: string | null })[];
	};
	submit: {
		answerCases?: string[];
		languages: SubmissionLanguage[];
		native: boolean;
		p: { id: number; published: number };
		title: string;
		lang: string;
	};
	history: {
		jobs: (Pick<Job, "id" | "problem" | "state"> & {
			version: number | null;
			created: string | null;
			title: string | null;
			verdict: string | null;
		})[];
	};
	job: { j: Job; r: Result };
};
export type Page = { [K in keyof Pages]: { page: K; data: Pages[K] } }[keyof Pages] & {
	token: string;
	user: User | null;
};
