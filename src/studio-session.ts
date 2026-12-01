import { computed, inject, nextTick, onMounted, onUnmounted, ref, shallowRef, type ComputedRef } from "vue";
import { navigate as go, router } from "./router.ts";
import type { StudioDraft } from "../shared/problem.ts";
import type { Pages } from "./types/page.ts";

type Operation = { url: string; data: FormData };
class RejectedEdit extends Error {}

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
	const rejectedForms = new WeakMap<HTMLFormElement, string>();
	let failedSave: string | undefined;
	let leaving = false;
	let stagingNavigation: { link?: HTMLAnchorElement } | undefined;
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
		if (props.canEdit) void nextTick(refresh);
	};
	function editInput(event?: Event) {
		failedSave = undefined;
		const form = event?.target instanceof Element ? event.target.closest("form") : null;
		if (form) rejectedForms.delete(form);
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
		let body: FormData | URLSearchParams = data;
		if (data.get("action") === "tool_test") {
			// Multipart text fields convert textarea newlines to CRLF. Keep the exact test input.
			body = new URLSearchParams();
			for (const [key, value] of data) if (typeof value === "string") body.append(key, value);
		}
		const res = await fetch(url, { method: "POST", headers, body });
		if (!res.ok) {
			const message = await res.text();
			if (staging && [400, 409, 413, 422].includes(res.status)) throw new RejectedEdit(message);
			throw Error(message);
		}
		return res.json();
	}
	function operation(form: HTMLFormElement, submitter?: HTMLElement | null): Operation {
		return { url: form.getAttribute("action")!, data: new FormData(form, submitter) };
	}
	async function finish(
		kind: "verify" | "commit" | "trial" | "exit",
		onSaved?: () => void,
		trial?: { point: string },
	) {
		if (busy.value) return;
		refresh();
		const exiting = kind === "exit";
		const command = exiting ? "commit" : kind;
		const pending = changed();
		const sampleOps = samples();
		const snapshot = JSON.stringify([stage.value, pending.map(signature), sampleOps]);
		if (exiting && failedSave === snapshot) {
			leaving = true;
			onSaved!();
			return;
		}
		if (command === "commit" && !dirty.value) {
			onSaved!();
			return;
		}
		busy.value = true;
		showNotice("");
		try {
			const edited = pending.filter(
				(f) => !exiting || (rejectedForms.get(f) !== signature(f) && !f.matches(":invalid")),
			);
			const sig = JSON.stringify([stage.value, edited.map(signature), sampleOps, trial]);
			if (!retry || retry.action !== command || retry.signature !== sig) {
				let parent = stage.value;
				const ops = [
					...edited.map((form) => ({ op: operation(form), form })),
					...sampleOps.map((f) => ({ op: { url: endpoint, data: body(f) }, form: undefined })),
				];
				for (const { op, form } of ops) {
					try {
						parent = (await send(op, parent, true)).stage;
					} catch (e) {
						if (!(e instanceof RejectedEdit)) throw e;
						if (form) rejectedForms.set(form, signature(form));
						if (!exiting) throw e;
					}
				}
				retry = { action: command, stage: parent, request: crypto.randomUUID(), signature: sig };
			}
			const result = await send(
				{
					url: endpoint,
					data: body({
						action: command,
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
			failedSave = command === "commit" && !(e instanceof RejectedEdit) ? snapshot : undefined;
			const message = e instanceof Error ? e.message : "保存失败，请重试";
			showNotice(failedSave ? message + "。点击退出可放弃未保存的修改。" : message);
			busy.value = false;
		}
	}
	async function submit(event: SubmitEvent) {
		const form = event.target as HTMLFormElement;
		event.preventDefault();
		event.stopPropagation();
		if (!props.canEdit || busy.value) return;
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
			failedSave = undefined;
			stage.value = result.stage;
			d.value = result.draft as StudioDraft;
			reset(kind);
			await nextTick();
			for (const current of forms())
				if (!editedBefore.has(current)) baseline.set(current, signature(current));
			refresh();
		} catch (e) {
			if (e instanceof RejectedEdit) rejectedForms.set(form, signature(form));
			if (!stagingNavigation?.link?.hasAttribute("data-studio-exit")) stagingNavigation = undefined;
			showNotice(e instanceof Error ? e.message : "操作失败，请重试");
		} finally {
			if (!leaving) busy.value = false;
			const link = stagingNavigation?.link;
			stagingNavigation = undefined;
			if (link) await leaveThrough(link);
		}
	}
	function leaveThrough(link: HTMLAnchorElement) {
		return finish(
			link.hasAttribute("data-studio-exit") ? "exit" : "commit",
			() => void go(link.href, true),
		);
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
		if (stagingNavigation) stagingNavigation.link ??= link;
		else void leaveThrough(link);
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
		if (!props.canEdit || leaving || to.fullPath.split("#")[0] === from.fullPath.split("#")[0]) return;
		let saved = false;
		await finish("commit", () => {
			saved = true;
		});
		return saved;
	});
	onMounted(() => {
		if (!props.canEdit) return;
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
