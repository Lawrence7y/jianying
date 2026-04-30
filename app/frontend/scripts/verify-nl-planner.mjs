import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..', '..', '..');

let passed = 0;
let failed = 0;

function check(name, condition) {
  if (condition) {
    console.log(`  ✓ ${name}`);
    passed++;
  } else {
    console.error(`  ✗ ${name}`);
    failed++;
  }
}

// ---- 1. Check STYLE_KEYWORDS in commandPlanner.ts ----
console.log('\n[1] commandPlanner.ts — STYLE_KEYWORDS');
const plannerSrc = readFileSync(resolve(projectRoot, 'app/core/command-system/commandPlanner.ts'), 'utf-8');

check('has STYLE_KEYWORDS const', plannerSrc.includes('const STYLE_KEYWORDS'));
check('has douyin style', plannerSrc.includes("douyin: ['抖音'"));
check('has cinematic style', plannerSrc.includes("cinematic: ['电影感'"));
check('has vlog style', plannerSrc.includes("vlog: ['vlog'"));
check('has tutorial style', plannerSrc.includes("tutorial: ['教程'"));
check('has funny style', plannerSrc.includes("funny: ['搞笑'"));

// ---- 2. Check ACTION_KEYWORDS ----
console.log('\n[2] commandPlanner.ts — ACTION_KEYWORDS');

check('has ACTION_KEYWORDS const', plannerSrc.includes('const ACTION_KEYWORDS'));
check('has highlight action', plannerSrc.includes("highlight: ['高光'"));
check('has remove_filler action', plannerSrc.includes("remove_filler: ['去掉'"));
check('has compress action', plannerSrc.includes("compress: ['压缩'"));
check('has reorder action', plannerSrc.includes("reorder: ['重排'"));
check('has add_subtitles action', plannerSrc.includes("add_subtitles: ['加字幕'"));
check('has generate_title action', plannerSrc.includes("generate_title: ['起标题'"));

// ---- 3. Check style-based planning logic ----
console.log('\n[3] commandPlanner.ts — Style-based planning');

check('has STYLE_ACTION_HINTS', plannerSrc.includes('const STYLE_ACTION_HINTS'));
check('detects style keywords in parseUserPrompt', plannerSrc.includes('detectedStyle'));
check('detects action keywords in parseUserPrompt', plannerSrc.includes('detectedAction'));
check('has isShortVideoStylePrompt preserved', plannerSrc.includes('isShortVideoStylePrompt'));

// ---- 4. Check LLM prompt few-shot examples ----
console.log('\n[4] llmPromptBuilder.ts — Few-shot examples');
const promptSrc = readFileSync(resolve(projectRoot, 'app/core/command-system/llmPromptBuilder.ts'), 'utf-8');

check('has 示例 section', promptSrc.includes('## 示例'));
check('has douyin example', promptSrc.includes('抖音风格的舞蹈视频'));
check('has filler removal example', promptSrc.includes('去掉所有停顿和废话'));
check('has tutorial compress example', promptSrc.includes('教程太长了'));
check('has highlight 30s example', promptSrc.includes('最精彩的30秒'));
check('has cinematic example', promptSrc.includes('电影感的大片'));
check('has subtitle example', promptSrc.includes('给视频加上字幕'));
check('has funny example', promptSrc.includes('搞笑的部分'));
check('has compress 1min example', promptSrc.includes('压缩到1分钟'));

// ---- Summary ----
console.log(`\n========================================`);
console.log(`Results: ${passed} passed, ${failed} failed`);
console.log(`========================================\n`);

if (failed > 0) {
  process.exit(1);
}
