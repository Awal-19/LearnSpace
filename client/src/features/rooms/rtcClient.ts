export type MediaFailureKind =
  | 'permission_denied'
  | 'no_device'
  | 'insecure_context'
  | 'unsupported_browser'
  | 'connection_failed';

export interface MediaFailureInfo {
  kind: MediaFailureKind;
  title: string;
  message: string;
  steps?: Array<{ platform: string; instruction: string }>;
}

export interface LiveRtcParticipant {
  identity: string;
  name: string;
  isLocal: boolean;
  isSpeaking: boolean;
  audioMuted: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  connectionQuality: 'excellent' | 'good' | 'poor' | 'unknown';
  videoElementTrack?: {
    attach: (el: HTMLMediaElement) => HTMLMediaElement;
    detach: (el?: HTMLMediaElement) => HTMLMediaElement[];
  };
  screenElementTrack?: {
    attach: (el: HTMLMediaElement) => HTMLMediaElement;
    detach: (el?: HTMLMediaElement) => HTMLMediaElement[];
  };
}

export interface RtcSessionCallbacks {
  onParticipantsChanged: (participants: LiveRtcParticipant[]) => void;
  onConnectionStateChanged: (
    state: 'connecting' | 'connected' | 'reconnecting' | 'disconnected',
  ) => void;
  onPoorConnectionFallback: () => void;
  onParticipantEvent: (event: 'joined' | 'left', name: string) => void;
  onError: (info: MediaFailureInfo) => void;
}

export interface RtcClientSession {
  setMicEnabled(enabled: boolean): Promise<void>;
  setCameraEnabled(enabled: boolean): Promise<void>;
  setScreenShareEnabled(enabled: boolean): Promise<void>;
  setDataSaver(enabled: boolean): Promise<void>;
  disconnect(): Promise<void>;
}

export function classifyMediaError(
  err: unknown,
  device: 'microphone' | 'camera' | 'screen',
): MediaFailureInfo {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return {
      kind: 'insecure_context',
      title: 'Secure connection (HTTPS) required',
      message:
        'Live voice and video rooms require an HTTPS page so your browser can access your microphone safely.',
    };
  }
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return {
      kind: 'unsupported_browser',
      title: 'Browser not supported for live rooms',
      message:
        'Please update to the latest version of Chrome, Safari, Edge, or Firefox to join live study rooms.',
    };
  }

  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = `${name} ${msg}`.toLowerCase();

  if (lower.includes('notallowed') || lower.includes('permission') || lower.includes('denied')) {
    const label =
      device === 'camera' ? 'Camera' : device === 'screen' ? 'Screen sharing' : 'Microphone';
    return {
      kind: 'permission_denied',
      title: `${label} permission is blocked`,
      message: `Allow ${label.toLowerCase()} access in your browser settings, then try again.`,
      steps: [
        {
          platform: 'iPhone Safari',
          instruction:
            'Tap "aA" or the lock icon in the address bar → Website Settings → set Microphone/Camera to Allow, then reload.',
        },
        {
          platform: 'Android Chrome',
          instruction:
            'Tap the lock/tune icon next to the URL → Permissions → allow Microphone/Camera → reload.',
        },
        {
          platform: 'Desktop Chrome / Edge',
          instruction:
            'Click the tune/lock icon in the left of the address bar → toggle Microphone/Camera on → click Reload.',
        },
      ],
    };
  }

  if (
    lower.includes('notfound') ||
    lower.includes('devicenotfound') ||
    lower.includes('no device')
  ) {
    return {
      kind: 'no_device',
      title: `No ${device} found`,
      message: `We could not detect a working ${device} on this device. Connect a headset or check your system settings.`,
    };
  }

  return {
    kind: 'connection_failed',
    title: 'Could not connect to study room',
    message: msg || 'Please check your internet connection and try rejoining.',
  };
}

export function isLikelyMobileData(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (
    navigator as Navigator & {
      connection?: { type?: string; effectiveType?: string; saveData?: boolean };
    }
  ).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  if (conn.type === 'cellular') return true;
  if (
    conn.effectiveType === '2g' ||
    conn.effectiveType === 'slow-2g' ||
    conn.effectiveType === '3g'
  ) {
    return true;
  }
  return false;
}

/**
 * Lazy-loads `livekit-client` ONLY when a user joins a study room so normal pages never pay the SDK bundle cost.
 * Falls back cleanly to a local simulated session when the server is running with `RTC_PROVIDER=mock`.
 */
export async function connectRtcSession(params: {
  provider: string;
  serverUrl: string;
  token: string;
  localIdentity: string;
  localName: string;
  callbacks: RtcSessionCallbacks;
}): Promise<RtcClientSession> {
  const { provider, serverUrl, token, localIdentity, localName, callbacks } = params;

  if (provider === 'mock') {
    let micOn = false;
    let camOn = false;
    let screenOn = false;
    const emit = () => {
      callbacks.onParticipantsChanged([
        {
          identity: localIdentity,
          name: localName,
          isLocal: true,
          isSpeaking: micOn,
          audioMuted: !micOn,
          videoEnabled: camOn,
          screenSharing: screenOn,
          connectionQuality: 'good',
        },
      ]);
    };
    callbacks.onConnectionStateChanged('connected');
    emit();
    return {
      async setMicEnabled(enabled) {
        if (enabled && typeof window !== 'undefined' && !window.isSecureContext) {
          throw new Error('InsecureContext');
        }
        micOn = enabled;
        emit();
      },
      async setCameraEnabled(enabled) {
        camOn = enabled;
        emit();
      },
      async setScreenShareEnabled(enabled) {
        screenOn = enabled;
        emit();
      },
      async setDataSaver(enabled) {
        if (enabled && camOn) {
          camOn = false;
          emit();
        }
      },
      async disconnect() {
        callbacks.onConnectionStateChanged('disconnected');
      },
    };
  }

  // Validate secure context & browser WebRTC support before downloading/initializing media
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    callbacks.onError(classifyMediaError(new Error('InsecureContext'), 'microphone'));
    throw new Error('HTTPS is required to join live study rooms.');
  }
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    callbacks.onError(classifyMediaError(new Error('UnsupportedBrowser'), 'microphone'));
    throw new Error('This browser does not support WebRTC live rooms.');
  }

  callbacks.onConnectionStateChanged('connecting');

  // Dynamic import keeps livekit-client out of the main bundle
  const lk = await import('livekit-client');

  const room = new lk.Room({
    adaptiveStream: true,
    dynacast: true,
    audioCaptureDefaults: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    videoCaptureDefaults: {
      resolution: { width: 640, height: 360, frameRate: 15 }, // Low-bandwidth 360p cap
    },
    publishDefaults: {
      audioPreset: lk.AudioPresets.speech,
      dtx: true,
      red: true,
      videoEncoding: {
        maxBitrate: 320_000,
        maxFramerate: 15,
      },
      screenShareEncoding: {
        maxBitrate: 700_000,
        maxFramerate: 10,
      },
    },
  });

  const audioElements = new Map<string, HTMLAudioElement>();
  let dataSaverActive = false;

  const mapQuality = (
    q: (typeof lk.ConnectionQuality)[keyof typeof lk.ConnectionQuality],
  ): LiveRtcParticipant['connectionQuality'] => {
    if (q === lk.ConnectionQuality.Excellent) return 'excellent';
    if (q === lk.ConnectionQuality.Good) return 'good';
    if (q === lk.ConnectionQuality.Poor) return 'poor';
    return 'unknown';
  };

  const syncParticipants = () => {
    const list: LiveRtcParticipant[] = [];
    const pushParticipant = (
      p:
        | typeof room.localParticipant
        | (typeof room.remoteParticipants extends Map<string, infer R> ? R : never),
      isLocal: boolean,
    ) => {
      const camPub = p.getTrackPublication(lk.Track.Source.Camera);
      const screenPub = p.getTrackPublication(lk.Track.Source.ScreenShare);
      const micPub = p.getTrackPublication(lk.Track.Source.Microphone);
      const videoTrack = camPub?.track && !camPub.isMuted ? camPub.track : undefined;
      const screenTrack = screenPub?.track && !screenPub.isMuted ? screenPub.track : undefined;
      list.push({
        identity: p.identity,
        name: p.name || p.identity,
        isLocal,
        isSpeaking: p.isSpeaking,
        audioMuted: micPub ? micPub.isMuted : true,
        videoEnabled: Boolean(videoTrack),
        screenSharing: Boolean(screenTrack),
        connectionQuality: mapQuality(p.connectionQuality),
        videoElementTrack: videoTrack as LiveRtcParticipant['videoElementTrack'],
        screenElementTrack: screenTrack as LiveRtcParticipant['screenElementTrack'],
      });
    };

    pushParticipant(room.localParticipant, true);
    for (const remote of room.remoteParticipants.values()) {
      pushParticipant(remote, false);
    }
    callbacks.onParticipantsChanged(list);
  };

  room.on(lk.RoomEvent.Connected, () => {
    callbacks.onConnectionStateChanged('connected');
    syncParticipants();
  });
  room.on(lk.RoomEvent.Reconnecting, () => {
    callbacks.onConnectionStateChanged('reconnecting');
  });
  room.on(lk.RoomEvent.Reconnected, () => {
    callbacks.onConnectionStateChanged('connected');
    syncParticipants();
  });
  room.on(lk.RoomEvent.Disconnected, () => {
    callbacks.onConnectionStateChanged('disconnected');
  });
  room.on(lk.RoomEvent.ParticipantConnected, (p) => {
    callbacks.onParticipantEvent('joined', p.name || 'A classmate');
    syncParticipants();
  });
  room.on(lk.RoomEvent.ParticipantDisconnected, (p) => {
    callbacks.onParticipantEvent('left', p.name || 'A classmate');
    syncParticipants();
  });
  room.on(lk.RoomEvent.ActiveSpeakersChanged, syncParticipants);
  room.on(lk.RoomEvent.TrackMuted, syncParticipants);
  room.on(lk.RoomEvent.TrackUnmuted, syncParticipants);
  room.on(lk.RoomEvent.LocalTrackPublished, syncParticipants);
  room.on(lk.RoomEvent.LocalTrackUnpublished, syncParticipants);

  room.on(lk.RoomEvent.TrackSubscribed, (track, pub) => {
    if (track.kind === lk.Track.Kind.Audio) {
      const el = track.attach() as HTMLAudioElement;
      el.autoplay = true;
      el.setAttribute('data-learnspace-room-audio', pub.trackSid);
      document.body.appendChild(el);
      audioElements.set(pub.trackSid, el);
    }
    if (dataSaverActive && track.kind === lk.Track.Kind.Video && 'setSubscribed' in pub) {
      (pub as { setSubscribed: (s: boolean) => void }).setSubscribed(false);
    }
    syncParticipants();
  });

  room.on(lk.RoomEvent.TrackUnsubscribed, (track, pub) => {
    track.detach().forEach((el) => el.remove());
    const stored = audioElements.get(pub.trackSid);
    if (stored) {
      stored.remove();
      audioElements.delete(pub.trackSid);
    }
    syncParticipants();
  });

  // Automatic fallback to audio-only when local connection drops to poor while video is on
  room.on(lk.RoomEvent.ConnectionQualityChanged, (quality, participant) => {
    if (
      participant.isLocal &&
      quality === lk.ConnectionQuality.Poor &&
      room.localParticipant.isCameraEnabled
    ) {
      void room.localParticipant.setCameraEnabled(false).then(() => {
        callbacks.onPoorConnectionFallback();
        syncParticipants();
      });
    }
    syncParticipants();
  });

  await room.connect(serverUrl, token, { autoSubscribe: true });
  // Always join with microphone OFF and camera OFF by default
  await room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
  await room.localParticipant.setCameraEnabled(false).catch(() => undefined);
  syncParticipants();

  return {
    async setMicEnabled(enabled) {
      try {
        await room.localParticipant.setMicrophoneEnabled(enabled, {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        });
        syncParticipants();
      } catch (err) {
        callbacks.onError(classifyMediaError(err, 'microphone'));
        throw err;
      }
    },

    async setCameraEnabled(enabled) {
      try {
        await room.localParticipant.setCameraEnabled(enabled, {
          resolution: { width: 640, height: 360, frameRate: 15 },
        });
        syncParticipants();
      } catch (err) {
        callbacks.onError(classifyMediaError(err, 'camera'));
        throw err;
      }
    },

    async setScreenShareEnabled(enabled) {
      try {
        await room.localParticipant.setScreenShareEnabled(enabled, {
          audio: false,
          resolution: { width: 1280, height: 720, frameRate: 10 },
        });
        syncParticipants();
      } catch (err) {
        callbacks.onError(classifyMediaError(err, 'screen'));
        throw err;
      }
    },

    async setDataSaver(enabled) {
      dataSaverActive = enabled;
      if (enabled && room.localParticipant.isCameraEnabled) {
        await room.localParticipant.setCameraEnabled(false).catch(() => undefined);
      }
      for (const remote of room.remoteParticipants.values()) {
        for (const pub of remote.videoTrackPublications.values()) {
          pub.setSubscribed(!enabled);
        }
      }
      syncParticipants();
    },

    async disconnect() {
      for (const el of audioElements.values()) {
        el.remove();
      }
      audioElements.clear();
      await room.disconnect();
    },
  };
}
