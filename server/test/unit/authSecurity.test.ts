import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { buildAppleClientSecret, verifyAppleIdToken } from '../../src/lib/appleAuth';
import { verifyCaptchaToken } from '../../src/lib/captcha';
import type { EmailService } from '../../src/lib/email';
import { createLogger } from '../../src/lib/logger';
import { recordAnomalySignal } from '../../src/lib/securityMonitor';
import { createAuthService } from '../../src/modules/auth/auth.service';
import { testEnv } from '../helpers';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('bot protection (Cloudflare Turnstile / hCaptcha)', () => {
  it('rejects missing token when TURNSTILE_SECRET_KEY is configured outside test mode', async () => {
    await expect(
      verifyCaptchaToken(
        {
          NODE_ENV: 'production',
          TURNSTILE_SECRET_KEY: 'turnstile-secret-test',
          HCAPTCHA_SECRET_KEY: undefined,
        },
        undefined,
        '203.0.113.10',
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR', status: 400 });
  });

  it('rejects failed Turnstile verification response and accepts valid verification response', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const prodEnv = {
      NODE_ENV: 'production' as const,
      TURNSTILE_SECRET_KEY: 'turnstile-secret-test',
      HCAPTCHA_SECRET_KEY: undefined,
    };

    await expect(verifyCaptchaToken(prodEnv, 'bad-token', '203.0.113.10')).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      status: 400,
    });

    await expect(
      verifyCaptchaToken(prodEnv, 'good-token', '203.0.113.10'),
    ).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    );
  });

  it('exposes only public captcha siteKey and provider flags in /auth/providers (never secrets)', async () => {
    const env = {
      ...testEnv(),
      GOOGLE_CLIENT_ID: 'google-client-id',
      GOOGLE_CLIENT_SECRET: 'super-secret-google',
      GOOGLE_CALLBACK_URL: 'https://learnspace.app/api/v1/auth/google/callback',
      APPLE_CLIENT_ID: 'app.learnspace.web',
      APPLE_TEAM_ID: 'TEAM123456',
      APPLE_KEY_ID: 'KEY1234567',
      APPLE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\nSECRET\n-----END PRIVATE KEY-----',
      APPLE_CALLBACK_URL: 'https://learnspace.app/api/v1/auth/apple/callback',
      TURNSTILE_SITE_KEY: '0x4AAAAAA_public_site_key',
      TURNSTILE_SECRET_KEY: '0x4AAAAAA_private_secret_key',
    };
    const logger = createLogger(env);
    const noopEmail: EmailService = {
      sendVerificationEmail: async () => undefined,
      sendOtpEmail: async () => undefined,
      sendPasswordResetEmail: async () => undefined,
      sendTaskReminderEmail: async () => undefined,
      sendClassReminderEmail: async () => undefined,
      sendExamReminderEmail: async () => undefined,
    };
    const auth = createAuthService({
      prisma: {} as PrismaClient,
      env,
      email: noopEmail,
      logger,
    });
    const app = createApp(env, { checkDb: async () => undefined, auth }, logger);

    const res = await request(app).get('/api/v1/auth/providers');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      google: true,
      apple: true,
      captcha: {
        provider: 'turnstile',
        siteKey: '0x4AAAAAA_public_site_key',
      },
    });
    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain('super-secret-google');
    expect(raw).not.toContain('0x4AAAAAA_private_secret_key');
    expect(raw).not.toContain('BEGIN PRIVATE KEY');
  });
});

describe('Sign in with Apple cryptographic verification & OAuth linking', () => {
  it('builds ES256 client_secret JWT and verifies Apple RS256 ID tokens against JWKS + nonce', async () => {
    const ec = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const ecPem = ec.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const clientSecret = buildAppleClientSecret({
      clientId: 'app.learnspace.web',
      teamId: 'TEAM123456',
      keyId: 'KEY1234567',
      privateKeyPem: ecPem,
    });
    const decodedClientSecret = jwt.verify(clientSecret, ec.publicKey, {
      algorithms: ['ES256'],
      issuer: 'TEAM123456',
      audience: 'https://appleid.apple.com',
      subject: 'app.learnspace.web',
    }) as jwt.JwtPayload;
    expect(decodedClientSecret.sub).toBe('app.learnspace.web');

    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const publicJwk = rsa.publicKey.export({ format: 'jwk' });
    const rawNonce = 'raw-nonce-12345';
    const hashedNonce = createHash('sha256').update(rawNonce).digest('hex');

    const idToken = jwt.sign(
      {
        sub: '001234.apple-user-sub.5678',
        email: 'kwame@ucc.edu.gh',
        email_verified: 'true',
        nonce: hashedNonce,
      },
      rsa.privateKey,
      {
        algorithm: 'RS256',
        issuer: 'https://appleid.apple.com',
        audience: 'app.learnspace.web',
        expiresIn: '5m',
        keyid: 'apple-test-kid-1',
      },
    );

    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              keys: [{ ...publicJwk, kid: 'apple-test-kid-1', alg: 'RS256', use: 'sig' }],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
      ),
    );

    const claims = await verifyAppleIdToken({
      idToken,
      clientId: 'app.learnspace.web',
      expectedRawNonce: rawNonce,
    });
    expect(claims).toEqual({
      sub: '001234.apple-user-sub.5678',
      email: 'kwame@ucc.edu.gh',
      emailVerified: true,
    });

    // Rejects mismatched nonce
    await expect(
      verifyAppleIdToken({
        idToken,
        clientId: 'app.learnspace.web',
        expectedRawNonce: 'wrong-nonce',
      }),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED', status: 401 });

    // Rejects expired token
    const expiredToken = jwt.sign(
      {
        sub: '001234.apple-user-sub.5678',
        email: 'kwame@ucc.edu.gh',
        email_verified: true,
        nonce: hashedNonce,
      },
      rsa.privateKey,
      {
        algorithm: 'RS256',
        issuer: 'https://appleid.apple.com',
        audience: 'app.learnspace.web',
        expiresIn: -10,
        keyid: 'apple-test-kid-1',
      },
    );
    await expect(
      verifyAppleIdToken({
        idToken: expiredToken,
        clientId: 'app.learnspace.web',
        expectedRawNonce: rawNonce,
      }),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED', status: 401 });
  });

  it('redirects cleanly on cancelled Apple sign-in callback without error stack leak', async () => {
    const ec = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const env = {
      ...testEnv(),
      APPLE_CLIENT_ID: 'app.learnspace.web',
      APPLE_TEAM_ID: 'TEAM123456',
      APPLE_KEY_ID: 'KEY1234567',
      APPLE_PRIVATE_KEY: ec.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      APPLE_CALLBACK_URL: 'http://localhost:5173/api/v1/auth/apple/callback',
    };
    const logger = createLogger(env);
    const noopEmail: EmailService = {
      sendVerificationEmail: async () => undefined,
      sendOtpEmail: async () => undefined,
      sendPasswordResetEmail: async () => undefined,
      sendTaskReminderEmail: async () => undefined,
      sendClassReminderEmail: async () => undefined,
      sendExamReminderEmail: async () => undefined,
    };
    const auth = createAuthService({
      prisma: {} as PrismaClient,
      env,
      email: noopEmail,
      logger,
    });
    const app = createApp(env, { checkDb: async () => undefined, auth }, logger);

    // Begin Apple OAuth redirect
    const startRes = await request(app).get('/api/v1/auth/apple');
    expect(startRes.status).toBe(302);
    expect(startRes.headers.location).toContain('https://appleid.apple.com/auth/authorize?');
    expect(startRes.headers.location).toContain('response_mode=form_post');

    // Cancelled callback
    const cancelRes = await request(app)
      .post('/api/v1/auth/apple/callback')
      .type('form')
      .send({ error: 'user_cancelled_authorize' });
    expect(cancelRes.status).toBe(302);
    expect(cancelRes.headers.location).toBe('http://localhost:5173/login?error=apple_denied');

    // Missing / mismatched state cookie
    const badStateRes = await request(app)
      .post('/api/v1/auth/apple/callback')
      .type('form')
      .send({ code: 'abc', state: 'forged-state' });
    expect(badStateRes.status).toBe(302);
    expect(badStateRes.headers.location).toBe('http://localhost:5173/login?error=apple_state');
  });

  it('links Apple sign-in to an existing verified account without creating duplicates', async () => {
    const ec = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const publicJwk = rsa.publicKey.export({ format: 'jwk' });
    const env = {
      ...testEnv(),
      APPLE_CLIENT_ID: 'app.learnspace.web',
      APPLE_TEAM_ID: 'TEAM123456',
      APPLE_KEY_ID: 'KEY1234567',
      APPLE_PRIVATE_KEY: ec.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      APPLE_CALLBACK_URL: 'http://localhost:5173/api/v1/auth/apple/callback',
    };
    const logger = createLogger(env);

    const existingUser = {
      id: randomUUID(),
      email: 'ama@ucc.edu.gh',
      name: 'Ama Mensah',
      passwordHash: 'existing-hash',
      emailVerified: true,
      role: 'student',
      status: 'active',
      twoFactorEnabled: false,
      learnerType: 'university',
      universityStudyLevel: 'undergraduate',
      institutionId: null,
      institutionName: null,
      studentId: null,
      programme: null,
      faculty: null,
      department: null,
      level: null,
      semester: null,
      university: null,
      country: null,
      schoolName: null,
      schoolYear: null,
      ageGroup: 'adult_18_plus',
      dateOfBirth: null,
      guardianEmail: null,
      guardianPhone: null,
      guardianConsentStatus: 'not_required',
      bio: null,
      avatarUrl: null,
      avatarConfig: null,
      createdAt: new Date(),
    };
    const identities: Array<{
      provider: string;
      providerUserId: string;
      userId: string;
      email: string;
    }> = [];
    const refreshTokens: Array<Record<string, unknown>> = [];

    const mockPrisma = {
      authIdentity: {
        findUnique: async ({
          where,
        }: {
          where: { provider_providerUserId: { provider: string; providerUserId: string } };
        }) => {
          const hit = identities.find(
            (i) =>
              i.provider === where.provider_providerUserId.provider &&
              i.providerUserId === where.provider_providerUserId.providerUserId,
          );
          return hit ? { ...hit, user: existingUser } : null;
        },
        create: async ({
          data,
        }: {
          data: { provider: string; providerUserId: string; userId: string; email: string };
        }) => {
          identities.push(data);
          return data;
        },
      },
      user: {
        findUnique: async ({ where }: { where: { email?: string; id?: string } }) => {
          if (where.email && where.email.toLowerCase() === existingUser.email) return existingUser;
          if (where.id === existingUser.id) return existingUser;
          return null;
        },
        create: vi.fn(async () => existingUser),
        update: vi.fn(async () => existingUser),
      },
      refreshToken: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          refreshTokens.push(data);
          return data;
        },
      },
      loginHistory: { create: vi.fn(async () => undefined) },
      activityEvent: { create: vi.fn(async () => undefined) },
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(mockPrisma),
    } as unknown as PrismaClient;

    const rawNonce = 'nonce-link-test';
    const hashedNonce = createHash('sha256').update(rawNonce).digest('hex');
    const idToken = jwt.sign(
      {
        sub: 'apple-sub-ama',
        email: 'ama@ucc.edu.gh',
        email_verified: true,
        nonce: hashedNonce,
      },
      rsa.privateKey,
      {
        algorithm: 'RS256',
        issuer: 'https://appleid.apple.com',
        audience: 'app.learnspace.web',
        expiresIn: '5m',
        keyid: 'apple-link-kid',
      },
    );

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const href = String(url);
        if (href.includes('/auth/token')) {
          return new Response(JSON.stringify({ id_token: idToken }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            keys: [{ ...publicJwk, kid: 'apple-link-kid', alg: 'RS256', use: 'sig' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const authService = createAuthService({
      prisma: mockPrisma,
      env,
      email: {
        sendVerificationEmail: async () => undefined,
        sendOtpEmail: async () => undefined,
        sendPasswordResetEmail: async () => undefined,
        sendTaskReminderEmail: async () => undefined,
        sendClassReminderEmail: async () => undefined,
        sendExamReminderEmail: async () => undefined,
      },
      logger,
    });

    const session = await authService.completeAppleOAuth({
      code: 'apple-auth-code-123',
      expectedNonce: rawNonce,
      redirectUri: 'http://localhost:5173/api/v1/auth/apple/callback',
      meta: { ip: '198.51.100.2', userAgent: 'Safari/iOS' },
    });

    expect('accessToken' in session).toBe(true);
    if ('accessToken' in session) {
      expect(session.user.id).toBe(existingUser.id);
    }
    expect(mockPrisma.user.create).not.toHaveBeenCalled();
    expect(identities).toHaveLength(1);
    expect(identities[0]).toMatchObject({
      provider: 'apple',
      providerUserId: 'apple-sub-ama',
      userId: existingUser.id,
    });
  });
});

describe('password reset abuse & unauthorized access anomaly monitoring', () => {
  it('triggers anomaly alerts for repeated password resets, invalid auth, and unauthorized access', () => {
    const errorMock = vi.fn();
    const logger = { error: errorMock };

    for (let i = 0; i < 4; i += 1) {
      expect(recordAnomalySignal(logger, 'password_reset_abuse', '198.51.100.50')).toBe(false);
    }
    expect(recordAnomalySignal(logger, 'password_reset_abuse', '198.51.100.50')).toBe(true);

    for (let i = 0; i < 9; i += 1) {
      expect(recordAnomalySignal(logger, 'unauthorized_access', '198.51.100.51')).toBe(false);
    }
    expect(recordAnomalySignal(logger, 'unauthorized_access', '198.51.100.51')).toBe(true);

    for (let i = 0; i < 11; i += 1) {
      expect(recordAnomalySignal(logger, 'invalid_auth_ip', '198.51.100.52')).toBe(false);
    }
    expect(recordAnomalySignal(logger, 'invalid_auth_ip', '198.51.100.52')).toBe(true);

    expect(errorMock).toHaveBeenCalledTimes(3);
  });
});
