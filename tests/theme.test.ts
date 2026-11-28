import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { expect, test } from "vite-plus/test";
import { readPackage } from "../src/theme/package.ts";

test("示例主题提供浅深色和一个主页图标", () => {
	const { skin, files } = readPackage(
		readFileSync(new URL("../public/themes/example.zip", import.meta.url)),
	);
	expect(skin.name).toBe("港湾");
	expect(skin.light.band).not.toBe(skin.dark.band);
	expect(files["icons/home.png"]).toBeDefined();
});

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
