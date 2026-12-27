import test from 'node:test';
import assert from 'node:assert/strict';
import { createRentServer } from '../src/server.js';

async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server.address().port;
}

async function close(server) {
  await new Promise((resolve) => server.close(resolve));
}

test('health endpoint returns sidecar identity', async () => {
  const server = createRentServer({ port: 0 });
  const port = await listen(server);
  const response = await fetch(`http://127.0.0.1:${port}/health`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.name, 'kasugai_rent');
  assert.equal(body.status, 'ok');
  await close(server);
});

test('mcp initialize and tools/list work', async () => {
  const server = createRentServer({ port: 0 });
  const port = await listen(server);
  const init = await fetch(`http://127.0.0.1:${port}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })
  });
  assert.equal(init.status, 200);
  const initBody = await init.json();
  assert.equal(initBody.result.serverInfo.name, 'kasugai_rent');

  const list = await fetch(`http://127.0.0.1:${port}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })
  });
  const listBody = await list.json();
  const names = listBody.result.tools.map((tool) => tool.name);
  assert.ok(names.includes('rent_search_rentals'));
  assert.ok(names.includes('rent_rest_request'));
  // 公開名は全て rent_<操作> 規約
  assert.ok(names.every((name) => name.startsWith('rent_')));
  await close(server);
});

test('search validation rejects empty criteria', async () => {
  const server = createRentServer({ port: 0 });
  const port = await listen(server);
  const response = await fetch(`http://127.0.0.1:${port}/api/v1/search/run`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}'
  });
  assert.equal(response.status, 400);
  await close(server);
});
