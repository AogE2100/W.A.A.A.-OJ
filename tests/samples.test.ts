import { expect, test } from "vite-plus/test";
import { sampleGutter, sampleLines } from "../shared/sample.ts";

test("行号包含空白行，末尾换行不增加一行", () => {
	expect(sampleLines("")).toEqual([]);
	expect(sampleLines("\n")).toEqual([""]);
	expect(sampleGutter("a\r\n\r\nb\r\n", "input")).toBe("1\n2\n3");
});

test("输入与输出按各自的组边界编号，T 行及组内后续行留空", () => {
	const grouping = {
		countHeader: true,
		groups: [
			{ input: 2, output: 1 },
			{ input: 1, output: 2 },
		],
	};
	expect(sampleGutter("2\n3\n1 2 3\n0\n", "input", grouping)).toBe("\n1\n\n2");
	expect(sampleGutter("6\n0\n0\n", "output", grouping)).toBe("1\n2\n");
});

test("没有 T 行时从第一行标组号，空输出组不占行", () => {
	const grouping = {
		countHeader: false,
		groups: [
			{ input: 1, output: 0 },
			{ input: 1, output: 1 },
		],
	};
	expect(sampleGutter("a\nb", "input", grouping)).toBe("1\n2");
	expect(sampleGutter("b", "output", grouping)).toBe("2");
});
