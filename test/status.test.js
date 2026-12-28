import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';

async function listener() {
  const server = net.createServer(socket => socket.end()).listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server;
}
const close = server => new Promise(resolve => server.close(resolve));

test('TCP availability, failure recovery and observed uptime use local checks', { timeout: 5000 }, async () => {
  const online = await listener();
  const temporary = await listener();
  const unused = temporary.address().port;
  await close(temporary);
  process.env.NODE_ENV = 'test';
  process.env.SURVIVAL_HOST = process.env.PROXY_HOST = '127.0.0.1';
  process.env.SURVIVAL_PORT = String(online.address().port);
  process.env.PROXY_PORT = String(unused);
  const { runChecks, snapshot } = await import('../src/server.js');
  try {
    await runChecks();
    const [up, down] = snapshot();
    assert.equal(up.online, true);
    assert.ok(up.latencyMs >= 1);
    assert.equal(up.uptimePercent, 100);
    assert.equal(down.online, false);
    assert.equal(down.latencyMs, null);
    assert.equal(down.uptimePercent, 0);
  } finally {
    await close(online);
  }
  await runChecks();
  const [nowDown] = snapshot();
  assert.equal(nowDown.online, false);
  assert.equal(nowDown.checks, 2);
  assert.equal(nowDown.uptimePercent, 50);
  assert.deepEqual(nowDown.history.map(check => check.online), [true, false]);
});
