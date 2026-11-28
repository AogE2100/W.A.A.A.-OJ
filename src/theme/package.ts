import { strFromU8, unzipSync } from "fflate";

export const colorKeys = [
	"canvas",
	"paper",
	"surface",
	"ink",
	"muted",
	"line",
	"band",
	"on-band",
	"on-accent",
	"control-border",
	"control-accent",
	"mint",
	"amber",
	"brick",
	"signal",
] as const;
export const iconKeys = [
	"home",
	"contest",
	"library",
	"list",
	"submit",
	"author",
	"teams",
	"help",
	"options",
] as const;
export const fontKeys = ["ui", "heading", "reading", "code"] as const;
export type FontSlots = Partial<Record<(typeof fontKeys)[number], string>>;
export const fontFile = /^fonts\/[A-Za-z0-9][A-Za-z0-9_-]{0,63}\.woff2$/;
export const localFont = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]{0,79}$/u;
export type IconKey = (typeof iconKeys)[number];
type Palette = Partial<Record<(typeof colorKeys)[number], string>>;
export type Skin = {
	name: string;
	fonts?: FontSlots;
	fontFiles?: Record<string, string>;
	light: Palette;
	dark: Palette;
	icons: Partial<Record<IconKey, string>>;
};
export const maxZipBytes = 512 * 1024;

function object(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function palette(value: unknown): Palette {
	if (value === undefined) return {};
	if (!object(value)) throw Error("配色必须是对象");
	const result: Palette = {};
	for (const [key, color] of Object.entries(value)) {
		const slot = colorKeys.find((k) => k === key);
		if (!slot || typeof color !== "string" || !/^#[\da-f]{6}$/i.test(color))
			throw Error("无效的颜色设置：" + key);
		result[slot] = color;
	}
	return result;
}
export function readPackage(bytes: Uint8Array) {
	if (bytes.length < 22 || bytes.length > maxZipBytes) throw Error("请选择 512 KiB 以内的 ZIP 文件");
	const names = new Set<string>();
	let total = 0;
	const files = unzipSync(bytes, {
		filter(entry) {
			if (names.has(entry.name)) throw Error("主题包内有重名文件");
			names.add(entry.name);
			if (entry.name.startsWith("__MACOSX/") || entry.name.split("/").at(-1) === ".DS_Store")
				return false;
			if (["icons/", "fonts/"].includes(entry.name) && entry.originalSize === 0) return false;
			const manifest = entry.name === "theme.json";
			const font = fontFile.test(entry.name);
			if (!manifest && !font && !iconKeys.some((key) => entry.name === `icons/${key}.png`))
				throw Error("不支持的主题文件：" + entry.name);
			total += entry.originalSize;
			if (total > maxZipBytes || entry.originalSize > (manifest ? 8192 : font ? maxZipBytes : 65536))
				throw Error("主题文件超过大小限制");
			return true;
		},
	});
	if (!files["theme.json"]) throw Error("ZIP 根目录缺少 theme.json");
	const meta: unknown = JSON.parse(strFromU8(files["theme.json"]));
	if (
		!object(meta) ||
		meta.version !== 1 ||
		typeof meta.name !== "string" ||
		Object.keys(meta).some((k) => !["version", "name", "light", "dark", "fonts"].includes(k))
	)
		throw Error("主题配置仅支持 version、name、light、dark 和 fonts");
	const name = meta.name.trim();
	if (!name || name.length > 48) throw Error("主题名称须为 1 至 48 个字符");
	const skin: Skin = { name, light: palette(meta.light), dark: palette(meta.dark), icons: {} };
	if (meta.fonts !== undefined) {
		if (!object(meta.fonts)) throw Error("fonts 必须是对象");
		const fonts: FontSlots = {};
		for (const [key, value] of Object.entries(meta.fonts)) {
			const slot = fontKeys.find((k) => k === key);
			if (
				!slot ||
				typeof value !== "string" ||
				!(localFont.test(value) || (fontFile.test(value) && files[value]))
			)
				throw Error("无效的字体设置：" + key);
			fonts[slot] = value;
		}
		skin.fonts = fonts;
	}
	for (const name of Object.keys(files).filter((name) => fontFile.test(name))) {
		if (!Object.values(skin.fonts ?? {}).includes(name)) throw Error("主题未使用字体：" + name);
		const bytes = files[name];
		const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		if (
			bytes.length < 48 ||
			header.getUint32(0) !== 0x774f4632 ||
			header.getUint32(8) !== bytes.length ||
			header.getUint32(16) > 8 * 1024 * 1024
		)
			throw Error("WOFF2 字体格式或大小无效：" + name);
	}
	return { skin, files };
}
