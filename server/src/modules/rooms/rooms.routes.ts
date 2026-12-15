import { Router } from 'express';
import type { Env } from '../../config/env';
import { requireAuth, requireVerified } from '../../middleware/auth';
import { createRateLimiter } from '../../middleware/rateLimit';
import { asyncHandler, validate } from '../../middleware/validate';
import {
  createRoomSessionSchema,
  groupIdParamSchema,
  heartbeatRoomBodySchema,
  joinRoomBodySchema,
  refreshTokenBodySchema,
  roomEndBodySchema,
  roomIdParamSchema,
  roomLockBodySchema,
  roomModerateMediaSchema,
  roomMuteParticipantSchema,
  roomRemoveParticipantSchema,
  roomReportBodySchema,
  sessionIdParamSchema,
  webrtcSignalBodySchema,
} from './rooms.schemas';
import type { RoomsService } from './rooms.service';

export interface RoomsRouterDeps {
  rooms: RoomsService;
  env: Env;
  isEmailVerified: (userId: string) => Promise<boolean>;
}

/**
 * Student-facing study room routes (mounted under /api/v1).
 * Note: Intentionally exposes ZERO recording, transcript, or guest/1:1 call endpoints.
 */
export function roomsRouter({ rooms, env, isEmailVerified }: RoomsRouterDeps): Router {
  const router = Router();
  const auth = requireAuth(env.JWT_SECRET);
  const verified = requireVerified(isEmailVerified);

  const joinLimiter = createRateLimiter({
    windowMs: 60_000,
    limit: 12,
    keyGenerator: (req) => `room-join:${req.user?.id ?? req.ip ?? 'unknown'}`,
    skip: () => env.NODE_ENV === 'test',
  });

  const actionLimiter = createRateLimiter({
    windowMs: 60_000,
    limit: 40,
    keyGenerator: (req) => `room-action:${req.user?.id ?? req.ip ?? 'unknown'}`,
    skip: () => env.NODE_ENV === 'test',
  });

  const signalLimiter = createRateLimiter({
    windowMs: 60_000,
    limit: 300,
    keyGenerator: (req) => `room-signal:${req.user?.id ?? req.ip ?? 'unknown'}`,
    skip: () => env.NODE_ENV === 'test',
  });

  // Group live room status (members only)
  router.get(
    '/community/groups/:groupId/room',
    auth,
    verified,
    validate({ params: groupIdParamSchema }),
    asyncHandler(async (req, res) => {
      const { groupId } = req.params as { groupId: string };
      const status = await rooms.getGroupRoomStatus(req.user!.id, groupId);
      res.json(status);
    }),
  );

  // Join or start a group's live study room (returns short-lived RTC token)
  router.post(
    '/community/groups/:groupId/room/join',
    auth,
    verified,
    joinLimiter,
    validate({ params: groupIdParamSchema, body: joinRoomBodySchema }),
    asyncHandler(async (req, res) => {
      const { groupId } = req.params as { groupId: string };
      const result = await rooms.joinOrStartRoom(req.user!.id, groupId, req.body, req.requestId);
      res.status(200).json(result);
    }),
  );

  // Refresh short-lived room token before expiry
  router.post(
    '/community/rooms/:roomId/token',
    auth,
    verified,
    joinLimiter,
    validate({ params: roomIdParamSchema, body: refreshTokenBodySchema }),
    asyncHandler(async (req, res) => {
      const { roomId } = req.params as { roomId: string };
      const result = await rooms.refreshRoomToken(req.user!.id, roomId, req.body, req.requestId);
      res.json(result);
    }),
  );

  // Periodic heartbeat to track minutes, hand-raise state & presence
  router.post(
    '/community/rooms/:roomId/heartbeat',
    auth,
    verified,
    actionLimiter,
    validate({ params: roomIdParamSchema, body: heartbeatRoomBodySchema }),
    asyncHandler(async (req, res) => {
      const { roomId } = req.params as { roomId: string };
      const result = await rooms.heartbeatRoom(req.user!.id, roomId, req.body);
      res.json(result);
    }),
  );

  // Leave room
  router.post(
    '/community/rooms/:roomId/leave',
    auth,
    verified,
    validate({ params: roomIdParamSchema }),
    asyncHandler(async (req, res) => {
      const { roomId } = req.params as { roomId: string };
      const result = await rooms.leaveRoom(req.user!.id, roomId);
      res.json(result);
    }),
  );

  // Authenticated WebRTC signalling SSE stream (uses short-lived HMAC room token)
  router.get(
    '/community/rooms/:roomId/signals/stream',
    validate({ params: roomIdParamSchema }),
    asyncHandler(async (req, res) => {
      const { roomId } = req.params as { roomId: string };
      const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
      const bearer = req.header('authorization')?.startsWith('Bearer ')
        ? req.header('authorization')!.slice(7).trim()
        : '';
      const token = queryToken || bearer;
      const authorized = await rooms.authorizeSignalingStream(roomId, token);

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const unsubscribe = authorized.signaling.subscribe(
        authorized.roomId,
        authorized.userId,
        authorized.name,
        res,
      );
      req.on('close', () => {
        unsubscribe();
      });
    }),
  );

  // Authenticated WebRTC signal relay (SDP offers/answers, ICE candidates, media state)
  router.post(
    '/community/rooms/:roomId/signals',
    auth,
    verified,
    signalLimiter,
    validate({ params: roomIdParamSchema, body: webrtcSignalBodySchema }),
    asyncHandler(async (req, res) => {
      const { roomId } = req.params as { roomId: string };
      const result = await rooms.relayWebRtcSignal(req.user!.id, roomId, req.body);
      res.json(result);
    }),
  );

  // Moderator: mute/unmute participant audio
  router.post(
    '/community/rooms/:roomId/mute',
    auth,
    verified,
    actionLimiter,
    validate({ params: roomIdParamSchema, body: roomMuteParticipantSchema }),
    asyncHandler(async (req, res) => {
      const { roomId } = req.params as { roomId: string };
      const { userId, muted } = req.body as { userId: string; muted: boolean };
      const result = await rooms.moderateMuteParticipant(req.user!.id, roomId, userId, muted);
      res.json(result);
    }),
  );

  // Moderator: turn off a participant's microphone, camera, or screen share
  router.post(
    '/community/rooms/:roomId/moderate-media',
    auth,
    verified,
    actionLimiter,
    validate({ params: roomIdParamSchema, body: roomModerateMediaSchema }),
    asyncHandler(async (req, res) => {
      const { roomId } = req.params as { roomId: string };
      const { userId, source, muted } = req.body as {
        userId: string;
        source: 'audio' | 'camera' | 'screen_share';
        muted: boolean;
      };
      const result = await rooms.moderateParticipantMedia(
        req.user!.id,
        roomId,
        userId,
        source,
        muted,
      );
      res.json(result);
    }),
  );

  // Moderator: remove & optionally ban participant from group's rooms
  router.post(
    '/community/rooms/:roomId/remove',
    auth,
    verified,
    actionLimiter,
    validate({ params: roomIdParamSchema, body: roomRemoveParticipantSchema }),
    asyncHandler(async (req, res) => {
      const { roomId } = req.params as { roomId: string };
      const { userId, reason, ban } = req.body as {
        userId: string;
        reason?: string;
        ban: boolean;
      };
      const result = await rooms.moderateRemoveParticipant(
        req.user!.id,
        roomId,
        userId,
        reason,
        ban,
      );
      res.json(result);
    }),
  );

  // Moderator: lock/unlock room
  router.post(
    '/community/rooms/:roomId/lock',
    auth,
    verified,
    actionLimiter,
    validate({ params: roomIdParamSchema, body: roomLockBodySchema }),
    asyncHandler(async (req, res) => {
      const { roomId } = req.params as { roomId: string };
      const { locked } = req.body as { locked: boolean };
      const result = await rooms.moderateLockRoom(req.user!.id, roomId, locked);
      res.json(result);
    }),
  );

  // Moderator: end room for everyone
  router.post(
    '/community/rooms/:roomId/end',
    auth,
    verified,
    actionLimiter,
    validate({ params: roomIdParamSchema, body: roomEndBodySchema }),
    asyncHandler(async (req, res) => {
      const { roomId } = req.params as { roomId: string };
      const { reason } = req.body as { reason?: string };
      const result = await rooms.moderateEndRoom(req.user!.id, roomId, reason);
      res.json(result);
    }),
  );

  // In-room safety report (+ optional block)
  router.post(
    '/community/rooms/:roomId/report',
    auth,
    verified,
    actionLimiter,
    validate({ params: roomIdParamSchema, body: roomReportBodySchema }),
    asyncHandler(async (req, res) => {
      const { roomId } = req.params as { roomId: string };
      const result = await rooms.reportInRoom(req.user!.id, roomId, req.body);
      res.status(201).json(result);
    }),
  );

  // Scheduled study sessions for a group
  router.get(
    '/community/groups/:groupId/sessions',
    auth,
    verified,
    validate({ params: groupIdParamSchema }),
    asyncHandler(async (req, res) => {
      const { groupId } = req.params as { groupId: string };
      const result = await rooms.listGroupSessions(req.user!.id, groupId);
      res.json(result);
    }),
  );

  router.post(
    '/community/groups/:groupId/sessions',
    auth,
    verified,
    actionLimiter,
    validate({ params: groupIdParamSchema, body: createRoomSessionSchema }),
    asyncHandler(async (req, res) => {
      const { groupId } = req.params as { groupId: string };
      const result = await rooms.createScheduledSession(req.user!.id, groupId, req.body);
      res.status(201).json(result);
    }),
  );

  router.delete(
    '/community/room-sessions/:sessionId',
    auth,
    verified,
    actionLimiter,
    validate({ params: sessionIdParamSchema }),
    asyncHandler(async (req, res) => {
      const { sessionId } = req.params as { sessionId: string };
      const result = await rooms.cancelScheduledSession(req.user!.id, sessionId);
      res.json(result);
    }),
  );

  // Upcoming scheduled sessions across all groups the student belongs to (for Planner & Notifications)
  router.get(
    '/community/room-sessions/upcoming',
    auth,
    verified,
    asyncHandler(async (req, res) => {
      const result = await rooms.listMyUpcomingSessions(req.user!.id);
      res.json(result);
    }),
  );

  return router;
}
