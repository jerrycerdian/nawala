const dns = require('dns');
const axios = require('axios');

const NAWALA_DNS = ['95.179.138.104'];
const GOOGLE_DNS = ['8.8.8.8', '8.8.4.4'];
const NAWALA_BLOCK_IP = ['95.179.138.104'];
const DNS_TIMEOUT_MS = 4000;
const HTTP_TIMEOUT_MS = 5000;

function extractHostname(input) {
  try {
    const value = String(input || '').trim();
    const withProtocol = value.startsWith('http://') || value.startsWith('https://') ? value : `https://${value}`;
    return new URL(withProtocol).hostname;
  } catch {
    return String(input || '').trim();
  }
}

function resolveWithServers(hostname, servers) {
  return new Promise((resolve) => {
    const resolver = new dns.Resolver();
    resolver.setServers(servers);
    let finished = false;
    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      resolve({ success: false, addresses: [], error: `DNS timeout after ${DNS_TIMEOUT_MS}ms` });
    }, DNS_TIMEOUT_MS);
    resolver.resolve4(hostname, (err, addresses) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (err) return resolve({ success: false, addresses: [], error: err.message });
      resolve({ success: true, addresses });
    });
  });
}

function resolveWithNawala(hostname) { return resolveWithServers(hostname, NAWALA_DNS); }
function resolveWithGoogle(hostname) { return resolveWithServers(hostname, GOOGLE_DNS); }

async function checkHTTPAccess(hostname) {
  try {
    const r = await axios.get(`https://${hostname}`, {
      timeout: HTTP_TIMEOUT_MS,
      validateStatus: () => true,
      maxRedirects: 2,
      headers: { 'User-Agent': 'Mozilla/5.0 NawalaChecker/1.0' }
    });
    return { accessible: true, protocol: 'https', statusCode: r.status };
  } catch (e1) {
    try {
      const r = await axios.get(`http://${hostname}`, {
        timeout: HTTP_TIMEOUT_MS,
        validateStatus: () => true,
        maxRedirects: 2,
        headers: { 'User-Agent': 'Mozilla/5.0 NawalaChecker/1.0' }
      });
      return { accessible: true, protocol: 'http', statusCode: r.status };
    } catch (e2) {
      return { accessible: false, error: e2.message || e1.message };
    }
  }
}

async function checkNawala(input) {
  const hostname = extractHostname(input);
  if (!hostname) throw new Error('Input domain/url tidak valid');

  const [nawalaResult, googleResult, httpResult] = await Promise.all([
    resolveWithNawala(hostname),
    resolveWithGoogle(hostname),
    checkHTTPAccess(hostname)
  ]);

  let isBlockedByNawala = false;
  if (nawalaResult.success) {
    isBlockedByNawala = nawalaResult.addresses.some((ip) => NAWALA_BLOCK_IP.includes(ip));
  }

  const domainNotFoundOnNawala = !nawalaResult.success && /ENOTFOUND|not found|queryA ENODATA/i.test(nawalaResult.error || '');
  const domainExistsOnGoogle = googleResult.success && googleResult.addresses.length > 0;

  let status = 'ACCESSIBLE';
  if (isBlockedByNawala) status = 'BLOCKED_NAWALA';
  else if (!nawalaResult.success && domainExistsOnGoogle) status = 'POSSIBLY_BLOCKED';
  else if (domainNotFoundOnNawala && !domainExistsOnGoogle) status = 'DOMAIN_NOT_FOUND';
  else if (!httpResult.accessible) status = 'HTTP_INACCESSIBLE';

  return { hostname, status, nawala: nawalaResult, google: googleResult, http: httpResult, isBlockedByNawala };
}

module.exports = { extractHostname, resolveWithNawala, resolveWithGoogle, checkHTTPAccess, checkNawala };
