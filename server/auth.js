import crypto from 'node:crypto';

function secret() {
  const s = process.env.AUTH_SECRET;
  if (s && s.length >= 16) return s;
  // Sans AUTH_SECRET : clé dérivée de l'adresse (secrète) de la base de données
  const db = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!db) throw new Error('AUTH_SECRET ou DATABASE_URL manquant');
  return crypto.createHash('sha256').update('vsav082-auth:' + db).digest('hex');
}

const b64u = (buf) => Buffer.from(buf).toString('base64url');

export function signToken(payload, days = 60) {
  const body = { ...payload, exp: Date.now() + days * 86400000 };
  const data = b64u(JSON.stringify(body));
  const sig = crypto.createHmac('sha256', secret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const expected = crypto.createHmac('sha256', secret()).update(data).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const body = JSON.parse(Buffer.from(data, 'base64url').toString());
    if (!body.exp || body.exp < Date.now()) return null;
    return body;
  } catch {
    return null;
  }
}

export function hashCode(code) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(code), salt, 32);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export function checkCode(code, stored) {
  if (!stored) return false;
  const [saltHex, hashHex] = stored.split(':');
  const hash = crypto.scryptSync(String(code), Buffer.from(saltHex, 'hex'), 32);
  const ref = Buffer.from(hashHex, 'hex');
  return ref.length === hash.length && crypto.timingSafeEqual(ref, hash);
}

export function safeEqual(a, b) {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
