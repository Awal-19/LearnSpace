import { createHash, createPrivateKey, createPublicKey, type JsonWebKey } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { AppError } from './errors';

interface AppleJwk extends JsonWebKey {
  kid: string;
  alg?: string;
  use?: string;
}

interface AppleJwksCache {
  keys: AppleJwk[];
  fetchedAt: number;
}

const APPLE_ISSUER = 'https://appleid.apple.com';
const APPLE_JWKS_URL = 'https://appleid.apple.com/auth/keys';
const JWKS_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

let jwksCache: AppleJwksCache | null = null;

async function fetchAppleJwks(forceRefresh = false): Promise<AppleJwk[]> {
  if (!forceRefresh && jwksCache && Date.now() - jwksCache.fetchedAt < JWKS_TTL_MS) {
    return jwksCache.keys;
  }
  const res = await fetch(APPLE_JWKS_URL, { signal: AbortSignal.timeout(6_000) });
  if (!res.ok) {
    throw new AppError('UNAUTHENTICATED', 'Could not verify Apple authentication keys');
  }
  const data = (await res.json()) as { keys?: AppleJwk[] };
  if (!Array.isArray(data.keys) || data.keys.length === 0) {
    throw new AppError('UNAUTHENTICATED', 'Invalid Apple authentication keys');
  }
  jwksCache = { keys: data.keys, fetchedAt: Date.now() };
  return data.keys;
}

/** Creates an ES256 client_secret JWT for Apple's /auth/token endpoint. */
export function buildAppleClientSecret(params: {
  clientId: string;
  teamId: string;
  keyId: string;
  privateKeyPem: string;
}): string {
  const normalizedPem = params.privateKeyPem.replace(/\\n/g, '\n');
  const privateKey = createPrivateKey(normalizedPem);
  return jwt.sign({}, privateKey, {
    algorithm: 'ES256',
    expiresIn: '5m',
    audience: APPLE_ISSUER,
    issuer: params.teamId,
    subject: params.clientId,
    keyid: params.keyId,
  });
}

export interface VerifiedAppleClaims {
  sub: string;
  email: string;
  emailVerified: boolean;
}

/**
 * Cryptographically verifies an Apple OIDC ID token against Apple's JWKS,
 * checking signature, issuer, audience, expiry, and SHA-256 nonce.
 */
export async function verifyAppleIdToken(params: {
  idToken: string;
  clientId: string;
  expectedRawNonce?: string;
}): Promise<VerifiedAppleClaims> {
  const decodedHeader = jwt.decode(params.idToken, { complete: true });
  if (!decodedHeader || typeof decodedHeader === 'string' || !decodedHeader.header.kid) {
    throw new AppError('UNAUTHENTICATED', 'Invalid Apple ID token');
  }

  const kid = decodedHeader.header.kid;
  let keys = await fetchAppleJwks(false);
  let jwk = keys.find((k) => k.kid === kid);
  if (!jwk) {
    keys = await fetchAppleJwks(true);
    jwk = keys.find((k) => k.kid === kid);
  }
  if (!jwk) {
    throw new AppError('UNAUTHENTICATED', 'Apple signing key not recognized');
  }

  let claims: jwt.JwtPayload;
  try {
    const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
    const verified = jwt.verify(params.idToken, publicKey, {
      algorithms: ['RS256'],
      issuer: APPLE_ISSUER,
      audience: params.clientId,
    });
    if (typeof verified === 'string') {
      throw new Error('Unexpected string payload');
    }
    claims = verified;
  } catch {
    throw new AppError('UNAUTHENTICATED', 'Apple ID token verification failed');
  }

  if (params.expectedRawNonce) {
    const expectedHash = createHash('sha256').update(params.expectedRawNonce).digest('hex');
    if (claims.nonce !== expectedHash && claims.nonce !== params.expectedRawNonce) {
      throw new AppError('UNAUTHENTICATED', 'Apple authentication nonce mismatch');
    }
  }

  const sub = typeof claims.sub === 'string' ? claims.sub : '';
  const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
  const emailVerified = claims.email_verified === true || claims.email_verified === 'true';

  if (!sub || !email) {
    throw new AppError('UNAUTHENTICATED', 'Apple account email is required');
  }

  return { sub, email, emailVerified };
}
