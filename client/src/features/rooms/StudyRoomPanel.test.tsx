import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as DesignModule from '../../design';
import type * as RtcClientModule from './rtcClient';
import { classifyMediaError } from './rtcClient';
import { StudyRoomProvider } from './StudyRoomContext';
import { StudyRoomPanel } from './StudyRoomPanel';

vi.mock('../../app/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'user-1',
      name: 'Kwame Student',
      email: 'kwame@uni.edu.gh',
      avatarUrl: null,
      emailVerified: true,
      learnerType: 'university',
    },
  }),
}));

vi.mock('../../design', async () => {
  const actual = await vi.importActual<typeof DesignModule>('../../design');
  return {
    ...actual,
    useToast: () => ({ show: vi.fn() }),
  };
});

const fetchStatusMock = vi.fn();
const joinRoomApiMock = vi.fn();
const leaveRoomApiMock = vi.fn();

vi.mock('./roomsApi', () => ({
  fetchGroupRoomStatus: (...args: unknown[]) => fetchStatusMock(...args),
  joinOrStartGroupRoom: (...args: unknown[]) => joinRoomApiMock(...args),
  leaveStudyRoom: (...args: unknown[]) => leaveRoomApiMock(...args),
  heartbeatStudyRoom: vi.fn(async () => ({
    ok: true,
    durationMinutes: 1,
    videoAllowed: true,
    videoBlockedReason: null,
  })),
  refreshStudyRoomToken: vi.fn(async () => ({
    token: 't2',
    expiresAt: new Date(Date.now() + 300_000).toISOString(),
    ttlSeconds: 300,
    serverUrl: 'wss://mock',
  })),
  moderateEndRoom: vi.fn(),
  moderateLockRoom: vi.fn(),
  moderateMuteRoomParticipant: vi.fn(),
  moderateRoomParticipantMedia: vi.fn(),
  moderateRemoveRoomParticipant: vi.fn(),
  reportRoomParticipant: vi.fn(),
}));

const connectRtcMock = vi.fn();
vi.mock('./rtcClient', async () => {
  const actual = await vi.importActual<typeof RtcClientModule>('./rtcClient');
  return {
    ...actual,
    connectRtcSession: (...args: unknown[]) => connectRtcMock(...args),
  };
});

function renderPanel() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <StudyRoomProvider>
          <StudyRoomPanel
            groupId="group-1"
            groupName="CS 201 Study Circle"
            groupPath="/community/groups/group-1"
            focusRemainingSec={0}
            onStartFocus={async () => undefined}
            onFocusChat={() => undefined}
          />
        </StudyRoomProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('StudyRoomPanel video, pre-join & media failure handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn(),
        enumerateDevices: vi.fn(async () => []),
      },
      configurable: true,
    });
  });

  it('classifies denied permissions and camera-in-use errors with device recovery instructions', () => {
    const denied = new Error('Permission denied');
    denied.name = 'NotAllowedError';
    const deniedInfo = classifyMediaError(denied, 'camera');
    expect(deniedInfo.kind).toBe('permission_denied');
    expect(deniedInfo.steps?.map((s) => s.platform)).toEqual([
      'iPhone Safari',
      'Android Chrome',
      'Desktop Chrome / Edge',
    ]);

    const busy = new Error('Could not start video source');
    busy.name = 'NotReadableError';
    const busyInfo = classifyMediaError(busy, 'camera');
    expect(busyInfo.kind).toBe('device_in_use');
    expect(busyInfo.title).toContain('in use by another app');
  });

  it('shows friendly unavailable message without crashing when RTC provider is down', async () => {
    fetchStatusMock.mockResolvedValue({
      available: false,
      unavailableReason: 'Rooms are temporarily unavailable',
      voiceAllowed: true,
      videoAllowed: true,
      videoBlockedReason: null,
      screenShareAllowed: true,
      rulesAccepted: true,
      rules: [],
      privacyNote: 'This room is not recorded.',
      logRetentionDays: 30,
      maxAudioParticipants: 20,
      maxVideoParticipants: 8,
      activeCameraCount: 0,
      dailyVideoMinutesRemaining: 45,
      userRole: 'member',
      isModerator: false,
      learnerScope: 'university',
      room: null,
    });

    renderPanel();
    expect(await screen.findByText('Rooms are temporarily unavailable')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /start study room/i })).toBeDisabled();
  });

  it('disables camera button when admin video switch is off while keeping voice open', async () => {
    const user = userEvent.setup();
    fetchStatusMock.mockResolvedValue({
      available: true,
      unavailableReason: null,
      voiceAllowed: true,
      videoAllowed: false,
      videoBlockedReason:
        'Video is currently turned off by administrators — voice rooms remain available.',
      screenShareAllowed: false,
      rulesAccepted: true,
      rules: [],
      privacyNote: 'This room is not recorded.',
      logRetentionDays: 30,
      maxAudioParticipants: 20,
      maxVideoParticipants: 8,
      activeCameraCount: 0,
      dailyVideoMinutesRemaining: 45,
      userRole: 'member',
      isModerator: false,
      learnerScope: 'university',
      room: null,
    });

    joinRoomApiMock.mockResolvedValue({
      roomId: 'room-1',
      groupId: 'group-1',
      groupName: 'CS 201 Study Circle',
      learnerScope: 'university',
      provider: 'mock',
      serverUrl: 'wss://mock',
      roomName: 'lr_abc',
      token: 'tok',
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
      ttlSeconds: 300,
      mode: 'audio',
      isLocked: false,
      isModerator: false,
      canUseVideo: false,
      videoBlockedReason:
        'Video is currently turned off by administrators — voice rooms remain available.',
      canScreenShare: false,
      recordingEnabled: false,
      privacyNote: 'This room is not recorded.',
      logRetentionDays: 30,
      maxParticipants: 20,
      maxVideoParticipants: 8,
      activeCameraCount: 0,
      participants: [
        {
          userId: 'user-1',
          name: 'Kwame Student',
          avatarUrl: null,
          role: 'member',
          joinedAt: new Date().toISOString(),
          usedVideo: false,
          cameraEnabled: false,
          screenSharing: false,
          handRaised: false,
          mutedByMod: false,
        },
      ],
    });

    connectRtcMock.mockImplementation(async ({ callbacks }) => {
      callbacks.onConnectionStateChanged('connected');
      return {
        setMicEnabled: vi.fn(),
        setCameraEnabled: vi.fn(),
        switchCameraFacing: vi.fn(),
        switchAudioOutput: vi.fn(),
        setScreenShareEnabled: vi.fn(),
        setDataSaver: vi.fn(),
        setTileVisibility: vi.fn(),
        disconnect: vi.fn(async () => undefined),
      };
    });

    renderPanel();
    await user.click(await screen.findByRole('button', { name: /start study room/i }));

    // Pre-join shows camera disabled & Wi-Fi hint
    expect(
      await screen.findByText(/Video uses more data\. Use Wi-Fi if you can\./i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /camera off/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /^join room$/i }));

    // Inside room: camera button is disabled, voice unmute works
    const camButtons = await screen.findAllByRole('button', { name: /^camera$/i });
    expect(camButtons[0]).toBeDisabled();
    const unmuteButtons = screen.getAllByRole('button', { name: /unmute/i });
    expect(unmuteButtons[0]).not.toBeDisabled();
  });

  it('shows first-join rules, pre-join preview, unified tiles, permission recovery, and reconnect alert', async () => {
    const user = userEvent.setup();
    fetchStatusMock.mockResolvedValue({
      available: true,
      unavailableReason: null,
      voiceAllowed: true,
      videoAllowed: true,
      videoBlockedReason: null,
      screenShareAllowed: true,
      rulesAccepted: false,
      rules: [
        'Be respectful and stay focused on studying together.',
        'Camera use is always optional.',
      ],
      privacyNote: 'This room is not recorded.',
      logRetentionDays: 30,
      maxAudioParticipants: 20,
      maxVideoParticipants: 8,
      activeCameraCount: 0,
      dailyVideoMinutesRemaining: 45,
      userRole: 'owner',
      isModerator: true,
      learnerScope: 'university',
      room: null,
    });

    joinRoomApiMock.mockResolvedValue({
      roomId: 'room-1',
      groupId: 'group-1',
      groupName: 'CS 201 Study Circle',
      learnerScope: 'university',
      provider: 'mock',
      serverUrl: 'wss://mock',
      roomName: 'lr_abc',
      token: 'tok',
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
      ttlSeconds: 300,
      mode: 'audio',
      isLocked: false,
      isModerator: true,
      canUseVideo: true,
      videoBlockedReason: null,
      canScreenShare: true,
      recordingEnabled: false,
      privacyNote: 'This room is not recorded.',
      logRetentionDays: 30,
      maxParticipants: 20,
      maxVideoParticipants: 8,
      activeCameraCount: 0,
      participants: [
        {
          userId: 'user-1',
          name: 'Kwame Student',
          avatarUrl: null,
          role: 'owner',
          joinedAt: new Date().toISOString(),
          usedVideo: false,
          cameraEnabled: false,
          screenSharing: false,
          handRaised: false,
          mutedByMod: false,
        },
      ],
    });

    let capturedCallbacks: {
      onConnectionStateChanged: (s: 'connected' | 'reconnecting') => void;
      onError: (info: ReturnType<typeof classifyMediaError>) => void;
    } | null = null;

    connectRtcMock.mockImplementation(async ({ callbacks }) => {
      capturedCallbacks = callbacks;
      callbacks.onConnectionStateChanged('connected');
      return {
        setMicEnabled: vi.fn(async () => {
          const denied = new Error('Permission denied');
          denied.name = 'NotAllowedError';
          callbacks.onError(classifyMediaError(denied, 'microphone'));
          throw denied;
        }),
        setCameraEnabled: vi.fn(),
        switchCameraFacing: vi.fn(),
        switchAudioOutput: vi.fn(),
        setScreenShareEnabled: vi.fn(),
        setDataSaver: vi.fn(),
        setTileVisibility: vi.fn(),
        disconnect: vi.fn(async () => undefined),
      };
    });

    renderPanel();

    await user.click(await screen.findByRole('button', { name: /start study room/i }));

    // Community rules modal includes optional camera note
    expect(await screen.findByText(/Camera use is always optional/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /I agree/i }));

    // Pre-join preview modal appears with mic/cam off by default
    expect(
      await screen.findByText(/Video uses more data\. Use Wi-Fi if you can\./i),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^join room$/i }));

    // Unified participant tile & no-recording notice rendered
    expect((await screen.findAllByTestId('room-tile-user-1')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText(/This room is not recorded/i)).length).toBeGreaterThan(0);

    // Attempt to unmute -> permission denied steps
    const unmuteButtons = screen.getAllByRole('button', { name: /unmute/i });
    await user.click(unmuteButtons[0]!);

    expect(
      (await screen.findAllByText(/Microphone permission is blocked/i)).length,
    ).toBeGreaterThan(0);
    expect((await screen.findAllByText(/iPhone Safari/i)).length).toBeGreaterThan(0);

    // Simulate dropped connection -> reconnect banner
    capturedCallbacks!.onConnectionStateChanged('reconnecting');
    await waitFor(() => {
      expect(screen.getAllByText(/Connection dropped/i).length).toBeGreaterThan(0);
    });
  });
});
