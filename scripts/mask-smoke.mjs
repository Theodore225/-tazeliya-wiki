import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

const host = process.env.MASK_SMOKE_HOST ?? '';
if (!/^(?:mask\.tazeliyawiki\.com|tazeliya-mask\.[a-z0-9-]+\.workers\.dev)$/.test(host)) {
  throw Error('Unexpected Mask verification hostname.');
}
const origin = `https://${host}`;

async function request(path, options, expected = 200) {
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      const response = await fetch(origin + path, {
        ...options, redirect: 'error', signal: AbortSignal.timeout(8_000),
      });
      if (response.status === expected) return response;
      await response.body?.cancel();
      if (![404, 502, 503, 504, 525, 526].includes(response.status) || attempt === 7) {
        throw Error(`${path} returned HTTP ${response.status}; expected ${expected}.`);
      }
    } catch (error) {
      if (attempt === 7 || (error.name !== 'TimeoutError' && error.message !== 'fetch failed')) throw error;
    }
    await delay(7_000);
  }
  throw Error(`${path} never became ready.`);
}

const page = await request('/mask');
assert.match(await page.text(), /THE MASQUERADE/);
const self = await request('/api/mask/self');
assert.equal((await self.json()).admin, false);
await (await request('/api/mask/admin/members', {}, 403)).body?.cancel();
console.log('The Mask page and public API responded. Anonymous visitors cannot access administrator records.');

const password = process.env.MASK_ADMIN_PASSWORD;
if (password) {
  const login = await request('/api/mask/auth/login', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  if (!cookie?.startsWith('mask_admin_session=')) throw Error('The app did not issue an administrator session.');
  await login.body?.cancel();
  const response = await request('/api/mask/admin/rooms', { headers: { Cookie: cookie } });
  const { rooms } = await response.json();
  assert.ok(Array.isArray(rooms));
  console.log(`Administrator sign-in and room reads succeeded (${rooms.length} rooms).`);
}
