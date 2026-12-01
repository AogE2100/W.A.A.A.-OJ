import type { PublicSample } from "./sample.ts";

export const problemLanguages = {
	cpp: "C++",
	c: "C",
	java: "Java",
	kotlin: "Kotlin",
	python3: "Python",
};
export type ProblemLanguage = keyof typeof problemLanguages;

export const submissionLanguages = {
	"cpp@waaa-author-1": { family: "cpp", label: "C++20", tier: "primary" },
	"c@waaa-author-1": { family: "c", label: "C11", tier: "primary" },
	"java@waaa-author-1": { family: "java", label: "Java 21", tier: "primary" },
	"kotlin@waaa-author-1": { family: "kotlin", label: "Kotlin 1.9.24", tier: "primary" },
	"python3@waaa-author-1": { family: "python3", label: "Python 3.9.18", tier: "primary" },
	"cpp23@waaa-author-1": { family: "cpp", label: "C++23", tier: "extra" },
	"cpp17@waaa-author-1": { family: "cpp", label: "C++17", tier: "extra" },
	"cpp14@waaa-author-1": { family: "cpp", label: "C++14", tier: "extra" },
	"java17@waaa-author-1": { family: "java", label: "Java 17", tier: "extra" },
} as const satisfies Record<string, { family: ProblemLanguage; label: string; tier: "primary" | "extra" }>;
export type SubmissionLanguage = keyof typeof submissionLanguages;
export const sourceExtensions = {
	".cpp": "cpp",
	".c": "c",
	".java": "java",
	".kt": "kotlin",
	".py": "python3",
} as const satisfies Record<string, ProblemLanguage>;
export const acceptedSourceExtensions = Object.keys(sourceExtensions).join(", ");
export function sourceLanguage(filename: unknown): ProblemLanguage | undefined {
	if (typeof filename !== "string") return;
	const dot = filename.lastIndexOf(".");
	const extension = filename.slice(dot);
	if (dot > 0 && !/[\\/]/.test(filename) && Object.hasOwn(sourceExtensions, extension))
		return sourceExtensions[extension as keyof typeof sourceExtensions];
}
export type SourceFile = { name: string; source: string };
export type Role =
	| "main"
	| "validator"
	| "generator"
	| "AC"
	| "WA"
	| "interactor"
	| "TLE"
	| "RE"
	| "PE"
	| "POINTS";
export const builtinCheckers = [
	"lcmp",
	"yesno",
	"nyesno",
	"wcmp",
	"fcmp",
	"icmp",
	"ncmp",
	"uncmp",
	"dcmp",
	"rcmp4",
	"rcmp6",
	"rcmp9",
] as const;
export type Checker = { kind: (typeof builtinCheckers)[number] } | { kind: "custom"; code: string };
export const pointNumberPattern = "[1-9][0-9]{0,47}";
const pointNumberRegex = new RegExp("^" + pointNumberPattern + "$");
export const isPointNumber = (value: string) => pointNumberRegex.test(value);

export type Point = {
	source: string;
	in?: string;
	out?: string;
	inFile?: string;
	outFile?: string;
	inBytes?: number;
	outBytes?: number;
	generator?: string;
	args?: string[];
	seed?: string;
	batch?: string;
	outputIndex?: number;
};
export type StudioPoint = Pick<Point, "source" | "generator" | "args" | "seed" | "batch" | "outputIndex"> & {
	hasAnswer?: true;
};
export type StudioDraft = Omit<Draft, "cases"> & { cases: Record<string, StudioPoint> };
export const difficulties = ["入门", "简单", "中等", "困难", "挑战"] as const;
export interface Draft {
	singleStatement?: true;
	difficulty?: (typeof difficulties)[number];
	default: "zh" | "en";
	zh: Record<string, string>;
	en: Record<string, string>;
	tags: string;
	publicFiles?: { name: string; digest: string }[];
	samples: PublicSample[];
	time: number;
	memory: number;
	programs: Record<
		string,
		{
			role: Role;
			code: string;
			filename: string;
			extraFiles?: SourceFile[];
			language: ProblemLanguage;
		}
	>;
	cases: Record<string, Point>;
	checker?: Checker;
	toolTests?: Record<
		string,
		{
			tool: "validator" | "checker";
			group?: string;
			input: string;
			output: string;
			answer: string;
			expected: string;
			points?: number;
		}
	>;
	authorToolchain?: "waaa-author-1";
	policy?: string;
	passes?: number;
	submissionType?: "source" | "answers";
	roles?: number;
	languages?: ProblemLanguage[];
}

export function allowedSubmissionLanguages(draft: Draft): SubmissionLanguage[] {
	const runtimes = Object.keys(submissionLanguages) as SubmissionLanguage[];
	return runtimes.filter(
		(id) => !draft.languages || draft.languages.includes(submissionLanguages[id].family),
	);
}
