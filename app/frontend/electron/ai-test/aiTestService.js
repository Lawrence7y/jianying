"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiTestService = void 0;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const aiTestAssertions_1 = require("./aiTestAssertions");
const aiTestReport_1 = require("./aiTestReport");
const testAssetRegistry_1 = require("./testAssetRegistry");
const testProjectFactory_1 = require("./testProjectFactory");
const testWorkspace_1 = require("./testWorkspace");
const DEPENDENCY_KEYS = ['ffmpeg', 'python', 'whisper', 'h264', 'h265'];
class AiTestService {
    state = createInitialState();
    async execute(command) {
        const runId = (0, testWorkspace_1.createRunId)();
        try {
            switch (command.type) {
                case 'test.reset':
                    return await this.reset(command, runId);
                case 'project.createDemo':
                    return await this.createDemoProject(command, runId);
                case 'media.importTestAsset':
                    return await this.importTestAsset(command, runId);
                case 'transcribe.runMock':
                    return await this.runMockTranscribe(command, runId);
                case 'selection.selectWords':
                    return await this.selectWords(command, runId);
                case 'timeline.compileFromSelection':
                    return await this.compileTimelineFromSelection(command, runId);
                case 'export.ffmpegDryRun':
                    return await this.exportFfmpegDryRun(command, runId);
                case 'export.jianyingDryRun':
                    return await this.exportJianyingDryRun(command, runId);
                case 'env.checkDependencies':
                    return await this.checkDependencies(command, runId);
                case 'diagnostics.snapshot':
                    return await this.getDiagnosticsSnapshot(command, runId);
                case 'test.runRegression':
                    return await this.runRegression(command, runId);
                case 'test.runFeatureChecklist':
                    return await this.runFeatureChecklist(command, runId);
                case 'test.screenshot':
                    return await this.handleScreenshot(command, runId);
                default:
                    return this.fail(command.type, runId, [`Unknown command: ${command.type}`]);
            }
        }
        catch (error) {
            return this.fail(command.type, runId, [error instanceof Error ? error.message : String(error)]);
        }
    }
    async reset(command, runId) {
        await (0, testWorkspace_1.resetAiTestWorkspace)(command.payload);
        this.state = createInitialState();
        this.log(`Workspace reset; keepLogs=${Boolean(command.payload?.keepLogs)}`);
        return this.success(command.type, runId, { workspace: await (0, testWorkspace_1.ensureAiTestWorkspace)() });
    }
    async createDemoProject(command, runId) {
        const project = await (0, testProjectFactory_1.createDemoProject)({ preset: command.payload.preset });
        this.state.project = project;
        this.state.selectedWordIds = [];
        this.log(`Created demo project ${project.project.id} (${command.payload.preset})`);
        return this.success(command.type, runId, {
            projectId: project.project.id,
            projectPath: project.project.projectFilePath,
            preset: command.payload.preset,
        });
    }
    async importTestAsset(command, runId) {
        const project = this.requireProject();
        const asset = (0, testAssetRegistry_1.getTestAsset)(command.payload.assetKey);
        const now = new Date().toISOString();
        const mediaId = `media_${asset.key.replace(/[^a-z0-9]+/gi, '_')}`;
        const media = {
            id: mediaId,
            type: asset.kind,
            name: asset.name,
            path: asset.path,
            originalPath: asset.path,
            fingerprint: `ai_test_${asset.key}`,
            duration: asset.durationMs / 1000,
            width: asset.width ?? 0,
            height: asset.height ?? 0,
            fps: asset.kind === 'video' ? 30 : 0,
            sampleRate: asset.kind === 'audio' ? 48_000 : undefined,
            channels: asset.kind === 'audio' ? 2 : 2,
            sizeBytes: 0,
            format: asset.kind === 'video' ? 'mp4' : 'wav',
            codec: asset.kind === 'video' ? 'h264' : 'pcm_s16le',
            importedAt: now,
            isMock: true,
            missing: false,
            metadata: { testAssetKey: asset.key, description: asset.description },
        };
        project.media = project.media.filter((item) => item.id !== mediaId);
        project.media.push(media);
        project.updatedAt = now;
        await this.persistProject();
        this.log(`Imported test asset ${asset.key} as ${mediaId}`);
        return this.success(command.type, runId, { media });
    }
    async runMockTranscribe(command, runId) {
        const project = this.requireProject();
        const media = project.media.find((item) => item.id === command.payload.mediaId);
        if (!media)
            return this.fail(command.type, runId, [`Media not found: ${command.payload.mediaId}`]);
        const transcript = createMockTranscript(media);
        project.transcripts = project.transcripts.filter((item) => item.mediaId !== media.id);
        project.transcripts.push(transcript);
        project.updatedAt = new Date().toISOString();
        await this.persistProject();
        this.log(`Generated mock transcript ${transcript.id} for ${media.id}`);
        return this.success(command.type, runId, {
            transcriptId: transcript.id,
            mediaId: media.id,
            wordCount: transcript.segments.reduce((count, segment) => count + (segment.words?.length ?? 0), 0),
        });
    }
    async selectWords(command, runId) {
        const allWords = this.getAllWords();
        const missing = command.payload.wordIds.filter((id) => !allWords.some((word) => word.id === id));
        if (missing.length > 0)
            return this.fail(command.type, runId, [`Word ids not found: ${missing.join(', ')}`]);
        if (command.payload.mode === 'append') {
            this.state.selectedWordIds = Array.from(new Set([...this.state.selectedWordIds, ...command.payload.wordIds]));
        }
        else {
            this.state.selectedWordIds = [...command.payload.wordIds];
        }
        this.log(`Selected ${command.payload.wordIds.length} words`);
        return this.success(command.type, runId, {
            selectedWordIds: this.state.selectedWordIds,
            selectedCount: this.state.selectedWordIds.length,
        });
    }
    async compileTimelineFromSelection(command, runId) {
        const project = this.requireProject();
        const words = this.state.selectedWordIds
            .map((id) => this.getAllWords().find((word) => word.id === id))
            .filter((word) => Boolean(word))
            .sort((a, b) => a.start - b.start);
        if (words.length === 0)
            return this.fail(command.type, runId, ['No selected words to compile.']);
        const targetTrackId = command.payload?.primaryTrackId || 'track_video_main';
        const videoTrack = this.requireTrack(targetTrackId);
        const subtitleTrack = this.requireTrack('track_subtitle_main');
        const mediaGroups = groupBy(words, (word) => word.mediaId);
        const createdClipIds = [];
        for (const [mediaId, group] of mediaGroups.entries()) {
            const sourceIn = Math.min(...group.map((word) => word.start));
            const sourceOut = Math.max(...group.map((word) => word.end));
            const duration = roundTime(sourceOut - sourceIn);
            const timelineIn = roundTime(getMaxTimelineOut(project.timeline));
            const timelineOut = roundTime(timelineIn + duration);
            const text = group.map((word) => word.text).join('');
            const segmentIds = Array.from(new Set(group.map((word) => word.segmentId)));
            const clipId = `clip_ai_test_${createdClipIds.length + 1}_${Date.now().toString(36)}`;
            const subtitleId = `sub_ai_test_${createdClipIds.length + 1}_${Date.now().toString(36)}`;
            videoTrack.clips.push({
                id: clipId,
                type: 'video',
                trackId: targetTrackId,
                mediaId,
                timelineIn,
                timelineOut,
                sourceIn,
                sourceOut,
                speed: 1,
                name: `AI test clip ${createdClipIds.length + 1}`,
                metadata: { sourceWordIds: group.map((word) => word.id) },
            });
            subtitleTrack.clips.push({
                id: subtitleId,
                type: 'subtitle',
                trackId: 'track_subtitle_main',
                timelineIn,
                timelineOut,
                text,
                transcriptSegmentIds: segmentIds,
            });
            createdClipIds.push(clipId, subtitleId);
        }
        project.timeline.duration = roundTime(getMaxTimelineOut(project.timeline));
        project.timeline.updatedAt = new Date().toISOString();
        project.updatedAt = project.timeline.updatedAt;
        await this.persistProject();
        this.log(`Compiled ${createdClipIds.length} timeline clips from selected words`);
        return this.success(command.type, runId, { createdClipIds, timelineDuration: project.timeline.duration });
    }
    async exportFfmpegDryRun(command, runId) {
        const project = this.requireProject();
        const missingFfmpeg = this.state.dependencyChecks.some((check) => check.key === 'ffmpeg' && check.status === 'missing');
        if (missingFfmpeg) {
            return this.fail(command.type, runId, ['FFmpeg dependency is missing; dry-run export is gated.']);
        }
        const outputPath = node_path_1.default.join(project.project.rootPath, 'exports', `dry-run.${command.payload.preset === 'source' ? 'source.mp4' : 'mp4'}`);
        (0, testWorkspace_1.assertInsideWorkspace)(outputPath);
        const mediaById = new Map(project.media.map((media) => [media.id, media]));
        const segments = project.timeline.tracks
            .filter((track) => track.type === 'video' || track.type === 'image')
            .flatMap((track) => track.clips)
            .filter((clip) => clip.type !== 'subtitle')
            .map((clip) => {
            const media = mediaById.get(clip.mediaId);
            return {
                mediaPath: media?.path ?? `missing://${clip.mediaId}`,
                sourceIn: clip.sourceIn,
                sourceOut: clip.sourceOut,
                timelineIn: clip.timelineIn,
                timelineOut: clip.timelineOut,
                hasAudio: Boolean(media?.channels),
            };
        });
        const plan = {
            dryRun: true,
            preset: command.payload.preset,
            encoder: command.payload.encoder ?? 'auto',
            outputPath,
            width: project.timeline.width,
            height: project.timeline.height,
            fps: project.timeline.fps,
            segments,
            hasAudio: segments.some((segment) => segment.hasAudio),
            generatedAt: new Date().toISOString(),
        };
        this.state.exportPlans.push({ type: 'ffmpeg', plan });
        this.log(`Generated FFmpeg dry-run plan with ${segments.length} segments`);
        return this.success(command.type, runId, { plan }, segments.length === 0 ? ['Timeline has no video segments.'] : []);
    }
    async exportJianyingDryRun(command, runId) {
        const project = this.requireProject();
        const compatibility = getJianyingCompatibility(project);
        const model = compileJianyingDryRunModel(project, command.payload?.targetVersion ?? '5.9');
        const result = { dryRun: true, targetVersion: command.payload?.targetVersion ?? '5.9', compatibility, model };
        this.state.exportPlans.push({ type: 'jianying', plan: result });
        this.log(`Generated Jianying dry-run model with ${model.tracks.length} tracks`);
        return compatibility.ok
            ? this.success(command.type, runId, result, compatibility.warnings)
            : this.fail(command.type, runId, compatibility.errors, compatibility.warnings);
    }
    async checkDependencies(command, runId) {
        const missing = new Set(command.payload?.simulateMissing ?? []);
        this.state.dependencyChecks = DEPENDENCY_KEYS.map((key) => ({
            key,
            status: missing.has(key) ? 'missing' : 'ok',
            message: missing.has(key) ? `Simulated missing dependency: ${key}` : `${key} available for dry-run`,
        }));
        this.log(`Dependency check completed; missing=${Array.from(missing).join(',') || 'none'}`);
        return this.success(command.type, runId, { dependencyChecks: this.state.dependencyChecks }, this.state.dependencyChecks.filter((check) => check.status === 'missing').map((check) => check.message));
    }
    async getDiagnosticsSnapshot(command, runId) {
        const snapshot = this.buildSnapshot(command.payload);
        return this.success(command.type, runId, snapshot, [], snapshot);
    }
    async runRegression(command, runId) {
        const suite = command.payload.suite;
        if (suite === 'all') {
            const reports = [
                await this.runBasicRegression(runId),
                await this.runJianyingRegression(runId),
                await this.runDependencyRegression(runId),
            ];
            const errors = reports.flatMap((report) => report.errors);
            const warnings = reports.flatMap((report) => report.warnings);
            return errors.length
                ? this.fail(command.type, runId, errors, warnings)
                : this.success(command.type, runId, reports, warnings);
        }
        const report = suite === 'jianying'
            ? await this.runJianyingRegression(runId)
            : suite === 'dependencies'
                ? await this.runDependencyRegression(runId)
                : await this.runBasicRegression(runId);
        return report.ok
            ? this.success(command.type, runId, report, report.warnings)
            : this.fail(command.type, runId, report.errors, report.warnings);
    }
    async runFeatureChecklist(command, runId) {
        const sources = readFeatureChecklistSources();
        const items = [
            checklistItem({
                id: 1,
                name: 'CSP blob URL修复',
                priority: 'P0',
                passed: /img-src[^;]*blob:/i.test(sources.main),
                evidence: ['main.ts CSP img-src contains blob:'],
                failEvidence: ['main.ts CSP img-src does not contain blob:'],
                manualSteps: ['Open a project with imported media and confirm media-panel thumbnails render instead of broken images.'],
            }),
            checklistItem({
                id: 2,
                name: 'MaxListenersExceededWarning修复',
                priority: 'P0',
                passed: sources.preload.includes("removeListener('project:requestSaveBeforeClose', callback)")
                    && sources.saveGuard.includes('const removeListener = api.onRequestSaveBeforeClose')
                    && sources.saveGuard.includes('removeListener()'),
                evidence: ['preload.ts returns listener cleanup', 'SaveGuard.tsx calls cleanup on effect unmount/update'],
                failEvidence: ['Listener cleanup was not found in preload.ts and SaveGuard.tsx'],
                manualSteps: ['Open/close or trigger SaveGuard repeatedly and confirm DevTools console has no MaxListenersExceededWarning.'],
            }),
            checklistItem({
                id: 3,
                name: '时间线标记系统',
                priority: 'P1',
                passed: sources.timelineStore.includes('addMarker: (time: number)')
                    && sources.timelineStore.includes('removeMarker: (markerId: string)')
                    && sources.timelinePanel.includes('Click on ruler area')
                    && sources.timelinePanel.includes("transform: 'rotate(45deg)'")
                    && sources.timelinePanel.includes('removeMarker(marker.id)')
                    && sources.agentIndex.includes('timelineAddMarkerTool'),
                evidence: ['timelineStore add/remove marker methods exist', 'TimelinePanel ruler click toggles markers', 'TimelinePanel renders yellow diamond markers', 'Agent marker tools are registered'],
                failEvidence: ['Timeline marker store/UI/tool wiring is incomplete'],
                manualSteps: ['Click the ruler area to add a marker, then click the diamond marker to delete it.'],
            }),
            checklistItem({
                id: 4,
                name: '后台导出',
                priority: 'P1',
                passed: sources.exportService.includes("showToast('导出完成', 'success')")
                    && sources.exportService.includes("showToast('导出失败', 'error')")
                    && sources.exportService.includes('setInterval(async () =>')
                    && sources.topBar.includes('<TaskIndicator />'),
                evidence: ['exportService uses async polling', 'success/error Toast calls exist', 'TaskIndicator is mounted in TopBar'],
                failEvidence: ['Background export Toast/progress wiring is incomplete'],
                manualSteps: ['Start an export and confirm the UI remains usable while TaskIndicator updates and a Toast appears on completion/failure.'],
            }),
            checklistItem({
                id: 5,
                name: '项目模板系统',
                priority: 'P1',
                passed: countPresetTemplates(sources.templatePresets) === 5
                    && sources.templateStore.includes('saveCustomTemplate')
                    && sources.templateStore.includes('deleteCustomTemplate')
                    && sources.firstLaunchWizard.includes('TemplateSelector')
                    && sources.templateSelector.includes('presetTemplates')
                    && sources.templateSelector.includes('customTemplates'),
                evidence: [`PRESET_TEMPLATES count is ${countPresetTemplates(sources.templatePresets)}`, 'TemplateSelector is wired into FirstLaunchWizard', 'Template store supports custom save/delete'],
                failEvidence: ['Template preset count or CRUD/dialog wiring is incomplete'],
                manualSteps: ['Click 新建项目 and confirm the template selector appears and preset/custom templates can be selected.'],
            }),
            checklistItem({
                id: 6,
                name: '自动分镜检测',
                priority: 'P2',
                passed: sources.backendMain.includes('@app.post("/scene-detect")')
                    && sources.sceneService.includes('/scene-detect')
                    && sources.sceneDialog.includes('detectScenes')
                    && sources.sceneDialog.includes('timelineStore.addMarker')
                    && sources.timelinePanel.includes('SceneDetectionDialog')
                    && sources.agentIndex.includes('sceneDetectAndMarkTool'),
                evidence: ['backend /scene-detect route exists', 'frontend sceneDetection service calls it', 'SceneDetectionDialog can generate markers', 'TimelinePanel opens the dialog', 'Agent scene tools are registered'],
                failEvidence: ['Scene detection API/dialog/marker/tool wiring is incomplete'],
                manualSteps: ['Click 时间线 > 分镜检测 with real media and confirm detected scene points generate markers.'],
            }),
            checklistItem({
                id: 7,
                name: '风格模仿剪辑',
                priority: 'P2',
                passed: sources.backendMain.includes('@app.post("/analyze-style")')
                    && sources.styleService.includes('/analyze-style')
                    && sources.styleDialog.includes('analyzeVideoStyle')
                    && sources.timelinePanel.includes('StyleTransferDialog')
                    && sources.agentIndex.includes('styleAnalyzeTool'),
                evidence: ['backend /analyze-style route exists', 'frontend styleAnalysis service calls it', 'StyleTransferDialog analyzes reference video', 'TimelinePanel opens the dialog', 'Agent style tools are registered'],
                failEvidence: ['Style analysis API/dialog/tool wiring is incomplete'],
                warnings: sources.styleDialog.includes('TODO: 应用风格到当前项目') ? ['Apply step is still a TODO; analysis is wired, actual style application is not implemented.'] : [],
                manualSteps: ['Click 时间线 > 风格模仿, choose a reference video, and confirm analysis results render.'],
            }),
            ...agentToolChecklistItems(sources),
        ];
        const summary = {
            pass: items.filter((item) => item.status === 'pass').length,
            fail: items.filter((item) => item.status === 'fail').length,
            manualRequired: items.filter((item) => item.status === 'manual_required').length,
            total: items.length,
        };
        const report = {
            ok: summary.fail === 0,
            runId,
            generatedAt: new Date().toISOString(),
            items,
            summary,
        };
        this.log(`Feature checklist completed: pass=${summary.pass}, fail=${summary.fail}, manual=${summary.manualRequired}`);
        return report.ok
            ? this.success(command.type, runId, report, collectChecklistWarnings(items))
            : this.fail(command.type, runId, items.filter((item) => item.status === 'fail').map((item) => `${item.id}. ${item.name}`), collectChecklistWarnings(items), report);
    }
    async handleScreenshot(command, runId) {
        const { testName, selector } = command.payload || {};
        this.log(`Screenshot capability registered for test: ${testName || 'unnamed'}`);
        return this.success(command.type, runId, {
            testName: testName || 'unnamed',
            timestamp: new Date().toISOString(),
            note: 'Screenshot capability registered. Use Playwright for actual capture.',
        });
    }
    async runBasicRegression(runId) {
        const startedAt = new Date().toISOString();
        await this.reset({ type: 'test.reset' }, runId);
        await this.createDemoProject({ type: 'project.createDemo', payload: { preset: 'basic' } }, runId);
        const mediaResult = await this.importTestAsset({ type: 'media.importTestAsset', payload: { assetKey: 'demo-short-video' } }, runId);
        const mediaId = mediaResult.data.media.id;
        await this.runMockTranscribe({ type: 'transcribe.runMock', payload: { mediaId } }, runId);
        const wordIds = this.getAllWords().slice(2, 8).map((word) => word.id);
        await this.selectWords({ type: 'selection.selectWords', payload: { wordIds } }, runId);
        await this.compileTimelineFromSelection({ type: 'timeline.compileFromSelection' }, runId);
        const exportResult = await this.exportFfmpegDryRun({ type: 'export.ffmpegDryRun', payload: { preset: '1080p', encoder: 'auto' } }, runId);
        await this.handleScreenshot({ type: 'test.screenshot', payload: { testName: 'welcome-page' } }, runId);
        const snapshot = this.buildSnapshot({ includeLogs: true, includeProject: true, includeTimeline: true, includeTranscripts: true, includeTasks: true });
        return (0, aiTestReport_1.createAiTestReport)({
            runId,
            suite: 'basic',
            startedAt,
            assertions: [
                (0, aiTestAssertions_1.assertTimelineHasClips)(this.state.project?.timeline),
                (0, aiTestAssertions_1.assertNoNonPositiveDuration)(this.state.project?.timeline),
                (0, aiTestAssertions_1.assertExportPlanGenerated)(exportResult.data?.plan),
                (0, aiTestAssertions_1.assertNoErrors)(snapshot.logs ?? []),
                (0, aiTestAssertions_1.assertNoSensitiveData)(snapshot.logs ?? []),
            ],
            warnings: exportResult.warnings,
            snapshot,
        });
    }
    async runJianyingRegression(runId) {
        const startedAt = new Date().toISOString();
        await this.reset({ type: 'test.reset' }, runId);
        await this.createDemoProject({ type: 'project.createDemo', payload: { preset: 'subtitle-heavy' } }, runId);
        const mediaResult = await this.importTestAsset({ type: 'media.importTestAsset', payload: { assetKey: 'demo-subtitle-heavy' } }, runId);
        const mediaId = mediaResult.data.media.id;
        await this.runMockTranscribe({ type: 'transcribe.runMock', payload: { mediaId } }, runId);
        const wordIds = this.getAllWords().slice(2, 12).map((word) => word.id);
        await this.selectWords({ type: 'selection.selectWords', payload: { wordIds } }, runId);
        await this.compileTimelineFromSelection({ type: 'timeline.compileFromSelection' }, runId);
        const dryRun = await this.exportJianyingDryRun({ type: 'export.jianyingDryRun', payload: { targetVersion: '5.9' } }, runId);
        const snapshot = this.buildSnapshot({ includeLogs: true, includeProject: true, includeTimeline: true, includeTranscripts: true, includeTasks: true });
        const model = dryRun.data?.model;
        return (0, aiTestReport_1.createAiTestReport)({
            runId,
            suite: 'jianying',
            startedAt,
            assertions: [
                (0, aiTestAssertions_1.assertTimelineHasClips)(this.state.project?.timeline),
                { name: 'jianying.modelGenerated', ok: Boolean(model), actual: model ? 'present' : 'missing', message: model ? 'Jianying dry-run model generated.' : 'Jianying model missing.' },
                { name: 'jianying.noRealWrite', ok: Boolean(dryRun.data?.dryRun), actual: dryRun.data?.dryRun, message: 'Jianying export remained dry-run only.' },
                (0, aiTestAssertions_1.assertNoSensitiveData)(snapshot.logs ?? []),
            ],
            warnings: dryRun.warnings,
            errors: dryRun.errors,
            snapshot,
        });
    }
    async runDependencyRegression(runId) {
        const startedAt = new Date().toISOString();
        await this.reset({ type: 'test.reset' }, runId);
        await this.createDemoProject({ type: 'project.createDemo', payload: { preset: 'dependency-missing' } }, runId);
        const depResult = await this.checkDependencies({ type: 'env.checkDependencies', payload: { simulateMissing: ['ffmpeg'] } }, runId);
        const exportResult = await this.exportFfmpegDryRun({ type: 'export.ffmpegDryRun', payload: { preset: '1080p', encoder: 'auto' } }, runId);
        const snapshot = this.buildSnapshot({ includeLogs: true, includeProject: true, includeTimeline: true, includeTranscripts: true, includeTasks: true });
        return (0, aiTestReport_1.createAiTestReport)({
            runId,
            suite: 'dependencies',
            startedAt,
            assertions: [
                (0, aiTestAssertions_1.assertDependencyMissing)(depResult.data?.dependencyChecks ?? [], 'ffmpeg'),
                {
                    name: 'export.blockedByMissingFfmpeg',
                    ok: !exportResult.ok && exportResult.errors.join('\n').includes('FFmpeg'),
                    expected: 'blocked',
                    actual: exportResult.ok ? 'allowed' : 'blocked',
                    message: exportResult.ok ? 'FFmpeg dry-run was not blocked.' : 'FFmpeg dry-run was blocked by dependency gate.',
                },
                (0, aiTestAssertions_1.assertNoSensitiveData)(snapshot.logs ?? []),
            ],
            warnings: depResult.warnings,
            snapshot,
        });
    }
    buildSnapshot(options) {
        const project = this.state.project;
        const includeProject = options?.includeProject ?? true;
        const includeTimeline = options?.includeTimeline ?? true;
        const includeTranscripts = options?.includeTranscripts ?? true;
        const includeTasks = options?.includeTasks ?? true;
        const includeLogs = options?.includeLogs ?? true;
        return {
            app: {
                version: project?.appVersion ?? '1.0.0-preview.1',
                mode: process.env.NODE_ENV === 'production' ? 'production' : process.env.NODE_ENV === 'test' ? 'test' : 'development',
                platform: process.platform,
            },
            project: includeProject ? summarizeProject(project) : undefined,
            media: project?.media ?? [],
            transcripts: includeTranscripts ? project?.transcripts ?? [] : undefined,
            selection: { wordIds: [...this.state.selectedWordIds] },
            timeline: includeTimeline ? project?.timeline : undefined,
            tasks: includeTasks ? this.state.tasks : undefined,
            dependencyChecks: this.state.dependencyChecks,
            exportPlans: this.state.exportPlans,
            logs: includeLogs ? this.state.logs.slice(-200).map((line) => (0, testWorkspace_1.redactLogLine)(line).slice(0, 500)) : undefined,
        };
    }
    success(command, runId, data, warnings = [], snapshot) {
        return {
            ok: true,
            command,
            runId,
            timestamp: new Date().toISOString(),
            data,
            warnings,
            errors: [],
            snapshot,
        };
    }
    fail(command, runId, errors, warnings = [], data) {
        for (const error of errors)
            this.log(`Command ${command} failed: ${error}`);
        return {
            ok: false,
            command,
            runId,
            timestamp: new Date().toISOString(),
            data,
            warnings,
            errors: errors.map(testWorkspace_1.redactLogLine),
        };
    }
    requireProject() {
        if (!this.state.project) {
            throw new Error('No AI test project exists. Run project.createDemo first.');
        }
        return this.state.project;
    }
    requireTrack(trackId) {
        const track = this.requireProject().timeline.tracks.find((item) => item.id === trackId);
        if (!track) {
            throw new Error(`Timeline track not found: ${trackId}`);
        }
        return track;
    }
    getAllWords() {
        const project = this.state.project;
        if (!project)
            return [];
        return project.transcripts.flatMap((transcript) => transcript.segments.flatMap((segment) => (segment.words ?? []).map((word) => ({
            id: word.id,
            mediaId: transcript.mediaId,
            start: word.start,
            end: word.end,
            text: word.text,
            segmentId: segment.id,
        }))));
    }
    async persistProject() {
        const project = this.requireProject();
        await (0, testWorkspace_1.writeWorkspaceJson)(node_path_1.default.join('projects', project.project.id, 'project.aiedit.json'), project);
    }
    log(message) {
        this.state.logs.push(`[${new Date().toISOString()}] ${(0, testWorkspace_1.redactLogLine)(message)}`);
        if (this.state.logs.length > 1000) {
            this.state.logs = this.state.logs.slice(-1000);
        }
    }
}
exports.AiTestService = AiTestService;
function createInitialState() {
    return {
        project: null,
        selectedWordIds: [],
        dependencyChecks: [],
        exportPlans: [],
        tasks: [],
        logs: [],
    };
}
function readFeatureChecklistSources() {
    const root = findRepoRoot();
    return {
        main: readSource(root, 'app/frontend/electron/main.ts'),
        preload: readSource(root, 'app/frontend/electron/preload.ts'),
        saveGuard: readSource(root, 'app/frontend/src/components/SaveGuard.tsx'),
        timelineStore: readSource(root, 'app/frontend/src/store/timelineStore.ts'),
        timelinePanel: readSource(root, 'app/frontend/src/components/TimelinePanel.tsx'),
        exportService: readSource(root, 'app/frontend/src/services/exportService.ts'),
        topBar: readSource(root, 'app/frontend/src/components/layout/TopBar.tsx'),
        templatePresets: readSource(root, 'app/core/templates/presets.ts'),
        templateStore: readSource(root, 'app/frontend/src/store/templateStore.ts'),
        templateSelector: readSource(root, 'app/frontend/src/components/TemplateSelector.tsx'),
        firstLaunchWizard: readSource(root, 'app/frontend/src/components/FirstLaunchWizard.tsx'),
        backendMain: readSource(root, 'app/backend/main.py'),
        sceneService: readSource(root, 'app/frontend/src/services/sceneDetection.ts'),
        sceneDialog: readSource(root, 'app/frontend/src/components/SceneDetectionDialog.tsx'),
        styleService: readSource(root, 'app/frontend/src/services/styleAnalysis.ts'),
        styleDialog: readSource(root, 'app/frontend/src/components/StyleTransferDialog.tsx'),
        agentIndex: readSource(root, 'app/core/agent-tools/index.ts'),
        markerTools: readSource(root, 'app/core/agent-tools/tools/timelineMarkerTools.ts'),
        templateTools: readSource(root, 'app/core/agent-tools/tools/templateTools.ts'),
        sceneTools: readSource(root, 'app/core/agent-tools/tools/sceneTools.ts'),
        styleTools: readSource(root, 'app/core/agent-tools/tools/styleTools.ts'),
    };
}
function checklistItem(input) {
    return {
        id: input.id,
        name: input.name,
        priority: input.priority,
        status: input.passed ? 'pass' : 'fail',
        checkedBy: 'ai-test-interface',
        evidence: input.passed ? input.evidence : input.failEvidence,
        warnings: input.warnings ?? [],
        manualSteps: input.manualSteps,
    };
}
function agentToolChecklistItems(sources) {
    return [
        toolChecklistItem(8, 'timeline.addMarker', 'normal', sources.markerTools, 'timelineAddMarkerTool', sources.agentIndex),
        toolChecklistItem(9, 'timeline.removeMarker', 'normal', sources.markerTools, 'timelineRemoveMarkerTool', sources.agentIndex),
        toolChecklistItem(10, 'timeline.getMarkers', 'safe', sources.markerTools, 'timelineGetMarkersTool', sources.agentIndex),
        toolChecklistItem(11, 'template.getList', 'safe', sources.templateTools, 'templateGetListTool', sources.agentIndex),
        toolChecklistItem(12, 'template.apply', 'normal', sources.templateTools, 'templateApplyTool', sources.agentIndex, {
            failWhen: sources.templateTools.includes('TODO: 实际应用到项目配置')
                || !sources.templateTools.includes('useProjectStore')
                || !sources.templateTools.includes('settingsSnapshot')
                || !sources.templateTools.includes('setState'),
            warning: 'template.apply must update the current project store and settings snapshot.',
        }),
        toolChecklistItem(13, 'template.save', 'normal', sources.templateTools, 'templateSaveTool', sources.agentIndex),
        toolChecklistItem(14, 'scene.detect', 'normal', sources.sceneTools, 'sceneDetectTool', sources.agentIndex),
        toolChecklistItem(15, 'scene.detectAndMark', 'normal', sources.sceneTools, 'sceneDetectAndMarkTool', sources.agentIndex),
        toolChecklistItem(16, 'style.analyze', 'safe', sources.styleTools, 'styleAnalyzeTool', sources.agentIndex),
        toolChecklistItem(17, 'style.transfer', 'normal', sources.styleTools, 'styleTransferTool', sources.agentIndex, {
            failWhen: sources.styleTools.includes('TODO: 实际应用风格到当前项目')
                || !sources.styleTools.includes('useProjectStore')
                || !sources.styleTools.includes('analysisResults')
                || !sources.styleTools.includes('setState'),
            warning: 'style.transfer must persist the applied style result into project state.',
        }),
    ];
}
function toolChecklistItem(id, toolName, expectedCategory, source, symbol, indexSource, options) {
    const hasName = source.includes(`name: '${toolName}'`);
    const hasCategory = source.includes(`category: '${expectedCategory}'`);
    const isRegistered = indexSource.includes(`toolRegistry.register(${symbol})`);
    const passed = hasName && hasCategory && isRegistered && !options?.failWhen;
    const warnings = options?.failWhen && options.warning ? [options.warning] : [];
    return checklistItem({
        id,
        name: toolName,
        priority: 'tool',
        passed,
        evidence: [`${toolName} is defined`, `category=${expectedCategory}`, `${symbol} is registered`],
        failEvidence: [
            `${toolName} defined=${hasName}`,
            `category ${expectedCategory}=${hasCategory}`,
            `registered=${isRegistered}`,
            ...(options?.failWhen ? warnings : []),
        ],
        warnings,
    });
}
function countPresetTemplates(source) {
    return source.match(/\bid:\s*['"]/g)?.length ?? 0;
}
function collectChecklistWarnings(items) {
    return items.flatMap((item) => item.warnings.map((warning) => `${item.id}. ${item.name}: ${warning}`));
}
function findRepoRoot() {
    let current = process.cwd();
    for (let depth = 0; depth < 8; depth++) {
        if (node_fs_1.default.existsSync(node_path_1.default.join(current, 'AGENTS.md')) && node_fs_1.default.existsSync(node_path_1.default.join(current, 'app'))) {
            return current;
        }
        const parent = node_path_1.default.dirname(current);
        if (parent === current)
            break;
        current = parent;
    }
    return node_path_1.default.resolve(process.cwd(), '..', '..');
}
function readSource(root, relativePath) {
    const filePath = node_path_1.default.join(root, relativePath);
    try {
        return node_fs_1.default.readFileSync(filePath, 'utf8');
    }
    catch {
        return '';
    }
}
function createMockTranscript(media) {
    const now = new Date().toISOString();
    const sourceWords = media.metadata?.testAssetKey === 'demo-subtitle-heavy'
        ? ['今天', '我们', '测试', '字幕', '选择', '时间线', '剪辑', '导出', '剪映', '报告', '完成', '验证', '节奏', '画面', '结尾']
        : ['这是', '一个', '稳定', '测试', '素材', '用于', '验证', '时间线', '导出', '报告', '状态', '快照'];
    const words = sourceWords.map((text, index) => ({
        id: `word_${media.id}_${String(index + 1).padStart(2, '0')}`,
        start: roundTime(index * 0.45),
        end: roundTime(index * 0.45 + 0.36),
        text,
        confidence: 0.99,
    }));
    const segments = chunk(words, 4).map((segmentWords, index) => ({
        id: `seg_${media.id}_${String(index + 1).padStart(2, '0')}`,
        start: segmentWords[0].start,
        end: segmentWords[segmentWords.length - 1].end,
        text: segmentWords.map((word) => word.text).join(''),
        words: segmentWords,
    }));
    return {
        id: `transcript_${media.id}`,
        mediaId: media.id,
        language: 'zh',
        model: 'mock-ai-test',
        status: 'done',
        segments,
        createdAt: now,
        updatedAt: now,
    };
}
function getMaxTimelineOut(timeline) {
    return Math.max(0, ...timeline.tracks.flatMap((track) => (track.clips ?? []).map((clip) => clip.timelineOut ?? 0)));
}
function roundTime(value) {
    return Math.round(value * 1000) / 1000;
}
function groupBy(items, getKey) {
    const groups = new Map();
    for (const item of items) {
        const key = getKey(item);
        groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return groups;
}
function summarizeProject(project) {
    if (!project)
        return undefined;
    if (project.isTestProject)
        return project;
    return {
        isTestProject: false,
        project: {
            id: project.project?.id,
            name: project.project?.name,
            width: project.project?.width,
            height: project.project?.height,
            fps: project.project?.fps,
        },
        mediaCount: project.media?.length ?? 0,
        transcriptCount: project.transcripts?.length ?? 0,
        clipCount: project.timeline?.tracks?.flatMap((track) => track.clips ?? []).length ?? 0,
    };
}
function getJianyingCompatibility(project) {
    const errors = [];
    const warnings = [];
    const unsupportedFeatures = [];
    const clips = project.timeline.tracks.flatMap((track) => track.clips ?? []);
    if (clips.length === 0)
        errors.push('时间线为空');
    for (const clip of clips) {
        if (clip.type === 'image' || clip.type === 'generated') {
            unsupportedFeatures.push(`不支持的 clip 类型: ${clip.type}`);
            errors.push(`不支持的 clip 类型: ${clip.type} (${clip.id})`);
        }
        if (clip.type === 'subtitle' && !clip.text?.trim()) {
            warnings.push(`字幕片段 ${clip.id} 文本为空`);
        }
    }
    if (project.media.some((media) => media.isMock)) {
        warnings.push('Jianying dry-run uses mock test assets and will not write a real draft directory.');
    }
    return { ok: errors.length === 0, errors, warnings, unsupportedFeatures };
}
function compileJianyingDryRunModel(project, targetVersion) {
    const materials = [];
    const materialIds = new Map();
    const tracks = project.timeline.tracks
        .filter((track) => track.visible !== false && track.clips.length > 0)
        .map((track) => ({
        id: track.id,
        type: track.type === 'subtitle' ? 'text' : track.type === 'audio' ? 'audio' : 'video',
        order: track.order,
        segments: track.clips.map((clip) => {
            const materialId = getMaterialId(clip, project.media, materials, materialIds, track.type);
            return {
                id: clip.id,
                materialId,
                trackId: track.id,
                targetStartUs: secondsToUs(clip.timelineIn),
                targetDurationUs: secondsToUs(clip.timelineOut - clip.timelineIn),
                sourceStartUs: clip.sourceIn === undefined ? undefined : secondsToUs(clip.sourceIn),
                sourceDurationUs: clip.sourceOut === undefined || clip.sourceIn === undefined ? undefined : secondsToUs(clip.sourceOut - clip.sourceIn),
                text: clip.text,
            };
        }),
    }));
    return {
        draftId: `dry_run_${project.project.id}`,
        name: project.project.name,
        version: `jianying-windows-${targetVersion}`,
        materials,
        tracks,
        metadata: { dryRun: true, sourceProjectId: project.project.id, exportedAt: new Date().toISOString() },
    };
}
function getMaterialId(clip, media, materials, materialIds, trackType) {
    const key = clip.type === 'subtitle' ? `text:${clip.text}` : `media:${clip.mediaId}`;
    const existing = materialIds.get(key);
    if (existing)
        return existing;
    const id = `mat_${materials.length + 1}`;
    materialIds.set(key, id);
    const asset = media.find((item) => item.id === clip.mediaId);
    materials.push({
        id,
        type: clip.type === 'subtitle' ? 'text' : trackType === 'audio' ? 'audio' : 'video',
        name: clip.type === 'subtitle' ? String(clip.text || '').slice(0, 20) : asset?.name ?? clip.mediaId,
        sourcePath: clip.type === 'subtitle' ? undefined : asset?.path,
        durationUs: asset?.duration ? secondsToUs(asset.duration) : undefined,
    });
    return id;
}
function secondsToUs(seconds) {
    return Math.round(seconds * 1_000_000);
}
function chunk(items, size) {
    const chunks = [];
    for (let index = 0; index < items.length; index += size) {
        chunks.push(items.slice(index, index + size));
    }
    return chunks;
}
