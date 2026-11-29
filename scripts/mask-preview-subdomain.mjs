const account = (process.env.CLOUDFLARE_ACCOUNT_ID ?? '').replace(/\s/g, '');
const token = (process.env.CLOUDFLARE_API_TOKEN ?? '').replace(/\s/g, '');
if (!/^[a-f0-9]{32}$/i.test(account) || !token) {
  throw Error('Cloudflare deployment credentials are missing or invalid.');
}

const url = `https://api.cloudflare.com/client/v4/accounts/${account}/workers/subdomain`;
async function request(method, body) {
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  });
  const data = await response.json();
  return { ...data, status: response.status };
}

const current = await request('GET');
if (current.success && current.result?.subdomain) {
  console.log(`Reusing ${current.result.subdomain}.workers.dev for the Mask preview.`);
} else {
  // Cloudflare uses 10007 for an account with no workers.dev subdomain.
  if (!current.errors?.some(error => error.code === 10007)) {
    throw Error(`Cannot read the workers.dev subdomain (HTTP ${current.status}).`);
  }
  let created;
  for (const name of ['tazeliyawiki', 'tazeliya-wiki']) {
    created = await request('PUT', { subdomain: name });
    if (created.success) break;
    if (!created.errors?.some(error => error.code === 10031)) break;
  }
  if (!created?.success || !created.result?.subdomain) {
    throw Error(`Cannot register the workers.dev subdomain (HTTP ${created?.status}).`);
  }
  console.log(`Registered ${created.result.subdomain}.workers.dev for the Mask preview.`);
}
