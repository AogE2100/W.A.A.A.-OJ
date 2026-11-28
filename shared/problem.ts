import type { PublicSample, SampleGrouping } from "./sample.ts";

export const problemLanguages = {
	cpp: "C++",
	c: "C",
	java: "Java",
	kotlin: "Kotlin",
	python3: "Python",
};
export type ProblemLanguage = keyof typeof problemLanguages;

export const submissionLanguages = {
	"cpp@waaa-author-1": { family: "cpp", label: "GNU C++20 · G++ 13.2.0", tier: "primary" },
	"c@waaa-author-1": { family: "c", label: "GNU C11 · GCC 13.2.0", tier: "primary" },
	"java@waaa-author-1": { family: "java", label: "Java 21 · OpenJDK 21.0.4", tier: "primary" },
	"kotlin@waaa-author-1": { family: "kotlin", label: "Kotlin/JVM 1.9.24", tier: "primary" },
	"python3@waaa-author-1": { family: "python3", label: "Python 3.9.18 · PyPy3 7.3.15", tier: "primary" },
	"cpp17@waaa-author-1": { family: "cpp", label: "GNU C++17 · G++ 13.2.0", tier: "extra" },
	"cpp14@waaa-author-1": { family: "cpp", label: "GNU C++14 · G++ 13.2.0", tier: "extra" },
	"java17@waaa-author-1": { family: "java", label: "Java 17 · OpenJDK 17.0.17", tier: "extra" },
	cpp: { family: "cpp", label: "C++17", tier: "legacy" },
} as const satisfies Record<
	string,
	{ family: ProblemLanguage; label: string; tier: "primary" | "extra" | "legacy" }
>;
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
};
export const difficulties = ["入门", "简单", "中等", "困难", "挑战"] as const;
export interface Draft {
	difficulty?: (typeof difficulties)[number];
	default: "zh" | "en";
	zh: Record<string, string>;
	en: Record<string, string>;
	tags: string;
	samples?: PublicSample[];
	sample_in?: string;
	sample_out?: string;
	sampleGrouping?: SampleGrouping;
	time: number;
	memory: number;
	programs: Record<
		string,
		{
			role: Role;
			code: string;
			filename?: string;
			uploadName?: string;
			extraFiles?: SourceFile[];
			language?: ProblemLanguage;
		}
	>;
	cases: Record<string, Point>;
	checker?: Checker;
	toolTests?: Record<
		string,
		{
			tool: "validator" | "checker";
			input: string;
			output: string;
			answer: string;
			expected: string;
			points?: number;
		}
	>;
	image?: string;
	engine?: "isolate-v1";
	authorToolchain?: "waaa-author-1";
	policy?: string;
	passes?: number;
	submissionType?: "source" | "answers";
	answerProgram?: boolean;
	roles?: number;
	languages?: ProblemLanguage[];
}

export function allowedSubmissionLanguages(draft: Draft): SubmissionLanguage[] {
	const runtimes = Object.keys(submissionLanguages) as SubmissionLanguage[];
	return runtimes.filter(
		(id) =>
			(draft.engine ? submissionLanguages[id].tier !== "legacy" : id === "cpp") &&
			(!draft.languages || draft.languages.includes(submissionLanguages[id].family)),
	);
}
