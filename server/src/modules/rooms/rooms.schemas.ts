import { z } from 'zod';

export const groupIdParamSchema = z.object({
  groupId: z.string().uuid('Invalid study group id'),
});

export const roomIdParamSchema = z.object({
  roomId: z.string().uuid('Invalid room id'),
});

export const sessionIdParamSchema = z.object({
  sessionId: z.string().uuid('Invalid session id'),
});

export const joinRoomBodySchema = z
  .object({
    mode: z.enum(['audio', 'video']).default('audio'),
    acceptRules: z.boolean().optional(),
  })
  .strict();

export const refreshTokenBodySchema = z
  .object({
    mode: z.enum(['audio', 'video']).optional(),
  })
  .strict();

export const heartbeatRoomBodySchema = z
  .object({
    usedVideo: z.boolean().optional(),
    cameraEnabled: z.boolean().optional(),
    screenSharing: z.boolean().optional(),
    handRaised: z.boolean().optional(),
  })
  .strict();

export const roomMuteParticipantSchema = z
  .object({
    userId: z.string().uuid('Invalid participant user id'),
    muted: z.boolean().default(true),
  })
  .strict();

export const roomModerateMediaSchema = z
  .object({
    userId: z.string().uuid('Invalid participant user id'),
    source: z.enum(['audio', 'camera', 'screen_share']),
    muted: z.boolean().default(true),
  })
  .strict();

export const roomRemoveParticipantSchema = z
  .object({
    userId: z.string().uuid('Invalid participant user id'),
    reason: z.string().trim().max(400).optional(),
    ban: z.boolean().default(true),
  })
  .strict();

export const roomLockBodySchema = z
  .object({
    locked: z.boolean(),
  })
  .strict();

export const roomEndBodySchema = z
  .object({
    reason: z.string().trim().max(240).optional(),
  })
  .strict();

export const roomReportBodySchema = z
  .object({
    targetUserId: z.string().uuid('Invalid reported user id'),
    reason: z.enum([
      'harassment',
      'inappropriate_audio_video',
      'recording_without_consent',
      'sharing_private_details',
      'spam_disruption',
      'other',
    ]),
    note: z.string().trim().max(400).optional(),
    alsoBlock: z.boolean().optional(),
  })
  .strict();

export const createRoomSessionSchema = z
  .object({
    title: z.string().trim().min(2, 'Title is required').max(160),
    courseId: z.string().uuid().optional().nullable(),
    courseLabel: z.string().trim().max(120).optional().nullable(),
    description: z.string().trim().max(600).optional().nullable(),
    startsAt: z.string().datetime('Provide a valid ISO date/time'),
    durationMinutes: z.coerce.number().int().min(15).max(240).default(60),
    reminderMinutes: z.coerce.number().int().min(5).max(1440).default(15),
  })
  .strict();

export const adminUpdateRoomSettingsSchema = z
  .object({
    featureUniVoiceRooms: z.boolean().optional(),
    featureUniVideoRooms: z.boolean().optional(),
    featureUniScreenShare: z.boolean().optional(),
    featureShsVoiceRooms: z.boolean().optional(),
    featureShsVideoRooms: z.boolean().optional(),
    roomMaxAudioParticipants: z.coerce.number().int().min(2).max(50).optional(),
    roomMaxVideoParticipants: z.coerce.number().int().min(2).max(20).optional(),
    roomDailyUserMinutes: z.coerce.number().int().min(15).max(600).optional(),
    roomDailyUserVideoMinutes: z.coerce.number().int().min(5).max(360).optional(),
    roomMonthlyMinutesCap: z.coerce.number().int().min(500).max(2_000_000).optional(),
    roomMonthlyVideoMinutesCap: z.coerce.number().int().min(100).max(1_000_000).optional(),
    roomLogRetentionDays: z.coerce.number().int().min(7).max(90).optional(),
  })
  .strict();

export const adminEndRoomSchema = z
  .object({
    reason: z.string().trim().min(3).max(240),
  })
  .strict();

export const adminSuspendRoomUserSchema = z
  .object({
    userId: z.string().uuid('Invalid user id'),
    durationHours: z.coerce
      .number()
      .int()
      .min(1)
      .max(24 * 365)
      .default(24 * 7),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export const adminUnsuspendRoomUserSchema = z
  .object({
    userId: z.string().uuid('Invalid user id'),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export const webrtcSignalBodySchema = z
  .object({
    type: z.enum(['offer', 'answer', 'ice', 'media_state', 'renegotiate']),
    targetUserId: z.string().uuid('Invalid target participant id').optional(),
    sdp: z
      .object({
        type: z.enum(['offer', 'answer', 'pranswer', 'rollback']),
        sdp: z.string().max(65_536).optional(),
      })
      .optional(),
    candidate: z
      .object({
        candidate: z.string().max(4_096).optional(),
        sdpMid: z.string().max(128).nullable().optional(),
        sdpMLineIndex: z.number().int().min(0).max(128).nullable().optional(),
        usernameFragment: z.string().max(256).nullable().optional(),
      })
      .optional(),
    mediaState: z
      .object({
        audioMuted: z.boolean(),
        videoEnabled: z.boolean(),
        screenSharing: z.boolean(),
        screenStreamId: z.string().max(128).nullable().optional(),
      })
      .optional(),
  })
  .strict();

export type JoinRoomInput = z.infer<typeof joinRoomBodySchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenBodySchema>;
export type HeartbeatRoomInput = z.infer<typeof heartbeatRoomBodySchema>;
export type CreateRoomSessionInput = z.infer<typeof createRoomSessionSchema>;
export type AdminUpdateRoomSettingsInput = z.infer<typeof adminUpdateRoomSettingsSchema>;
export type WebRtcSignalInput = z.infer<typeof webrtcSignalBodySchema>;
