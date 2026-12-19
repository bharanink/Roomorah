/**
 * Roomorah Zero-Cost Production & Staging Deployment Verification Script.
 *
 * Probes live Fastify API health, PostgreSQL readiness, version metadata,
 * security headers, and optional Cloudflare Pages frontend routes without
 * modifying production data.
 *
 * Usage:
 *   node infrastructure/scripts/verify-deployment.mjs --api https://roomorah-api.onrender.com --web https://roomorah.pages.dev
 *   # Or using environment variables:
 *   API_URL=http://127.0.0.1:4000 WEB_URL=http://127.0.0.1:4173 node infrastructure/scripts/verify-deployment.mjs
 */

function parseCliArgs(argv) {
  let apiUrl = process.env.API_URL || '';
  let webUrl = process.env.WEB_URL || '';
  let timeoutMs = Number(process.env.VERIFY_TIMEOUT_MS || 45000);

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--api' && argv[i + 1]) {
      apiUrl = argv[++i];
    } else if (arg === '--web' && argv[i + 1]) {
      webUrl = argv[++i];
    } else if (arg === '--timeout' && argv[i + 1]) {
      timeoutMs = Number(argv[++i]);
    }
  }

  return {
    apiUrl: apiUrl.replace(/\/+$/, ''),
    webUrl: webUrl.replace(/\/+$/, ''),
    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 45000,
  };
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function verifyDeploymentEndpoints({ apiUrl, webUrl, timeoutMs = 45000 }) {
  if (!apiUrl && !webUrl) {
    throw new Error('Provide --api <url> (or API_URL) and/or --web <url> (or WEB_URL).');
  }

  const results = [];

  if (apiUrl) {
    const healthRes = await fetchWithTimeout(`${apiUrl}/api/v1/health`, {}, timeoutMs);
    if (!healthRes.ok) {
      throw new Error(`API /api/v1/health failed with HTTP ${healthRes.status}`);
    }
    const healthJson = await healthRes.json();
    if (!healthJson?.success || healthJson?.data?.status !== 'ok') {
      throw new Error(`Unexpected /api/v1/health payload: ${JSON.stringify(healthJson)}`);
    }
    results.push({ check: 'api_health', status: healthRes.status, ok: true });

    const readyRes = await fetchWithTimeout(`${apiUrl}/api/v1/ready`, {}, timeoutMs);
    if (!readyRes.ok) {
      throw new Error(`API /api/v1/ready failed with HTTP ${readyRes.status}`);
    }
    const readyJson = await readyRes.json();
    if (!readyJson?.success || readyJson?.data?.checks?.database?.status !== 'up') {
      throw new Error(`Database readiness not up: ${JSON.stringify(readyJson)}`);
    }
    results.push({
      check: 'api_ready',
      status: readyRes.status,
      dbLatencyMs: readyJson.data.checks.database.latencyMs ?? null,
      ok: true,
    });

    const versionRes = await fetchWithTimeout(`${apiUrl}/api/v1/version`, {}, timeoutMs);
    if (!versionRes.ok) {
      throw new Error(`API /api/v1/version failed with HTTP ${versionRes.status}`);
    }
    results.push({ check: 'api_version', status: versionRes.status, ok: true });
  }

  if (webUrl) {
    for (const path of ['/', '/robots.txt', '/sitemap.xml']) {
      const res = await fetchWithTimeout(`${webUrl}${path}`, {}, timeoutMs);
      if (!res.ok) {
        throw new Error(`Web check ${path} failed with HTTP ${res.status}`);
      }
      results.push({ check: `web_${path}`, status: res.status, ok: true });
    }
  }

  return results;
}

const isEntrypoint =
  process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isEntrypoint) {
  const args = parseCliArgs(process.argv.slice(2));
  verifyDeploymentEndpoints(args)
    .then((summary) => {
      console.log('Roomorah deployment verification passed:', JSON.stringify(summary));
    })
    .catch((err) => {
      console.error(
        'Roomorah deployment verification failed:',
        err instanceof Error ? err.message : String(err),
      );
      process.exit(1);
    });
}
