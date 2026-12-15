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
  heartbeatStudyRoom: vi.fn(async () => ({ ok: true, durationMinutes: 1 })),
  refreshStudyRoomToken: vi.fn(async () => ({
    token: 't2',
    expiresAt: new Date(Date.now() + 300_000).toISOString(),
    ttlSeconds: 300,
    serverUrl: 'wss://mock',
  })),
  moderateEndRoom: vi.fn(),
  moderateLockRoom: vi.fn(),
  moderateMuteRoomParticipant: vi.fn(),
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
          />
        </StudyRoomProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('StudyRoomPanel & media failure handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('classifies denied microphone permissions with iPhone Safari, Android Chrome, and Desktop instructions', () => {
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: vi.fn() },
      configurable: true,
    });

    const err = new Error('Permission denied');
    err.name = 'NotAllowedError';
    const info = classifyMediaError(err, 'microphone');
    expect(info.kind).toBe('permission_denied');
    expect(info.steps?.map((s) => s.platform)).toEqual([
      'iPhone Safari',
      'Android Chrome',
      'Desktop Chrome / Edge',
    ]);
  });

  it('shows friendly unavailable message without crashing when RTC provider is down', async () => {
    fetchStatusMock.mockResolvedValue({
      available: false,
      unavailableReason: 'Rooms are temporarily unavailable',
      voiceAllowed: true,
      videoAllowed: true,
      screenShareAllowed: true,
      rulesAccepted: true,
      rules: [],
      privacyNote: 'This room is not recorded.',
      logRetentionDays: 30,
      maxAudioParticipants: 20,
      maxVideoParticipants: 8,
      userRole: 'member',
      isModerator: false,
      learnerScope: 'university',
      room: null,
    });

    renderPanel();
    expect(await screen.findByText('Rooms are temporarily unavailable')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /voice room/i })).toBeDisabled();
  });

  it('shows first-join rules, joins muted, handles permission denial, and shows reconnect banner', async () => {
    const user = userEvent.setup();
    fetchStatusMock.mockResolvedValue({
      available: true,
      unavailableReason: null,
      voiceAllowed: true,
      videoAllowed: true,
      screenShareAllowed: true,
      rulesAccepted: false,
      rules: ['Be respectful and stay focused on studying together.'],
      privacyNote: 'This room is not recorded.',
      logRetentionDays: 30,
      maxAudioParticipants: 20,
      maxVideoParticipants: 8,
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
      canScreenShare: true,
      recordingEnabled: false,
      privacyNote: 'This room is not recorded.',
      logRetentionDays: 30,
      maxParticipants: 20,
      participants: [
        {
          userId: 'user-1',
          name: 'Kwame Student',
          avatarUrl: null,
          role: 'owner',
          joinedAt: new Date().toISOString(),
          usedVideo: false,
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
        setScreenShareEnabled: vi.fn(),
        setDataSaver: vi.fn(),
        disconnect: vi.fn(async () => undefined),
      };
    });

    renderPanel();

    const joinBtn = await screen.findByRole('button', { name: /voice room/i });
    await user.click(joinBtn);

    // Community rules modal appears on first join
    expect(await screen.findByText(/Community rules for CS 201 Study Circle/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /I agree/i }));

    // Joined muted with non-recording notice visible
    expect((await screen.findAllByText(/This room is not recorded/i)).length).toBeGreaterThan(0);

    // Attempt to unmute -> triggers permission denied recovery steps
    const unmuteButtons = screen.getAllByRole('button', { name: /unmute/i });
    await user.click(unmuteButtons[0]!);

    expect(
      (await screen.findAllByText(/Microphone permission is blocked/i)).length,
    ).toBeGreaterThan(0);
    expect((await screen.findAllByText(/iPhone Safari/i)).length).toBeGreaterThan(0);

    // Simulate dropped connection -> shows reconnect alert
    capturedCallbacks!.onConnectionStateChanged('reconnecting');
    await waitFor(() => {
      expect(screen.getAllByText(/Connection dropped/i).length).toBeGreaterThan(0);
    });
  });
});
