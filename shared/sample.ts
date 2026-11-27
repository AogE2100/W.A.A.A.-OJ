export type SampleGrouping = {
	countHeader: boolean;
	groups: { input: number; output: number }[];
};

export type PublicSample = { input: string; output: string; grouping?: SampleGrouping };

export function publicSamples(draft: {
	samples?: PublicSample[];
	sample_in?: string;
	sample_out?: string;
	sampleGrouping?: SampleGrouping;
}): PublicSample[] {
	if (draft.samples) return draft.samples;
	if (!draft.sample_in && !draft.sample_out) return [];
	return [{ input: draft.sample_in ?? "", output: draft.sample_out ?? "", grouping: draft.sampleGrouping }];
}

export function sampleLines(text: string) {
	if (!text) return [];
	const lines = text.split(/\r\n|\r|\n/);
	if (lines.at(-1) === "") lines.pop();
	return lines;
}

export function sampleGutter(text: string, side: "input" | "output", grouping?: SampleGrouping) {
	const lines = sampleLines(text);
	if (!grouping) return lines.map((_, index) => index + 1).join("\n");
	const labels = Array<string>(lines.length).fill("");
	let start = Number(side === "input" && grouping.countHeader);
	for (const [index, group] of grouping.groups.entries()) {
		if (group[side] > 0) labels[start] = String(index + 1);
		start += group[side];
	}
	return labels.join("\n");
}
