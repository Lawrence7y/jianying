"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createAiTestReport = createAiTestReport;
function createAiTestReport(input) {
    const errors = input.errors ?? [];
    const failedAssertions = input.assertions.filter((assertion) => !assertion.ok);
    return {
        ok: errors.length === 0 && failedAssertions.length === 0,
        runId: input.runId,
        suite: input.suite,
        startedAt: input.startedAt,
        finishedAt: input.finishedAt ?? new Date().toISOString(),
        assertions: input.assertions,
        warnings: input.warnings ?? [],
        errors: [
            ...errors,
            ...failedAssertions.map((assertion) => assertion.message || `Assertion failed: ${assertion.name}`),
        ],
        snapshot: input.snapshot,
    };
}
