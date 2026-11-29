import { computed, onUnmounted, ref, shallowRef, watchEffect, type Ref } from "vue";
import {
	colorKeys,
	fontKeys,
	fontFile,
	localFont,
	iconKeys,
	maxZipBytes,
	readPackage,
	type Skin,
} from "./package.ts";

const key = "oj.skins.v1";
type Library = { active: string; skins: Skin[] };
const empty = (): Library => ({ active: "", skins: [] });
function read(): Library {
	try {
		const value = JSON.parse(localStorage.getItem(key) ?? "null");
		if (typeof value?.active === "string" && Array.isArray(value.skins))
			return {
				active: value.active,
				skins: value.skins.filter((s: Skin) => s?.name && s.light && s.dark && s.icons),
			};
	} catch {
		/* Local preferences may be unavailable. */
	}
	return empty();
}
export const library = shallowRef(read());
export const preview = shallowRef<Skin | null>(null);
export const visibleSkin = computed(
	() => preview.value ?? library.value.skins.find((s) => s.name === library.value.active),
);
export function saveSelection(name: string, imported?: Skin, remove = false) {
	const stored = read();
	let skins = stored.skins;
	if (remove || imported) skins = skins.filter((s) => s.name !== name);
	if (imported) skins.push(imported);
	const next = { active: remove ? "" : name, skins };
	localStorage.setItem(key, JSON.stringify(next));
	library.value = next;
	preview.value = null;
}
export function useSkin(mode: Ref<string>) {
	const media = matchMedia("(prefers-color-scheme: dark)");
	const dark = ref(media.matches);
	const isDark = computed(() => mode.value === "dark" || (mode.value === "system" && dark.value));
	const update = () => {
		dark.value = media.matches;
	};
	const sync = (e: StorageEvent) => {
		if (e.key === key || e.key === null) library.value = read();
	};
	media.addEventListener("change", update);
	window.addEventListener("storage", sync);
	watchEffect(() => {
		const palette = visibleSkin.value?.[isDark.value ? "dark" : "light"];
		for (const slot of colorKeys) {
			const value = palette?.[slot];
			if (value && /^#[\da-f]{6}$/i.test(value))
				document.documentElement.style.setProperty("--" + slot, value);
			else document.documentElement.style.removeProperty("--" + slot);
		}
	});
	watchEffect((cleanup) => {
		const skin = visibleSkin.value;
		const faces = new Map<string, FontFace>();
		for (const slot of fontKeys) {
			const value = skin?.fonts?.[slot];
			let family = "";
			if (typeof value === "string" && localFont.test(value)) {
				family = ["serif", "sans-serif", "monospace", "system-ui"].includes(value)
					? value
					: JSON.stringify(value);
			} else if (typeof value === "string" && fontFile.test(value)) {
				const data = skin?.fontFiles?.[value];
				if (
					typeof data === "string" &&
					data.length <= 4 * Math.ceil(maxZipBytes / 3) &&
					data.length % 4 === 0 &&
					/^[A-Za-z0-9+/]+={0,2}$/.test(data)
				) {
					let face = faces.get(value);
					if (!face) {
						face = new FontFace(
							"WAAA-Theme-" + faces.size,
							Uint8Array.from(atob(data), (char) => char.charCodeAt(0)).buffer,
						);
						document.fonts.add(face);
						faces.set(value, face);
					}
					family = face.family;
				}
			}
			if (family)
				document.documentElement.style.setProperty(
					"--font-" + slot,
					family + ", var(--default-font-" + slot + ")",
				);
		}
		cleanup(() => {
			for (const slot of fontKeys) document.documentElement.style.removeProperty("--font-" + slot);
			for (const face of faces.values()) document.fonts.delete(face);
		});
	});
	onUnmounted(() => {
		media.removeEventListener("change", update);
		window.removeEventListener("storage", sync);
	});
	return isDark;
}

async function iconImage(bytes: Uint8Array) {
	const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (
		bytes.length < 33 ||
		header.getUint32(0) !== 0x89504e47 ||
		header.getUint32(4) !== 0x0d0a1a0a ||
		header.getUint32(12) !== 0x49484452 ||
		header.getUint32(16) > 256 ||
		header.getUint32(20) > 256
	)
		throw Error("图标须为最大 256 × 256 的 PNG 图片");
	const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)], { type: "image/png" }));
	try {
		const canvas = document.createElement("canvas");
		canvas.width = canvas.height = 64;
		const scale = 64 / Math.max(bitmap.width, bitmap.height);
		const w = bitmap.width * scale,
			h = bitmap.height * scale;
		canvas.getContext("2d")!.drawImage(bitmap, (64 - w) / 2, (64 - h) / 2, w, h);
		return canvas.toDataURL("image/png");
	} finally {
		bitmap.close();
	}
}
export async function importSkin(file: File) {
	if (file.size > maxZipBytes) throw Error("主题包不能超过 512 KiB");
	const { skin, files } = readPackage(new Uint8Array(await file.arrayBuffer()));
	for (const key of iconKeys) {
		const bytes = files[`icons/${key}.png`];
		if (bytes) skin.icons[key] = await iconImage(bytes);
	}
	for (const [name, bytes] of Object.entries(files)) {
		if (!fontFile.test(name)) continue;
		try {
			await new FontFace("WAAA-Import", Uint8Array.from(bytes).buffer).load();
		} catch {
			throw Error("浏览器无法读取字体：" + name);
		}
		let binary = "";
		for (let i = 0; i < bytes.length; i += 8192)
			binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
		(skin.fontFiles ??= {})[name] = btoa(binary);
	}
	return skin;
}
