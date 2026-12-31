import { getApp } from '@react-native-firebase/app';
import {
  AppleAuthProvider,
  type AuthProvider,
  getAuth,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithCredential,
  signInWithPopup,
  deleteUser,
  signOut as firebaseSignOut,
} from '@react-native-firebase/auth';
import { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } from '@react-native-google-signin/google-signin';
import * as AppleAuthentication from 'expo-apple-authentication';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

import { forgetDayNudge } from '@/history/dayChoices';
import { USE_FIREBASE_EMULATORS } from '@/lib/firebase/emulators';

import {
  type CodeSent,
  dropPendingLink,
  finishPendingLink,
  holdForLinking,
  type PendingLink,
  phoneCredential,
  phoneFailure,
  sendPhoneCode,
} from './accountLinks';
import { forgetThisDevice } from '@/lib/notifications/deviceToken';
import { forgetRules } from '@/rules/rulesOk';
import { forgetSuggestionMemory } from '@/places/suggestionsStore';
import { forgetGapMemory } from '@/sharingGap/gapStore';
import { clearWaitingChoices } from '@/data/pendingChoices';

// Sign-in with Google or Apple through Firebase Auth. The site signs in with Google only; on phones Apple's rule
// 4.8 asks for a private option beside Google, so Waybi offers both (the owner's decision, the native apps plan).

/** Why a sign-in didn't finish, in words the sign-in screen can show. `cancelled` shows nothing. */
export type SignInResult = { ok: true; link?: PendingLink } | { ok: false; cancelled: true } | { ok: false; cancelled: false; message: string; error?: unknown };

const CANCELLED: SignInResult = { ok: false, cancelled: true };
// `error` is the reason underneath, for debug viewers (src/debug/DebugDetails.tsx).
const failed = (message: string, error?: unknown): SignInResult => ({ ok: false, cancelled: false, message, error });

let googleConfigured = false;
export function configureGoogle(): string | null {
  // The web client id comes from google-services.json at build time (app.config.js), never from source.
  const webClientId = Constants.expoConfig?.extra?.googleWebClientId as string | undefined;
  if (!webClientId) return null;
  if (!googleConfigured) {
    GoogleSignin.configure({ webClientId });
    googleConfigured = true;
  }
  return webClientId;
}

export async function signInWithGoogle(): Promise<SignInResult> {
  if (!configureGoogle()) return failed("Google sign-in isn't set up in this build yet.", new Error('No googleWebClientId in the build config (app.config.js reads it from google-services.json).'));
  try {
    if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return CANCELLED;
    const idToken = response.data.idToken;
    if (!idToken) return failed("Google didn't send back a sign-in token. Try again.", new Error('GoogleSignin.signIn succeeded with no idToken.'));
    const credential = GoogleAuthProvider.credential(idToken);
    try {
      await signInWithCredential(getAuth(getApp()), credential);
    } catch (error) {
      if ((error as { code?: string }).code !== 'auth/account-exists-with-different-credential') throw error;
      // The email already has an account through Apple: keep Google to add once they sign in that way.
      holdForLinking(credential, 'Google');
      return failed('Your email already has a Waybi account through Apple. Use "Continue with Apple", and Waybi will add Google to it.', error);
    }
    return { ok: true, link: await finishPendingLink() };
  } catch (error) {
    if (isErrorWithCode(error) && error.code === statusCodes.SIGN_IN_CANCELLED) return CANCELLED;
    if (isErrorWithCode(error) && error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      return failed('Google sign-in needs Google Play services on this phone.', error);
    }
    return failed("Couldn't sign in with Google. Try again.", error);
  }
}

export async function signInWithApple(): Promise<SignInResult> {
  try {
    if (Platform.OS === 'ios') {
      // Apple signs a hash of this nonce, and Firebase checks it against the raw one, so a token can't be replayed.
      const rawNonce = Crypto.randomUUID();
      const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
      const apple = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
        nonce: hashedNonce,
      });
      if (!apple.identityToken) return failed("Apple didn't send back a sign-in token. Try again.", new Error('AppleAuthentication.signInAsync returned no identityToken.'));
      // Apple sends the name only on the first sign-in, so it goes to Firebase now or never.
      const credential = AppleAuthProvider.credential(apple.identityToken, rawNonce, apple.fullName ?? undefined);
      try {
        await signInWithCredential(getAuth(getApp()), credential);
      } catch (error) {
        if ((error as { code?: string }).code !== 'auth/account-exists-with-different-credential') throw error;
        holdForLinking(credential, 'Apple');
        return failed('Your email already has a Waybi account through Google. Use "Continue with Google", and Waybi will add Apple to it.', error);
      }
      return { ok: true, link: await finishPendingLink() };
    }
    // Android has no Sign in with Apple of its own: Firebase opens Apple's page in a browser tab.
    // React Native Firebase's own OAuthProvider class is what signInWithPopup takes at run time; its types disagree.
    await signInWithPopup(getAuth(getApp()), new OAuthProvider('apple.com') as unknown as AuthProvider);
    return { ok: true, link: await finishPendingLink() };
  } catch (error) {
    const code = (error as { code?: string }).code;
    // React Native Firebase spells Android's cancel with one L.
    if (code === 'ERR_REQUEST_CANCELED' || code === 'auth/web-context-canceled' || code === 'auth/web-context-cancelled' || code === 'auth/canceled') {
      return CANCELLED;
    }
    // Until Apple is turned on in the Firebase console (docs/waybi/apple-sign-in-setup.md), Firebase refuses it.
    // Android's Apple page hands back no credential to keep, so Apple is added from the account page afterwards.
    if (code === 'auth/account-exists-with-different-credential') {
      return failed(
        `Your email already has a Waybi account through Google. Use "Continue with Google". To add Apple after that, tap your picture at the top right.`,
        error,
      );
    }
    if (code === 'auth/operation-not-allowed') return failed("Apple sign-in isn't ready yet. Use Google for now.", error);
    return failed("Couldn't sign in with Apple. Try again.", error);
  }
}

/**
 * The local emulators only: signs in a test person with no Google account on the device. The Auth emulator takes an
 * unsigned token of plain claims in place of Google's, so the Maestro flows in CI (#1533) and a development build on
 * `npm run start:emulators` get past sign-in. Refused everywhere else.
 */
export async function signInAsTestPerson(): Promise<SignInResult> {
  if (!USE_FIREBASE_EMULATORS) {
    return failed('Test sign-in only works on the local emulators.', new Error('signInAsTestPerson outside the emulators'));
  }
  try {
    const claims = JSON.stringify({ sub: 'waybi-test-person', email: 'test.person@example.com', email_verified: true, name: 'Test Person' });
    await signInWithCredential(getAuth(getApp()), GoogleAuthProvider.credential(claims));
    return { ok: true };
  } catch (error) {
    return failed("Couldn't sign in the test person. Is the Auth emulator running?", error);
  }
}

/** Signs out of Firebase and of Google, so the next Google sign-in offers the account picker again. */
export async function signOut(): Promise<void> {
  if (configureGoogle()) {
    // Firebase's sign-out still runs if Google's fails; the next Google sign-in may then skip the account picker.
    await GoogleSignin.signOut().catch((error) => console.error('Google sign-out failed', error));
  }
  dropPendingLink();
  // A level change still waiting belongs to this account: it never goes up under the next one.
  const signedIn = getAuth(getApp()).currentUser?.uid;
  if (signedIn) await clearWaitingChoices(signedIn).catch(() => undefined);
  if (signedIn) await forgetRules(signedIn);
  // Place suggestion answers and long stops kept on this phone belong to this person too (and go with a deleted account).
  await forgetSuggestionMemory();
  await forgetGapMemory();
  // While still signed in, so the rules let it remove this phone's push row; never waits long when offline.
  await forgetThisDevice();
  // The phone forgets this account closed the "Share your day" card, so nothing of theirs stays after sign-out.
  if (signedIn)
    await forgetDayNudge(signedIn).catch((error) => console.warn('Waybi could not forget the day card', error));
  await firebaseSignOut(getAuth(getApp()));
}

/**
 * Signs in with the credential for a sent code. A number that isn't on any account would start an empty one, so it's
 * taken away again and the person is told how to add the number. The app signs in itself, never
 * signInWithPhoneNumber: on Android that one signs in natively when the phone reads the text or checks the number by
 * itself, and this check would never run (review of #1642).
 */
const NOT_ON_ACCOUNT = `This number isn't on a Waybi account yet. Sign in with Google or Apple. To add your number after that, tap your picture at the top right.`;

async function finishPhoneSignIn(sent: CodeSent, code?: string): Promise<SignInResult> {
  const auth = getAuth(getApp());
  try {
    const result = await signInWithCredential(auth, phoneCredential(sent, code));
    if (!result.additionalUserInfo?.isNewUser) return { ok: true };
    const notOnAccount = new Error('Phone sign-in made a new user, so the number is on no Waybi account; the new user was removed.');
    try {
      await deleteUser(result.user);
    } catch (error) {
      // Can't remove it: at least don't leave them in an empty account.
      await firebaseSignOut(auth).catch(() => undefined);
      return failed(NOT_ON_ACCOUNT, error);
    }
    return failed(NOT_ON_ACCOUNT, notOnAccount);
  } catch (error) {
    return failed(phoneFailure(error, "Couldn't sign in with that code. Try again."), error);
  }
}

/**
 * Texts a sign-in code to a number already on a Waybi account. Returns `confirm` for the typed code, or the result
 * when Android checked the number by itself first. When Android reads the text after the code box is showing,
 * `onLateResult` gets the result of signing in with it.
 */
export async function startPhoneSignIn(
  phone: string,
  onLateResult: (result: SignInResult) => void,
): Promise<{ confirm: (code: string) => Promise<SignInResult> } | SignInResult> {
  // Android can read the text while the person types it: one sign-in at a time, and none once one has finished.
  // A wrong code leaves it open for another try.
  let trying = false;
  let done = false;
  const finishOnce = async (sent: CodeSent, code?: string): Promise<SignInResult> => {
    if (trying || done) return CANCELLED;
    trying = true;
    const result = await finishPhoneSignIn(sent, code);
    trying = false;
    done = result.ok || (!result.cancelled && result.message === NOT_ON_ACCOUNT);
    return result;
  };
  let sent: CodeSent;
  try {
    sent = await sendPhoneCode(phone, (late) => {
      finishOnce(late, late.autoCode).then(onLateResult);
    });
  } catch (error) {
    return failed(phoneFailure(error, "Couldn't send a code. Try again."), error);
  }
  if (sent.verified) return finishOnce(sent, sent.autoCode);
  return { confirm: (code: string) => finishOnce(sent, code) };
}
