import { createHmac, randomBytes } from 'node:crypto';
import type { Logger } from 'pino';
import { sanitizeLiveKitEnvValue, type Env } from '../../config/env';
import {
  buildIceServers,
  hasTurnServerConfigured,
  signWebRtcRoomToken,
  type RtcIceServerConfig,
} from './webrtc.signaling';

export interface CreateRtcRoomInput {
  roomName: string;
  maxParticipants: number;
  emptyTimeoutSeconds?: number;
  metadata?: Record<string, unknown>;
  requestId?: string;
}

export interface RtcRoomInfo {
  provider: string;
  roomName: string;
  serverUrl: string;
  recordingDisabled: true;
}

export interface IssueRtcTokenInput {
  roomName: string;
  identity: string;
  name: string;
  canPublishAudio: boolean;
  canPublishVideo: boolean;
  canPublishScreen: boolean;
  canSubscribe: boolean;
  isModerator: boolean;
  ttlSeconds: number;
  metadata?: Record<string, unknown>;
  requestId?: string;
  preferredProvider?: string;
}

export interface RtcIssuedToken {
  provider: string;
  serverUrl: string;
  roomName: string;
  token: string;
  expiresAt: string;
  ttlSeconds: number;
  iceServers?: RtcIceServerConfig[];
}

export interface RtcParticipant {
  identity: string;
  name: string;
  joinedAt: number;
  isSpeaking?: boolean;
  audioMuted?: boolean;
  videoEnabled?: boolean;
  screenSharing?: boolean;
}

export type RtcTrackModerationSource = 'audio' | 'camera' | 'screen_share';

export type RtcErrorCategory =
  | 'missing_env'
  | 'invalid_url'
  | 'auth_failed'
  | 'token_or_clock_error'
  | 'network_error'
  | 'provider_error'
  | 'sdk_error'
  | 'disabled';

export interface RtcHealthCheckItem {
  status: 'ok' | 'warn' | 'fail' | 'skipped';
  detail: string;
  hint?: string;
  latencyMs?: number;
  category?: RtcErrorCategory;
}

export interface LiveKitHealthDiagnostics {
  keyLength: number;
  keyPrefix: string | null;
  secretLength: number;
  secretLooksMasked: boolean;
  urlStartsWithWss: boolean;
  urlEndsWithLivekitCloud: boolean;
  projectHost: string | null;
  rawDiffers: {
    LIVEKIT_URL: boolean;
    LIVEKIT_API_KEY: boolean;
    LIVEKIT_API_SECRET: boolean;
    any: boolean;
  };
}

export interface RtcProviderHealthReport {
  provider: 'webrtc' | 'livekit' | 'daily' | 'mock' | 'none';
  overall: 'healthy' | 'degraded' | 'unhealthy';
  checkedAt: string;
  envVars: Array<{ name: string; present: boolean; required: boolean; rawDiffers?: boolean }>;
  urlCheck: RtcHealthCheckItem & { valid: boolean; normalizedHost: string | null };
  authCheck: RtcHealthCheckItem;
  roundTripCheck: RtcHealthCheckItem;
  livekitDiagnostics?: LiveKitHealthDiagnostics;
  fallbackActive?: boolean;
}

/**
 * Provider-agnostic RTC adapter interface.
 * LearnSpace never exposes recording/egress APIs.
 * Swapping between built-in WebRTC mesh, LiveKit Cloud, self-hosted LiveKit, Daily.co, or Mock requires only changing RTC_PROVIDER.
 */
export interface RtcProviderAdapter {
  readonly providerName: 'webrtc' | 'livekit' | 'daily' | 'mock' | 'none';
  isConfigured(): boolean;
  createRoom(input: CreateRtcRoomInput): Promise<RtcRoomInfo>;
  issueToken(input: IssueRtcTokenInput): Promise<RtcIssuedToken>;
  endRoom(roomName: string): Promise<void>;
  listParticipants(roomName: string): Promise<RtcParticipant[]>;
  removeParticipant(roomName: string, identity: string): Promise<void>;
  muteParticipantAudio?(roomName: string, identity: string, muted: boolean): Promise<void>;
  muteParticipantTrack?(
    roomName: string,
    identity: string,
    source: RtcTrackModerationSource,
    muted: boolean,
  ): Promise<void>;
  checkHealth(options?: { runRoundTrip?: boolean }): Promise<RtcProviderHealthReport>;
}

export class RtcUnavailableError extends Error {
  readonly category: RtcErrorCategory;
  readonly reason: string;
  readonly httpStatus?: number;
  readonly providerCode?: string;

  constructor(
    reason = 'Live study rooms are temporarily unavailable.',
    options: {
      category?: RtcErrorCategory;
      httpStatus?: number;
      providerCode?: string;
    } = {},
  ) {
    super('Rooms are temporarily unavailable');
    this.name = 'RtcUnavailableError';
    this.category = options.category ?? 'provider_error';
    this.reason = reason;
    this.httpStatus = options.httpStatus;
    this.providerCode = options.providerCode;
  }
}

export interface ParsedLiveKitUrl {
  valid: boolean;
  warning: string | null;
  error: string | null;
  wsUrl: string;
  httpHost: string;
  hostLabel: string | null;
}

/**
 * Validates and normalizes LIVEKIT_URL.
 * Accepts `wss://<project>.livekit.cloud` (preferred), warns if `https://` was used (auto-normalizes
 * WebSocket URL to `wss://` for browsers), and catches common mistakes like pasting the
 * LiveKit Cloud dashboard URL (`https://cloud.livekit.io/...`).
 */
export function parseLiveKitUrl(raw: string | undefined, isProd = false): ParsedLiveKitUrl {
  const cleaned = sanitizeLiveKitEnvValue(raw).value ?? '';
  if (!cleaned) {
    return {
      valid: false,
      warning: null,
      error: 'LIVEKIT_URL is missing. Set it to wss://<your-project>.livekit.cloud.',
      wsUrl: '',
      httpHost: '',
      hostLabel: null,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return {
      valid: false,
      warning: null,
      error:
        'LIVEKIT_URL is not a valid URL. Expected format: wss://<your-project>.livekit.cloud (no spaces or extra text).',
      wsUrl: '',
      httpHost: '',
      hostLabel: null,
    };
  }

  const proto = parsed.protocol.toLowerCase();
  if (!['wss:', 'ws:', 'https:', 'http:'].includes(proto)) {
    return {
      valid: false,
      warning: null,
      error: `LIVEKIT_URL uses unsupported protocol "${parsed.protocol}". Must start with wss://.`,
      wsUrl: '',
      httpHost: '',
      hostLabel: parsed.host || null,
    };
  }

  const hostLower = parsed.hostname.toLowerCase();
  if (hostLower === 'cloud.livekit.io' || hostLower.endsWith('.cloud.livekit.io')) {
    return {
      valid: false,
      warning: null,
      error:
        'LIVEKIT_URL points to the LiveKit web dashboard (cloud.livekit.io), not your project WebSocket URL. Copy the Project URL ending in .livekit.cloud (wss://<project>.livekit.cloud).',
      wsUrl: '',
      httpHost: '',
      hostLabel: parsed.host,
    };
  }

  const isSecure = proto === 'wss:' || proto === 'https:';
  const wsProto = isSecure ? 'wss:' : 'ws:';
  const httpProto = isSecure ? 'https:' : 'http:';
  const basePath = parsed.pathname.replace(/\/+$/, '');
  const wsUrl = `${wsProto}//${parsed.host}${basePath}`;
  const httpHost = `${httpProto}//${parsed.host}${basePath}`;

  let warning: string | null = null;
  if (proto === 'https:' || proto === 'http:') {
    warning = `LIVEKIT_URL starts with ${proto}//; auto-normalized to ${wsProto}// for WebRTC clients. Update LIVEKIT_URL to start with wss://.`;
  } else if (proto === 'ws:' && isProd && hostLower !== 'localhost' && hostLower !== '127.0.0.1') {
    warning = 'LIVEKIT_URL uses insecure ws:// in production; switch to wss://.';
  } else if (basePath && basePath !== '') {
    warning = `LIVEKIT_URL includes a path ("${basePath}"). Standard LiveKit URLs have no path (wss://<project>.livekit.cloud).`;
  }

  return {
    valid: true,
    warning,
    error: null,
    wsUrl,
    httpHost,
    hostLabel: parsed.host,
  };
}

/**
 * Classifies LiveKit SDK / Twirp / fetch / JWT errors into clear, secret-free diagnostic reasons.
 */
export function classifyLiveKitError(
  err: unknown,
  hostLabel?: string | null,
): {
  category: RtcErrorCategory;
  reason: string;
  hint?: string;
  httpStatus?: number;
  providerCode?: string;
} {
  const e = err as {
    name?: string;
    message?: string;
    status?: number;
    code?: string;
    cause?: { code?: string; message?: string; errno?: number };
  };
  const status = typeof e?.status === 'number' ? e.status : undefined;
  const providerCode = typeof e?.code === 'string' ? e.code : undefined;
  const causeCode = typeof e?.cause?.code === 'string' ? e.cause.code : undefined;
  const rawMsg = String(e?.message ?? err ?? 'Unknown LiveKit error');
  const causeMsg = e?.cause?.message ? String(e.cause.message) : '';
  const combined = `${rawMsg} ${causeMsg} ${providerCode ?? ''} ${causeCode ?? ''}`.toLowerCase();

  if (
    status === 401 ||
    status === 403 ||
    providerCode === 'unauthenticated' ||
    providerCode === 'permission_denied' ||
    combined.includes('invalid api key') ||
    combined.includes('signature') ||
    combined.includes('unauthorized') ||
    combined.includes('could not validate')
  ) {
    const projectHint = hostLabel
      ? `The key and secret must come from the same LiveKit project as the URL (${hostLabel}).`
      : 'The key and secret must come from the same LiveKit project as the URL.';
    return {
      category: 'auth_failed',
      reason: `LiveKit authentication failed (${status ? `HTTP ${status}` : (providerCode ?? '401')}): ${rawMsg}. ${projectHint}`,
      hint: `${projectHint} Also check that LIVEKIT_API_KEY and LIVEKIT_API_SECRET are not swapped and that LIVEKIT_API_SECRET is the actual secret (not masked bullets ••••).`,
      httpStatus: status ?? 401,
      providerCode: providerCode ?? 'unauthenticated',
    };
  }

  if (
    combined.includes('exp') ||
    combined.includes('nbf') ||
    combined.includes('jwt') ||
    combined.includes('token is expired') ||
    combined.includes('not valid yet')
  ) {
    return {
      category: 'token_or_clock_error',
      reason: `LiveKit token/clock error: ${rawMsg}. Check server system clock and secret format.`,
      httpStatus: status,
      providerCode,
    };
  }

  if (
    causeCode === 'ENOTFOUND' ||
    causeCode === 'EAI_AGAIN' ||
    combined.includes('enotfound') ||
    combined.includes('getaddrinfo')
  ) {
    return {
      category: 'invalid_url',
      reason: `DNS lookup failed for LiveKit host "${hostLabel ?? 'unknown'}" (${causeCode ?? 'ENOTFOUND'}). Check LIVEKIT_URL in Railway.`,
      providerCode: causeCode ?? 'ENOTFOUND',
    };
  }

  if (
    causeCode === 'ECONNREFUSED' ||
    causeCode === 'ETIMEDOUT' ||
    causeCode === 'UND_ERR_CONNECT_TIMEOUT' ||
    e?.name === 'TimeoutError' ||
    e?.name === 'AbortError' ||
    combined.includes('fetch failed') ||
    combined.includes('network') ||
    combined.includes('econnreset')
  ) {
    return {
      category: 'network_error',
      reason: `Could not reach LiveKit server "${hostLabel ?? 'unknown'}" (${causeCode ?? e?.name ?? 'network_error'}): ${causeMsg || rawMsg}`,
      providerCode: causeCode ?? e?.name,
    };
  }

  if (status === 404 || providerCode === 'not_found' || combined.includes('404')) {
    return {
      category: 'invalid_url',
      reason: `LiveKit API returned HTTP 404 for "${hostLabel ?? 'unknown'}". Verify LIVEKIT_URL is your LiveKit server URL (wss://<project>.livekit.cloud), not a web page URL.`,
      httpStatus: 404,
      providerCode: providerCode ?? 'not_found',
    };
  }

  if (combined.includes('cannot find module') || combined.includes('err_require_esm')) {
    return {
      category: 'sdk_error',
      reason: `LiveKit server SDK failed to load: ${rawMsg}`,
      providerCode: providerCode ?? 'sdk_load_error',
    };
  }

  return {
    category: 'provider_error',
    reason: `LiveKit call failed${status ? ` (HTTP ${status})` : ''}: ${rawMsg.slice(0, 260)}`,
    httpStatus: status,
    providerCode,
  };
}

/**
 * LiveKit Cloud / self-hosted LiveKit adapter.
 * Recording/Egress is intentionally never configured or callable.
 * Logs exact secret-free diagnostics (with requestId) whenever a LiveKit call fails.
 */
export function createLiveKitAdapter(env: Env, logger: Logger): RtcProviderAdapter {
  const cleanedUrlRes = sanitizeLiveKitEnvValue(env.LIVEKIT_URL);
  const cleanedKeyRes = sanitizeLiveKitEnvValue(env.LIVEKIT_API_KEY);
  const cleanedSecretRes = sanitizeLiveKitEnvValue(env.LIVEKIT_API_SECRET);

  const rawUrl = cleanedUrlRes.value ?? '';
  const apiKey = cleanedKeyRes.value ?? '';
  const apiSecret = cleanedSecretRes.value ?? '';
  const parsedUrl = parseLiveKitUrl(rawUrl, env.NODE_ENV === 'production');

  const rawDiffers = {
    LIVEKIT_URL: Boolean(env.LIVEKIT_ENV_RAW_DIFFERS?.LIVEKIT_URL || cleanedUrlRes.rawDiffers),
    LIVEKIT_API_KEY: Boolean(
      env.LIVEKIT_ENV_RAW_DIFFERS?.LIVEKIT_API_KEY || cleanedKeyRes.rawDiffers,
    ),
    LIVEKIT_API_SECRET: Boolean(
      env.LIVEKIT_ENV_RAW_DIFFERS?.LIVEKIT_API_SECRET || cleanedSecretRes.rawDiffers,
    ),
  };

  const livekitDiagnostics: LiveKitHealthDiagnostics = {
    keyLength: apiKey.length,
    keyPrefix: apiKey.length > 0 ? apiKey.slice(0, 4) : null,
    secretLength: apiSecret.length,
    secretLooksMasked: /[•*·●▪]/.test(apiSecret),
    urlStartsWithWss: rawUrl.toLowerCase().startsWith('wss://'),
    urlEndsWithLivekitCloud: rawUrl.toLowerCase().endsWith('.livekit.cloud'),
    projectHost: parsedUrl.hostLabel,
    rawDiffers: {
      ...rawDiffers,
      any: rawDiffers.LIVEKIT_URL || rawDiffers.LIVEKIT_API_KEY || rawDiffers.LIVEKIT_API_SECRET,
    },
  };

  async function loadSdk() {
    return import('livekit-server-sdk');
  }

  function missingVars(): string[] {
    const missing: string[] = [];
    if (!rawUrl) missing.push('LIVEKIT_URL');
    if (!apiKey) missing.push('LIVEKIT_API_KEY');
    if (!apiSecret) missing.push('LIVEKIT_API_SECRET');
    return missing;
  }

  function assertReady(requestId?: string): { wsUrl: string; httpHost: string } {
    const missing = missingVars();
    if (missing.length > 0) {
      const reason = `Missing required LiveKit environment variable(s): ${missing.join(', ')}`;
      logger.error({ requestId, provider: 'livekit', category: 'missing_env', missing }, reason);
      throw new RtcUnavailableError(reason, { category: 'missing_env' });
    }
    if (!parsedUrl.valid) {
      const reason = parsedUrl.error ?? 'LIVEKIT_URL is invalid';
      logger.error(
        { requestId, provider: 'livekit', category: 'invalid_url', host: parsedUrl.hostLabel },
        reason,
      );
      throw new RtcUnavailableError(reason, { category: 'invalid_url' });
    }
    return { wsUrl: parsedUrl.wsUrl, httpHost: parsedUrl.httpHost };
  }

  return {
    providerName: 'livekit',

    isConfigured() {
      return Boolean(parsedUrl.valid && apiKey && apiSecret);
    },

    async createRoom(input) {
      const { wsUrl, httpHost } = assertReady(input.requestId);
      try {
        const { RoomServiceClient } = await loadSdk();
        const client = new RoomServiceClient(httpHost, apiKey, apiSecret);
        await client.createRoom({
          name: input.roomName,
          maxParticipants: input.maxParticipants,
          emptyTimeout: input.emptyTimeoutSeconds ?? 300,
          metadata: JSON.stringify({
            ...(input.metadata ?? {}),
            recordingDisabled: true,
          }),
        });
        return {
          provider: 'livekit',
          roomName: input.roomName,
          serverUrl: wsUrl,
          recordingDisabled: true,
        };
      } catch (err) {
        if (err instanceof RtcUnavailableError) throw err;
        const diag = classifyLiveKitError(err, parsedUrl.hostLabel);
        logger.error(
          {
            requestId: input.requestId,
            provider: 'livekit',
            operation: 'createRoom',
            roomName: input.roomName,
            host: parsedUrl.hostLabel,
            category: diag.category,
            httpStatus: diag.httpStatus,
            providerCode: diag.providerCode,
            reason: diag.reason,
          },
          'LiveKit createRoom failed',
        );
        throw new RtcUnavailableError(diag.reason, diag);
      }
    },

    async issueToken(input) {
      const { wsUrl } = assertReady(input.requestId);
      const ttlSeconds = Math.max(120, Math.min(600, Math.round(input.ttlSeconds)));
      try {
        const { AccessToken, TrackSource } = await loadSdk();
        const at = new AccessToken(apiKey, apiSecret, {
          identity: input.identity,
          name: input.name,
          ttl: ttlSeconds,
          metadata: JSON.stringify({
            ...(input.metadata ?? {}),
            isModerator: input.isModerator,
            recordingDisabled: true,
          }),
        });

        const publishSources: Array<
          | typeof TrackSource.MICROPHONE
          | typeof TrackSource.CAMERA
          | typeof TrackSource.SCREEN_SHARE
          | typeof TrackSource.SCREEN_SHARE_AUDIO
        > = [];
        if (input.canPublishAudio) publishSources.push(TrackSource.MICROPHONE);
        if (input.canPublishVideo) publishSources.push(TrackSource.CAMERA);
        if (input.canPublishScreen) {
          publishSources.push(TrackSource.SCREEN_SHARE);
          publishSources.push(TrackSource.SCREEN_SHARE_AUDIO);
        }

        at.addGrant({
          room: input.roomName,
          roomJoin: true,
          canPublish: publishSources.length > 0,
          canPublishSources: publishSources,
          canSubscribe: input.canSubscribe,
          canPublishData: true,
          roomAdmin: false, // Moderation actions are always mediated & audited by LearnSpace backend
          recorder: false,
          hidden: false,
        });

        const token = await at.toJwt();
        const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
        return {
          provider: 'livekit',
          serverUrl: wsUrl,
          roomName: input.roomName,
          token,
          expiresAt,
          ttlSeconds,
        };
      } catch (err) {
        if (err instanceof RtcUnavailableError) throw err;
        const diag = classifyLiveKitError(err, parsedUrl.hostLabel);
        logger.error(
          {
            requestId: input.requestId,
            provider: 'livekit',
            operation: 'issueToken',
            roomName: input.roomName,
            host: parsedUrl.hostLabel,
            category: diag.category,
            reason: diag.reason,
          },
          'LiveKit issueToken failed',
        );
        throw new RtcUnavailableError(diag.reason, diag);
      }
    },

    async endRoom(roomName) {
      if (!this.isConfigured()) return;
      try {
        const { RoomServiceClient } = await loadSdk();
        const client = new RoomServiceClient(parsedUrl.httpHost, apiKey, apiSecret);
        await client.deleteRoom(roomName);
      } catch (err) {
        const diag = classifyLiveKitError(err, parsedUrl.hostLabel);
        logger.warn(
          { roomName, category: diag.category, reason: diag.reason },
          'LiveKit endRoom failed (room may already be closed)',
        );
      }
    },

    async listParticipants(roomName) {
      if (!this.isConfigured()) return [];
      try {
        const { RoomServiceClient } = await loadSdk();
        const client = new RoomServiceClient(parsedUrl.httpHost, apiKey, apiSecret);
        const rows = await client.listParticipants(roomName);
        return rows.map((p) => ({
          identity: p.identity,
          name: p.name || p.identity,
          joinedAt: Number(p.joinedAt ?? 0) * 1000,
        }));
      } catch (err) {
        const diag = classifyLiveKitError(err, parsedUrl.hostLabel);
        logger.warn(
          { roomName, category: diag.category, reason: diag.reason },
          'LiveKit listParticipants failed',
        );
        return [];
      }
    },

    async removeParticipant(roomName, identity) {
      if (!this.isConfigured()) return;
      try {
        const { RoomServiceClient } = await loadSdk();
        const client = new RoomServiceClient(parsedUrl.httpHost, apiKey, apiSecret);
        await client.removeParticipant(roomName, identity);
      } catch (err) {
        const diag = classifyLiveKitError(err, parsedUrl.hostLabel);
        logger.warn(
          { roomName, identity, category: diag.category, reason: diag.reason },
          'LiveKit removeParticipant failed',
        );
      }
    },

    async muteParticipantAudio(roomName, identity, muted) {
      if (this.muteParticipantTrack) {
        await this.muteParticipantTrack(roomName, identity, 'audio', muted);
      }
    },

    async muteParticipantTrack(roomName, identity, source, muted) {
      if (!this.isConfigured()) return;
      try {
        const { RoomServiceClient, TrackSource, TrackType } = await loadSdk();
        const client = new RoomServiceClient(parsedUrl.httpHost, apiKey, apiSecret);
        const participant = await client.getParticipant(roomName, identity);
        for (const track of participant.tracks ?? []) {
          if (!track.sid) continue;
          const isMatch =
            (source === 'audio' &&
              (track.source === TrackSource.MICROPHONE || track.type === TrackType.AUDIO)) ||
            (source === 'camera' && track.source === TrackSource.CAMERA) ||
            (source === 'screen_share' &&
              (track.source === TrackSource.SCREEN_SHARE ||
                track.source === TrackSource.SCREEN_SHARE_AUDIO));
          if (isMatch) {
            await client.mutePublishedTrack(roomName, identity, track.sid, muted);
          }
        }
      } catch (err) {
        const diag = classifyLiveKitError(err, parsedUrl.hostLabel);
        logger.warn(
          { roomName, identity, source, category: diag.category, reason: diag.reason },
          'LiveKit muteParticipantTrack failed',
        );
      }
    },

    async checkHealth({ runRoundTrip = true } = {}) {
      const checkedAt = new Date().toISOString();
      const envVars = [
        { name: 'RTC_PROVIDER', present: Boolean(env.RTC_PROVIDER), required: true },
        {
          name: 'LIVEKIT_URL',
          present: Boolean(rawUrl),
          required: true,
          rawDiffers: rawDiffers.LIVEKIT_URL,
        },
        {
          name: 'LIVEKIT_API_KEY',
          present: Boolean(apiKey),
          required: true,
          rawDiffers: rawDiffers.LIVEKIT_API_KEY,
        },
        {
          name: 'LIVEKIT_API_SECRET',
          present: Boolean(apiSecret),
          required: true,
          rawDiffers: rawDiffers.LIVEKIT_API_SECRET,
        },
      ];

      const urlCheck: RtcProviderHealthReport['urlCheck'] = {
        status: !parsedUrl.valid ? 'fail' : parsedUrl.warning ? 'warn' : 'ok',
        valid: parsedUrl.valid,
        normalizedHost: parsedUrl.hostLabel,
        detail:
          parsedUrl.error ??
          parsedUrl.warning ??
          `Valid LiveKit WebSocket URL (${parsedUrl.wsUrl})`,
        ...(!parsedUrl.valid ? { category: 'invalid_url' as const } : {}),
      };

      const missing = missingVars();
      if (missing.length > 0 || !parsedUrl.valid) {
        return {
          provider: 'livekit',
          overall: 'unhealthy',
          checkedAt,
          envVars,
          urlCheck,
          authCheck: {
            status: 'skipped',
            category: missing.length > 0 ? 'missing_env' : 'invalid_url',
            detail:
              missing.length > 0
                ? `Skipped because ${missing.join(', ')} is missing.`
                : 'Skipped because LIVEKIT_URL is invalid.',
          },
          roundTripCheck: {
            status: 'skipped',
            detail: 'Skipped until environment variables and LIVEKIT_URL are valid.',
          },
          livekitDiagnostics,
        };
      }

      // 1. Authenticated listRooms() check (proves key + secret + network reachability)
      let authCheck: RtcHealthCheckItem;
      const authStart = Date.now();
      try {
        const { RoomServiceClient } = await loadSdk();
        const client = new RoomServiceClient(parsedUrl.httpHost, apiKey, apiSecret);
        const existingRooms = await client.listRooms();
        authCheck = {
          status: 'ok',
          latencyMs: Date.now() - authStart,
          detail: `Authenticated with LiveKit (${existingRooms.length} active provider room${existingRooms.length === 1 ? '' : 's'})`,
        };
      } catch (err) {
        const diag = classifyLiveKitError(err, parsedUrl.hostLabel);
        const maskedNote = livekitDiagnostics.secretLooksMasked
          ? ' Detected masked bullet/asterisk characters in LIVEKIT_API_SECRET — generate a new key in LiveKit Cloud and copy the secret immediately when created.'
          : '';
        authCheck = {
          status: 'fail',
          latencyMs: Date.now() - authStart,
          category: diag.category,
          detail: diag.reason,
          ...(diag.hint || maskedNote ? { hint: `${diag.hint ?? ''}${maskedNote}`.trim() } : {}),
        };
      }

      // 2. Create & delete ephemeral test room round-trip
      let roundTripCheck: RtcHealthCheckItem;
      if (!runRoundTrip || authCheck.status !== 'ok') {
        roundTripCheck = {
          status: 'skipped',
          detail:
            authCheck.status !== 'ok'
              ? 'Skipped because LiveKit authentication check failed.'
              : 'Not run yet — click "Run checks" to test creating and deleting a room.',
        };
      } else {
        const rtStart = Date.now();
        const probeRoomName = `lr_health_${randomBytes(6).toString('hex')}`;
        let created = false;
        try {
          const { RoomServiceClient } = await loadSdk();
          const client = new RoomServiceClient(parsedUrl.httpHost, apiKey, apiSecret);
          await client.createRoom({
            name: probeRoomName,
            maxParticipants: 2,
            emptyTimeout: 30,
            metadata: JSON.stringify({ healthcheck: true, recordingDisabled: true }),
          });
          created = true;
          await client.deleteRoom(probeRoomName);
          roundTripCheck = {
            status: 'ok',
            latencyMs: Date.now() - rtStart,
            detail: `Created and deleted test room cleanly in ${Date.now() - rtStart}ms.`,
          };
        } catch (err) {
          const diag = classifyLiveKitError(err, parsedUrl.hostLabel);
          if (created) {
            await this.endRoom(probeRoomName).catch(() => undefined);
          }
          roundTripCheck = {
            status: 'fail',
            latencyMs: Date.now() - rtStart,
            category: diag.category,
            detail: diag.reason,
            ...(diag.hint ? { hint: diag.hint } : {}),
          };
        }
      }

      const anyFail =
        urlCheck.status === 'fail' ||
        authCheck.status === 'fail' ||
        roundTripCheck.status === 'fail';
      const anyWarn = urlCheck.status === 'warn' || livekitDiagnostics.rawDiffers.any;

      return {
        provider: 'livekit',
        overall: anyFail ? 'unhealthy' : anyWarn ? 'degraded' : 'healthy',
        checkedAt,
        envVars,
        urlCheck,
        authCheck,
        roundTripCheck,
        livekitDiagnostics,
      };
    },
  };
}

/**
 * Daily.co REST adapter (swappable alternative via RTC_PROVIDER=daily).
 * Enforces `enable_recording: false` on every room and meeting token.
 */
export function createDailyAdapter(env: Env, logger: Logger): RtcProviderAdapter {
  const apiKey = env.DAILY_API_KEY?.trim() ?? '';
  const domain =
    env.DAILY_DOMAIN?.trim()
      .replace(/^https?:\/\//, '')
      .replace(/\/+$/, '') ?? '';

  async function dailyRequest<T>(path: string, init: RequestInit): Promise<T> {
    const res = await fetch(`https://api.daily.co/v1${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const err = new Error(`Daily API ${res.status}: ${text.slice(0, 200)}`) as Error & {
        status?: number;
      };
      err.status = res.status;
      throw err;
    }
    return (await res.json()) as T;
  }

  return {
    providerName: 'daily',

    isConfigured() {
      return Boolean(apiKey && domain);
    },

    async createRoom(input) {
      if (!this.isConfigured()) {
        throw new RtcUnavailableError('Missing DAILY_API_KEY or DAILY_DOMAIN', {
          category: 'missing_env',
        });
      }
      try {
        await dailyRequest('/rooms', {
          method: 'POST',
          body: JSON.stringify({
            name: input.roomName,
            privacy: 'private',
            properties: {
              max_participants: input.maxParticipants,
              enable_recording: false,
              enable_chat: false,
              enable_knocking: false,
              start_audio_off: true,
              start_video_off: true,
              exp: Math.floor(Date.now() / 1000) + 6 * 3600,
            },
          }),
        });
        return {
          provider: 'daily',
          roomName: input.roomName,
          serverUrl: `https://${domain}/${input.roomName}`,
          recordingDisabled: true,
        };
      } catch (err) {
        const status = (err as { status?: number })?.status;
        const category: RtcErrorCategory =
          status === 401 || status === 403 ? 'auth_failed' : 'provider_error';
        const reason = err instanceof Error ? err.message : 'Daily createRoom failed';
        logger.error(
          { requestId: input.requestId, roomName: input.roomName, category, reason },
          'Daily createRoom failed',
        );
        throw new RtcUnavailableError(reason, { category, httpStatus: status });
      }
    },

    async issueToken(input) {
      if (!this.isConfigured()) {
        throw new RtcUnavailableError('Missing DAILY_API_KEY or DAILY_DOMAIN', {
          category: 'missing_env',
        });
      }
      const ttlSeconds = Math.max(120, Math.min(600, Math.round(input.ttlSeconds)));
      const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
      try {
        const result = await dailyRequest<{ token: string }>('/meeting-tokens', {
          method: 'POST',
          body: JSON.stringify({
            properties: {
              room_name: input.roomName,
              user_id: input.identity,
              user_name: input.name,
              is_owner: input.isModerator,
              start_audio_off: true,
              start_video_off: true,
              enable_recording: false,
              enable_screenshare: input.canPublishScreen,
              exp,
            },
          }),
        });
        return {
          provider: 'daily',
          serverUrl: `https://${domain}/${input.roomName}`,
          roomName: input.roomName,
          token: result.token,
          expiresAt: new Date(exp * 1000).toISOString(),
          ttlSeconds,
        };
      } catch (err) {
        const status = (err as { status?: number })?.status;
        const category: RtcErrorCategory =
          status === 401 || status === 403 ? 'auth_failed' : 'provider_error';
        const reason = err instanceof Error ? err.message : 'Daily issueToken failed';
        logger.error(
          { requestId: input.requestId, roomName: input.roomName, category, reason },
          'Daily issueToken failed',
        );
        throw new RtcUnavailableError(reason, { category, httpStatus: status });
      }
    },

    async endRoom(roomName) {
      if (!this.isConfigured()) return;
      try {
        await dailyRequest(`/rooms/${encodeURIComponent(roomName)}`, { method: 'DELETE' });
      } catch (err) {
        logger.warn({ err, roomName }, 'Daily endRoom failed');
      }
    },

    async listParticipants(roomName) {
      if (!this.isConfigured()) return [];
      try {
        const res = await dailyRequest<{
          data?: Array<{ user_id?: string; user_name?: string; join_time?: number }>;
        }>(`/presence?room=${encodeURIComponent(roomName)}`, { method: 'GET' });
        return (res.data ?? []).map((p) => ({
          identity: p.user_id ?? 'unknown',
          name: p.user_name ?? 'Member',
          joinedAt: (p.join_time ?? 0) * 1000,
        }));
      } catch {
        return [];
      }
    },

    async removeParticipant(roomName, identity) {
      if (!this.isConfigured()) return;
      try {
        await dailyRequest(`/rooms/${encodeURIComponent(roomName)}/eject`, {
          method: 'POST',
          body: JSON.stringify({ ids: [identity] }),
        });
      } catch (err) {
        logger.warn({ err, roomName, identity }, 'Daily removeParticipant failed');
      }
    },

    async checkHealth({ runRoundTrip = true } = {}) {
      const checkedAt = new Date().toISOString();
      const envVars = [
        { name: 'RTC_PROVIDER', present: true, required: true },
        { name: 'DAILY_API_KEY', present: Boolean(apiKey), required: true },
        { name: 'DAILY_DOMAIN', present: Boolean(domain), required: true },
      ];
      const urlValid = Boolean(domain && domain.includes('.'));
      const urlCheck = {
        status: urlValid ? ('ok' as const) : ('fail' as const),
        valid: urlValid,
        normalizedHost: domain || null,
        detail: urlValid
          ? `Daily domain configured (${domain})`
          : 'DAILY_DOMAIN is missing or invalid.',
      };
      if (!this.isConfigured() || !urlValid) {
        return {
          provider: 'daily',
          overall: 'unhealthy',
          checkedAt,
          envVars,
          urlCheck,
          authCheck: { status: 'skipped', detail: 'Missing Daily configuration.' },
          roundTripCheck: { status: 'skipped', detail: 'Missing Daily configuration.' },
        };
      }
      const start = Date.now();
      let authCheck: RtcHealthCheckItem;
      try {
        await dailyRequest('/rooms?limit=1', { method: 'GET' });
        authCheck = {
          status: 'ok',
          latencyMs: Date.now() - start,
          detail: 'Authenticated with Daily API.',
        };
      } catch (err) {
        const status = (err as { status?: number })?.status;
        authCheck = {
          status: 'fail',
          latencyMs: Date.now() - start,
          category: status === 401 || status === 403 ? 'auth_failed' : 'provider_error',
          detail: err instanceof Error ? err.message : 'Daily auth check failed',
        };
      }
      let roundTripCheck: RtcHealthCheckItem = {
        status: 'skipped',
        detail: 'Skipped.',
      };
      if (runRoundTrip && authCheck.status === 'ok') {
        const rtStart = Date.now();
        const probe = `lr_health_${randomBytes(6).toString('hex')}`;
        try {
          await this.createRoom({ roomName: probe, maxParticipants: 2 });
          await this.endRoom(probe);
          roundTripCheck = {
            status: 'ok',
            latencyMs: Date.now() - rtStart,
            detail: `Created and deleted Daily test room in ${Date.now() - rtStart}ms.`,
          };
        } catch (err) {
          roundTripCheck = {
            status: 'fail',
            latencyMs: Date.now() - rtStart,
            detail: err instanceof RtcUnavailableError ? err.reason : 'Daily room test failed',
          };
        }
      }
      return {
        provider: 'daily',
        overall:
          authCheck.status === 'fail' || roundTripCheck.status === 'fail' ? 'unhealthy' : 'healthy',
        checkedAt,
        envVars,
        urlCheck,
        authCheck,
        roundTripCheck,
      };
    },
  };
}

/**
 * In-memory mock RTC adapter for automated tests & local development without provider credentials.
 */
export interface MockRtcAdapter extends RtcProviderAdapter {
  verifyMockToken(token: string): {
    valid: boolean;
    expired: boolean;
    payload: Record<string, unknown> | null;
  };
  getMockRooms(): Map<
    string,
    { maxParticipants: number; participants: Map<string, RtcParticipant> }
  >;
}

export function createMockRtcAdapter(signingSecret = 'mock-rtc-secret'): MockRtcAdapter {
  const rooms = new Map<
    string,
    { maxParticipants: number; participants: Map<string, RtcParticipant> }
  >();

  return {
    providerName: 'mock',

    isConfigured() {
      return true;
    },

    async createRoom(input) {
      if (!rooms.has(input.roomName)) {
        rooms.set(input.roomName, {
          maxParticipants: input.maxParticipants,
          participants: new Map(),
        });
      }
      return {
        provider: 'mock',
        roomName: input.roomName,
        serverUrl: 'wss://mock-rtc.learnspace.local',
        recordingDisabled: true,
      };
    },

    async issueToken(input) {
      const ttlSeconds = Math.max(1, Math.min(600, Math.round(input.ttlSeconds)));
      const nowSec = Math.floor(Date.now() / 1000);
      const exp = nowSec + ttlSeconds;
      const room = rooms.get(input.roomName);
      if (room) {
        room.participants.set(input.identity, {
          identity: input.identity,
          name: input.name,
          joinedAt: Date.now(),
          audioMuted: true,
          videoEnabled: false,
        });
      }
      const payload = {
        sub: input.identity,
        name: input.name,
        room: input.roomName,
        canPublishAudio: input.canPublishAudio,
        canPublishVideo: input.canPublishVideo,
        canPublishScreen: input.canPublishScreen,
        isModerator: input.isModerator,
        recorder: false,
        iat: nowSec,
        exp,
        jti: randomBytes(8).toString('hex'),
      };
      const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
      const sig = createHmac('sha256', signingSecret).update(encoded).digest('base64url');
      return {
        provider: 'mock',
        serverUrl: 'wss://mock-rtc.learnspace.local',
        roomName: input.roomName,
        token: `${encoded}.${sig}`,
        expiresAt: new Date(exp * 1000).toISOString(),
        ttlSeconds,
      };
    },

    async endRoom(roomName) {
      rooms.delete(roomName);
    },

    async listParticipants(roomName) {
      const room = rooms.get(roomName);
      if (!room) return [];
      return Array.from(room.participants.values());
    },

    async removeParticipant(roomName, identity) {
      const room = rooms.get(roomName);
      if (room) {
        room.participants.delete(identity);
      }
    },

    async muteParticipantAudio(roomName, identity, muted) {
      const room = rooms.get(roomName);
      const p = room?.participants.get(identity);
      if (p) p.audioMuted = muted;
    },

    async muteParticipantTrack(roomName, identity, source, muted) {
      const room = rooms.get(roomName);
      const p = room?.participants.get(identity);
      if (!p) return;
      if (source === 'audio') p.audioMuted = muted;
      if (source === 'camera') p.videoEnabled = !muted;
      if (source === 'screen_share') p.screenSharing = !muted;
    },

    async checkHealth() {
      return {
        provider: 'mock',
        overall: 'healthy',
        checkedAt: new Date().toISOString(),
        envVars: [{ name: 'RTC_PROVIDER', present: true, required: true }],
        urlCheck: {
          status: 'ok',
          valid: true,
          normalizedHost: 'mock-rtc.learnspace.local',
          detail: 'Mock RTC adapter active (test/dev mode).',
        },
        authCheck: { status: 'ok', latencyMs: 1, detail: 'Mock adapter ready.' },
        roundTripCheck: { status: 'ok', latencyMs: 1, detail: 'Mock room create/delete ok.' },
      };
    },

    verifyMockToken(token: string) {
      const [encoded, sig] = token.split('.');
      if (!encoded || !sig) return { valid: false, expired: false, payload: null };
      const expected = createHmac('sha256', signingSecret).update(encoded).digest('base64url');
      if (sig !== expected) return { valid: false, expired: false, payload: null };
      try {
        const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Record<
          string,
          unknown
        >;
        const exp = typeof payload.exp === 'number' ? payload.exp : 0;
        const expired = Math.floor(Date.now() / 1000) >= exp;
        return { valid: !expired, expired, payload };
      } catch {
        return { valid: false, expired: false, payload: null };
      }
    },

    getMockRooms() {
      return rooms;
    },
  };
}

/**
 * Built-in LearnSpace WebRTC multi-participant mesh adapter.
 * Uses LearnSpace's own authenticated SSE + HTTP POST signalling hub with STUN/TURN ICE servers.
 * Requires zero third-party API keys and never records audio or video.
 */
export function createBuiltInWebRtcAdapter(env: Env): RtcProviderAdapter {
  return {
    providerName: 'webrtc',

    isConfigured() {
      return true;
    },

    async createRoom(input) {
      return {
        provider: 'webrtc',
        roomName: input.roomName,
        serverUrl: 'webrtc://learnspace',
        recordingDisabled: true,
      };
    },

    async issueToken(input) {
      const signed = signWebRtcRoomToken(env.JWT_SECRET, {
        roomName: input.roomName,
        identity: input.identity,
        name: input.name,
        canPublishAudio: input.canPublishAudio,
        canPublishVideo: input.canPublishVideo,
        canPublishScreen: input.canPublishScreen,
        isModerator: input.isModerator,
        ttlSeconds: input.ttlSeconds,
      });
      return {
        provider: 'webrtc',
        serverUrl: 'webrtc://learnspace',
        roomName: input.roomName,
        token: signed.token,
        expiresAt: signed.expiresAt,
        ttlSeconds: signed.ttlSeconds,
        iceServers: buildIceServers(env),
      };
    },

    async endRoom() {
      // Room teardown is coordinated directly with WebRtcSignalingHub in rooms.service.ts
    },

    async listParticipants() {
      return [];
    },

    async removeParticipant() {
      // Peer removal is coordinated directly with WebRtcSignalingHub in rooms.service.ts
    },

    async checkHealth() {
      const turnConfigured = hasTurnServerConfigured(env);
      const iceCount = buildIceServers(env).length;
      return {
        provider: 'webrtc',
        overall: 'healthy',
        checkedAt: new Date().toISOString(),
        envVars: [
          { name: 'RTC_PROVIDER', present: Boolean(env.RTC_PROVIDER), required: false },
          { name: 'WEBRTC_TURN_URLS', present: Boolean(env.WEBRTC_TURN_URLS), required: false },
        ],
        urlCheck: {
          status: 'ok',
          valid: true,
          normalizedHost: 'learnspace-webrtc-signaling',
          detail: turnConfigured
            ? `Built-in WebRTC signalling active with ${iceCount} STUN + TURN ICE server entries.`
            : `Built-in WebRTC signalling active with ${iceCount} STUN servers (add WEBRTC_TURN_URLS for symmetric-NAT cellular fallback).`,
        },
        authCheck: {
          status: 'ok',
          latencyMs: 1,
          detail: 'Short-lived HMAC room signalling tokens active (recording disabled by design).',
        },
        roundTripCheck: {
          status: 'ok',
          latencyMs: 1,
          detail: 'Built-in WebRTC room & signalling hub ready.',
        },
      };
    },
  };
}

/**
 * Resilient LiveKit adapter with automatic built-in WebRTC fallback.
 * Uses LiveKit Cloud whenever credentials are valid; if LiveKit is unconfigured or rejects credentials
 * (e.g. HTTP 401), logs the real LiveKit error for admins and seamlessly falls back to LearnSpace's
 * built-in WebRTC mesh so students never hit "Rooms are temporarily unavailable".
 */
export function createResilientLiveKitAdapter(env: Env, logger: Logger): RtcProviderAdapter {
  const livekit = createLiveKitAdapter(env, logger);
  const webrtc = createBuiltInWebRtcAdapter(env);
  const fallbackRoomNames = new Set<string>();

  return {
    providerName: 'livekit',

    isConfigured() {
      return true;
    },

    async createRoom(input) {
      if (livekit.isConfigured()) {
        try {
          const info = await livekit.createRoom(input);
          fallbackRoomNames.delete(input.roomName);
          return info;
        } catch (err) {
          logger.warn(
            {
              requestId: input.requestId,
              roomName: input.roomName,
              reason: err instanceof RtcUnavailableError ? err.reason : String(err),
            },
            'LiveKit createRoom failed; falling back seamlessly to built-in WebRTC signalling',
          );
        }
      }
      fallbackRoomNames.add(input.roomName);
      return webrtc.createRoom(input);
    },

    async issueToken(input) {
      if (
        input.preferredProvider === 'webrtc' ||
        fallbackRoomNames.has(input.roomName) ||
        !livekit.isConfigured()
      ) {
        return webrtc.issueToken(input);
      }
      try {
        return await livekit.issueToken(input);
      } catch (err) {
        logger.warn(
          {
            requestId: input.requestId,
            roomName: input.roomName,
            reason: err instanceof RtcUnavailableError ? err.reason : String(err),
          },
          'LiveKit issueToken failed; falling back to built-in WebRTC token',
        );
        fallbackRoomNames.add(input.roomName);
        return webrtc.issueToken(input);
      }
    },

    async endRoom(roomName) {
      if (fallbackRoomNames.delete(roomName)) {
        await webrtc.endRoom(roomName);
        return;
      }
      await livekit.endRoom(roomName);
    },

    async listParticipants(roomName) {
      if (fallbackRoomNames.has(roomName)) {
        return webrtc.listParticipants(roomName);
      }
      return livekit.listParticipants(roomName);
    },

    async removeParticipant(roomName, identity) {
      if (fallbackRoomNames.has(roomName)) {
        await webrtc.removeParticipant(roomName, identity);
        return;
      }
      await livekit.removeParticipant(roomName, identity);
    },

    async muteParticipantAudio(roomName, identity, muted) {
      if (!fallbackRoomNames.has(roomName) && livekit.muteParticipantAudio) {
        await livekit.muteParticipantAudio(roomName, identity, muted);
      }
    },

    async muteParticipantTrack(roomName, identity, source, muted) {
      if (!fallbackRoomNames.has(roomName) && livekit.muteParticipantTrack) {
        await livekit.muteParticipantTrack(roomName, identity, source, muted);
      }
    },

    async checkHealth(options) {
      const report = await livekit.checkHealth(options);
      if (report.overall === 'unhealthy') {
        return {
          ...report,
          overall: 'degraded',
          fallbackActive: true,
          roundTripCheck: {
            ...report.roundTripCheck,
            hint: 'Built-in WebRTC study rooms are active as an automatic fallback while LiveKit credentials are fixed.',
          },
        };
      }
      return report;
    },
  };
}

export function createRtcAdapter(env: Env, logger: Logger): RtcProviderAdapter {
  if (env.RTC_PROVIDER === 'mock') {
    return createMockRtcAdapter(env.JWT_SECRET);
  }
  if (env.RTC_PROVIDER === 'webrtc') {
    return createBuiltInWebRtcAdapter(env);
  }
  if (env.RTC_PROVIDER === 'daily') {
    return createDailyAdapter(env, logger);
  }
  if (env.RTC_PROVIDER === 'none') {
    return {
      providerName: 'none',
      isConfigured: () => false,
      createRoom: async () => {
        throw new RtcUnavailableError('RTC_PROVIDER is set to "none"', { category: 'disabled' });
      },
      issueToken: async () => {
        throw new RtcUnavailableError('RTC_PROVIDER is set to "none"', { category: 'disabled' });
      },
      endRoom: async () => undefined,
      listParticipants: async () => [],
      removeParticipant: async () => undefined,
      checkHealth: async () => ({
        provider: 'none',
        overall: 'unhealthy',
        checkedAt: new Date().toISOString(),
        envVars: [{ name: 'RTC_PROVIDER', present: true, required: true }],
        urlCheck: {
          status: 'fail',
          valid: false,
          normalizedHost: null,
          detail: 'RTC_PROVIDER is set to "none". Set RTC_PROVIDER=webrtc or RTC_PROVIDER=livekit.',
          category: 'disabled',
        },
        authCheck: { status: 'skipped', detail: 'Provider disabled.' },
        roundTripCheck: { status: 'skipped', detail: 'Provider disabled.' },
      }),
    };
  }
  return createResilientLiveKitAdapter(env, logger);
}
