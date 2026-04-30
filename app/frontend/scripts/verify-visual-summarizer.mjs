import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '../..');

let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (e) {
    console.log(`  ✗ ${name}: ${e.message}`);
    failed++;
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'Assertion failed');
}

console.log('Visual Summarizer Verification\n');

// 1. types.ts exists and exports interfaces
const typesPath = resolve(root, 'core/visual-summarizer/types.ts');
check('types.ts exists', () => assert(existsSync(typesPath), 'File not found'));
check('types.ts has VisualSummary interface', () => {
  const content = readFileSync(typesPath, 'utf-8');
  assert(content.includes('export interface VisualSummary'), 'Missing VisualSummary');
  assert(content.includes('mediaId: string'), 'Missing mediaId');
  assert(content.includes('overallDescription: string'), 'Missing overallDescription');
  assert(content.includes('dominantElements: string[]'), 'Missing dominantElements');
});
check('types.ts has VisualSummaryFrame interface', () => {
  const content = readFileSync(typesPath, 'utf-8');
  assert(content.includes('export interface VisualSummaryFrame'), 'Missing VisualSummaryFrame');
  assert(content.includes('timestamp: number'), 'Missing timestamp');
  assert(content.includes('description: string'), 'Missing description');
  assert(content.includes('tags: string[]'), 'Missing tags');
});
check('types.ts has VisualSummarizerConfig interface', () => {
  const content = readFileSync(typesPath, 'utf-8');
  assert(content.includes('export interface VisualSummarizerConfig'), 'Missing VisualSummarizerConfig');
  assert(content.includes('apiKey: string'), 'Missing apiKey');
  assert(content.includes('baseUrl: string'), 'Missing baseUrl');
  assert(content.includes('model: string'), 'Missing model');
});

// 2. summarizer.ts exists and exports functions
const summarizerPath = resolve(root, 'core/visual-summarizer/summarizer.ts');
check('summarizer.ts exists', () => assert(existsSync(summarizerPath), 'File not found'));
check('summarizer.ts exports generateVisualSummary', () => {
  const content = readFileSync(summarizerPath, 'utf-8');
  assert(content.includes('export async function generateVisualSummary'), 'Missing export');
  assert(content.includes('keyframes'), 'Missing keyframes param');
  assert(content.includes('mediaId'), 'Missing mediaId param');
  assert(content.includes('config'), 'Missing config param');
});
check('summarizer.ts exports isVisionModel', () => {
  const content = readFileSync(summarizerPath, 'utf-8');
  assert(content.includes('export function isVisionModel'), 'Missing isVisionModel');
});
check('summarizer.ts handles vision model detection', () => {
  const content = readFileSync(summarizerPath, 'utf-8');
  assert(content.includes('gpt-4o'), 'Missing gpt-4o check');
  assert(content.includes('vision'), 'Missing vision check');
});

// 3. index.ts re-exports
const indexPath = resolve(root, 'core/visual-summarizer/index.ts');
check('index.ts exists', () => assert(existsSync(indexPath), 'File not found'));
check('index.ts re-exports generateVisualSummary', () => {
  const content = readFileSync(indexPath, 'utf-8');
  assert(content.includes('generateVisualSummary'), 'Missing re-export');
  assert(content.includes('isVisionModel'), 'Missing isVisionModel re-export');
  assert(content.includes('VisualSummary'), 'Missing VisualSummary re-export');
});

// 4. PlannerContext has visualSummaries
const plannerPath = resolve(root, 'core/command-system/commandPlanner.ts');
check('PlannerContext has visualSummaries field', () => {
  const content = readFileSync(plannerPath, 'utf-8');
  assert(content.includes('visualSummaries?: VisualSummary[]'), 'Missing visualSummaries field');
});
check('commandPlanner imports VisualSummary', () => {
  const content = readFileSync(plannerPath, 'utf-8');
  assert(content.includes("import type { VisualSummary }"), 'Missing VisualSummary import');
});

// 5. llmPromptBuilder uses visualSummaries
const promptPath = resolve(root, 'core/command-system/llmPromptBuilder.ts');
check('llmPromptBuilder injects visual context', () => {
  const content = readFileSync(promptPath, 'utf-8');
  assert(content.includes('ctx.visualSummaries'), 'Missing visualSummaries usage');
  assert(content.includes('视觉上下文'), 'Missing visual context header');
  assert(content.includes('overallDescription'), 'Missing overallDescription output');
  assert(content.includes('dominantElements'), 'Missing dominantElements output');
});

// 6. aiCommandStore imports and uses visual summarizer
const storePath = resolve(root, 'frontend/src/store/aiCommandStore.ts');
check('aiCommandStore imports visual summarizer', () => {
  const content = readFileSync(storePath, 'utf-8');
  assert(content.includes("import { generateVisualSummary, isVisionModel }"), 'Missing import');
  assert(content.includes("import { getKeyframes }"), 'Missing getKeyframes import');
});
check('aiCommandStore has fetchVisualSummaries function', () => {
  const content = readFileSync(storePath, 'utf-8');
  assert(content.includes('async function fetchVisualSummaries'), 'Missing function');
  assert(content.includes('isVisionModel'), 'Missing vision model check');
  assert(content.includes('getKeyframes'), 'Missing keyframes call');
});
check('aiCommandStore calls fetchVisualSummaries before LLM', () => {
  const content = readFileSync(storePath, 'utf-8');
  assert(content.includes('await fetchVisualSummaries()'), 'Missing fetchVisualSummaries call');
  assert(content.includes('ctx.visualSummaries'), 'Missing context assignment');
});

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
