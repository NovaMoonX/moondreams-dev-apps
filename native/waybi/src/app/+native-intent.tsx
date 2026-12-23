import { rememberInviteCode } from '@/onboarding/afterSignIn';

// An invite link (waybi://join/K7Q4MD) opens **Join with an invite** with its code filled in. Signed out, the code
// waits until sign-in (src/onboarding/afterSignIn.ts).
export function redirectSystemPath({
  path,
}: {
  path: string;
  initial: boolean;
}) {
  const code = /(?:^|[/:])join\/([A-Za-z0-9-]{6,8})(?:[/?#]|$)/.exec(path)?.[1];
  if (!code) return path;
  const clean = code.toUpperCase().replace(/-/g, '');
  rememberInviteCode(clean);
  return `/onboarding/join?code=${clean}`;
}
