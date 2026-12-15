export type MediaFailureKind =
  | 'permission_denied'
  | 'no_device'
  | 'device_in_use'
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
  setMicEnabled(enabled: boolean, deviceId?: string): Promise<void>;
  setCameraEnabled(
    enabled: boolean,
    options?: { deviceId?: string; facingMode?: 'user' | 'environment' },
  ): Promise<void>;
  switchCameraFacing(nextFacing: 'user' | 'environment'): Promise<void>;
  switchAudioOutput(deviceId: string): Promise<void>;
  setScreenShareEnabled(enabled: boolean): Promise<void>;
  setDataSaver(enabled: boolean): Promise<void>;
  setTileVisibility(identity: string, visible: boolean): void;
  updateToken?(token: string): void;
  disconnect(): Promise<void>;
}

export function isScreenShareSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return typeof navigator.mediaDevices?.getDisplayMedia === 'function';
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

export function isLikelyWifiConnection(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (
    navigator as Navigator & {
      connection?: { type?: string; effectiveType?: string; saveData?: boolean };
    }
  ).connection;
  if (!conn) return false;
  if (conn.saveData) return false;
  return conn.type === 'wifi' || conn.type === 'ethernet';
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
        'Live voice and video rooms require an HTTPS page so your browser can access your microphone and camera safely.',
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
            'Tap "aA" or the lock icon in the address bar → Website Settings → set Camera & Microphone to Allow, then reload.',
        },
        {
          platform: 'Android Chrome',
          instruction:
            'Tap the lock/tune icon next to the URL → Permissions → allow Camera & Microphone → reload.',
        },
        {
          platform: 'Desktop Chrome / Edge',
          instruction:
            'Click the tune/lock icon at the left of the address bar → toggle Camera & Microphone on → click Reload.',
        },
      ],
    };
  }

  if (
    lower.includes('notreadable') ||
    lower.includes('trackstarterror') ||
    lower.includes('in use') ||
    lower.includes('busy')
  ) {
    return {
      kind: 'device_in_use',
      title: `${device === 'camera' ? 'Camera' : 'Microphone'} is in use by another app`,
      message: `Close other apps or browser tabs using your ${device} (such as Zoom, Meet, or WhatsApp), then try again.`,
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
      message: `We could not detect a working ${device} on this device. Connect a headset or camera, or check your system settings.`,
    };
  }

  return {
    kind: 'connection_failed',
    title: 'Could not connect to study room',
    message: msg || 'Please check your internet connection and try rejoining.',
  };
}

/**
 * Lazy-loads `livekit-client` ONLY when a user joins a study room so normal pages never pay the SDK bundle cost.
 * Uses adaptiveStream + dynacast + simulcast (360p @ 15fps default; up to 720p on Wi-Fi only)
 * and stops all local hardware tracks cleanly on leave or page close so camera indicator lights always turn off.
 */
export async function connectRtcSession(params: {
  provider: string;
  roomId?: string;
  serverUrl: string;
  token: string;
  iceServers?: Array<{ urls: string | string[]; username?: string; credential?: string }>;
  localIdentity: string;
  localName: string;
  initialMicEnabled?: boolean;
  initialCameraEnabled?: boolean;
  micDeviceId?: string;
  cameraDeviceId?: string;
  speakerDeviceId?: string;
  callbacks: RtcSessionCallbacks;
}): Promise<RtcClientSession> {
  const {
    provider,
    roomId,
    serverUrl,
    token,
    iceServers = [],
    localIdentity,
    localName,
    initialMicEnabled = false,
    initialCameraEnabled = false,
    micDeviceId,
    cameraDeviceId,
    speakerDeviceId,
    callbacks,
  } = params;

  if (provider === 'webrtc') {
    if (!roomId) {
      throw new Error('Missing study room ID for WebRTC signalling.');
    }
    const { connectBuiltInWebRtcSession } = await import('./webrtcMeshClient');
    return connectBuiltInWebRtcSession({
      roomId,
      token,
      iceServers,
      localIdentity,
      localName,
      initialMicEnabled,
      initialCameraEnabled,
      micDeviceId,
      cameraDeviceId,
      speakerDeviceId,
      callbacks,
    });
  }

  if (provider === 'mock') {
    let micOn = initialMicEnabled;
    let camOn = initialCameraEnabled;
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
      async switchCameraFacing() {
        emit();
      },
      async switchAudioOutput() {
        // no-op in mock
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
      setTileVisibility() {
        // no-op in mock
      },
      async disconnect() {
        micOn = false;
        camOn = false;
        screenOn = false;
        callbacks.onConnectionStateChanged('disconnected');
      },
    };
  }

  if (typeof window !== 'undefined' && !window.isSecureContext) {
    callbacks.onError(classifyMediaError(new Error('InsecureContext'), 'microphone'));
    throw new Error('HTTPS is required to join live study rooms.');
  }
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    callbacks.onError(classifyMediaError(new Error('UnsupportedBrowser'), 'microphone'));
    throw new Error('This browser does not support WebRTC live rooms.');
  }

  callbacks.onConnectionStateChanged('connecting');

  const lk = await import('livekit-client');
  const onWifi = isLikelyWifiConnection();
  const defaultVideoResolution = onWifi
    ? { width: 1280, height: 720, frameRate: 24 }
    : { width: 640, height: 360, frameRate: 15 };

  const room = new lk.Room({
    adaptiveStream: true,
    dynacast: true,
    audioCaptureDefaults: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      ...(micDeviceId ? { deviceId: micDeviceId } : {}),
    },
    videoCaptureDefaults: {
      resolution: defaultVideoResolution,
      facingMode: 'user',
      ...(cameraDeviceId ? { deviceId: cameraDeviceId } : {}),
    },
    publishDefaults: {
      audioPreset: lk.AudioPresets.speech,
      dtx: true,
      red: true,
      simulcast: true,
      videoSimulcastLayers: onWifi
        ? [lk.VideoPresets.h180, lk.VideoPresets.h360]
        : [lk.VideoPresets.h180],
      videoEncoding: onWifi
        ? { maxBitrate: 900_000, maxFramerate: 24 }
        : { maxBitrate: 320_000, maxFramerate: 15 },
      screenShareEncoding: {
        maxBitrate: 800_000,
        maxFramerate: 12,
      },
    },
  });

  const audioElements = new Map<string, HTMLAudioElement>();
  const hiddenIdentities = new Set<string>();
  let dataSaverActive = false;

  const stopAllLocalMediaTracks = () => {
    for (const pub of room.localParticipant.trackPublications.values()) {
      try {
        pub.track?.stop();
      } catch {
        // ignore track stop error
      }
    }
  };

  const handlePageHide = () => {
    stopAllLocalMediaTracks();
    void room.disconnect().catch(() => undefined);
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
  }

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
    stopAllLocalMediaTracks();
    callbacks.onConnectionStateChanged('disconnected');
  });
  room.on(lk.RoomEvent.ParticipantConnected, (p) => {
    callbacks.onParticipantEvent('joined', p.name || 'A classmate');
    syncParticipants();
  });
  room.on(lk.RoomEvent.ParticipantDisconnected, (p) => {
    hiddenIdentities.delete(p.identity);
    callbacks.onParticipantEvent('left', p.name || 'A classmate');
    syncParticipants();
  });
  room.on(lk.RoomEvent.ActiveSpeakersChanged, syncParticipants);
  room.on(lk.RoomEvent.TrackMuted, syncParticipants);
  room.on(lk.RoomEvent.TrackUnmuted, syncParticipants);
  room.on(lk.RoomEvent.TrackPublished, syncParticipants);
  room.on(lk.RoomEvent.TrackUnpublished, syncParticipants);
  room.on(lk.RoomEvent.LocalTrackPublished, syncParticipants);
  room.on(lk.RoomEvent.LocalTrackUnpublished, syncParticipants);

  room.on(lk.RoomEvent.TrackSubscribed, (track, pub, participant) => {
    if (track.kind === lk.Track.Kind.Audio) {
      const el = track.attach() as HTMLAudioElement;
      el.autoplay = true;
      el.setAttribute('data-learnspace-room-audio', pub.trackSid);
      if (speakerDeviceId && 'setSinkId' in el) {
        void (el as HTMLAudioElement & { setSinkId: (id: string) => Promise<void> })
          .setSinkId(speakerDeviceId)
          .catch(() => undefined);
      }
      document.body.appendChild(el);
      audioElements.set(pub.trackSid, el);
    }
    if (
      track.kind === lk.Track.Kind.Video &&
      pub.source === lk.Track.Source.Camera &&
      (dataSaverActive || hiddenIdentities.has(participant.identity)) &&
      'setSubscribed' in pub
    ) {
      (pub as { setSubscribed: (s: boolean) => void }).setSubscribed(false);
    }
    syncParticipants();
  });

  room.on(lk.RoomEvent.TrackUnsubscribed, (track, pub) => {
    track.detach().forEach((el) => {
      if (el.hasAttribute('data-learnspace-room-audio')) el.remove();
    });
    const stored = audioElements.get(pub.trackSid);
    if (stored) {
      stored.remove();
      audioElements.delete(pub.trackSid);
    }
    syncParticipants();
  });

  // Automatic downgrade to audio-only on poor connection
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

  if (speakerDeviceId && typeof room.switchActiveDevice === 'function') {
    await room.switchActiveDevice('audiooutput', speakerDeviceId).catch(() => undefined);
  }

  // Respect user's Pre-Join toggles (both default OFF)
  if (initialMicEnabled) {
    await room.localParticipant
      .setMicrophoneEnabled(true, {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        ...(micDeviceId ? { deviceId: micDeviceId } : {}),
      })
      .catch((err) => callbacks.onError(classifyMediaError(err, 'microphone')));
  } else {
    await room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
  }

  if (initialCameraEnabled) {
    await room.localParticipant
      .setCameraEnabled(true, {
        resolution: defaultVideoResolution,
        facingMode: 'user',
        ...(cameraDeviceId ? { deviceId: cameraDeviceId } : {}),
      })
      .catch((err) => callbacks.onError(classifyMediaError(err, 'camera')));
  } else {
    await room.localParticipant.setCameraEnabled(false).catch(() => undefined);
  }
  syncParticipants();

  const setCameraEnabled: RtcClientSession['setCameraEnabled'] = async (enabled, options) => {
    try {
      if (!enabled) {
        const camPub = room.localParticipant.getTrackPublication(lk.Track.Source.Camera);
        await room.localParticipant.setCameraEnabled(false);
        camPub?.track?.stop();
      } else {
        const wifi = isLikelyWifiConnection();
        await room.localParticipant.setCameraEnabled(true, {
          resolution: wifi
            ? { width: 1280, height: 720, frameRate: 24 }
            : { width: 640, height: 360, frameRate: 15 },
          facingMode: options?.facingMode ?? 'user',
          ...(options?.deviceId ? { deviceId: options.deviceId } : {}),
        });
      }
      syncParticipants();
    } catch (err) {
      callbacks.onError(classifyMediaError(err, 'camera'));
      throw err;
    }
  };

  return {
    async setMicEnabled(enabled, deviceId) {
      try {
        await room.localParticipant.setMicrophoneEnabled(enabled, {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(deviceId ? { deviceId } : {}),
        });
        syncParticipants();
      } catch (err) {
        callbacks.onError(classifyMediaError(err, 'microphone'));
        throw err;
      }
    },

    setCameraEnabled,

    async switchCameraFacing(nextFacing) {
      try {
        const camPub = room.localParticipant.getTrackPublication(lk.Track.Source.Camera);
        const track = camPub?.videoTrack;
        if (track && 'restartTrack' in track) {
          const wifi = isLikelyWifiConnection();
          await track.restartTrack({
            facingMode: nextFacing,
            resolution: wifi
              ? { width: 1280, height: 720, frameRate: 24 }
              : { width: 640, height: 360, frameRate: 15 },
          });
          syncParticipants();
          return;
        }
        await setCameraEnabled(false);
        await setCameraEnabled(true, { facingMode: nextFacing });
      } catch (err) {
        callbacks.onError(classifyMediaError(err, 'camera'));
        throw err;
      }
    },

    async switchAudioOutput(deviceId) {
      if (typeof room.switchActiveDevice === 'function') {
        await room.switchActiveDevice('audiooutput', deviceId).catch(() => undefined);
      }
      for (const el of audioElements.values()) {
        if ('setSinkId' in el) {
          await (el as HTMLAudioElement & { setSinkId: (id: string) => Promise<void> })
            .setSinkId(deviceId)
            .catch(() => undefined);
        }
      }
    },

    async setScreenShareEnabled(enabled) {
      try {
        if (!enabled) {
          const pub = room.localParticipant.getTrackPublication(lk.Track.Source.ScreenShare);
          await room.localParticipant.setScreenShareEnabled(false);
          pub?.track?.stop();
        } else {
          await room.localParticipant.setScreenShareEnabled(true, {
            audio: false,
            resolution: { width: 1280, height: 720, frameRate: 12 },
          });
        }
        syncParticipants();
      } catch (err) {
        callbacks.onError(classifyMediaError(err, 'screen'));
        throw err;
      }
    },

    async setDataSaver(enabled) {
      dataSaverActive = enabled;
      if (enabled && room.localParticipant.isCameraEnabled) {
        await setCameraEnabled(false).catch(() => undefined);
      }
      for (const remote of room.remoteParticipants.values()) {
        for (const pub of remote.videoTrackPublications.values()) {
          if (pub.source === lk.Track.Source.Camera) {
            pub.setSubscribed(!enabled && !hiddenIdentities.has(remote.identity));
          }
        }
      }
      syncParticipants();
    },

    setTileVisibility(identity, visible) {
      if (visible) hiddenIdentities.delete(identity);
      else hiddenIdentities.add(identity);
      const remote = room.remoteParticipants.get(identity);
      if (!remote) return;
      for (const pub of remote.videoTrackPublications.values()) {
        if (pub.source === lk.Track.Source.Camera) {
          pub.setSubscribed(!dataSaverActive && visible);
        }
      }
    },

    async disconnect() {
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', handlePageHide);
        window.removeEventListener('beforeunload', handlePageHide);
      }
      stopAllLocalMediaTracks();
      for (const el of audioElements.values()) {
        el.remove();
      }
      audioElements.clear();
      await room.disconnect();
    },
  };
}
