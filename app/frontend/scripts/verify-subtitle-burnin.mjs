import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const exporterPath = resolve(__dirname, '../../exporters/ffmpeg-exporter/index.ts');
const exportServicePath = resolve(__dirname, '../src/services/exportService.ts');
const ffmpegServicePath = resolve(__dirname, '../../backend/services/ffmpeg_service.py');
const exportCenterPath = resolve(__dirname, '../src/components/ExportCenter.tsx');

let passed = 0;
let failed = 0;

function check(label, condition) {
  if (condition) {
    console.log(`  PASS: ${label}`);
    passed++;
  } else {
    console.log(`  FAIL: ${label}`);
    failed++;
  }
}

console.log('Verifying subtitle burn-in implementation...\n');

// --- FFmpeg Exporter Type checks ---
console.log('ffmpeg-exporter/index.ts:');
const exporterSrc = readFileSync(exporterPath, 'utf-8');

check('FFmpegSubtitleSegment interface exists', /export\s+interface\s+FFmpegSubtitleSegment/.test(exporterSrc));
check('subtitleSegments field in FFmpegExportPlan', /subtitleSegments\?/.test(exporterSrc));
check('FFmpegSubtitleSegment has text field', /FFmpegSubtitleSegment[\s\S]*text\s*:\s*string/.test(exporterSrc));
check('FFmpegSubtitleSegment has startTime field', /FFmpegSubtitleSegment[\s\S]*startTime\s*:\s*number/.test(exporterSrc));
check('FFmpegSubtitleSegment has endTime field', /FFmpegSubtitleSegment[\s\S]*endTime\s*:\s*number/.test(exporterSrc));
check('FFmpegSubtitleSegment has optional style field', /FFmpegSubtitleSegment[\s\S]*style\?\s*:\s*Record/.test(exporterSrc));

// --- Export Service checks ---
console.log('\nexportService.ts:');
const serviceSrc = readFileSync(exportServicePath, 'utf-8');

check('ExportOptions has includeSubtitles field', /includeSubtitles\?/.test(serviceSrc));
check('Local FFmpegSubtitleSegment interface exists', /interface\s+FFmpegSubtitleSegment/.test(serviceSrc));
check('Local FFmpegExportPlan has subtitleSegments', /subtitleSegments\?/.test(serviceSrc));
check('compilePlan reads subtitle track', /track_subtitle_main/.test(serviceSrc));
check('compilePlan filters subtitle clips', /\.filter\(c\s*=>\s*c\.type\s*===\s*'subtitle'\)/.test(serviceSrc));
check('compilePlan maps subtitle text', /c\s*=>\s*\(\{[\s\S]*text/.test(serviceSrc));

// --- Backend checks ---
console.log('\nffmpeg_service.py:');
const backendSrc = readFileSync(ffmpegServicePath, 'utf-8');

check('_generate_srt function exists', /def\s+_generate_srt/.test(backendSrc));
check('_seconds_to_srt_time function exists', /def\s+_seconds_to_srt_time/.test(backendSrc));
check('_escape_srt_path function exists', /def\s+_escape_srt_path/.test(backendSrc));
check('SRT generation writes UTF-8', /encoding\s*=\s*'utf-8'/.test(backendSrc));
check('SRT time format uses commas', /HH:MM:SS,mmm|{:02d},{:03d}/.test(backendSrc));
check('Subtitle filter uses subtitles=', /subtitles=/.test(backendSrc));
check('Subtitle filter has force_style', /force_style/.test(backendSrc));
check('Path escaping handles backslashes', /replace\(.*\\\\.*\//.test(backendSrc));
check('Path escaping handles colons', /replace\(.*:.*\\\\:/ .test(backendSrc));
check('Subtitle burn-in runs after concat', /subtitle_segments[\s\S]*sub_result/.test(backendSrc));
check('video_output_path accounts for subtitles', /has_subs/.test(backendSrc));

// --- UI checks ---
console.log('\nExportCenter.tsx:');
const uiSrc = readFileSync(exportCenterPath, 'utf-8');

check('Subtitle checkbox present', /烧录字幕到画面/.test(uiSrc));
check('Beta label present', /Beta/.test(uiSrc));
check('includeSubtitles passed to exportVideo', /exportVideo\(\{[\s\S]*includeSubtitles/.test(uiSrc));
check('Checkbox bound to includeSubtitles state', /checked=\{includeSubtitles\}/.test(uiSrc));
check('Checkbox onChange updates state', /setIncludeSubtitles\(e\.target\.checked\)/.test(uiSrc));

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
