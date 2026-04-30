"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.startAiTestHttpServer = startAiTestHttpServer;
exports.stopAiTestHttpServer = stopAiTestHttpServer;
const node_http_1 = __importDefault(require("node:http"));
const aiTestRouter_1 = require("./aiTestRouter");
let server = null;
function startAiTestHttpServer(options = {}) {
    if (server)
        return server;
    const port = options.port ?? Number(process.env.AI_TEST_API_PORT || 8911);
    const logger = options.logger ?? (() => undefined);
    server = node_http_1.default.createServer(async (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        if (req.method === 'OPTIONS') {
            sendJson(res, 200, { ok: true });
            return;
        }
        try {
            if (req.method === 'GET' && (req.url === '/ai-test' || req.url === '/ai-test/')) {
                sendHtml(res, 200, renderAiTestBenchHtml(port));
                return;
            }
            if (req.method === 'GET' && req.url === '/ai-test/status') {
                sendJson(res, 200, {
                    ok: true,
                    enabled: (0, aiTestRouter_1.isAiTestEnabled)(),
                    status: (0, aiTestRouter_1.isAiTestEnabled)() ? 'enabled' : 'disabled',
                    port,
                });
                return;
            }
            if (!(0, aiTestRouter_1.isAiTestEnabled)()) {
                sendJson(res, 403, { ok: false, errors: ['AI Test API is disabled. Set AI_TEST_API_ENABLED=true in development mode.'] });
                return;
            }
            if (req.method === 'GET' && req.url === '/ai-test/snapshot') {
                const result = await (0, aiTestRouter_1.executeAiTestCommand)({
                    type: 'diagnostics.snapshot',
                    payload: { includeLogs: true, includeProject: true, includeTimeline: true, includeTranscripts: true, includeTasks: true },
                });
                sendJson(res, result.ok ? 200 : 500, result);
                return;
            }
            if (req.method === 'POST' && req.url === '/ai-test/execute') {
                const body = await readJsonBody(req);
                const command = (body.command ?? body);
                const result = await (0, aiTestRouter_1.executeAiTestCommand)(command);
                sendJson(res, result.ok ? 200 : 400, result);
                return;
            }
            if (req.method === 'POST' && req.url === '/ai-test/regression') {
                const body = await readJsonBody(req);
                const suite = body.suite ?? 'all';
                const result = await (0, aiTestRouter_1.executeAiTestCommand)({ type: 'test.runRegression', payload: { suite } });
                sendJson(res, result.ok ? 200 : 400, result);
                return;
            }
            sendJson(res, 404, { ok: false, errors: ['Not Found'] });
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            logger(`[AI Test] HTTP request failed: ${message}`);
            sendJson(res, 500, { ok: false, errors: [message] });
        }
    });
    server.listen(port, '127.0.0.1', () => {
        logger(`[AI Test] HTTP server listening on http://127.0.0.1:${port}`);
    });
    server.on('error', (error) => {
        logger(`[AI Test] HTTP server error: ${error.message}`);
    });
    return server;
}
function stopAiTestHttpServer() {
    if (!server)
        return;
    server.close();
    server = null;
}
async function readJsonBody(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += buffer.length;
        if (size > 1_000_000) {
            throw new Error('Request body too large');
        }
        chunks.push(buffer);
    }
    if (chunks.length === 0)
        return {};
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function sendJson(res, statusCode, value) {
    res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(value));
}
function sendHtml(res, statusCode, value) {
    res.writeHead(statusCode, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'",
    });
    res.end(value);
}
function renderAiTestBenchHtml(port) {
    return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>AI Test Bench</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font: 13px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif; color: #111827; background: #f6f7f9; }
    .ai-test-bench-shell { min-height: 100vh; display: flex; flex-direction: column; }
    .ai-test-bench-summary { position: sticky; top: 0; z-index: 2; display: grid; grid-template-columns: repeat(4, minmax(120px, 1fr)); gap: 8px; padding: 12px; background: #111318; color: #fff; }
    .metric { padding: 10px 12px; border: 1px solid rgba(255,255,255,.14); border-radius: 6px; background: rgba(255,255,255,.06); }
    .metric span { display: block; color: #aeb5c1; font-size: 11px; }
    .metric strong { font-size: 18px; }
    .ai-test-bench-grid { flex: 1; display: grid; grid-template-columns: minmax(220px, 260px) minmax(360px, 1fr) minmax(360px, 1fr); gap: 12px; padding: 12px; min-height: 0; }
    section { min-height: 0; overflow: hidden; border: 1px solid #e5e7eb; border-radius: 6px; background: #fff; display: flex; flex-direction: column; }
    h2 { margin: 0; padding: 10px 12px; border-bottom: 1px solid #e5e7eb; font-size: 13px; }
    .body { padding: 12px; overflow: auto; display: flex; flex-direction: column; gap: 8px; }
    button, select, textarea { font: inherit; }
    button { border: 1px solid #d1d5db; border-radius: 6px; padding: 7px 10px; background: #f9fafb; cursor: pointer; text-align: left; }
    button.primary { background: #e60012; color: #fff; border-color: #e60012; text-align: center; }
    button:disabled { opacity: .5; cursor: not-allowed; }
    textarea { min-height: 180px; resize: vertical; border: 1px solid #d1d5db; border-radius: 6px; padding: 10px; font-family: "Cascadia Code", Consolas, monospace; }
    pre { margin: 0; white-space: pre-wrap; word-break: break-word; font-family: "Cascadia Code", Consolas, monospace; font-size: 12px; }
    .status-ok { color: #15803d; }
    .status-off { color: #b45309; }
    @media (max-width: 1100px) { .ai-test-bench-grid, .ai-test-bench-summary { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <div class="ai-test-bench-shell">
    <header class="ai-test-bench-summary">
      <div class="metric"><span>API</span><strong id="metric-status">checking</strong></div>
      <div class="metric"><span>Passed</span><strong id="metric-passed">0</strong></div>
      <div class="metric"><span>Failed</span><strong id="metric-failed">0</strong></div>
      <div class="metric"><span>Port</span><strong>${port}</strong></div>
    </header>
    <main class="ai-test-bench-grid">
      <section>
        <h2>工具</h2>
        <div class="body">
          <button data-command='{"type":"test.reset"}'>test.reset</button>
          <button data-command='{"type":"project.createDemo","payload":{"preset":"basic"}}'>project.createDemo</button>
          <button data-command='{"type":"test.runRegression","payload":{"suite":"all"}}'>test.runRegression / all</button>
          <button data-command='{"type":"test.runFeatureChecklist"}'>test.runFeatureChecklist</button>
          <button data-command='{"type":"diagnostics.snapshot","payload":{"includeLogs":true,"includeProject":true,"includeTimeline":true,"includeTranscripts":true,"includeTasks":true}}'>diagnostics.snapshot</button>
        </div>
      </section>
      <section>
        <h2>命令</h2>
        <div class="body">
          <textarea id="command-json">{"type":"test.runFeatureChecklist"}</textarea>
          <button class="primary" id="run-command">运行命令</button>
        </div>
      </section>
      <section>
        <h2>结果 / 日志</h2>
        <div class="body">
          <pre id="result">等待执行...</pre>
        </div>
      </section>
    </main>
  </div>
  <script>
    const result = document.getElementById('result');
    const commandBox = document.getElementById('command-json');
    const passed = document.getElementById('metric-passed');
    const failed = document.getElementById('metric-failed');
    const statusEl = document.getElementById('metric-status');

    async function refreshStatus() {
      const response = await fetch('/ai-test/status');
      const status = await response.json();
      statusEl.textContent = status.status;
      statusEl.className = status.enabled ? 'status-ok' : 'status-off';
    }

    function updateMetrics(data) {
      const items = data?.data?.items || data?.data?.flatMap?.((report) => report.assertions || []) || [];
      passed.textContent = String(items.filter((item) => item.status === 'pass' || item.ok === true).length);
      failed.textContent = String(items.filter((item) => item.status === 'fail' || item.ok === false).length);
    }

    async function runCommand(command) {
      result.textContent = '运行中...';
      const response = await fetch('/ai-test/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command }),
      });
      const data = await response.json();
      updateMetrics(data);
      result.textContent = JSON.stringify(data, null, 2);
    }

    document.querySelectorAll('[data-command]').forEach((button) => {
      button.addEventListener('click', () => {
        commandBox.value = JSON.stringify(JSON.parse(button.dataset.command), null, 2);
      });
    });

    document.getElementById('run-command').addEventListener('click', () => {
      runCommand(JSON.parse(commandBox.value));
    });

    refreshStatus().catch((error) => { result.textContent = String(error); });
  </script>
</body>
</html>`;
}
