import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const srcDir = resolve(__dirname, '../src');
const coreDir = resolve(__dirname, '../../core');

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

function readFile(rel) {
  try {
    return readFileSync(resolve(coreDir, rel), 'utf-8');
  } catch {
    try {
      return readFileSync(resolve(srcDir, rel), 'utf-8');
    } catch {
      return '';
    }
  }
}

console.log('Verifying beat sync implementation...\n');

// --- beatSyncService.ts ---
console.log('beatSyncService.ts:');
const svc = readFile('services/beatSyncService.ts');
check('BeatDetectionResult interface exists', /interface\s+BeatDetectionResult/.test(svc));
check('BgmAdaptResult interface exists', /interface\s+BgmAdaptResult/.test(svc));
check('TransitionType type exists', /type\s+TransitionType/.test(svc));
check('detectBeats function exists', /function\s+detectBeats|async\s+function\s+detectBeats|export\s+async\s+function\s+detectBeats/.test(svc));
check('adaptBgm function exists', /function\s+adaptBgm|async\s+function\s+adaptBgm|export\s+async\s+function\s+adaptBgm/.test(svc));
check('selectTransition function exists', /function\s+selectTransition|export\s+function\s+selectTransition/.test(svc));

// --- beatSyncTools.ts ---
console.log('\nbeatSyncTools.ts:');
const tools = readFile('agent-tools/tools/beatSyncTools.ts');
check('beatSyncDetectTool exists', /beatSyncDetectTool/.test(tools));
check('beatSyncAlignTool exists', /beatSyncAlignTool/.test(tools));
check('beatSyncAdaptBgmTool exists', /beatSyncAdaptBgmTool/.test(tools));
check('beatSyncApplyBgmTool exists', /beatSyncApplyBgmTool/.test(tools));
check('beatSyncAutoTransitionTool exists', /beatSyncAutoTransitionTool/.test(tools));
check('beatSyncBalanceVolumesTool exists', /beatSyncBalanceVolumesTool/.test(tools));
check('beatSyncOneClickTool exists', /beatSyncOneClickTool/.test(tools));
check('createBeatSyncTools function exists', /function\s+createBeatSyncTools/.test(tools));

// --- commandTypes.ts ---
console.log('\ncommandTypes.ts:');
const cmdTypes = readFile('command-system/commandTypes.ts');
check('beat_sync in AiCommandType', /beat_sync/.test(cmdTypes));
check('auto_transition in AiCommandType', /auto_transition/.test(cmdTypes));
check('one_click_sync in AiCommandType', /one_click_sync/.test(cmdTypes));
check('BeatSyncPayload interface exists', /interface\s+BeatSyncPayload/.test(cmdTypes));
check('AutoTransitionPayload interface exists', /interface\s+AutoTransitionPayload/.test(cmdTypes));
check('OneClickSyncPayload interface exists', /interface\s+OneClickSyncPayload/.test(cmdTypes));

// --- commandPlanner.ts ---
console.log('\ncommandPlanner.ts:');
const planner = readFile('command-system/commandPlanner.ts');
check('BEAT_SYNC_KEYWORDS constant exists', /BEAT_SYNC_KEYWORDS/.test(planner));
check('TRANSITION_KEYWORDS constant exists', /TRANSITION_KEYWORDS/.test(planner));
check('Beat sync keyword: 卡点', /卡点/.test(planner));
check('Beat sync keyword: 踩点', /踩点/.test(planner));
check('Beat sync keyword: 对齐节拍', /对齐节拍/.test(planner));
check('Transition keyword: 加转场', /加转场/.test(planner));
check('Transition keyword: 转场效果', /转场效果/.test(planner));

// --- beatSyncOperations.ts ---
console.log('\nbeatSyncOperations.ts:');
const ops = readFile('agent-tools/tools/beatSyncOperations.ts');
check('alignClipsToBeats function exists', /alignClipsToBeats/.test(ops));
check('applyBgmToTimeline function exists', /applyBgmToTimeline/.test(ops));
check('applyTransitions function exists', /applyTransitions/.test(ops));
check('balanceVolumes function exists', /balanceVolumes/.test(ops));
check('oneClickSync function exists', /oneClickSync/.test(ops));

// --- TimelinePanel transition visualization ---
console.log('\nTimelinePanel.tsx (transition visualization):');
const panel = readFileSync(resolve(srcDir, 'components/TimelinePanel.tsx'), 'utf-8');
check('drawTransitionMarker function exists', /function\s+drawTransitionMarker/.test(panel));
check('Transition marker drawn for clips with metadata.transition', /clip\.metadata\?\.transition/.test(panel));
check('Fade transition gradient rendering', /transitionType\s*===\s*'fade'/.test(panel));
check('Dissolve transition crosshatch rendering', /transitionType\s*===\s*'dissolve'/.test(panel));
check('Tooltip includes transition info', /转场:/.test(panel));

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
