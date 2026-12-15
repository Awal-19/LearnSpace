import { Headphones, Mic, MicOff, Shield, Video, VideoOff, Wifi } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Avatar, Badge, Button, Modal } from '../../design';
import { classifyMediaError, type MediaFailureInfo } from './rtcClient';

export interface PreJoinSelection {
  micEnabled: boolean;
  cameraEnabled: boolean;
  audioOnlyMode: boolean;
  micDeviceId?: string;
  cameraDeviceId?: string;
  speakerDeviceId?: string;
}

interface PreJoinScreenProps {
  open: boolean;
  groupName: string;
  userName: string;
  userAvatarUrl?: string | null;
  videoAllowed: boolean;
  videoBlockedReason?: string | null;
  activeCount: number;
  activeCameraCount: number;
  maxVideoParticipants: number;
  joining: boolean;
  onClose: () => void;
  onJoin: (selection: PreJoinSelection) => void;
}

export function PreJoinScreen({
  open,
  groupName,
  userName,
  userAvatarUrl,
  videoAllowed,
  videoBlockedReason,
  activeCount,
  activeCameraCount,
  maxVideoParticipants,
  joining,
  onClose,
  onJoin,
}: PreJoinScreenProps) {
  // Both mic and camera start OFF by default
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [micId, setMicId] = useState('');
  const [camId, setCamId] = useState('');
  const [speakerId, setSpeakerId] = useState('');
  const [previewError, setPreviewError] = useState<MediaFailureInfo | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCameraPreview = () => {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const stopMicPreview = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    setMicLevel(0);
  };

  const stopAllPreviews = () => {
    stopCameraPreview();
    stopMicPreview();
  };

  const refreshDevices = async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(list);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!open) {
      stopAllPreviews();
      setMicOn(false);
      setCamOn(false);
      setPreviewError(null);
      return;
    }
    void refreshDevices();
    return () => {
      stopAllPreviews();
    };
  }, [open]);

  // Camera preview lifecycle
  useEffect(() => {
    if (!open || !camOn || !videoAllowed) {
      stopCameraPreview();
      return;
    }
    let cancelled = false;
    setPreviewError(null);
    void navigator.mediaDevices
      ?.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 360 },
          frameRate: { ideal: 15 },
          ...(camId ? { deviceId: { exact: camId } } : { facingMode: 'user' }),
        },
        audio: false,
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        camStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        void refreshDevices();
      })
      .catch((err) => {
        if (!cancelled) {
          setCamOn(false);
          setPreviewError(classifyMediaError(err, 'camera'));
        }
      });

    return () => {
      cancelled = true;
      stopCameraPreview();
    };
  }, [open, camOn, camId, videoAllowed]);

  // Microphone level meter lifecycle
  useEffect(() => {
    if (!open || !micOn) {
      stopMicPreview();
      return;
    }
    let cancelled = false;
    setPreviewError(null);
    void navigator.mediaDevices
      ?.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(micId ? { deviceId: { exact: micId } } : {}),
        },
        video: false,
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        micStreamRef.current = stream;
        void refreshDevices();
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (cancelled) return;
            analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) sum += data[i] ?? 0;
            const avg = sum / data.length;
            setMicLevel(Math.min(100, Math.round((avg / 90) * 100)));
            rafRef.current = requestAnimationFrame(tick);
          };
          tick();
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setMicOn(false);
          setPreviewError(classifyMediaError(err, 'microphone'));
        }
      });

    return () => {
      cancelled = true;
      stopMicPreview();
    };
  }, [open, micOn, micId]);

  const mics = devices.filter((d) => d.kind === 'audioinput');
  const cams = devices.filter((d) => d.kind === 'videoinput');
  const speakers = devices.filter((d) => d.kind === 'audiooutput');

  const submitJoin = (audioOnlyMode: boolean) => {
    stopAllPreviews();
    onJoin({
      micEnabled: micOn,
      cameraEnabled: audioOnlyMode ? false : camOn && videoAllowed,
      audioOnlyMode,
      micDeviceId: micId || undefined,
      cameraDeviceId: camId || undefined,
      speakerDeviceId: speakerId || undefined,
    });
  };

  return (
    <Modal open={open} onClose={onClose} title={`Join ${groupName} study room`}>
      <div className="space-y-4">
        {/* Camera Preview Stage */}
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-line bg-surface2">
          {camOn && videoAllowed ? (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              aria-label="Your camera preview"
              className="h-full w-full -scale-x-100 object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center">
              <Avatar name={userName} src={userAvatarUrl} size="lg" />
              <p className="text-sm font-bold text-fg">{userName}</p>
              <p className="text-xs font-medium text-muted">
                {videoAllowed
                  ? 'Camera is off by default. Turn it on to preview.'
                  : (videoBlockedReason ?? 'Audio-only room')}
              </p>
            </div>
          )}

          <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
            <Badge tone="neutral" className="bg-surface/90 text-[11px] font-semibold text-fg">
              <Shield className="mr-1 inline h-3 w-3" aria-hidden="true" />
              This room is not recorded
            </Badge>
            {activeCount > 0 ? (
              <Badge tone="success" className="text-[11px]">
                {activeCount} in room · {activeCameraCount}/{maxVideoParticipants} cameras
              </Badge>
            ) : null}
          </div>
        </div>

        {/* Mic Level Meter & Media Toggles (both OFF by default) */}
        <div className="space-y-2.5 rounded-xl border border-line bg-surface2/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant={micOn ? 'primary' : 'secondary'}
                pill
                aria-pressed={micOn}
                onClick={() => setMicOn((v) => !v)}
                className="min-h-[44px] px-4"
              >
                {micOn ? (
                  <Mic className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <MicOff className="h-4 w-4" aria-hidden="true" />
                )}
                {micOn ? 'Mic on' : 'Mic off'}
              </Button>

              <Button
                type="button"
                variant={camOn ? 'primary' : 'secondary'}
                pill
                aria-pressed={camOn}
                disabled={!videoAllowed}
                title={videoBlockedReason ?? undefined}
                onClick={() => setCamOn((v) => !v)}
                className="min-h-[44px] px-4"
              >
                {camOn ? (
                  <Video className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <VideoOff className="h-4 w-4" aria-hidden="true" />
                )}
                {camOn ? 'Camera on' : 'Camera off'}
              </Button>
            </div>

            {/* Live microphone level bar */}
            <div className="flex items-center gap-2 text-xs font-semibold text-muted">
              <span>Mic level</span>
              <div
                aria-label={`Microphone input level ${micLevel}%`}
                className="h-2.5 w-24 overflow-hidden rounded-full bg-surface"
              >
                <div
                  className="h-full rounded-full bg-success transition-all duration-75"
                  style={{ width: `${micOn ? Math.max(8, micLevel) : 0}%` }}
                />
              </div>
            </div>
          </div>

          {/* Device Selectors */}
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="block text-[11px] font-semibold text-fg">
              Microphone
              <select
                aria-label="Select microphone"
                value={micId}
                onChange={(e) => setMicId(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-xs font-medium text-fg"
              >
                <option value="">Default microphone</option>
                {mics.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Microphone ${i + 1}`}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-[11px] font-semibold text-fg">
              Speaker
              <select
                aria-label="Select speaker"
                value={speakerId}
                onChange={(e) => setSpeakerId(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-xs font-medium text-fg"
              >
                <option value="">Default speaker</option>
                {speakers.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Speaker ${i + 1}`}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-[11px] font-semibold text-fg">
              Camera
              <select
                aria-label="Select camera"
                value={camId}
                disabled={!videoAllowed}
                onChange={(e) => setCamId(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-line bg-surface px-2 text-xs font-medium text-fg disabled:opacity-50"
              >
                <option value="">Default camera</option>
                {cams.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Camera ${i + 1}`}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Data usage hint */}
        <div className="flex items-start gap-2 rounded-xl border border-line bg-surface p-3 text-xs font-medium text-fg">
          <Wifi
            className="mt-0.5 h-4 w-4 shrink-0 text-primary-600 dark:text-primary-400"
            aria-hidden="true"
          />
          <div>
            <p className="font-bold">Video uses more data. Use Wi-Fi if you can.</p>
            <p className="mt-0.5 text-muted">
              Default video is 360p (15 fps) to keep mobile data usage low. Do not record or
              screenshot without consent.
            </p>
          </div>
        </div>

        {previewError ? (
          <div
            role="alert"
            className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-xs text-fg"
          >
            <p className="font-bold">{previewError.title}</p>
            <p className="mt-0.5 text-muted">{previewError.message}</p>
            {previewError.steps ? (
              <ul className="mt-2 space-y-1">
                {previewError.steps.map((s) => (
                  <li key={s.platform}>
                    <strong>{s.platform}:</strong> {s.instruction}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Button
            type="button"
            variant="secondary"
            pill
            disabled={joining}
            onClick={() => submitJoin(true)}
            className="min-h-[44px] px-4"
          >
            <Headphones className="h-4 w-4" aria-hidden="true" />
            Join audio-only
          </Button>
          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              pill
              loading={joining}
              onClick={() => submitJoin(false)}
              className="min-h-[44px] px-5 font-bold"
            >
              Join room
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
