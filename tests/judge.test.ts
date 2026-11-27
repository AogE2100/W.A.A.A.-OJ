import assert from "node:assert/strict";
import { afterAll, test } from "vite-plus/test";
import os from "node:os";
import path from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import type { Verdict } from "../server/sandbox.ts";
process.env.OJ_HOME = mkdtempSync(path.join(os.tmpdir(), "waaa-unit-"));
const { blank } = await import("../server/store.ts");
const { verify } = await import("../server/judge.ts");
const { Sandbox } = await import("../server/sandbox.ts");
afterAll(() => rmSync(process.env.OJ_HOME!, { recursive: true, force: true }));
// Test doubles run only in this test process. They have no route to publishing.
for (const status of ["CE", "SE", "RE", "TLE", "OLE"] as Verdict[]) {
	test("预期 WA 的程序得到 " + status + " 时禁止发布", () => {
		const d = blank();
		d.zh = { title: "test", body: "test" };
		d.programs = {
			main: { role: "main", code: "main" },
			validator: { role: "validator", code: "validator" },
			bad: { role: "WA", code: "bad" },
		};
		d.cases = { point: { source: "upload", in: "1" } };
		class Stub extends Sandbox {
			compile(code: string) {
				return {
					status: (code === "bad" && status === "CE" ? "CE" : "OK") as Verdict,
					out: Buffer.from(code),
					detail: "",
				};
			}
			run(bin: Buffer) {
				return {
					status: bin.toString() === "bad" ? status : ("OK" as Verdict),
					out: Buffer.from("1"),
					detail: "",
				};
			}
		}
		const report = verify(new Stub("unit"), d);
		assert.equal(report.passed, false);
		assert(report.rows.some((r) => r.program === "bad" && r.actual === status));
	});
}
