import crypto from 'crypto';

const JWT_SECRET = process.env.JWT_SECRET || 'medishop-connect-rbac-postgis-dev-secret-2026';
const TOKEN_TTL_SECONDS = 60 * 60 * 24; // 24 hours

function base64UrlEncode(objOrBuf) {
  const buf = Buffer.isBuffer(objOrBuf)
    ? objOrBuf
    : Buffer.from(JSON.stringify(objOrBuf), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function getDefaultRedirectForRole(role) {
  switch (role) {
    case 'customer':
      return '/search';
    case 'shop_owner':
      return '/partner/dashboard';
    case 'admin':
      return '/admin/compliance';
    default:
      return '/login';
  }
}

export function signJwt(payload) {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const body = {
    ...payload,
    iat: nowSec,
    exp: nowSec + TOKEN_TTL_SECONDS
  };

  const encodedHeader = base64UrlEncode(header);
  const encodedBody = base64UrlEncode(body);
  const signingInput = `${encodedHeader}.${encodedBody}`;
  const signature = base64UrlEncode(
    crypto.createHmac('sha256', JWT_SECRET).update(signingInput).digest()
  );

  return `${signingInput}.${signature}`;
}

export function verifyJwt(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedBody, providedSig] = parts;
  const signingInput = `${encodedHeader}.${encodedBody}`;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', JWT_SECRET).update(signingInput).digest()
  );

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const claims = JSON.parse(base64UrlDecode(encodedBody));
    if (claims.exp && claims.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}

export function extractTokenFromRequest(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.headers['x-access-token']) {
    return req.headers['x-access-token'];
  }
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.match(/(?:^|;\s*)medishop_token=([^;]+)/);
  if (match && match[1]) {
    return decodeURIComponent(match[1]);
  }
  return null;
}

export function authenticateJwt(req, res, next) {
  const token = extractTokenFromRequest(req);
  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required. Please sign in.',
      redirectTo: '/login'
    });
  }

  const claims = verifyJwt(token);
  if (!claims) {
    return res.status(401).json({
      success: false,
      error: 'Invalid or expired session token. Please sign in again.',
      redirectTo: '/login'
    });
  }

  req.user = claims;
  next();
}

export function optionalJwt(req, res, next) {
  const token = extractTokenFromRequest(req);
  if (token) {
    const claims = verifyJwt(token);
    if (claims) {
      req.user = claims;
    }
  }
  next();
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required.',
        redirectTo: '/login'
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      const redirectTo = getDefaultRedirectForRole(req.user.role);
      return res.status(403).json({
        success: false,
        error: `Access forbidden for role '${req.user.role}'. Required role: ${allowedRoles.join(' or ')}.`,
        role: req.user.role,
        redirectTo
      });
    }

    next();
  };
}
