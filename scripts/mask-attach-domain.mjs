import assert from 'node:assert/strict';

const zoneName = 'tazeliyawiki.com';
const hostname = `mask.${zoneName}`;
const worker = 'tazeliya-mask';
const legacyTarget = 'custom-domains.chatgpt.site';
const account = (process.env.CLOUDFLARE_ACCOUNT_ID ?? '').replace(/\s/g, '');
const token = (process.env.CLOUDFLARE_API_TOKEN ?? '').replace(/\s/g, '');
assert.match(account, /^[a-f0-9]{32}$/i, 'Missing Cloudflare account ID.');
assert.ok(token, 'Missing Cloudflare API token.');

async function cloudflare(path, method = 'GET', body) {
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    const codes = (data.errors ?? []).map(error => Number(error.code)).filter(Number.isFinite);
    throw Error(`Cloudflare ${method} failed (HTTP ${response.status}, API codes: ${codes.join(', ') || 'none'}).`);
  }
  return data.result;
}

const params = new URLSearchParams({ name: zoneName, 'account.id': account, status: 'active' });
const zones = await cloudflare(`/zones?${params}`);
const zone = zones.find(entry => entry.name === zoneName && entry.account?.id === account);
if (!/^[a-f0-9]{32}$/i.test(zone?.id ?? '')) {
  throw Error('The active tazeliyawiki.com zone is unavailable. Check Zone Read on the deployment token.');
}

const domainsPath = `/accounts/${account}/workers/domains`;
const dnsPath = `/zones/${zone.id}/dns_records`;
const findDomain = async () => (await cloudflare(`${domainsPath}?hostname=${hostname}&zone_id=${zone.id}`))
  .find(entry => entry.hostname === hostname);
const getAddressRecords = async () => (await cloudflare(`${dnsPath}?name.exact=${hostname}`))
  .filter(record => record.name === hostname && ['A', 'AAAA', 'CNAME'].includes(record.type));
const isMaskDomain = domain => domain?.service === worker && domain.zone_id === zone.id;

const domain = await findDomain();
if (isMaskDomain(domain)) {
  console.log(`${hostname} is already bound to ${worker}.`);
} else {
  if (domain) throw Error('The Mask hostname is already assigned to another Worker.');
  const records = await getAddressRecords();
  const oldRecord = records[0];
  if (records.length > 1 || (oldRecord && (
    oldRecord.type !== 'CNAME' || oldRecord.content.replace(/\.$/, '').toLowerCase() !== legacyTarget ||
    !/^[a-f0-9]{32}$/i.test(oldRecord.id)
  ))) {
    throw Error('The Mask hostname has an unexpected address record. No DNS records were changed.');
  }

  const binding = { hostname, service: worker, zone_id: zone.id, enabled: true };
  try {
    if (oldRecord) await cloudflare(`${dnsPath}/${oldRecord.id}`, 'DELETE');
    const attached = await cloudflare(domainsPath, 'PUT', binding);
    if (!isMaskDomain(attached)) throw Error('Cloudflare did not confirm the Mask binding.');
    console.log(`Attached ${hostname} to ${worker}.`);
  } catch (error) {
    // The API may complete a write even if the response is interrupted.
    const after = await findDomain();
    if (isMaskDomain(after)) {
      console.log(`Confirmed ${hostname} is bound to ${worker} after an interrupted response.`);
    } else {
      if (oldRecord && !after) {
        const remaining = await getAddressRecords();
        if (!remaining.length) {
          const { name, type, content, ttl, proxied, comment, tags, settings } = oldRecord;
          await cloudflare(dnsPath, 'POST', { name, type, content, ttl, proxied, comment, tags, settings });
          console.error(`Restored the previous CNAME for ${hostname}.`);
        }
      }
      throw error;
    }
  }
}
