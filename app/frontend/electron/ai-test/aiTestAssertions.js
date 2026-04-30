"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertNoErrors = assertNoErrors;
exports.assertNoSensitiveData = assertNoSensitiveData;
exports.assertTimelineHasClips = assertTimelineHasClips;
exports.assertNoNonPositiveDuration = assertNoNonPositiveDuration;
exports.assertExportPlanGenerated = assertExportPlanGenerated;
exports.assertDependencyMissing = assertDependencyMissing;
const testWorkspace_1 = require("./testWorkspace");
function assertNoErrors(logs) {
    const errorLines = logs.filter((line) => /\berror\b|错误|失败/i.test(line));
    return {
        name: 'logs.noErrors',
        ok: errorLines.length === 0,
        actual: errorLines.map(testWorkspace_1.redactLogLine),
        message: errorLines.length ? 'Found error lines in logs.' : 'No error lines found.',
    };
}
function assertNoSensitiveData(logs) {
    const sensitiveLines = logs.filter((line) => /Authorization:\s*Bearer\s+[A-Za-z0-9._-]+|api[_-]?key["'=:\s]+[^&\s",}]+|token["'=:\s]+[^&\s",}]+|C:\\Users\\(?!\[USER\])/i.test(line));
    return {
        name: 'logs.noSensitiveData',
        ok: sensitiveLines.length === 0,
        actual: sensitiveLines.map(testWorkspace_1.redactLogLine),
        message: sensitiveLines.length ? 'Found unredacted sensitive data in logs.' : 'No sensitive data found in logs.',
    };
}
function assertTimelineHasClips(timeline) {
    const clips = getClips(timeline);
    return {
        name: 'timeline.hasClips',
        ok: clips.length > 0,
        actual: clips.length,
        message: clips.length > 0 ? 'Timeline has clips.' : 'Timeline has no clips.',
    };
}
function assertNoNonPositiveDuration(timeline) {
    const invalid = getClips(timeline).filter((clip) => Number((clip.timelineOut ?? 0) - (clip.timelineIn ?? 0)) <= 0);
    return {
        name: 'timeline.noNonPositiveDuration',
        ok: invalid.length === 0,
        actual: invalid.map((clip) => clip.id),
        message: invalid.length ? 'Found clips with non-positive duration.' : 'All clips have positive duration.',
    };
}
function assertExportPlanGenerated(plan) {
    return {
        name: 'export.planGenerated',
        ok: Boolean(plan),
        actual: plan ? 'present' : 'missing',
        message: plan ? 'Export plan generated.' : 'Export plan missing.',
    };
}
function assertDependencyMissing(checks, key) {
    const match = checks.find((check) => check.key === key && check.status === 'missing');
    return {
        name: `dependencies.${key}.missing`,
        ok: Boolean(match),
        expected: 'missing',
        actual: checks.find((check) => check.key === key)?.status ?? 'not_checked',
        message: match ? `${key} is reported missing.` : `${key} was not reported missing.`,
    };
}
function getClips(timeline) {
    return timeline?.tracks?.flatMap((track) => track.clips ?? []) ?? [];
}
