import { computed, inject, nextTick, onMounted, onUnmounted, ref, shallowRef, type ComputedRef } from "vue";
import { navigate as go, router } from "./router.ts";
import type { Draft } from "../shared/problem.ts";
import type { Pages } from "./types/page.ts";

type Operation = { url: string; data: FormData };
function action(form: HTMLFormElement) {
	return (form.elements.namedItem("action") as HTMLInputElement | null)?.value ?? "";
}
function signature(form: HTMLFormElement) {
	return JSON.stringify(
		[...new FormData(form)].map(([key, v]) => [
			key,
			typeof v === "string" ? v : [v.name, v.size, v.name ? v.lastModified : 0],
		]),
	);
}
export function useStudioSession(
	props: Pages["studio"],
	samples: () => Record<string, string>[],
	reset: (action: string) => void,
	showNotice: (message: string) => void,
) {
	const root = ref<HTMLElement>();
	const d = shallowRef(props.d);
	const stage = ref("");
	const trialReports = ref(props.trialReports);
	const busy = ref(false);
	const touched = ref(false);
	const csrf = inject<ComputedRef<string>>("csrf")!;
	const baseline = new WeakMap<HTMLFormElement, string>();
	let leaving = false;
	let stagingNavigation: { href?: string } | undefined;
	let retry: { action: string; stage: string; request: string; signature: string } | undefined;
	const endpoint = "/api/studio/" + props.p.id;
	const forms = () => Array.from(root.value?.querySelectorAll("form") ?? []);
	function remember() {
		for (const form of forms()) if (!baseline.has(form)) baseline.set(form, signature(form));
	}
	function changed() {
		return forms().filter(
			(f) => action(f) !== "trial" && baseline.has(f) && baseline.get(f) !== signature(f),
		);
	}
	function refresh() {
		remember();
		touched.value = changed().length > 0 || samples().length > 0;
	}
	const dirty = computed(() => touched.value || !!stage.value);
	const refreshAfterRender = () => {
		void nextTick(refresh);
	};
	function editInput() {
		// A replacement file can have the same name, size and timestamp as the previous selection.
		retry = undefined;
		refreshAfterRender();
	}
	function body(fields: Record<string, string>) {
		const data = new FormData();
		for (const [key, value] of Object.entries(fields)) data.set(key, value);
		return data;
	}
	async function send(op: Operation, parent: string, staging: boolean) {
		const url = new URL(op.url, location.href);
		url.searchParams.set("response", "json");
		if (staging) url.searchParams.set("edit", "stage");
		if (parent) url.searchParams.set("stage", parent);
		const data = op.data;
		data.set("rev", String(props.p.rev));
		const headers: Record<string, string> = {};
		if (url.pathname.endsWith("/points")) {
			headers["X-CSRF-Token"] = csrf.value;
			if (data.get("action") === "manual") {
				const input = data.get("input_text") ?? "";
				const output = data.get("output_text") ?? "";
				data.set("input_file", new Blob([input]), "point.in");
				if (output !== "") data.set("output_file", new Blob([output]), "point.out");
				data.delete("input_text");
				data.delete("output_text");
				data.set("source", "manual");
			}
			data.delete("action");
			data.delete("token");
		} else data.set("token", csrf.value);
		const res = await fetch(url, { method: "POST", headers, body: data });
		if (!res.ok) throw Error(await res.text());
		return res.json();
	}
	function operation(form: HTMLFormElement, submitter?: HTMLElement | null): Operation {
		return { url: form.getAttribute("action")!, data: new FormData(form, submitter) };
	}
	async function finish(
		kind: "verify" | "commit" | "trial",
		onSaved?: () => void,
		trial?: { point: string },
	) {
		if (busy.value) return;
		refresh();
		if (kind === "commit" && !dirty.value) {
			onSaved!();
			return;
		}
		busy.value = true;
		showNotice("");
		try {
			const edited = changed();
			const sampleOps = samples();
			const sig = JSON.stringify([stage.value, edited.map(signature), sampleOps, trial]);
			if (!retry || retry.action !== kind || retry.signature !== sig) {
				let parent = stage.value;
				const ops = [
					...edited.map((f) => operation(f)),
					...sampleOps.map((f) => ({ url: endpoint, data: body(f) })),
				];
				for (const op of ops) parent = (await send(op, parent, true)).stage;
				retry = { action: kind, stage: parent, request: crypto.randomUUID(), signature: sig };
			}
			const result = await send(
				{
					url: endpoint,
					data: body({
						action: kind,
						request: retry.request,
						...trial,
					}),
				},
				retry.stage,
				false,
			);
			if (kind === "trial" && trial) {
				const id = Number(result.destination.split("/").pop());
				trialReports.value = [
					{ id, point: trial.point },
					...trialReports.value.filter((r) => r.id !== id),
				].slice(0, 30);
				busy.value = false;
				retry = undefined;
				return;
			}
			leaving = true;
			if (onSaved) onSaved();
			else void go(result.destination);
		} catch (e) {
			showNotice(e instanceof Error ? e.message : "保存失败，请重试");
			busy.value = false;
		}
	}
	async function submit(event: SubmitEvent) {
		const form = event.target as HTMLFormElement;
		event.preventDefault();
		event.stopPropagation();
		if (busy.value) return;
		const kind = action(form);
		if (kind === "trial") {
			const point = new FormData(form, event.submitter).get("point");
			if (typeof point === "string") await finish("trial", undefined, { point });
			return;
		}
		if (kind === "verify") {
			await finish("verify");
			return;
		}
		if (["statement", "evaluation", "checker"].includes(kind)) return;
		refresh();
		if (!kind) {
			await finish("commit", () => HTMLFormElement.prototype.submit.call(form));
			return;
		}
		if (kind === "publish" && dirty.value) {
			showNotice("草稿有修改，请先验题");
			return;
		}
		busy.value = true;
		showNotice("");
		try {
			if (kind !== "publish") stagingNavigation = {};
			const editedBefore = new Set(changed());
			const result = await send(operation(form, event.submitter), stage.value, kind !== "publish");
			if (kind === "publish") {
				leaving = true;
				void go(result.destination);
				return;
			}
			stage.value = result.stage;
			d.value = result.draft as Draft;
			reset(kind);
			await nextTick();
			for (const current of forms())
				if (!editedBefore.has(current)) baseline.set(current, signature(current));
			refresh();
		} catch (e) {
			stagingNavigation = undefined;
			showNotice(e instanceof Error ? e.message : "操作失败，请重试");
		} finally {
			if (!leaving) busy.value = false;
			const href = stagingNavigation?.href;
			stagingNavigation = undefined;
			if (href) await finish("commit", () => void go(href, true));
		}
	}
	function navigate(event: MouseEvent) {
		const link = event.target instanceof Element ? event.target.closest("a") : null;
		if (
			!link ||
			event.defaultPrevented ||
			event.button !== 0 ||
			event.ctrlKey ||
			event.metaKey ||
			event.shiftKey ||
			event.altKey ||
			link.hasAttribute("download") ||
			(link.target && link.target !== "_self")
		)
			return;
		const dest = new URL(link.href, location.href);
		if (
			dest.origin !== location.origin ||
			(dest.pathname === location.pathname && dest.search === location.search && link.hash)
		)
			return;
		refresh();
		if (!busy.value && !dirty.value) return;
		event.preventDefault();
		if (stagingNavigation) stagingNavigation.href ??= link.href;
		else void finish("commit", () => void go(link.href, true));
	}
	function unload(event: BeforeUnloadEvent) {
		if (!leaving && (busy.value || stage.value || changed().length || samples().length)) {
			event.preventDefault();
			event.returnValue = "";
		}
	}
	function restored(event: PageTransitionEvent) {
		if (event.persisted && leaving) location.reload();
	}
	// History navigation can leave the editor without a link click.
	const removeGuard = router.beforeEach(async (to, from) => {
		if (leaving || to.fullPath.split("#")[0] === from.fullPath.split("#")[0]) return;
		let saved = false;
		await finish("commit", () => {
			saved = true;
		});
		return saved;
	});
	onMounted(() => {
		remember();
		document.addEventListener("click", navigate, true);
		window.addEventListener("beforeunload", unload);
		window.addEventListener("pageshow", restored);
	});
	onUnmounted(() => {
		removeGuard();
		document.removeEventListener("click", navigate, true);
		window.removeEventListener("beforeunload", unload);
		window.removeEventListener("pageshow", restored);
	});
	return { root, d, stage, trialReports, busy, dirty, submit, refreshAfterRender, editInput };
}
