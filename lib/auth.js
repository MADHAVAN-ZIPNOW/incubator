// Microsoft sign-in (authorization code + PKCE). Only the e-mails in ALLOWED_USERS get in.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const DAY = 86400;
const b64 = v => Buffer.from(v).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);

export function authConfig(env = process.env) {
  return {
    tenant: env.AZURE_TENANT_ID || '', clientId: env.AZURE_CLIENT_ID || '', clientSecret: env.AZURE_CLIENT_SECRET || '',
    secret: env.SESSION_SECRET || '', base: env.BASE_URL || env.RENDER_EXTERNAL_URL || `http://localhost:${env.PORT || 3000}`,
    allowed: (env.ALLOWED_USERS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  };
}
export const ready = c => !!(c.tenant && c.clientId && c.clientSecret && c.secret && c.allowed.length);

// Signed, expiring cookie values. The purpose is signed too, so one kind of cookie cannot pose as another.
const mac = (secret, text) => createHmac('sha256', secret).update(text).digest('base64url');
export function seal(secret, purpose, data, seconds) {
  const body = b64(JSON.stringify({ ...data, purpose, exp: now() + seconds }));
  return `${body}.${mac(secret, body)}`;
}
export function unseal(secret, purpose, value = '') {
  const [body, sig = ''] = value.split('.');
  const good = mac(secret, body);
  if (sig.length !== good.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  const data = JSON.parse(Buffer.from(body, 'base64url'));
  return data.purpose === purpose && data.exp > now() ? data : null;
}

const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(p => p.trim().split('=')));
const cookie = (c, name, value, seconds) =>
  `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${c.base.startsWith('https:') ? '; Secure' : ''}`;

// "first.last@company.com" -> "First Last", for a sign-in without a display name.
const fromEmail = email => email.split('@')[0].split(/[._]+/).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');

/** The display name of the signed-in person, or ''. */
export function nameOf(c, req) {
  const email = userOf(c, req);
  return email ? unseal(c.secret, 'session', cookies(req).session).name || fromEmail(email) : '';
}

/** The signed-in e-mail, or null. Removing someone from ALLOWED_USERS takes effect at once. */
export function userOf(c, req) {
  const s = unseal(c.secret, 'session', cookies(req).session);
  return s && c.allowed.includes(s.email) ? s.email : null;
}

function go(res, location, set = []) {
  res.writeHead(302, { Location: location, 'Set-Cookie': set, 'Cache-Control': 'no-store' });
  res.end();
}

export async function handleAuth(c, req, res, url, fetcher = fetch) {
  const authority = `https://login.microsoftonline.com/${c.tenant}/oauth2/v2.0`;
  const redirect_uri = `${c.base}/auth/callback`;
  if (url.pathname === '/auth/logout') return go(res, '/', [cookie(c, 'session', '', 0)]);
  if (!ready(c)) return go(res, '/?error=setup');
  if (url.pathname === '/auth/login') {
    const flow = { state: randomBytes(16).toString('hex'), nonce: randomBytes(16).toString('hex'), verifier: randomBytes(32).toString('base64url') };
    const query = new URLSearchParams({
      client_id: c.clientId, response_type: 'code', redirect_uri, scope: 'openid profile', state: flow.state, nonce: flow.nonce,
      code_challenge: createHash('sha256').update(flow.verifier).digest('base64url'), code_challenge_method: 'S256', prompt: 'select_account',
    });
    return go(res, `${authority}/authorize?${query}`, [cookie(c, 'flow', seal(c.secret, 'flow', flow, 600), 600)]);
  }
  const flow = unseal(c.secret, 'flow', cookies(req).flow);
  const code = url.searchParams.get('code');
  if (!flow || !code || url.searchParams.get('state') !== flow.state) return go(res, '/?error=failed');
  const reply = await fetcher(`${authority}/token`, {
    method: 'POST',
    body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, grant_type: 'authorization_code', code, redirect_uri, code_verifier: flow.verifier }),
  });
  const { id_token: token } = await reply.json();
  if (!reply.ok || !token) return go(res, '/?error=failed');
  // The token comes straight from Microsoft over TLS, so its claims are checked without verifying the signature again.
  const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));
  if (claims.aud !== c.clientId || claims.tid !== c.tenant || claims.nonce !== flow.nonce || claims.exp <= now()) return go(res, '/?error=failed');
  const email = String(claims.preferred_username || '').toLowerCase();
  if (!c.allowed.includes(email)) return go(res, '/?error=denied');
  go(res, '/', [cookie(c, 'session', seal(c.secret, 'session', { email, name: String(claims.name || '').slice(0, 60) }, 30 * DAY), 30 * DAY), cookie(c, 'flow', '', 0)]);
}
