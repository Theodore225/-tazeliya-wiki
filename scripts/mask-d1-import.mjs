import { createCipheriv, createPublicKey, publicEncrypt, randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

function encryptUploadTicket(ticket, recipient) {
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encryptedTicket = Buffer.concat([cipher.update(JSON.stringify(ticket)), cipher.final()]);
  return Buffer.from(JSON.stringify({
    key: publicEncrypt({ key: recipient, oaepHash: 'sha256' }, key).toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    ticket: encryptedTicket.toString('base64'),
  })).toString('base64');
}

async function run() {
  const account = (process.env.CLOUDFLARE_ACCOUNT_ID ?? '').replace(/\s/g, '');
  const token = (process.env.CLOUDFLARE_API_TOKEN ?? '').replace(/\s/g, '');
  const { MASK_IMPORT_OPERATION: operation, MASK_IMPORT_ETAG: etag } = process.env;
  if (!/^[a-f0-9]{32}$/i.test(account) || !token) throw Error('Cloudflare deployment credentials are missing or invalid.');
  if (!/^[a-f0-9]{32}$/.test(etag ?? '')) throw Error('Provide the 32-character MD5 of the SQL file.');

  const base = `https://api.cloudflare.com/client/v4/accounts/${account}/d1/database`;
  async function d1(path, body) {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(60_000),
    });
    const data = await response.json();
    if (!response.ok || !data.success) {
      const codes = (data.errors ?? []).map(error => Number(error.code)).filter(Number.isFinite);
      throw Error(`Cloudflare D1 API failed with HTTP ${response.status}${codes.length ? ` (code ${codes.join(', ')})` : ''}.`);
    }
    return data.result;
  }

  const databases = await d1('?name=tazeliya-mask');
  const database = databases.find(entry => entry.name === 'tazeliya-mask');
  if (!/^[a-f0-9-]{36}$/i.test(database?.uuid ?? '')) throw Error('Deploy the Mask Worker preview before importing data.');
  const path = `/${database.uuid}/import`;

  async function waitForImport(result) {
    for (let attempt = 0; attempt < 40; attempt++) {
      if (result.status === 'complete') return;
      if (!result.success || result.status === 'error' || !result.at_bookmark) break;
      await delay(2_000);
      result = await d1(path, { action: 'poll', current_bookmark: result.at_bookmark });
    }
    throw Error('D1 did not confirm a completed import.');
  }

  if (operation === 'prepare') {
    const recipient = createPublicKey(Buffer.from(process.env.MASK_IMPORT_RECIPIENT_KEY ?? '', 'base64'));
    if (recipient.asymmetricKeyType !== 'rsa' || recipient.asymmetricKeyDetails.modulusLength < 2048) {
      throw Error('Provide a public RSA key of at least 2048 bits.');
    }
    const result = await d1(path, { action: 'init', etag });
    if (result.upload_url && result.filename) {
      // The runner log is public. Emit only an encrypted, recipient-specific ticket.
      console.log(`MASK_D1_UPLOAD_TICKET=${encryptUploadTicket({ url: result.upload_url, filename: result.filename, etag }, recipient)}`);
      return;
    }
    await waitForImport(result);
  } else if (operation === 'apply') {
    const filename = process.env.MASK_IMPORT_FILENAME;
    if (!filename || !/^[a-zA-Z0-9/_.-]{1,512}$/.test(filename)) throw Error('Provide the filename returned by D1.');
    await waitForImport(await d1(path, { action: 'ingest', etag, filename }));
  } else {
    throw Error('Select prepare or apply.');
  }

  const [check] = await d1(`/${database.uuid}/query`, {
    sql: `SELECT (SELECT count(*) FROM mask_members) AS members,
      (SELECT count(*) FROM mask_rooms) AS rooms,
      (SELECT count(*) FROM mask_messages) AS messages,
      (SELECT count(*) FROM mask_room_identities) AS identities,
      (SELECT count(*) FROM mask_admins) AS admins,
      (SELECT count(*) FROM mask_audit) AS audit`,
  });
  if (!check?.success || !check.results?.[0]) throw Error('The import completed but the row count check failed.');
  console.log(`Imported Mask database. Table counts: ${JSON.stringify(check.results[0])}`);
}

try {
  await run();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
