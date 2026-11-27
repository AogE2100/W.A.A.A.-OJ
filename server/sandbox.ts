import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Checker, Draft, SourceFile } from "../shared/problem.ts";
export type Verdict = "OK" | "AC" | "WA" | "CE" | "RE" | "TLE" | "OLE" | "JE" | "PE";
export interface Result {
	status: Verdict;
	exitCode?: number;
	out: Buffer;
	detail: string;
}
export function imageId() {
	const id = execFileSync(
		"docker",
		["image", "inspect", "--format", "{{.Id}}", process.env.OJ_IMAGE || "gcc:14-bookworm"],
		{ timeout: 15000, encoding: "utf8" },
	).trim();
	if (!/^sha256:[a-f0-9]{64}$/.test(id)) throw Error("本机编译镜像不可用");
	return id;
}
export class Sandbox {
	image: string;
	constructor(image: string) {
		this.image = image;
	}
	private invoke(args: string[], input: Buffer, memory: number, seconds: number, build = false): Result {
		const name = "waaa-" + randomUUID();
		const flags = [
			"run",
			"--rm",
			"--pull=never",
			"-i",
			"--name",
			name,
			"--network=none",
			"--read-only",
			"--user=65534:65534",
			"--cap-drop=ALL",
			"--security-opt=no-new-privileges",
			"--pids-limit=32",
			"--cpus=1",
			"--memory=" + memory + "m",
			"--memory-swap=" + memory + "m",
			"--ulimit",
			"nofile=64:64",
			"--ulimit",
			"core=0:0",
			"--log-driver=none",
			"--ipc=none",
			"--tmpfs",
			"/tmp:rw,exec,nosuid,nodev,size=48m,mode=1777",
			"--workdir=/tmp",
		];
		const r = spawnSync("docker", [...flags, this.image, ...args], {
			input,
			timeout: (seconds + 20) * 1000,
			killSignal: "SIGKILL",
			maxBuffer: build ? 8 * 1024 ** 2 : 256 * 1024,
		});
		if (r.error) {
			spawnSync("docker", ["rm", "-f", name], { timeout: 15000 });
			const error = r.error as NodeJS.ErrnoException;
			return {
				status: error.code === "ENOBUFS" ? (build ? "CE" : "OLE") : "JE",
				detail: error.code ?? "",
				out: Buffer.alloc(0),
			};
		}
		const rc = r.status;
		const status: Verdict =
			rc === 0
				? "OK"
				: rc === 124
					? build
						? "CE"
						: "TLE"
					: rc === 125 || rc === 126 || rc === 127
						? "JE"
						: build
							? "CE"
							: "RE";
		return {
			status,
			exitCode: rc ?? undefined,
			out: r.stdout ?? Buffer.alloc(0),
			detail: r.stderr?.subarray(0, 2048).toString() ?? "",
		};
	}
	compile(code: string | { files: SourceFile[] }) {
		if (typeof code !== "string") {
			const args = code.files.flatMap((f) => [f.name, String(Buffer.byteLength(f.source))]);
			const units = code.files.map((f) => f.name).filter((name) => !/\.h(h|pp|xx)?$/.test(name));
			const load =
				'n=$1; shift; while [ "$n" -gt 0 ]; do head -c "$2" > "$1" || exit 125; shift 2; n=$((n-1)); done; timeout -k 1 25 g++ -std=c++17 -O2 -pipe "$@" -o main && cat main';
			return this.invoke(
				["sh", "-c", load, "build", String(code.files.length), ...args, ...units],
				Buffer.concat(code.files.map((f) => Buffer.from(f.source))),
				768,
				26,
				true,
			);
		}
		return this.invoke(
			["sh", "-c", "timeout -k 1 25 g++ -std=c++17 -O2 -pipe -x c++ - -o /tmp/main && cat /tmp/main"],
			Buffer.from(code),
			768,
			26,
			true,
		);
	}
	compileChecker(checker: Checker) {
		const vendor = new URL("../vendor/testlib/", import.meta.url);
		const header = readFileSync(new URL("testlib.h", vendor));
		const source =
			checker.kind === "custom"
				? Buffer.from(checker.code)
				: readFileSync(new URL("checkers/" + checker.kind + ".cpp", vendor));
		return this.invoke(
			[
				"sh",
				"-c",
				'head -c "$1" > testlib.h || exit 125; timeout -k 1 25 g++ -std=c++17 -O1 -pipe -I/tmp -x c++ - -o checker && cat checker',
				"build",
				String(header.length),
			],
			Buffer.concat([header, source]),
			768,
			26,
			true,
		);
	}
	check(binary: Buffer, pointInput: string, output: Buffer, answer: string): Result {
		const input = Buffer.from(pointInput);
		// Only the checker container receives the answer. Keep the contestant output byte-exact.
		const loader =
			'head -c "$1" > checker && chmod 500 checker && head -c "$2" > input && head -c "$3" > output && cat > answer || exit 125; exec timeout -k 1 10 ./checker input output answer';
		const r = this.invoke(
			["sh", "-c", loader, "check", String(binary.length), String(input.length), String(output.length)],
			Buffer.concat([binary, input, output, Buffer.from(answer)]),
			256,
			11,
		);
		if (r.status === "OK") return { ...r, status: "AC" };
		if (r.exitCode === 1) return { ...r, status: "WA" };
		if (r.exitCode === 2) return { ...r, status: "PE" };
		return { ...r, status: "JE" };
	}
	run(binary: Buffer, input: string, d: Draft, args: string[] = []) {
		// Only this binary and current stdin cross the container boundary.
		const loader =
			'head -c "$1" > program && chmod 500 program && shift && t=$1 && shift && exec timeout -k 0.2 "$t" ./program "$@"';
		return this.invoke(
			["sh", "-c", loader, "runner", String(binary.length), String(d.time), ...args],
			Buffer.concat([binary, Buffer.from(input)]),
			d.memory,
			d.time + 1,
		);
	}
}
