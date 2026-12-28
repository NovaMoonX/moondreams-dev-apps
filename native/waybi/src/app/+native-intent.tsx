import { holdCards } from '@/news/holdCards';
import { rememberInviteCode } from '@/onboarding/afterSignIn';

// An invite link (the site's /waybi/join/K7Q4MD, or the app's own waybi://join/K7Q4MD from the
// invite page's button) opens **Join with an invite** with its code filled in. Signed out, the code
// waits until sign-in (src/onboarding/afterSignIn.ts).
export function redirectSystemPath({
  path,
}: {
  path: string;
  initial: boolean;
}) {
  const code = /(?:^|[/:])join\/([A-Za-z0-9-]{6,8})(?:[/?#]|$)/.exec(path)?.[1];
  if (!code) return path;
  // They came for the invite: the map's cards wait for the next time they open Waybi.
  holdCards();
  const clean = code.toUpperCase().replace(/-/g, '');
  rememberInviteCode(clean);
  return `/onboarding/join?code=${clean}`;
}
