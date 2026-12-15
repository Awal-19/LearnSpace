import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Response } from 'express';
import type { Env } from '../../config/env';

export interface RtcIceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface WebRtcPeerMediaState {
  audioMuted: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  screenStreamId?: string | null;
}

export interface WebRtcSignalMessage {
  type: 'offer' | 'answer' | 'ice' | 'media_state' | 'renegotiate';
  targetUserId?: string;
  sdp?: { type: 'offer' | 'answer' | 'pranswer' | 'rollback'; sdp?: string };
  candidate?: {
    candidate?: string;
    sdpMid?: string | null;
    sdpMLineIndex?: number | null;
    usernameFragment?: string | null;
  };
  mediaState?: WebRtcPeerMediaState;
}

export interface WebRtcRoomTokenPayload {
  sub: string;
  name: string;
  room: string;
  canPublishAudio: boolean;
  canPublishVideo: boolean;
  canPublishScreen: boolean;
  isModerator: boolean;
  recorder: false;
  iat: number;
  exp: number;
  jti: string;
}

const DEFAULT_STUN_SERVERS: RtcIceServerConfig[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

/**
 * Builds the ICE server configuration (public STUN + optional TURN relays from env).
 * Never echoes credentials into logs.
 */
export function buildIceServers(env: Env): RtcIceServerConfig[] {
  const servers: RtcIceServerConfig[] = [...DEFAULT_STUN_SERVERS];

  if (env.WEBRTC_TURN_URLS) {
    const urls = env.WEBRTC_TURN_URLS.split(',')
      .map((u) => u.trim())
      .filter((u) => /^(turns?|stuns?):/i.test(u));
    if (urls.length > 0) {
      servers.push({
        urls,
        ...(env.WEBRTC_TURN_USERNAME ? { username: env.WEBRTC_TURN_USERNAME } : {}),
        ...(env.WEBRTC_TURN_CREDENTIAL ? { credential: env.WEBRTC_TURN_CREDENTIAL } : {}),
      });
    }
  }

  if (env.WEBRTC_ICE_SERVERS_JSON) {
    try {
      const parsed = JSON.parse(env.WEBRTC_ICE_SERVERS_JSON) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (
            item &&
            typeof item === 'object' &&
            'urls' in item &&
            (typeof (item as { urls?: unknown }).urls === 'string' ||
              Array.isArray((item as { urls?: unknown }).urls))
          ) {
            const entry = item as RtcIceServerConfig;
            servers.push({
              urls: entry.urls,
              ...(typeof entry.username === 'string' ? { username: entry.username } : {}),
              ...(typeof entry.credential === 'string' ? { credential: entry.credential } : {}),
            });
          }
        }
      }
    } catch {
      // Ignore malformed custom JSON and keep default STUN servers operational
    }
  }

  return servers;
}

export function hasTurnServerConfigured(env: Env): boolean {
  const servers = buildIceServers(env);
  return servers.some((s) => {
    const list = Array.isArray(s.urls) ? s.urls : [s.urls];
    return list.some((u) => /^turns?:/i.test(u));
  });
}

function tokenSigningKey(secret: string): string {
  return `${secret}:learnspace-webrtc-room-v1`;
}

export function signWebRtcRoomToken(
  secret: string,
  input: {
    roomName: string;
    identity: string;
    name: string;
    canPublishAudio: boolean;
    canPublishVideo: boolean;
    canPublishScreen: boolean;
    isModerator: boolean;
    ttlSeconds: number;
  },
): { token: string; expiresAt: string; ttlSeconds: number } {
  const ttlSeconds = Math.max(120, Math.min(600, Math.round(input.ttlSeconds)));
  const nowSec = Math.floor(Date.now() / 1000);
  const exp = nowSec + ttlSeconds;
  const payload: WebRtcRoomTokenPayload = {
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
    jti: randomBytes(10).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', tokenSigningKey(secret)).update(encoded).digest('base64url');
  return {
    token: `${encoded}.${sig}`,
    expiresAt: new Date(exp * 1000).toISOString(),
    ttlSeconds,
  };
}

export function verifyWebRtcRoomToken(
  secret: string,
  token: string,
): { valid: boolean; expired: boolean; payload: WebRtcRoomTokenPayload | null } {
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false, expired: false, payload: null };
  const [encoded, sig] = parts;
  if (!encoded || !sig) return { valid: false, expired: false, payload: null };

  const expected = createHmac('sha256', tokenSigningKey(secret))
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, expired: false, payload: null };
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as WebRtcRoomTokenPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || nowSec >= payload.exp) {
      return { valid: false, expired: true, payload };
    }
    return { valid: true, expired: false, payload };
  } catch {
    return { valid: false, expired: false, payload: null };
  }
}

interface SignalingPeer {
  userId: string;
  name: string;
  res: Response;
  connectedAt: number;
  mediaState: WebRtcPeerMediaState;
}

interface QueuedSignal {
  event: string;
  data: Record<string, unknown>;
  expiresAt: number;
}

const SIGNAL_QUEUE_TTL_MS = 25_000;
const SIGNAL_QUEUE_MAX = 64;

export interface WebRtcSignalingHub {
  subscribe(roomId: string, userId: string, name: string, res: Response): () => void;
  relaySignal(
    roomId: string,
    fromUserId: string,
    fromName: string,
    message: WebRtcSignalMessage,
  ): { delivered: boolean; queued: boolean };
  disconnectPeer(roomId: string, userId: string, reason?: string): void;
  endRoom(roomId: string, reason?: string): void;
  getConnectedPeers(
    roomId: string,
  ): Array<{ userId: string; name: string; mediaState: WebRtcPeerMediaState }>;
}

/**
 * Authenticated, room-scoped WebRTC signalling hub over Server-Sent Events + HTTP POST.
 * Buffers short-lived SDP/ICE signals for peers that are mid-connect so handshakes never drop.
 */
export function createWebRtcSignalingHub(): WebRtcSignalingHub {
  const rooms = new Map<string, Map<string, SignalingPeer>>();
  const pendingQueues = new Map<string, QueuedSignal[]>();

  function writeSse(res: Response, event: string, data: unknown) {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  function queueKey(roomId: string, userId: string): string {
    return `${roomId}:${userId}`;
  }

  function enqueue(
    roomId: string,
    targetUserId: string,
    event: string,
    data: Record<string, unknown>,
  ) {
    const key = queueKey(roomId, targetUserId);
    const now = Date.now();
    const list = (pendingQueues.get(key) ?? []).filter((item) => item.expiresAt > now);
    list.push({ event, data, expiresAt: now + SIGNAL_QUEUE_TTL_MS });
    if (list.length > SIGNAL_QUEUE_MAX) {
      list.splice(0, list.length - SIGNAL_QUEUE_MAX);
    }
    pendingQueues.set(key, list);
  }

  return {
    subscribe(roomId, userId, name, res) {
      let roomMap = rooms.get(roomId);
      if (!roomMap) {
        roomMap = new Map();
        rooms.set(roomId, roomMap);
      }

      const prev = roomMap.get(userId);
      const isReconnect = Boolean(prev);
      if (prev && !prev.res.writableEnded) {
        try {
          prev.res.end();
        } catch {
          // ignore stale close error
        }
      }

      const peer: SignalingPeer = {
        userId,
        name,
        res,
        connectedAt: Date.now(),
        mediaState: prev?.mediaState ?? {
          audioMuted: true,
          videoEnabled: false,
          screenSharing: false,
          screenStreamId: null,
        },
      };
      roomMap.set(userId, peer);

      // 1. Send current peer roster immediately to the newly connected participant
      const otherPeers = Array.from(roomMap.values())
        .filter((p) => p.userId !== userId)
        .map((p) => ({
          userId: p.userId,
          name: p.name,
          mediaState: p.mediaState,
        }));
      writeSse(res, 'webrtc_peers', {
        roomId,
        selfUserId: userId,
        peers: otherPeers,
      });

      // 2. Flush any buffered offers / ICE candidates waiting for this peer
      const qKey = queueKey(roomId, userId);
      const queued = pendingQueues.get(qKey);
      if (queued && queued.length > 0) {
        const now = Date.now();
        for (const item of queued) {
          if (item.expiresAt > now) {
            writeSse(res, item.event, item.data);
          }
        }
        pendingQueues.delete(qKey);
      }

      // 3. Announce join (or reconnect) to all other connected peers in this room
      for (const other of roomMap.values()) {
        if (other.userId === userId) continue;
        writeSse(other.res, 'webrtc_peer_joined', {
          roomId,
          userId,
          name,
          reconnect: isReconnect,
          mediaState: peer.mediaState,
        });
      }

      const heartbeat = setInterval(() => {
        if (!res.writableEnded) {
          res.write(`: webrtc-ping ${Date.now()}\n\n`);
        }
      }, 20_000);
      heartbeat.unref();

      return () => {
        clearInterval(heartbeat);
        const currentRoom = rooms.get(roomId);
        if (!currentRoom) return;
        // Only remove if this exact SSE connection is still the active socket for userId
        if (currentRoom.get(userId) !== peer) return;
        currentRoom.delete(userId);
        if (currentRoom.size === 0) {
          rooms.delete(roomId);
        } else {
          for (const other of currentRoom.values()) {
            writeSse(other.res, 'webrtc_peer_left', {
              roomId,
              userId,
              name,
            });
          }
        }
      };
    },

    relaySignal(roomId, fromUserId, fromName, message) {
      const roomMap = rooms.get(roomId);
      const sender = roomMap?.get(fromUserId);
      if (message.type === 'media_state' && message.mediaState) {
        if (sender) {
          sender.mediaState = {
            audioMuted: Boolean(message.mediaState.audioMuted),
            videoEnabled: Boolean(message.mediaState.videoEnabled),
            screenSharing: Boolean(message.mediaState.screenSharing),
            screenStreamId: message.mediaState.screenStreamId ?? null,
          };
        }
        const payload = {
          roomId,
          fromUserId,
          fromName,
          type: 'media_state',
          mediaState: message.mediaState,
          at: Date.now(),
        };
        if (roomMap) {
          for (const other of roomMap.values()) {
            if (other.userId !== fromUserId) {
              writeSse(other.res, 'webrtc_signal', payload);
            }
          }
        }
        return { delivered: true, queued: false };
      }

      if (!message.targetUserId || message.targetUserId === fromUserId) {
        return { delivered: false, queued: false };
      }

      const payload: Record<string, unknown> = {
        roomId,
        fromUserId,
        fromName,
        type: message.type,
        ...(message.sdp ? { sdp: message.sdp } : {}),
        ...(message.candidate ? { candidate: message.candidate } : {}),
        ...(message.mediaState ? { mediaState: message.mediaState } : {}),
        at: Date.now(),
      };

      const target = roomMap?.get(message.targetUserId);
      if (target && !target.res.writableEnded) {
        writeSse(target.res, 'webrtc_signal', payload);
        return { delivered: true, queued: false };
      }

      enqueue(roomId, message.targetUserId, 'webrtc_signal', payload);
      return { delivered: false, queued: true };
    },

    disconnectPeer(roomId, userId, reason) {
      const roomMap = rooms.get(roomId);
      if (!roomMap) return;
      const peer = roomMap.get(userId);
      if (!peer) return;
      writeSse(peer.res, 'webrtc_kicked', {
        roomId,
        reason: reason ?? 'Removed from study room',
      });
      roomMap.delete(userId);
      if (!peer.res.writableEnded) {
        try {
          peer.res.end();
        } catch {
          // ignore
        }
      }
      if (roomMap.size === 0) {
        rooms.delete(roomId);
      } else {
        for (const other of roomMap.values()) {
          writeSse(other.res, 'webrtc_peer_left', { roomId, userId, name: peer.name });
        }
      }
    },

    endRoom(roomId, reason) {
      const roomMap = rooms.get(roomId);
      if (!roomMap) return;
      for (const peer of roomMap.values()) {
        writeSse(peer.res, 'webrtc_room_ended', {
          roomId,
          reason: reason ?? 'Study room ended',
        });
        if (!peer.res.writableEnded) {
          try {
            peer.res.end();
          } catch {
            // ignore
          }
        }
        pendingQueues.delete(queueKey(roomId, peer.userId));
      }
      rooms.delete(roomId);
    },

    getConnectedPeers(roomId) {
      const roomMap = rooms.get(roomId);
      if (!roomMap) return [];
      return Array.from(roomMap.values()).map((p) => ({
        userId: p.userId,
        name: p.name,
        mediaState: p.mediaState,
      }));
    },
  };
}
