import { ArrowUpRight, Headphones, Mic, MicOff, PhoneOff, WifiOff } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, cn, motion, MOTION_SPRING, SpeakingBars } from '../../design';
import { useStudyRoom } from './StudyRoomContext';

/**
 * Persistent floating mini-bar that keeps the student connected in their study room
 * while they browse Notes, Study, Documents, Planner, or other pages.
 */
export function RoomMiniBar() {
  const { activeRoom, connectionState, participants, micMuted, toggleMic, leaveRoom } =
    useStudyRoom();
  const location = useLocation();
  const navigate = useNavigate();

  // When the user is already on the group's page, the full StudyRoomPanel is visible there.
  const isOnGroupPage = Boolean(activeRoom && location.pathname === activeRoom.groupPath);
  const visible = Boolean(activeRoom && !isOnGroupPage);
  const activeSpeaker = participants.find((p) => p.isSpeaking);

  return (
    <AnimatePresence>
      {visible && activeRoom ? (
        <motion.aside
          key="room-mini-bar"
          initial={{ opacity: 0, y: 20, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.96 }}
          transition={MOTION_SPRING}
          aria-label={`Active study room: ${activeRoom.groupName}`}
          className={cn(
            'glass-card fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-3 right-3 z-40 flex items-center justify-between gap-2 rounded-2xl border border-line/80 px-3 py-2 shadow-xl',
            'sm:left-auto sm:right-6 sm:w-auto sm:min-w-[340px] sm:max-w-md lg:bottom-6 lg:right-40',
          )}
        >
          <button
            type="button"
            onClick={() => navigate(activeRoom.groupPath)}
            className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 rounded-xl px-1.5 text-left transition hover:bg-surface2/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          >
            <span
              className={cn(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                connectionState === 'reconnecting'
                  ? 'bg-warning/20 text-warning'
                  : 'bg-success/20 text-success',
              )}
            >
              {connectionState === 'reconnecting' ? (
                <WifiOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Headphones className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-bold text-fg">{activeRoom.groupName}</span>
                <SpeakingBars active={Boolean(activeSpeaker)} />
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
              </div>
              <p className="truncate text-xs font-medium text-muted">
                {connectionState === 'reconnecting'
                  ? 'Reconnecting…'
                  : activeSpeaker
                    ? `${activeSpeaker.name} speaking · ${participants.length} in room`
                    : `${participants.length} in study room · Not recorded`}
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void toggleMic()}
              aria-pressed={!micMuted}
              aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={cn(
                'inline-flex h-11 min-w-[44px] items-center justify-center rounded-full px-3 text-xs font-semibold transition hover:-translate-y-[1px] active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                micMuted
                  ? 'border border-line bg-surface text-fg hover:bg-surface2'
                  : 'bg-primary-600 text-onPrimary hover:bg-primary-700',
              )}
            >
              {micMuted ? (
                <MicOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void leaveRoom()}
              aria-label="Leave study room"
              className="inline-flex h-11 min-w-[44px] items-center justify-center rounded-full bg-dangerFill px-3 text-xs font-semibold text-onPrimary transition hover:-translate-y-[1px] hover:bg-dangerScale-800 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-danger"
            >
              <PhoneOff className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );
}
