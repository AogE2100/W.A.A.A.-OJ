import assert from "node:assert/strict";

export type ExpectedStatus = number | "denied" | "handled";

export function assertStatus(actual: number, expected: ExpectedStatus, context: string) {
	if (expected === "denied") {
		assert.ok([401, 403, 404].includes(actual), `${context}: protected request returned ${actual}`);
	} else if (expected === "handled") {
		assert.ok(actual >= 200 && actual < 500, `${context}: unexpected server response ${actual}`);
	} else {
		assert.equal(actual, expected, context);
	}
}
