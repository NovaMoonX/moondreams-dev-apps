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

let pending: { credential: AuthCredential; name: ProviderName } | null = null;

/** Keeps a sign-in Firebase turned away because the email already has an account, to add after the next sign-in. */
export function holdForLinking(credential: AuthCredential, name: ProviderName) {
  pending = { credential, name };
}

/** After a sign-in: adds the held way in, if any. Returns its name when it was added. */
export async function finishPendingLink(): Promise<ProviderName | null> {
  const held = pending;
  pending = null;
  const user = getAuth(getApp()).currentUser;
  if (!held || !user) return null;
  try {
    await linkWithCredential(user, held.credential);
    return held.name;
  } catch (error) {
    console.warn(`Couldn't add ${held.name} after sign-in`, error);
    return null;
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

export type CodeSent = { verificationId: string; autoCode?: string };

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

/** Texts a code to the number (Android may read it by itself and hand back the code too). */
export async function sendPhoneCode(phone: string): Promise<CodeSent> {
  const snapshot = await verifyPhoneNumber(getAuth(getApp()), phone);
  return {
    verificationId: snapshot.verificationId,
    autoCode: snapshot.code ?? undefined,
  };
}

export async function addPhone(
  user: User,
  sent: CodeSent,
  code: string,
): Promise<LinkResult> {
  try {
    await linkWithCredential(
      user,
      PhoneAuthProvider.credential(sent.verificationId, code),
    );
    return { ok: true };
  } catch (error) {
    const known = (error as { code?: string }).code;
    if (known === 'auth/credential-already-in-use')
      return linkFailure('phone number', error);
    return failed(
      phoneFailure(error, "Couldn't add your phone number. Try again."),
      error,
    );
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
