#!/usr/bin/env bash
set -euo pipefail

account_id=${CLOUDFLARE_ACCOUNT_ID:-}
api_token=${CLOUDFLARE_API_TOKEN:-}
export CLOUDFLARE_ACCOUNT_ID=${account_id//[[:space:]]/}
export CLOUDFLARE_API_TOKEN=${api_token//[[:space:]]/}

if [[ ! "$CLOUDFLARE_ACCOUNT_ID" =~ ^[[:xdigit:]]{32}$ ]]; then
  echo 'CLOUDFLARE_ACCOUNT_ID must contain the 32-character Cloudflare account ID.' >&2
  exit 1
fi
if [[ -z "$CLOUDFLARE_API_TOKEN" ]]; then
  echo 'Add CLOUDFLARE_API_TOKEN as a repository secret.' >&2
  exit 1
fi

exec pnpm exec wrangler "$@"
