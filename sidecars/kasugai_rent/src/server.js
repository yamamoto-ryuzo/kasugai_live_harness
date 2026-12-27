import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RentBrowserAgent } from './browser_agent.js';
import { JobStore } from './jobs.js';
import { scoreListings } from './scoring.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(__dirname, '..');
const webRoot = path.join(packageRoot, 'web');
const VERSION = '0.1.0';
const DEFAULT_PORT = 8420;
const MCP_PROTOCOL_VERSION = '2025-06-18';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.yaml': 'text/yaml; charset=utf-8',
  '.yml': 'text/yaml; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, headers);
  res.end(body);
}

function sendJson(res, status, value, headers = {}) {
  send(res, status, JSON.stringify(value, null, 2), {
    'content-type': 'application/json; charset=utf-8',
    ...headers
  });
}

function sendError(res, status, error, detail) {
  sendJson(res, status, { error, detail });
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) throw new Error('request body too large');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function serveFile(res, filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return false;
  const ext = path.extname(filePath).toLowerCase();
  send(res, 200, fs.readFileSync(filePath), {
    'content-type': MIME[ext] || 'application/octet-stream',
    'cache-control': 'no-store'
  });
  return true;
}

function rpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

function toolText(id, value, isError = false) {
  return rpcResult(id, {
    content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
    isError
  });
}

function toolsDefinition() {
  return [
    {
      name: 'rent_server_info',
      description: 'kasugai_rent サーバーの名前・バージョン・ポート・対応サイトを取得します。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false }
    },
    {
      name: 'rent_browser_status',
      description: '制御用 Chrome の起動状態を取得します。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false }
    },
    {
      name: 'rent_start_browser',
      description: '賃貸検索用の制御 Chrome を起動します。既定は headed です。',
      inputSchema: {
        type: 'object',
        properties: { headless: { type: 'boolean' } },
        additionalProperties: false
      }
    },
    {
      name: 'rent_stop_browser',
      description: '制御用 Chrome を終了します。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false }
    },
    {
      name: 'rent_open_url',
      description: '制御用 Chrome で http/https URL を開きます。',
      inputSchema: {
        type: 'object',
        properties: { url: { type: 'string' } },
        required: ['url'],
        additionalProperties: false
      }
    },
    {
      name: 'rent_inspect_page',
      description: '制御用 Chrome の現在ページについて、タイトル・URL・本文抜粋・入力欄・ボタン・リンク情報を取得します。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false }
    },
    {
      name: 'rent_search_rentals',
      description: "LIFULL HOME'S 等の賃貸サイトを Chrome で検索し、物件を抽出してスコアリングするジョブを開始します。searchUrl または keyword/area を指定します。",
      inputSchema: {
        type: 'object',
        properties: {
          site: { type: 'string', enum: ['homes'] },
          keyword: { type: 'string' },
          area: { type: 'string' },
          searchUrl: { type: 'string' },
          maxRent: { type: 'number' },
          minArea: { type: 'number' },
          maxWalkMin: { type: 'number' },
          layouts: { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
          maxResults: { type: 'number' },
          maxPages: { type: 'number' }
        },
        additionalProperties: false
      }
    },
    {
      name: 'rent_job_status',
      description: '検索ジョブの状態・進捗・結果を取得します。',
      inputSchema: {
        type: 'object',
        properties: { jobId: { type: 'string' } },
        required: ['jobId'],
        additionalProperties: false
      }
    },
    {
      name: 'rent_retry_job',
      description: 'needs_user/failed になった検索ジョブを同じ条件で再実行します。CAPTCHA/ログインを人間が完了した後に使います。',
      inputSchema: {
        type: 'object',
        properties: { jobId: { type: 'string' } },
        required: ['jobId'],
        additionalProperties: false
      }
    },
    {
      name: 'rent_rest_request',
      description: 'このサーバー自身の /api/ または /health への loopback REST 呼び出しを行います。',
      inputSchema: {
        type: 'object',
        properties: {
          method: { type: 'string', enum: ['GET', 'POST'] },
          path: { type: 'string' },
          body: { type: 'object' }
        },
        required: ['path'],
        additionalProperties: false
      }
    }
  ];
}

export function createRentServer(options = {}) {
  const port = Number(options.port ?? process.env.KASUGAI_RENT_PORT ?? DEFAULT_PORT);
  const agent = options.agent || new RentBrowserAgent(options.agentOptions || {});
  const jobs = options.jobs || new JobStore();

  async function runSearchJob(job, input) {
    jobs.update(job.id, { status: 'running', progress: 1 });
    try {
      const raw = await agent.search(input, async ({ progress, message }) => {
        jobs.update(job.id, { progress, message });
      });
      const ranked = scoreListings(raw.listings, input);
      jobs.update(job.id, {
        status: 'completed',
        progress: 100,
        message: '完了',
        result: {
          ...raw,
          listings: ranked,
          best: ranked.find((item) => !item.excluded) || null
        }
      });
    } catch (error) {
      jobs.update(job.id, {
        status: error.code === 'human_required' ? 'needs_user' : 'failed',
        message: error.message,
        error: {
          message: error.message,
          code: error.code || 'error',
          url: error.url || ''
        }
      });
    }
  }

  async function callTool(name, args = {}) {
    // ツール名は tools/list で `rent_<操作>` 規約として公開する。
    // 破壊的変更を避けるため、旧名（接頭辞なし）での呼び出しも受理する
    if (name.startsWith('rent_')) name = name.slice('rent_'.length);
    if (name === 'server_info') {
      return {
        name: 'kasugai_rent',
        version: VERSION,
        port,
        health: `http://127.0.0.1:${port}/health`,
        ui: `http://127.0.0.1:${port}/`,
        mcp: `http://127.0.0.1:${port}/mcp`,
        sites: ['homes']
      };
    }
    if (name === 'browser_status') return agent.status();
    if (name === 'start_browser') return agent.start(args);
    if (name === 'stop_browser') return agent.stop();
    if (name === 'open_url') return agent.openUrl(args.url);
    if (name === 'inspect_page') return agent.inspectPage();
    if (name === 'search_rentals') {
      const job = jobs.create('rent_search', args);
      setImmediate(() => runSearchJob(job, args));
      return { jobId: job.id, status: job.status, statusUrl: `/api/v1/jobs/${job.id}` };
    }
    if (name === 'job_status') {
      const job = jobs.get(args.jobId);
      if (!job) throw new Error(`job not found: ${args.jobId}`);
      return job;
    }
    if (name === 'retry_job') {
      const job = jobs.get(args.jobId);
      if (!job) throw new Error(`job not found: ${args.jobId}`);
      if (!['needs_user', 'failed', 'completed'].includes(job.status)) return job;
      jobs.update(job.id, { status: 'queued', progress: 0, message: '再実行待ち', error: null, result: null });
      setImmediate(() => runSearchJob(job, job.input || {}));
      return { jobId: job.id, status: 'queued', statusUrl: `/api/v1/jobs/${job.id}` };
    }
    if (name === 'rest_request') {
      const method = args.method || 'GET';
      const requestPath = args.path || '';
      if (!/^\/(api\/|health|openapi\.yaml)/.test(requestPath)) {
        throw new Error('path must start with /api/, /health, or /openapi.yaml');
      }
      const response = await fetch(`http://127.0.0.1:${port}${requestPath}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: method === 'POST' ? JSON.stringify(args.body || {}) : undefined
      });
      const text = await response.text();
      let json;
      try { json = JSON.parse(text); } catch { json = text; }
      return { status: response.status, body: json };
    }
    throw new Error(`unknown tool: ${name}`);
  }

  async function handleMcp(req, res) {
    let payload;
    try {
      payload = await readJson(req);
    } catch (error) {
      sendJson(res, 400, rpcError(null, -32700, error.message));
      return;
    }
    const { id = null, method, params = {} } = payload;
    try {
      if (method === 'initialize') {
        sendJson(res, 200, rpcResult(id, {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: 'kasugai_rent', version: VERSION }
        }));
      } else if (method === 'ping') {
        sendJson(res, 200, rpcResult(id, {}));
      } else if (method === 'tools/list') {
        sendJson(res, 200, rpcResult(id, { tools: toolsDefinition() }));
      } else if (method === 'tools/call') {
        try {
          const value = await callTool(params.name, params.arguments || {});
          sendJson(res, 200, toolText(id, value, false));
        } catch (error) {
          sendJson(res, 200, toolText(id, `Error: ${error.message}`, true));
        }
      } else if (method === 'notifications/initialized') {
        sendJson(res, 202, { ok: true });
      } else {
        sendJson(res, 200, rpcError(id, -32601, `method not found: ${method}`));
      }
    } catch (error) {
      sendJson(res, 200, rpcError(id, -32603, error.message));
    }
  }

  async function handleApi(req, res, pathname) {
    if (req.method === 'GET' && pathname === '/health') {
      sendJson(res, 200, { status: 'ok', name: 'kasugai_rent', version: VERSION, port });
      return;
    }
    if (req.method === 'GET' && pathname === '/api/v1/config') {
      sendJson(res, 200, {
        name: 'kasugai_rent',
        version: VERSION,
        port,
        sites: [{ id: 'homes', name: "LIFULL HOME'S", enabled: true }],
        browser: agent.status()
      });
      return;
    }
    if (req.method === 'GET' && pathname === '/api/v1/sites') {
      sendJson(res, 200, { sites: [{ id: 'homes', name: "LIFULL HOME'S", enabled: true, note: 'searchUrl 指定が最も安定。CAPTCHA/ログインはユーザー操作へ返す。' }] });
      return;
    }
    if (req.method === 'GET' && pathname === '/api/v1/browser/status') {
      sendJson(res, 200, agent.status());
      return;
    }
    if (req.method === 'POST' && pathname === '/api/v1/browser/start') {
      const body = await readJson(req);
      sendJson(res, 200, await agent.start(body));
      return;
    }
    if (req.method === 'POST' && pathname === '/api/v1/browser/stop') {
      sendJson(res, 200, await agent.stop());
      return;
    }
    if (req.method === 'POST' && pathname === '/api/v1/browser/open') {
      const body = await readJson(req);
      sendJson(res, 200, await agent.openUrl(body.url));
      return;
    }
    if (req.method === 'GET' && pathname === '/api/v1/browser/inspect') {
      sendJson(res, 200, await agent.inspectPage());
      return;
    }
    if (req.method === 'POST' && pathname === '/api/v1/search/run') {
      const body = await readJson(req);
      if (!body.searchUrl && !body.keyword && !body.area) {
        sendError(res, 400, 'searchUrl, keyword, or area is required');
        return;
      }
      const job = jobs.create('rent_search', body);
      setImmediate(() => runSearchJob(job, body));
      sendJson(res, 202, { jobId: job.id, status: job.status, statusUrl: `/api/v1/jobs/${job.id}` });
      return;
    }
    if (req.method === 'GET' && pathname === '/api/v1/jobs') {
      sendJson(res, 200, { jobs: jobs.list() });
      return;
    }
    const jobMatch = pathname.match(/^\/api\/v1\/jobs\/([0-9a-fA-F-]+)$/);
    if (req.method === 'GET' && jobMatch) {
      const job = jobs.get(jobMatch[1]);
      if (!job) {
        sendError(res, 404, 'job not found');
        return;
      }
      sendJson(res, 200, job);
      return;
    }
    const retryMatch = pathname.match(/^\/api\/v1\/jobs\/([0-9a-fA-F-]+)\/retry$/);
    if (req.method === 'POST' && retryMatch) {
      const job = jobs.get(retryMatch[1]);
      if (!job) {
        sendError(res, 404, 'job not found');
        return;
      }
      if (!['needs_user', 'failed', 'completed'].includes(job.status)) {
        sendJson(res, 200, { jobId: job.id, status: job.status });
        return;
      }
      jobs.update(job.id, { status: 'queued', progress: 0, message: '再実行待ち', error: null, result: null });
      setImmediate(() => runSearchJob(job, job.input || {}));
      sendJson(res, 202, { jobId: job.id, status: 'queued', statusUrl: `/api/v1/jobs/${job.id}` });
      return;
    }
    sendError(res, 404, 'not found', pathname);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
      const pathname = decodeURIComponent(url.pathname);
      if (req.method === 'POST' && pathname === '/mcp') {
        await handleMcp(req, res);
        return;
      }
      if (pathname === '/openapi.yaml') {
        if (!serveFile(res, path.join(packageRoot, 'openapi.yaml'))) sendError(res, 404, 'openapi.yaml not found');
        return;
      }
      if (pathname === '/health' || pathname.startsWith('/api/')) {
        await handleApi(req, res, pathname);
        return;
      }
      const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const filePath = path.resolve(webRoot, rel);
      if (!filePath.startsWith(webRoot)) {
        sendError(res, 403, 'forbidden');
        return;
      }
      if (!serveFile(res, filePath)) sendError(res, 404, 'not found', pathname);
    } catch (error) {
      sendError(res, 500, 'internal error', error.message);
    }
  });

  server.kasugaiRent = { agent, jobs, port, version: VERSION };
  return server;
}

export function startServer(options = {}) {
  const server = createRentServer(options);
  const port = server.kasugaiRent.port;
  server.listen(port, '127.0.0.1', () => {
    console.log(`kasugai_rent listening: http://127.0.0.1:${port}/`);
  });
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startServer();
}
