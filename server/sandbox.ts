import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { Draft } from "../shared/problem.ts";
export type Verdict = "OK" | "AC" | "WA" | "CE" | "RE" | "TLE" | "OLE" | "SE";
export interface Result {
	status: Verdict;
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
				status: error.code === "ENOBUFS" ? (build ? "CE" : "OLE") : "SE",
				detail: error.code ?? "",
				out: Buffer.alloc(0),
			};
		}
		const rc = r.status;
		const status: Verdict =
			rc === 0
				? "OK"
				: rc === 124
					? "TLE"
					: rc === 125 || rc === 126 || rc === 127
						? "SE"
						: build
							? "CE"
							: "RE";
		return {
			status,
			out: r.stdout ?? Buffer.alloc(0),
			detail: r.stderr?.subarray(0, 2048).toString() ?? "",
		};
	}
	compile(code: string) {
		return this.invoke(
			["sh", "-c", "timeout -k 1 25 g++ -std=c++17 -O2 -pipe -x c++ - -o /tmp/main && cat /tmp/main"],
			Buffer.from(code),
			768,
			26,
			true,
		);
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
