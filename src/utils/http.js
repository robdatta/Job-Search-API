const axios = require('axios');

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36 Edg/128.0.0.0',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
];

function randomUA() {
  return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

const timeoutMs = parseInt(process.env.REQUEST_TIMEOUT_MS, 10) || 12000;
const proxyUrl = process.env.HTTP_PROXY || null;

const baseConfig = {
  timeout: timeoutMs,
  maxRedirects: 5,
  validateStatus: (s) => s >= 200 && s < 400,
};

if (proxyUrl) {
  try {
    const u = new URL(proxyUrl);
    baseConfig.proxy = {
      host: u.hostname,
      port: parseInt(u.port, 10) || 80,
      protocol: u.protocol.replace(':', ''),
      auth: u.username ? { username: decodeURIComponent(u.username), password: decodeURIComponent(u.password || '') } : undefined,
    };
  } catch (_) {}
}

const client = axios.create(baseConfig);

function defaultHeaders(extra = {}) {
  return {
    'User-Agent': randomUA(),
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7',
    'Accept-Language': 'en-US,en;q=0.9',
    'Accept-Encoding': 'gzip, deflate, br',
    'Cache-Control': 'no-cache',
    'Pragma': 'no-cache',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'none',
    'Upgrade-Insecure-Requests': '1',
    ...extra,
  };
}

async function get(url, opts = {}) {
  const headers = defaultHeaders(opts.headers || {});
  return client.get(url, { ...opts, headers });
}

async function getWithRetry(url, opts = {}, retries = 1) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await get(url, opts);
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 + Math.random() * 600));
      }
    }
  }
  throw lastErr;
}

module.exports = { get, getWithRetry, randomUA, defaultHeaders };
