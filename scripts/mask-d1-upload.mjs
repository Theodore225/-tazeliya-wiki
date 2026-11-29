import { createDecipheriv, createHash, privateDecrypt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { text } from 'node:stream/consumers';

async function run() {
  const [privateKeyPath, sqlPath] = process.argv.slice(2);
  if (!privateKeyPath || !sqlPath) throw Error('Provide the private key file and SQL file, with the encrypted ticket on stdin.');

  const [privateKey, sql, encryptedTicket] = await Promise.all([
    readFile(privateKeyPath), readFile(sqlPath), text(process.stdin),
  ]);
  const envelope = JSON.parse(Buffer.from(encryptedTicket.trim(), 'base64').toString());
  const key = privateDecrypt({ key: privateKey, oaepHash: 'sha256' }, Buffer.from(envelope.key, 'base64'));
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
  const ticket = JSON.parse(Buffer.concat([
    decipher.update(Buffer.from(envelope.ticket, 'base64')), decipher.final(),
  ]).toString());

  const upload = new URL(ticket.url);
  if (upload.protocol !== 'https:' || !upload.hostname.endsWith('.r2.cloudflarestorage.com') ||
      upload.username || upload.password || upload.port) {
    throw Error('D1 returned an unexpected storage origin. The SQL file was not uploaded.');
  }
  const etag = createHash('md5').update(sql).digest('hex');
  if (etag !== ticket.etag) throw Error('The SQL file does not match the signed upload request.');

  const response = await fetch(upload, {
    method: 'PUT', body: sql, headers: { 'Content-Length': String(sql.byteLength) },
    redirect: 'error', signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok || response.headers.get('etag')?.replaceAll('"', '') !== etag) {
    throw Error(`Cloudflare storage did not confirm the upload (HTTP ${response.status}).`);
  }
  console.log(JSON.stringify({ filename: ticket.filename, etag }));
}

try {
  await run();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
