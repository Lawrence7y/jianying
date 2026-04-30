"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listTestAssets = listTestAssets;
exports.getTestAsset = getTestAsset;
const TEST_ASSETS = {
    'demo-short-video': {
        key: 'demo-short-video',
        name: 'Demo Short Video',
        kind: 'video',
        path: 'demo://ai-test/demo-short.mp4',
        durationMs: 12_000,
        width: 1920,
        height: 1080,
        description: 'Short deterministic video for the basic closed-loop suite.',
    },
    'demo-subtitle-heavy': {
        key: 'demo-subtitle-heavy',
        name: 'Demo Subtitle Heavy Video',
        kind: 'video',
        path: 'demo://ai-test/demo-subtitle-heavy.mp4',
        durationMs: 30_000,
        width: 1920,
        height: 1080,
        description: 'Subtitle-heavy video used for word selection and Jianying dry-run checks.',
    },
    'demo-interview-audio': {
        key: 'demo-interview-audio',
        name: 'Demo Interview Audio',
        kind: 'audio',
        path: 'demo://ai-test/demo-interview.wav',
        durationMs: 20_000,
        description: 'Deterministic audio asset for dependency and audio dry-run checks.',
    },
};
function listTestAssets() {
    return Object.values(TEST_ASSETS);
}
function getTestAsset(assetKey) {
    const asset = TEST_ASSETS[assetKey];
    if (!asset) {
        throw new Error(`Unknown test asset: ${assetKey}`);
    }
    return asset;
}
