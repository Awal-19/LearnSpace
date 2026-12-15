import { Outlet } from 'react-router-dom';
import { StudyRoomProvider } from '../features/rooms/StudyRoomContext';
import { AppBackdrop } from './AppBackdrop';

/**
 * Top-level route shell that renders `<AppBackdrop />` ONCE above every route
 * (auth, university student, SHS student, admin, super admin, legal) and keeps
 * active live study room sessions alive across page navigation.
 *
 * Switching theme or navigating within an area never remounts or reloads the
 * background photograph.
 */
export function RootShell() {
  return (
    <StudyRoomProvider>
      <AppBackdrop />
      <Outlet />
    </StudyRoomProvider>
  );
}
