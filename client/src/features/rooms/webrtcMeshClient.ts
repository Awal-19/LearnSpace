import { API_BASE_URL, request } from '../../lib/apiClient';
import {
  classifyMediaError,
  isLikelyWifiConnection,
  type LiveRtcParticipant,
  type RtcClientSession,
  type RtcSessionCallbacks,
} from './rtcClient';

export interface WebRtcIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

interface RemoteMediaState {
  audioMuted: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  screenStreamId?: string | null;
}

interface SignalPayload {
  roomId: string;
  fromUserId: string;
  fromName: string;
  type: 'offer' | 'answer' | 'ice' | 'media_state' | 'renegotiate';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  mediaState?: RemoteMediaState;
}

interface PeerConnectionRecord {
  userId: string;
  name: string;
  pc: RTCPeerConnection;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  isSettingRemoteAnswerPending: boolean;
  pendingCandidates: RTCIceCandidateInit[];
  audioTransceiver: RTCRtpTransceiver;
  cameraTransceiver: RTCRtpTransceiver;
  screenSender: RTCRtpSender | null;
  remoteAudioEl: HTMLAudioElement | null;
  remoteAudioStream: MediaStream | null;
  remoteCameraStream: MediaStream | null;
  remoteScreenStream: MediaStream | null;
  remoteMediaState: RemoteMediaState;
  isSpeaking: boolean;
  connectionQuality: LiveRtcParticipant['connectionQuality'];
  stopSpeakingMonitor: (() => void) | null;
  disconnectTimer: number | null;
}

type TrackAdapter = NonNullable<LiveRtcParticipant['videoElementTrack']>;

function createStreamAdapter(stream: MediaStream): TrackAdapter {
  const attached = new Set<HTMLMediaElement>();
  return {
    attach(el: HTMLMediaElement) {
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      if ('playsInline' in el) {
        (el as HTMLVideoElement).playsInline = true;
      }
      el.autoplay = true;
      attached.add(el);
      void el.play().catch(() => undefined);
      return el;
    },
    detach(el?: HTMLMediaElement) {
      const removed: HTMLMediaElement[] = [];
      if (el) {
        if (el.srcObject === stream) el.srcObject = null;
        attached.delete(el);
        removed.push(el);
      } else {
        for (const node of attached) {
          if (node.srcObject === stream) node.srcObject = null;
          removed.push(node);
        }
        attached.clear();
      }
      return removed;
    },
  };
}

function startSpeakingMonitor(
  stream: MediaStream,
  onSpeakingChange: (speaking: boolean) => void,
): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const AudioCtx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx || stream.getAudioTracks().length === 0) return () => undefined;

  let closed = false;
  let speaking = false;
  let ctx: AudioContext | null = null;
  let timer: number | null = null;

  try {
    ctx = new AudioCtx();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    const buf = new Uint8Array(analyser.frequencyBinCount);

    timer = window.setInterval(() => {
      if (closed) return;
      const track = stream.getAudioTracks()[0];
      if (!track || !track.enabled || track.readyState !== 'live') {
        if (speaking) {
          speaking = false;
          onSpeakingChange(false);
        }
        return;
      }
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i += 1) {
        const v = (buf[i]! - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / buf.length);
      const next = rms > 0.032;
      if (next !== speaking) {
        speaking = next;
        onSpeakingChange(next);
      }
    }, 200);
  } catch {
    return () => undefined;
  }

  return () => {
    closed = true;
    if (timer !== null) window.clearInterval(timer);
    if (ctx) {
      void ctx.close().catch(() => undefined);
    }
  };
}

/**
 * Real-time multi-participant WebRTC mesh engine using LearnSpace's authenticated
 * SSE + HTTP POST signalling endpoints and configured STUN/TURN ICE servers.
 * Implements MDN Perfect Negotiation for race-free multi-peer audio, camera, and screen sharing.
 */
export async function connectBuiltInWebRtcSession(params: {
  roomId: string;
  token: string;
  iceServers: WebRtcIceServer[];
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
    roomId,
    iceServers,
    localIdentity,
    localName,
    initialMicEnabled = false,
    initialCameraEnabled = false,
    micDeviceId,
    cameraDeviceId,
    callbacks,
  } = params;

  if (typeof window !== 'undefined' && !window.isSecureContext) {
    callbacks.onError(classifyMediaError(new Error('InsecureContext'), 'microphone'));
    throw new Error('HTTPS is required to join live study rooms.');
  }
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia ||
    typeof RTCPeerConnection === 'undefined'
  ) {
    callbacks.onError(classifyMediaError(new Error('UnsupportedBrowser'), 'microphone'));
    throw new Error('This browser does not support WebRTC live study rooms.');
  }

  callbacks.onConnectionStateChanged('connecting');

  let currentToken = params.token;
  let currentSpeakerDeviceId = params.speakerDeviceId;
  let currentMicDeviceId = micDeviceId;
  let currentCameraDeviceId = cameraDeviceId;
  let disposed = false;
  let dataSaverActive = false;
  let localAudioStream: MediaStream | null = null;
  let localAudioTrack: MediaStreamTrack | null = null;
  let localCameraStream: MediaStream | null = null;
  let localCameraTrack: MediaStreamTrack | null = null;
  let localScreenStream: MediaStream | null = null;
  let localScreenTrack: MediaStreamTrack | null = null;
  let localSpeaking = false;
  let stopLocalSpeakingMonitor: (() => void) | null = null;
  let eventSource: EventSource | null = null;
  let reconnectTimer: number | null = null;
  let reconnectAttempt = 0;

  const peers = new Map<string, PeerConnectionRecord>();
  const adapterCache = new WeakMap<MediaStream, TrackAdapter>();
  const hiddenIdentities = new Set<string>();

  const getAdapter = (stream: MediaStream | null | undefined): TrackAdapter | undefined => {
    if (!stream) return undefined;
    let adapter = adapterCache.get(stream);
    if (!adapter) {
      adapter = createStreamAdapter(stream);
      adapterCache.set(stream, adapter);
    }
    return adapter;
  };

  const getLocalMediaState = (): RemoteMediaState => ({
    audioMuted:
      !localAudioTrack || !localAudioTrack.enabled || localAudioTrack.readyState !== 'live',
    videoEnabled: Boolean(localCameraTrack && localCameraTrack.readyState === 'live'),
    screenSharing: Boolean(localScreenTrack && localScreenTrack.readyState === 'live'),
    screenStreamId: localScreenStream?.id ?? null,
  });

  const postSignal = async (body: {
    type: 'offer' | 'answer' | 'ice' | 'media_state' | 'renegotiate';
    targetUserId?: string;
    sdp?: RTCSessionDescriptionInit;
    candidate?: RTCIceCandidateInit;
    mediaState?: RemoteMediaState;
  }) => {
    if (disposed) return;
    await request(`/community/rooms/${roomId}/signals`, {
      method: 'POST',
      body,
    }).catch(() => undefined);
  };

  const broadcastMediaState = () => {
    void postSignal({
      type: 'media_state',
      mediaState: getLocalMediaState(),
    });
  };

  const emitParticipants = () => {
    if (disposed) return;
    const localState = getLocalMediaState();
    const list: LiveRtcParticipant[] = [
      {
        identity: localIdentity,
        name: localName,
        isLocal: true,
        isSpeaking: !localState.audioMuted && localSpeaking,
        audioMuted: localState.audioMuted,
        videoEnabled: localState.videoEnabled,
        screenSharing: localState.screenSharing,
        connectionQuality: 'good',
        videoElementTrack: localState.videoEnabled ? getAdapter(localCameraStream) : undefined,
        screenElementTrack: localState.screenSharing ? getAdapter(localScreenStream) : undefined,
      },
    ];

    for (const peer of peers.values()) {
      const showRemoteVideo =
        !dataSaverActive &&
        !hiddenIdentities.has(peer.userId) &&
        peer.remoteMediaState.videoEnabled &&
        Boolean(peer.remoteCameraStream);
      const showRemoteScreen =
        peer.remoteMediaState.screenSharing && Boolean(peer.remoteScreenStream);

      list.push({
        identity: peer.userId,
        name: peer.name,
        isLocal: false,
        isSpeaking: !peer.remoteMediaState.audioMuted && peer.isSpeaking,
        audioMuted: peer.remoteMediaState.audioMuted,
        videoEnabled: showRemoteVideo,
        screenSharing: showRemoteScreen,
        connectionQuality: peer.connectionQuality,
        videoElementTrack: showRemoteVideo ? getAdapter(peer.remoteCameraStream) : undefined,
        screenElementTrack: showRemoteScreen ? getAdapter(peer.remoteScreenStream) : undefined,
      });
    }

    callbacks.onParticipantsChanged(list);
  };

  const cleanupPeer = (userId: string, notifyLeave = false) => {
    const peer = peers.get(userId);
    if (!peer) return;
    peers.delete(userId);
    if (peer.disconnectTimer !== null) {
      window.clearTimeout(peer.disconnectTimer);
    }
    peer.stopSpeakingMonitor?.();
    if (peer.remoteAudioEl) {
      peer.remoteAudioEl.srcObject = null;
      peer.remoteAudioEl.remove();
    }
    try {
      peer.pc.onnegotiationneeded = null;
      peer.pc.onicecandidate = null;
      peer.pc.ontrack = null;
      peer.pc.oniceconnectionstatechange = null;
      peer.pc.onconnectionstatechange = null;
      peer.pc.close();
    } catch {
      // ignore close errors
    }
    if (notifyLeave) {
      callbacks.onParticipantEvent('left', peer.name);
    }
    emitParticipants();
  };

  const sendOfferToPeer = async (peer: PeerConnectionRecord, iceRestart = false) => {
    if (disposed || peer.pc.signalingState === 'closed') return;
    try {
      peer.makingOffer = true;
      const offer = await peer.pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
      if (peer.pc.signalingState !== 'stable') return;
      await peer.pc.setLocalDescription(offer);
      if (peer.pc.localDescription) {
        await postSignal({
          type: 'offer',
          targetUserId: peer.userId,
          sdp: {
            type: peer.pc.localDescription.type,
            sdp: peer.pc.localDescription.sdp,
          },
          mediaState: getLocalMediaState(),
        });
      }
    } catch {
      // ignore transient negotiation errors; ICE restart handles recovery
    } finally {
      peer.makingOffer = false;
    }
  };

  const ensurePeer = (
    remoteUserId: string,
    remoteName: string,
    initialMediaState?: RemoteMediaState,
  ): PeerConnectionRecord => {
    const existing = peers.get(remoteUserId);
    if (existing) {
      if (remoteName && existing.name !== remoteName) existing.name = remoteName;
      if (initialMediaState) {
        existing.remoteMediaState = { ...existing.remoteMediaState, ...initialMediaState };
      }
      return existing;
    }

    const pc = new RTCPeerConnection({
      iceServers:
        iceServers.length > 0
          ? iceServers
          : [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
      iceCandidatePoolSize: 4,
    });

    // Deterministic polite/impolite role prevents offer collisions (MDN Perfect Negotiation)
    const polite = localIdentity.localeCompare(remoteUserId) < 0;

    // Pre-create dedicated audio + camera transceivers so both peers connect immediately
    // even when joining with mic/camera muted, and later unmuting uses instant replaceTrack()
    const audioTransceiver = pc.addTransceiver('audio', {
      direction: 'sendrecv',
      ...(localAudioStream ? { streams: [localAudioStream] } : {}),
    });
    if (localAudioTrack) {
      void audioTransceiver.sender.replaceTrack(localAudioTrack).catch(() => undefined);
    }

    const cameraTransceiver = pc.addTransceiver('video', {
      direction: 'sendrecv',
      ...(localCameraStream ? { streams: [localCameraStream] } : {}),
    });
    if (localCameraTrack) {
      void cameraTransceiver.sender.replaceTrack(localCameraTrack).catch(() => undefined);
    }

    let screenSender: RTCRtpSender | null = null;
    if (localScreenTrack && localScreenStream) {
      screenSender = pc.addTrack(localScreenTrack, localScreenStream);
    }

    const record: PeerConnectionRecord = {
      userId: remoteUserId,
      name: remoteName || 'Classmate',
      pc,
      polite,
      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      pendingCandidates: [],
      audioTransceiver,
      cameraTransceiver,
      screenSender,
      remoteAudioEl: null,
      remoteAudioStream: null,
      remoteCameraStream: null,
      remoteScreenStream: null,
      remoteMediaState: initialMediaState ?? {
        audioMuted: true,
        videoEnabled: false,
        screenSharing: false,
        screenStreamId: null,
      },
      isSpeaking: false,
      connectionQuality: 'good',
      stopSpeakingMonitor: null,
      disconnectTimer: null,
    };

    pc.onnegotiationneeded = () => {
      void sendOfferToPeer(record, false);
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        void postSignal({
          type: 'ice',
          targetUserId: remoteUserId,
          candidate: {
            candidate: ev.candidate.candidate,
            sdpMid: ev.candidate.sdpMid,
            sdpMLineIndex: ev.candidate.sdpMLineIndex,
            usernameFragment: ev.candidate.usernameFragment ?? null,
          },
        });
      }
    };

    pc.ontrack = (ev) => {
      const track = ev.track;
      const stream = ev.streams[0] ?? new MediaStream([track]);

      if (track.kind === 'audio') {
        record.remoteAudioStream = stream;
        if (!record.remoteAudioEl && typeof document !== 'undefined') {
          const audioEl = document.createElement('audio');
          audioEl.autoplay = true;
          audioEl.setAttribute('playsinline', 'true');
          audioEl.setAttribute('data-learnspace-room-audio', remoteUserId);
          document.body.appendChild(audioEl);
          record.remoteAudioEl = audioEl;
        }
        if (record.remoteAudioEl) {
          record.remoteAudioEl.srcObject = stream;
          if (currentSpeakerDeviceId && 'setSinkId' in record.remoteAudioEl) {
            void (
              record.remoteAudioEl as HTMLAudioElement & {
                setSinkId: (id: string) => Promise<void>;
              }
            )
              .setSinkId(currentSpeakerDeviceId)
              .catch(() => undefined);
          }
          void record.remoteAudioEl.play().catch(() => undefined);
        }
        record.stopSpeakingMonitor?.();
        record.stopSpeakingMonitor = startSpeakingMonitor(stream, (speaking) => {
          record.isSpeaking = speaking;
          emitParticipants();
        });
      } else if (track.kind === 'video') {
        const isScreenStream =
          Boolean(
            record.remoteMediaState.screenStreamId &&
            stream.id === record.remoteMediaState.screenStreamId,
          ) ||
          (record.remoteCameraStream !== null && record.remoteCameraStream.id !== stream.id);

        if (isScreenStream) {
          record.remoteScreenStream = stream;
        } else {
          record.remoteCameraStream = stream;
        }

        track.onunmute = () => emitParticipants();
        track.onmute = () => emitParticipants();
        track.onended = () => {
          if (record.remoteScreenStream === stream) {
            record.remoteScreenStream = null;
          } else if (record.remoteCameraStream === stream) {
            record.remoteCameraStream = null;
          }
          emitParticipants();
        };
      }

      emitParticipants();
    };

    pc.oniceconnectionstatechange = () => {
      const st = pc.iceConnectionState;
      if (st === 'connected' || st === 'completed') {
        if (record.disconnectTimer !== null) {
          window.clearTimeout(record.disconnectTimer);
          record.disconnectTimer = null;
        }
        record.connectionQuality = 'good';
        emitParticipants();
      } else if (st === 'failed') {
        record.connectionQuality = 'poor';
        emitParticipants();
        void sendOfferToPeer(record, true);
      } else if (st === 'disconnected') {
        record.connectionQuality = 'poor';
        emitParticipants();
        if (record.disconnectTimer === null) {
          record.disconnectTimer = window.setTimeout(() => {
            record.disconnectTimer = null;
            if (!disposed && pc.iceConnectionState === 'disconnected') {
              void sendOfferToPeer(record, true);
            }
          }, 3_500);
        }
      }
    };

    peers.set(remoteUserId, record);
    emitParticipants();
    return record;
  };

  const handleIncomingSignal = async (msg: SignalPayload) => {
    if (disposed || msg.fromUserId === localIdentity) return;

    const peer = ensurePeer(msg.fromUserId, msg.fromName, msg.mediaState);

    if (msg.mediaState) {
      peer.remoteMediaState = { ...peer.remoteMediaState, ...msg.mediaState };
      if (!msg.mediaState.screenSharing) {
        peer.remoteScreenStream = null;
      }
      emitParticipants();
    }

    if (msg.type === 'media_state') return;

    if (msg.type === 'renegotiate') {
      await sendOfferToPeer(peer, true);
      return;
    }

    if (msg.type === 'offer' || msg.type === 'answer') {
      if (!msg.sdp) return;
      const description = msg.sdp;
      const readyForOffer =
        !peer.makingOffer &&
        (peer.pc.signalingState === 'stable' || peer.isSettingRemoteAnswerPending);
      const offerCollision = description.type === 'offer' && !readyForOffer;
      peer.ignoreOffer = !peer.polite && offerCollision;
      if (peer.ignoreOffer) return;

      try {
        peer.isSettingRemoteAnswerPending = description.type === 'answer';
        await peer.pc.setRemoteDescription(new RTCSessionDescription(description));
        peer.isSettingRemoteAnswerPending = false;

        // Flush queued ICE candidates now that remoteDescription is set
        while (peer.pendingCandidates.length > 0) {
          const cand = peer.pendingCandidates.shift()!;
          await peer.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => undefined);
        }

        if (description.type === 'offer') {
          const answer = await peer.pc.createAnswer();
          await peer.pc.setLocalDescription(answer);
          if (peer.pc.localDescription) {
            await postSignal({
              type: 'answer',
              targetUserId: peer.userId,
              sdp: {
                type: peer.pc.localDescription.type,
                sdp: peer.pc.localDescription.sdp,
              },
              mediaState: getLocalMediaState(),
            });
          }
        }
      } catch {
        peer.isSettingRemoteAnswerPending = false;
      }
      return;
    }

    if (msg.type === 'ice' && msg.candidate) {
      try {
        if (!peer.pc.remoteDescription) {
          peer.pendingCandidates.push(msg.candidate);
        } else {
          await peer.pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
        }
      } catch {
        if (!peer.ignoreOffer) {
          // ignore late/duplicate ICE candidate errors
        }
      }
    }
  };

  const openSignalingStream = () =>
    new Promise<void>((resolve, reject) => {
      if (disposed) {
        resolve();
        return;
      }
      if (eventSource) {
        eventSource.close();
        eventSource = null;
      }

      const streamUrl = `${API_BASE_URL}/community/rooms/${encodeURIComponent(
        roomId,
      )}/signals/stream?token=${encodeURIComponent(currentToken)}`;
      const es = new EventSource(streamUrl);
      eventSource = es;

      let settled = false;
      const openTimeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          es.close();
          reject(new Error('Timed out connecting to study room signalling server.'));
        }
      }, 12_000);

      es.addEventListener('webrtc_peers', (rawEv) => {
        window.clearTimeout(openTimeout);
        reconnectAttempt = 0;
        callbacks.onConnectionStateChanged('connected');
        try {
          const data = JSON.parse((rawEv as MessageEvent).data) as {
            peers: Array<{ userId: string; name: string; mediaState?: RemoteMediaState }>;
          };
          for (const p of data.peers) {
            if (p.userId !== localIdentity) {
              const rec = ensurePeer(p.userId, p.name, p.mediaState);
              // Initiate offer to existing peers right away
              void sendOfferToPeer(rec, false);
            }
          }
          broadcastMediaState();
          emitParticipants();
        } catch {
          // ignore malformed payload
        }
        if (!settled) {
          settled = true;
          resolve();
        }
      });

      es.addEventListener('webrtc_peer_joined', (rawEv) => {
        try {
          const data = JSON.parse((rawEv as MessageEvent).data) as {
            userId: string;
            name: string;
            reconnect?: boolean;
            mediaState?: RemoteMediaState;
          };
          if (data.userId === localIdentity) return;
          if (data.reconnect) {
            cleanupPeer(data.userId, false);
          }
          const rec = ensurePeer(data.userId, data.name, data.mediaState);
          if (!data.reconnect) {
            callbacks.onParticipantEvent('joined', data.name || 'A classmate');
          }
          // Share our current media state immediately
          void postSignal({
            type: 'media_state',
            mediaState: getLocalMediaState(),
          });
          // Impolite peer initiates offer if needed; polite peer waits or negotiates via Perfect Negotiation
          if (!rec.polite) {
            void sendOfferToPeer(rec, false);
          }
        } catch {
          // ignore
        }
      });

      es.addEventListener('webrtc_peer_left', (rawEv) => {
        try {
          const data = JSON.parse((rawEv as MessageEvent).data) as {
            userId: string;
            name?: string;
          };
          cleanupPeer(data.userId, true);
        } catch {
          // ignore
        }
      });

      es.addEventListener('webrtc_signal', (rawEv) => {
        try {
          const data = JSON.parse((rawEv as MessageEvent).data) as SignalPayload;
          void handleIncomingSignal(data);
        } catch {
          // ignore
        }
      });

      es.addEventListener('webrtc_kicked', () => {
        void disconnectAll();
      });

      es.addEventListener('webrtc_room_ended', () => {
        void disconnectAll();
      });

      es.onerror = () => {
        if (disposed) return;
        if (!settled) {
          window.clearTimeout(openTimeout);
          settled = true;
          es.close();
          reject(new Error('Could not connect to study room signalling stream.'));
          return;
        }
        es.close();
        eventSource = null;
        callbacks.onConnectionStateChanged('reconnecting');
        const delayMs = Math.min(8_000, 1_000 * 2 ** Math.min(reconnectAttempt, 3));
        reconnectAttempt += 1;
        if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null;
          if (!disposed) {
            void openSignalingStream().catch(() => undefined);
          }
        }, delayMs);
      };
    });

  const stopAllLocalTracks = () => {
    stopLocalSpeakingMonitor?.();
    stopLocalSpeakingMonitor = null;
    localSpeaking = false;
    for (const stream of [localAudioStream, localCameraStream, localScreenStream]) {
      if (!stream) continue;
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
    }
    localAudioStream = null;
    localAudioTrack = null;
    localCameraStream = null;
    localCameraTrack = null;
    localScreenStream = null;
    localScreenTrack = null;
  };

  const handleOnline = () => {
    if (disposed) return;
    if (!eventSource || eventSource.readyState === EventSource.CLOSED) {
      void openSignalingStream().catch(() => undefined);
    }
    for (const peer of peers.values()) {
      void sendOfferToPeer(peer, true);
    }
  };

  const handleOffline = () => {
    if (!disposed) {
      callbacks.onConnectionStateChanged('reconnecting');
    }
  };

  // Periodic connection quality monitor via RTCPeerConnection.getStats()
  const statsTimer =
    typeof window !== 'undefined'
      ? window.setInterval(() => {
          if (disposed) return;
          for (const peer of peers.values()) {
            if (peer.pc.connectionState !== 'connected') continue;
            void peer.pc
              .getStats()
              .then((report) => {
                let rtt = 0;
                report.forEach((stat) => {
                  if (
                    stat.type === 'candidate-pair' &&
                    'state' in stat &&
                    stat.state === 'succeeded' &&
                    typeof stat.currentRoundTripTime === 'number'
                  ) {
                    rtt = stat.currentRoundTripTime;
                  }
                });
                const nextQuality: LiveRtcParticipant['connectionQuality'] =
                  rtt > 0.65 ? 'poor' : rtt > 0.25 ? 'good' : 'excellent';
                if (nextQuality !== peer.connectionQuality) {
                  peer.connectionQuality = nextQuality;
                  emitParticipants();
                }
              })
              .catch(() => undefined);
          }
        }, 8_000)
      : null;

  const setMicEnabled: RtcClientSession['setMicEnabled'] = async (enabled, deviceId) => {
    if (deviceId) currentMicDeviceId = deviceId;
    try {
      if (!enabled) {
        if (localAudioTrack) {
          localAudioTrack.enabled = false;
        }
        localSpeaking = false;
        broadcastMediaState();
        emitParticipants();
        return;
      }

      if (localAudioTrack && localAudioTrack.readyState === 'live' && !deviceId) {
        localAudioTrack.enabled = true;
        broadcastMediaState();
        emitParticipants();
        return;
      }

      if (localAudioTrack) {
        localAudioTrack.stop();
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(currentMicDeviceId ? { deviceId: { exact: currentMicDeviceId } } : {}),
        },
        video: false,
      });
      const track = stream.getAudioTracks()[0];
      if (!track) throw new Error('No microphone track available');

      localAudioStream = stream;
      localAudioTrack = track;
      localAudioTrack.enabled = true;

      stopLocalSpeakingMonitor?.();
      stopLocalSpeakingMonitor = startSpeakingMonitor(stream, (speaking) => {
        localSpeaking = speaking;
        emitParticipants();
      });

      for (const peer of peers.values()) {
        await peer.audioTransceiver.sender.replaceTrack(track).catch(() => undefined);
      }

      broadcastMediaState();
      emitParticipants();
    } catch (err) {
      callbacks.onError(classifyMediaError(err, 'microphone'));
      throw err;
    }
  };

  const setCameraEnabled: RtcClientSession['setCameraEnabled'] = async (enabled, options) => {
    if (options?.deviceId) currentCameraDeviceId = options.deviceId;
    try {
      if (!enabled) {
        if (localCameraStream) {
          localCameraStream.getTracks().forEach((t) => t.stop());
        }
        localCameraStream = null;
        localCameraTrack = null;
        for (const peer of peers.values()) {
          await peer.cameraTransceiver.sender.replaceTrack(null).catch(() => undefined);
        }
        broadcastMediaState();
        emitParticipants();
        return;
      }

      if (localCameraStream) {
        localCameraStream.getTracks().forEach((t) => t.stop());
      }
      const wifi = isLikelyWifiConnection();
      const videoConstraints: MediaTrackConstraints = {
        width: { ideal: wifi ? 1280 : 640 },
        height: { ideal: wifi ? 720 : 360 },
        frameRate: { ideal: wifi ? 24 : 15, max: wifi ? 30 : 20 },
        ...(options?.deviceId
          ? { deviceId: { exact: options.deviceId } }
          : currentCameraDeviceId && !options?.facingMode
            ? { deviceId: { exact: currentCameraDeviceId } }
            : { facingMode: options?.facingMode ?? 'user' }),
      };

      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      });
      const track = stream.getVideoTracks()[0];
      if (!track) throw new Error('No camera track available');

      localCameraStream = stream;
      localCameraTrack = track;

      track.onended = () => {
        if (localCameraTrack === track) {
          localCameraStream = null;
          localCameraTrack = null;
          for (const peer of peers.values()) {
            void peer.cameraTransceiver.sender.replaceTrack(null).catch(() => undefined);
          }
          broadcastMediaState();
          emitParticipants();
        }
      };

      for (const peer of peers.values()) {
        await peer.cameraTransceiver.sender.replaceTrack(track).catch(() => undefined);
      }

      broadcastMediaState();
      emitParticipants();
    } catch (err) {
      callbacks.onError(classifyMediaError(err, 'camera'));
      throw err;
    }
  };

  const setScreenShareEnabled: RtcClientSession['setScreenShareEnabled'] = async (enabled) => {
    try {
      if (!enabled) {
        if (localScreenStream) {
          localScreenStream.getTracks().forEach((t) => t.stop());
        }
        localScreenStream = null;
        localScreenTrack = null;
        for (const peer of peers.values()) {
          if (peer.screenSender) {
            try {
              peer.pc.removeTrack(peer.screenSender);
            } catch {
              // ignore
            }
            peer.screenSender = null;
          }
        }
        broadcastMediaState();
        emitParticipants();
        return;
      }

      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 12, max: 15 },
        },
        audio: false,
      });
      const track = stream.getVideoTracks()[0];
      if (!track) throw new Error('No screen share track available');

      localScreenStream = stream;
      localScreenTrack = track;

      track.onended = () => {
        if (localScreenTrack === track) {
          void setScreenShareEnabled(false).catch(() => undefined);
        }
      };

      for (const peer of peers.values()) {
        if (peer.screenSender) {
          await peer.screenSender.replaceTrack(track).catch(() => undefined);
        } else {
          peer.screenSender = peer.pc.addTrack(track, stream);
        }
      }

      broadcastMediaState();
      emitParticipants();
    } catch (err) {
      callbacks.onError(classifyMediaError(err, 'screen'));
      throw err;
    }
  };

  const disconnectAll = async () => {
    if (disposed) return;
    disposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    }
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (statsTimer !== null) {
      window.clearInterval(statsTimer);
    }
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
    for (const userId of Array.from(peers.keys())) {
      cleanupPeer(userId, false);
    }
    stopAllLocalTracks();
    callbacks.onConnectionStateChanged('disconnected');
  };

  const handlePageHide = () => {
    void disconnectAll();
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
  }

  // Acquire initial tracks if user opted in on PreJoinScreen before connecting SSE
  if (initialMicEnabled) {
    await setMicEnabled(true, currentMicDeviceId).catch(() => undefined);
  }
  if (initialCameraEnabled) {
    await setCameraEnabled(true, { deviceId: currentCameraDeviceId }).catch(() => undefined);
  }

  await openSignalingStream();
  emitParticipants();

  return {
    setMicEnabled,
    setCameraEnabled,
    async switchCameraFacing(nextFacing) {
      currentCameraDeviceId = undefined;
      await setCameraEnabled(true, { facingMode: nextFacing });
    },
    async switchAudioOutput(deviceId) {
      currentSpeakerDeviceId = deviceId;
      for (const peer of peers.values()) {
        if (peer.remoteAudioEl && 'setSinkId' in peer.remoteAudioEl) {
          await (
            peer.remoteAudioEl as HTMLAudioElement & {
              setSinkId: (id: string) => Promise<void>;
            }
          )
            .setSinkId(deviceId)
            .catch(() => undefined);
        }
      }
    },
    setScreenShareEnabled,
    async setDataSaver(enabled) {
      dataSaverActive = enabled;
      if (enabled && localCameraTrack) {
        await setCameraEnabled(false).catch(() => undefined);
      }
      emitParticipants();
    },
    setTileVisibility(identity, visible) {
      if (visible) hiddenIdentities.delete(identity);
      else hiddenIdentities.add(identity);
      emitParticipants();
    },
    updateToken(nextToken: string) {
      currentToken = nextToken;
    },
    disconnect: disconnectAll,
  };
}
