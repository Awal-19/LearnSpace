import { createHmac, randomBytes } from 'node:crypto';
import type { Logger } from 'pino';
import type { Env } from '../../config/env';

export interface CreateRtcRoomInput {
  roomName: string;
  maxParticipants: number;
  emptyTimeoutSeconds?: number;
  metadata?: Record<string, unknown>;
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
}

export interface RtcIssuedToken {
  provider: string;
  serverUrl: string;
  roomName: string;
  token: string;
  expiresAt: string;
  ttlSeconds: number;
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

/**
 * Provider-agnostic RTC adapter interface.
 * LearnSpace never implements raw WebRTC signalling and never exposes recording/egress APIs.
 * Swapping between LiveKit Cloud, self-hosted LiveKit, Daily.co, or Mock requires only changing RTC_PROVIDER.
 */
export interface RtcProviderAdapter {
  readonly providerName: 'livekit' | 'daily' | 'mock' | 'none';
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
}

export class RtcUnavailableError extends Error {
  constructor(message = 'Live study rooms are temporarily unavailable.') {
    super(message);
    this.name = 'RtcUnavailableError';
  }
}

/**
 * LiveKit Cloud / self-hosted LiveKit adapter.
 * Uses `livekit-server-sdk` lazily imported so builds & mock tests stay lightweight.
 * Recording/Egress is intentionally never configured or callable.
 */
export function createLiveKitAdapter(env: Env, logger: Logger): RtcProviderAdapter {
  const wsUrl = env.LIVEKIT_URL?.trim() ?? '';
  const apiKey = env.LIVEKIT_API_KEY?.trim() ?? '';
  const apiSecret = env.LIVEKIT_API_SECRET?.trim() ?? '';

  function toHttpHost(rawUrl: string): string {
    return rawUrl.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://');
  }

  async function loadSdk() {
    return import('livekit-server-sdk');
  }

  return {
    providerName: 'livekit',

    isConfigured() {
      return Boolean(wsUrl && apiKey && apiSecret);
    },

    async createRoom(input) {
      if (!this.isConfigured()) {
        throw new RtcUnavailableError();
      }
      try {
        const { RoomServiceClient } = await loadSdk();
        const client = new RoomServiceClient(toHttpHost(wsUrl), apiKey, apiSecret);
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
        logger.error({ err, roomName: input.roomName }, 'LiveKit createRoom failed');
        throw new RtcUnavailableError();
      }
    },

    async issueToken(input) {
      if (!this.isConfigured()) {
        throw new RtcUnavailableError();
      }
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
        logger.error({ err, roomName: input.roomName }, 'LiveKit issueToken failed');
        throw new RtcUnavailableError();
      }
    },

    async endRoom(roomName) {
      if (!this.isConfigured()) return;
      try {
        const { RoomServiceClient } = await loadSdk();
        const client = new RoomServiceClient(toHttpHost(wsUrl), apiKey, apiSecret);
        await client.deleteRoom(roomName);
      } catch (err) {
        logger.warn({ err, roomName }, 'LiveKit endRoom failed (room may already be closed)');
      }
    },

    async listParticipants(roomName) {
      if (!this.isConfigured()) return [];
      try {
        const { RoomServiceClient } = await loadSdk();
        const client = new RoomServiceClient(toHttpHost(wsUrl), apiKey, apiSecret);
        const rows = await client.listParticipants(roomName);
        return rows.map((p) => ({
          identity: p.identity,
          name: p.name || p.identity,
          joinedAt: Number(p.joinedAt ?? 0) * 1000,
        }));
      } catch (err) {
        logger.warn({ err, roomName }, 'LiveKit listParticipants failed');
        return [];
      }
    },

    async removeParticipant(roomName, identity) {
      if (!this.isConfigured()) return;
      try {
        const { RoomServiceClient } = await loadSdk();
        const client = new RoomServiceClient(toHttpHost(wsUrl), apiKey, apiSecret);
        await client.removeParticipant(roomName, identity);
      } catch (err) {
        logger.warn({ err, roomName, identity }, 'LiveKit removeParticipant failed');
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
        const client = new RoomServiceClient(toHttpHost(wsUrl), apiKey, apiSecret);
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
        logger.warn({ err, roomName, identity, source }, 'LiveKit muteParticipantTrack failed');
      }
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
      throw new Error(`Daily API ${res.status}: ${text.slice(0, 200)}`);
    }
    return (await res.json()) as T;
  }

  return {
    providerName: 'daily',

    isConfigured() {
      return Boolean(apiKey && domain);
    },

    async createRoom(input) {
      if (!this.isConfigured()) throw new RtcUnavailableError();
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
        logger.error({ err, roomName: input.roomName }, 'Daily createRoom failed');
        throw new RtcUnavailableError();
      }
    },

    async issueToken(input) {
      if (!this.isConfigured()) throw new RtcUnavailableError();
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
        logger.error({ err, roomName: input.roomName }, 'Daily issueToken failed');
        throw new RtcUnavailableError();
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
  };
}

/**
 * In-memory mock RTC adapter for automated tests & local development without provider credentials.
 * Generates signed short-lived tokens with verifiable expiration and tracks active mock rooms/participants.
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

export function createRtcAdapter(env: Env, logger: Logger): RtcProviderAdapter {
  if (env.RTC_PROVIDER === 'mock') {
    return createMockRtcAdapter(env.JWT_SECRET);
  }
  if (env.RTC_PROVIDER === 'daily') {
    return createDailyAdapter(env, logger);
  }
  if (env.RTC_PROVIDER === 'none') {
    return {
      providerName: 'none',
      isConfigured: () => false,
      createRoom: async () => {
        throw new RtcUnavailableError();
      },
      issueToken: async () => {
        throw new RtcUnavailableError();
      },
      endRoom: async () => undefined,
      listParticipants: async () => [],
      removeParticipant: async () => undefined,
    };
  }
  return createLiveKitAdapter(env, logger);
}
