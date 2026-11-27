import type { SampleGrouping } from "./sample.ts";

export type Role = "main" | "validator" | "generator" | "AC" | "WA";
export type Point = {
	source: string;
	in?: string;
	out?: string;
	generator?: string;
	args?: string[];
	seed?: string;
};
export interface Draft {
	default: "zh" | "en";
	zh: Record<string, string>;
	en: Record<string, string>;
	tags: string;
	sample_in: string;
	sample_out: string;
	sampleGrouping?: SampleGrouping;
	time: number;
	memory: number;
	programs: Record<string, { role: Role; code: string }>;
	cases: Record<string, Point>;
	image?: string;
}
