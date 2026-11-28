import { strToU8, zipSync } from "fflate";
import { expect, test } from "vite-plus/test";
import { readPackage } from "../src/theme/package.ts";

test("主题只接受约定的颜色、字段和图标文件", () => {
	const meta = { version: 1, name: "测试" };
	for (const extra of [
		{ light: { width: "#123456" } },
		{ dark: { band: "url(test)" } },
		{ css: "body{}" },
	]) {
		expect(() =>
			readPackage(zipSync({ "theme.json": strToU8(JSON.stringify({ ...meta, ...extra })) })),
		).toThrow();
	}
	for (const name of ["layout.css", "icons/home.svg", "icons/other.png"]) {
		expect(() =>
			readPackage(zipSync({ "theme.json": strToU8(JSON.stringify(meta)), [name]: new Uint8Array() })),
		).toThrow();
	}
	expect(() => readPackage(zipSync({ "theme.json": new Uint8Array(8193) }))).toThrow();
});

test("主题字体支持本机字体名，拒绝字号、外部资源和缺失的字体文件", () => {
	const theme = (fonts: unknown, files: Record<string, Uint8Array> = {}) =>
		readPackage(
			zipSync({ "theme.json": strToU8(JSON.stringify({ version: 1, name: "测试", fonts })), ...files }),
		);
	expect(theme({ ui: "思源黑体", reading: "Times New Roman", code: "monospace" }).skin.fonts?.reading).toBe(
		"Times New Roman",
	);
	for (const fonts of [
		{ size: "18px" },
		{ heading: "url(https://example.com/font)" },
		{ heading: "fonts/missing.woff2" },
		{ code: "var(--ink)" },
	])
		expect(() => theme(fonts)).toThrow();
	expect(() =>
		theme({ heading: "fonts/title.woff2" }, { "fonts/title.woff2": new Uint8Array(48) }),
	).toThrow();
});
