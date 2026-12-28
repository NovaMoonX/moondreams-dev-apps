import { getApp } from '@react-native-firebase/app';
import {
  type AuthCredential,
  getAuth,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  OAuthProvider,
  AppleAuthProvider,
  PhoneAuthProvider,
  type AuthProvider,
  type User,
  verifyBeforeUpdateEmail,
  verifyPhoneNumber,
} from '@react-native-firebase/auth';
import {
  GoogleSignin,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

// One account per person (owner, Dec 21): Google, Apple and a phone number all lead into the same Firebase user.
// Firebase's "one account per email" setting makes a second provider with the same email fail with
// account-exists-with-different-credential; signIn.ts keeps that credential here and adds it once the person signs
// in the way they used before. Apple's hidden email never matches, so the account page also adds a way by hand.

export type ProviderName = 'Google' | 'Apple' | 'phone number';
export type LinkResult =
  | { ok: true }
  | { ok: false; cancelled: true }
  | { ok: false; cancelled: false; message: string; error?: unknown };

const CANCELLED: LinkResult = { ok: false, cancelled: true };
const failed = (message: string, error?: unknown): LinkResult => ({
  ok: false,
  cancelled: false,
  message,
  error,
});

let pending: { credential: AuthCredential; name: ProviderName; heldAt: number } | null = null;

// A Google ID token lasts an hour; after 50 minutes a held one is likely to be refused, so it isn't tried.
const HOLD_MS = 50 * 60 * 1000;

/** Keeps a sign-in Firebase turned away because the email already has an account, to add after the next sign-in. */
export function holdForLinking(credential: AuthCredential, name: ProviderName) {
  pending = { credential, name, heldAt: Date.now() };
}

/** Forgets a held sign-in, so a later person on this phone never gets it added to their account. */
export function dropPendingLink() {
  pending = null;
}

/** What happened to a held way in after a sign-in: added, not added (with why), or nothing was held. */
export type PendingLink = { added: ProviderName } | { notAdded: ProviderName; message: string; error: unknown } | null;

/** After a sign-in: adds the held way in, if any. The person was told Waybi would add it, so a failure is returned. */
export async function finishPendingLink(): Promise<PendingLink> {
  const held = pending;
  pending = null;
  const user = getAuth(getApp()).currentUser;
  if (!held || !user) return null;
  const tryAgain = `To add ${held.name}, tap your picture at the top right.`;
  if (Date.now() - held.heldAt > HOLD_MS) {
    return {
      notAdded: held.name,
      message: `Waybi didn't add ${held.name}, since that was a while ago. ${tryAgain}`,
      error: new Error(`The held ${held.name} sign-in was over 50 minutes old, so its token had likely expired; it wasn't tried.`),
    };
  }
  try {
    await linkWithCredential(user, held.credential);
    return { added: held.name };
  } catch (error) {
    const failure = linkFailure(held.name, error);
    const message = failure.ok || failure.cancelled ? `Couldn't add ${held.name}.` : failure.message;
    return { notAdded: held.name, message: `${message} ${tryAgain}`, error };
  }
}

/** Which ways in this account has, from Firebase's provider list. */
export function waysIn(user: User): {
  google?: string;
  apple?: string;
  phone?: string;
} {
  const ways: { google?: string; apple?: string; phone?: string } = {};
  for (const info of user.providerData) {
    if (info.providerId === 'google.com') ways.google = info.email ?? 'Added';
    if (info.providerId === 'apple.com') ways.apple = info.email ?? 'Added';
    if (info.providerId === 'phone')
      ways.phone = info.phoneNumber ?? user.phoneNumber ?? 'Added';
  }
  return ways;
}

/** Apple's Hide My Email address, which can't be written to from outside Apple's relay. */
export const isHiddenAppleEmail = (email: string | null | undefined) =>
  Boolean(email?.toLowerCase().endsWith('@privaterelay.appleid.com'));

function linkFailure(name: ProviderName, error: unknown): LinkResult {
  const code = (error as { code?: string }).code;
  if (
    code === 'auth/credential-already-in-use' ||
    code === 'auth/account-exists-with-different-credential'
  ) {
    return failed(
      `That ${name} already has its own Waybi account, so it can't be added to this one.`,
      error,
    );
  }
  if (code === 'auth/provider-already-linked')
    return failed(`Your account already has a ${name}.`, error);
  if (code === 'auth/requires-recent-login')
    return failed(
      'For your safety, sign out and back in, then try again.',
      error,
    );
  if (code === 'auth/operation-not-allowed')
    return failed(`Adding a ${name} isn't ready yet.`, error);
  return failed(`Couldn't add your ${name}. Try again.`, error);
}

export async function addGoogle(
  user: User,
  webClientId: string | null,
): Promise<LinkResult> {
  if (!webClientId)
    return failed("Google sign-in isn't set up in this build yet.");
  try {
    if (Platform.OS === 'android')
      await GoogleSignin.hasPlayServices({
        showPlayServicesUpdateDialog: true,
      });
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return CANCELLED;
    if (!response.data.idToken)
      return failed("Google didn't send back a sign-in token. Try again.");
    await linkWithCredential(
      user,
      GoogleAuthProvider.credential(response.data.idToken),
    );
    return { ok: true };
  } catch (error) {
    if (isErrorWithCode(error) && error.code === statusCodes.SIGN_IN_CANCELLED)
      return CANCELLED;
    return linkFailure('Google', error);
  }
}

export async function addApple(user: User): Promise<LinkResult> {
  try {
    if (Platform.OS === 'ios') {
      const rawNonce = Crypto.randomUUID();
      const hashedNonce = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        rawNonce,
      );
      const apple = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
        nonce: hashedNonce,
      });
      if (!apple.identityToken)
        return failed("Apple didn't send back a sign-in token. Try again.");
      await linkWithCredential(
        user,
        AppleAuthProvider.credential(apple.identityToken, rawNonce),
      );
      return { ok: true };
    }
    // React Native Firebase's own OAuthProvider class is what linkWithPopup takes at run time; its types disagree.
    await linkWithPopup(
      user,
      new OAuthProvider('apple.com') as unknown as AuthProvider,
    );
    return { ok: true };
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (
      code === 'ERR_REQUEST_CANCELED' ||
      code === 'auth/web-context-canceled' ||
      code === 'auth/web-context-cancelled' ||
      code === 'auth/canceled'
    ) {
      return CANCELLED;
    }
    return linkFailure('Apple', error);
  }
}

/** A US number from what was typed (texts go to US numbers only, owner Dec 21), or null. `+1` and 10 digits. */
export function toUsPhone(typed: string): string | null {
  const digits = typed.replace(/\D/g, '');
  const ten =
    digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  return ten.length === 10 && /^[2-9]/.test(ten) ? `+1${ten}` : null;
}

/** +15551234567 as (555) 123-4567. */
export function showUsPhone(e164: string): string {
  const ten = e164.replace(/^\+1/, '');
  return ten.length === 10
    ? `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`
    : e164;
}

/**
 * A texted code on its way, or Android's word that it checked the number by itself. `verified` with no `autoCode`
 * means it checked the number without a text at all (instant verification): there is nothing to type, and React
 * Native Firebase keeps the credential natively for the next sign-in or link.
 */
export type CodeSent = { verificationId: string | null; autoCode?: string; verified?: boolean };

/** The credential for a sent code, or Android's own one when it verified the number with no code. */
export function phoneCredential(sent: CodeSent, code?: string): AuthCredential {
  if (sent.verified && !code) {
    // React Native Firebase's Android side hands back the credential it kept when both are null; its types say string.
    return PhoneAuthProvider.credential(null as unknown as string, null as unknown as string);
  }
  return PhoneAuthProvider.credential(sent.verificationId ?? '', code ?? '');
}

export function phoneFailure(error: unknown, fallback: string): string {
  const code = (error as { code?: string }).code;
  if (code === 'auth/invalid-verification-code')
    return "That code doesn't match. Check the text and try again.";
  if (code === 'auth/code-expired' || code === 'auth/session-expired')
    return 'That code has expired. Send a new one.';
  if (code === 'auth/too-many-requests')
    return 'Too many tries for now. Wait a while, then try again.';
  if (code === 'auth/invalid-phone-number')
    return "That number doesn't look right. Check it and try again.";
  if (code === 'auth/operation-not-allowed')
    return "Phone numbers aren't turned on yet.";
  if (code === 'auth/quota-exceeded')
    return "Waybi can't send more texts today. Try again tomorrow.";
  return fallback;
}

/**
 * Texts a code to the number. Resolves once the text is on its way, or once Android has checked the number by itself,
 * whichever comes first: awaiting the listener itself waits on Android until its auto-read gives up (20 seconds), so the
 * code box would show late (review of #1642). When Android reads the text after the box is showing, `onLateVerify`
 * gets the code (or none, for instant verification) so the screen can finish by itself.
 */
export function sendPhoneCode(phone: string, onLateVerify?: (sent: CodeSent) => void): Promise<CodeSent> {
  return new Promise<CodeSent>((resolve, reject) => {
    let settled = false;
    const settle = (sent: CodeSent) => {
      if (!settled) {
        settled = true;
        resolve(sent);
      } else if (sent.verified) {
        onLateVerify?.(sent);
      }
    };
    verifyPhoneNumber(getAuth(getApp()), phone).on(
      'state_changed',
      (snapshot) => {
        if (snapshot.state === 'sent' || snapshot.state === 'timeout') {
          if (!settled) settle({ verificationId: snapshot.verificationId });
        } else if (snapshot.state === 'verified') {
          settle({ verificationId: snapshot.verificationId, autoCode: snapshot.code ?? undefined, verified: true });
        }
      },
      (error) => {
        if (!settled) {
          settled = true;
          reject(error);
        }
      },
    );
  });
}

export async function addPhone(user: User, sent: CodeSent, code?: string): Promise<LinkResult> {
  try {
    await linkWithCredential(user, phoneCredential(sent, code));
    return { ok: true };
  } catch (error) {
    const known = (error as { code?: string }).code;
    if (known === 'auth/credential-already-in-use') return linkFailure('phone number', error);
    return failed(phoneFailure(error, "Couldn't add your phone number. Try again."), error);
  }
}

/** Sends a link to the new address; the account's email changes once it's opened. */
export async function addRealEmail(
  user: User,
  email: string,
): Promise<LinkResult> {
  try {
    await verifyBeforeUpdateEmail(user, email.trim());
    return { ok: true };
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === 'auth/invalid-email')
      return failed(
        "That email doesn't look right. Check it and try again.",
        error,
      );
    if (code === 'auth/email-already-in-use')
      return failed('That email is already on another Waybi account.', error);
    if (code === 'auth/requires-recent-login')
      return failed(
        'For your safety, sign out and back in, then try again.',
        error,
      );
    return failed("Couldn't send the link. Try again.", error);
  }
}
