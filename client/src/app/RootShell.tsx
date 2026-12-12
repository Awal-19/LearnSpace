import { Outlet } from 'react-router-dom';
import { AppBackdrop } from './AppBackdrop';

/**
 * Top-level route shell that renders `<AppBackdrop />` ONCE above every route
 * (auth, university student, SHS student, admin, super admin, legal).
 *
 * Switching theme or navigating within an area never remounts or reloads the
 * background photograph.
 */
export function RootShell() {
  return (
    <>
      <AppBackdrop />
      <Outlet />
    </>
  );
}
