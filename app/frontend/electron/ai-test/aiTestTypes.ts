export type DemoProjectPreset = 'basic' | 'subtitle-heavy' | 'multi-clip' | 'empty' | 'dependency-missing';

export type AiTestCommand =
  | { type: 'test.reset'; payload?: { keepLogs?: boolean } }
  | { type: 'project.createDemo'; payload: { preset: DemoProjectPreset } }
  | { type: 'media.importTestAsset'; payload: { assetKey: string } }
  | { type: 'transcribe.runMock'; payload: { mediaId: string } }
  | { type: 'selection.selectWords'; payload: { wordIds: string[]; mode?: 'replace' | 'append' } }
  | { type: 'timeline.compileFromSelection'; payload?: { primaryTrackId?: string } }
  | {
      type: 'export.ffmpegDryRun';
      payload: { preset: '720p' | '1080p' | 'source'; encoder?: 'auto' | 'h264' | 'h265' | 'copy' };
    }
  | { type: 'export.jianyingDryRun'; payload?: { targetVersion?: '5.9' } }
  | {
      type: 'env.checkDependencies';
      payload?: { simulateMissing?: Array<'ffmpeg' | 'python' | 'whisper' | 'h264' | 'h265'> };
    }
  | {
      type: 'diagnostics.snapshot';
      payload?: {
        includeLogs?: boolean;
        includeProject?: boolean;
        includeTimeline?: boolean;
        includeTranscripts?: boolean;
        includeTasks?: boolean;
      };
    }
  | { type: 'test.runRegression'; payload: { suite: 'basic' | 'export' | 'jianying' | 'dependencies' | 'all' } }
  | { type: 'test.runFeatureChecklist'; payload?: { includeManualChecks?: boolean } }
  | { type: 'test.screenshot'; payload?: { testName?: string; selector?: string } };

export type AiTestResult<T = unknown> = {
  ok: boolean;
  command: AiTestCommand['type'];
  runId: string;
  timestamp: string;
  data?: T;
  warnings: string[];
  errors: string[];
  snapshot?: AiDiagnosticsSnapshot;
};

export type AiDiagnosticsSnapshot = {
  app?: {
    version?: string;
    mode?: 'development' | 'production' | 'test';
    platform?: string;
  };
  project?: unknown;
  media?: unknown[];
  transcripts?: unknown[];
  selection?: unknown;
  timeline?: unknown;
  tasks?: unknown[];
  dependencyChecks?: unknown[];
  exportPlans?: unknown[];
  logs?: string[];
};

export type AiTestAssertionResult = {
  name: string;
  ok: boolean;
  message?: string;
  expected?: unknown;
  actual?: unknown;
};

export type AiTestReport = {
  ok: boolean;
  runId: string;
  suite: string;
  startedAt: string;
  finishedAt: string;
  assertions: AiTestAssertionResult[];
  warnings: string[];
  errors: string[];
  snapshot?: AiDiagnosticsSnapshot;
};

export type AiFeatureChecklistItem = {
  id: number;
  name: string;
  priority: 'P0' | 'P1' | 'P2' | 'tool';
  status: 'pass' | 'fail' | 'manual_required';
  checkedBy: 'ai-test-interface';
  evidence: string[];
  warnings: string[];
  manualSteps?: string[];
};

export type AiFeatureChecklistReport = {
  ok: boolean;
  runId: string;
  generatedAt: string;
  items: AiFeatureChecklistItem[];
  summary: {
    pass: number;
    fail: number;
    manualRequired: number;
    total: number;
  };
};
