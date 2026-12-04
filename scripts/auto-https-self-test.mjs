import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAcmeServer } from '../auto-https.mjs';

export async function checkAutoHttps() {
  const webroot = await mkdtemp(join(tmpdir(), 'echoly-acme-'));
  let ready = false;
  const server = createAcmeServer({ domain: 'study.example.com', webroot, ready: () => ready });
  try {
    const challenge = '/.well-known/acme-challenge/';
    const tokens = join(webroot, '.well-known', 'acme-challenge');
    await mkdir(tokens, { recursive: true });
    await writeFile(join(tokens, 'test_token'), 'challenge response');
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const request = (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      redirect: 'manual', ...options,
    });
    assert.equal(await (await request(challenge + 'test_token')).text(), 'challenge response');
    assert.equal((await request(challenge + 'missing_token')).status, 404);
    assert.equal((await request(challenge + '%2e%2e%2fsecret')).status, 404);
    assert.equal((await request('/teacher.html')).status, 503);
    ready = true;
    for (const path of ['/teacher.html', '/learn.html?class=ec_example%2B']) {
      const response = await request(path, { headers: { Host: 'other.example.com' } });
      assert.equal(response.status, 308);
      assert.equal(response.headers.get('location'), `https://study.example.com${path}`);
    }
    assert.equal((await request('/api/teacher/login', { method: 'POST' })).status, 405);
  } finally {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    await rm(webroot, { recursive: true, force: true });
  }
}
