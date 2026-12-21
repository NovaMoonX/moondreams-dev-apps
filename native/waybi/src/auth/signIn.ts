import { getApp } from '@react-native-firebase/app';
import {
  AppleAuthProvider,
  type AuthProvider,
  getAuth,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithCredential,
  signInWithPhoneNumber,
  signInWithPopup,
  deleteUser,
  signOut as firebaseSignOut,
} from '@react-native-firebase/auth';
import { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } from '@react-native-google-signin/google-signin';
import * as AppleAuthentication from 'expo-apple-authentication';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

import { finishPendingLink, holdForLinking, phoneFailure, type ProviderName } from './accountLinks';

// Sign-in with Google or Apple through Firebase Auth. The site signs in with Google only; on phones Apple's rule
// 4.8 asks for a private option beside Google, so Waybi offers both (the owner's decision, the native apps plan).

/** Why a sign-in didn't finish, in words the sign-in screen can show. `cancelled` shows nothing. */
export type SignInResult = { ok: true; added?: ProviderName | null } | { ok: false; cancelled: true } | { ok: false; cancelled: false; message: string; error?: unknown };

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
  if (!configureGoogle()) return failed("Google sign-in isn't set up in this build yet.");
  try {
    if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return CANCELLED;
    const idToken = response.data.idToken;
    if (!idToken) return failed("Google didn't send back a sign-in token. Try again.");
    const credential = GoogleAuthProvider.credential(idToken);
    try {
      await signInWithCredential(getAuth(getApp()), credential);
    } catch (error) {
      if ((error as { code?: string }).code !== 'auth/account-exists-with-different-credential') throw error;
      // The email already has an account through Apple: keep Google to add once they sign in that way.
      holdForLinking(credential, 'Google');
      return failed('Your email already has a Waybi account through Apple. Continue with Apple, and Waybi will add Google to it.', error);
    }
    return { ok: true, added: await finishPendingLink() };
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
      if (!apple.identityToken) return failed("Apple didn't send back a sign-in token. Try again.");
      // Apple sends the name only on the first sign-in, so it goes to Firebase now or never.
      const credential = AppleAuthProvider.credential(apple.identityToken, rawNonce, apple.fullName ?? undefined);
      try {
        await signInWithCredential(getAuth(getApp()), credential);
      } catch (error) {
        if ((error as { code?: string }).code !== 'auth/account-exists-with-different-credential') throw error;
        holdForLinking(credential, 'Apple');
        return failed('Your email already has a Waybi account through Google. Continue with Google, and Waybi will add Apple to it.', error);
      }
      return { ok: true, added: await finishPendingLink() };
    }
    // Android has no Sign in with Apple of its own: Firebase opens Apple's page in a browser tab.
    // React Native Firebase's own OAuthProvider class is what signInWithPopup takes at run time; its types disagree.
    await signInWithPopup(getAuth(getApp()), new OAuthProvider('apple.com') as unknown as AuthProvider);
    return { ok: true, added: await finishPendingLink() };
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
        `Your email already has a Waybi account through Google. Continue with Google, then add Apple from "Your account".`,
        error,
      );
    }
    if (code === 'auth/operation-not-allowed') return failed("Apple sign-in isn't ready yet. Use Google for now.", error);
    return failed("Couldn't sign in with Apple. Try again.", error);
  }
}

/** Signs out of Firebase and of Google, so the next Google sign-in offers the account picker again. */
export async function signOut(): Promise<void> {
  if (configureGoogle()) {
    // Firebase's sign-out still runs if Google's fails; the next Google sign-in may then skip the account picker.
    await GoogleSignin.signOut().catch((error) => console.error('Google sign-out failed', error));
  }
  await firebaseSignOut(getAuth(getApp()));
}

/** Texts a sign-in code to a number already on a Waybi account. Pair with confirmPhoneSignIn. */
export async function startPhoneSignIn(phone: string): Promise<{ confirm: (code: string) => Promise<SignInResult> } | SignInResult> {
  try {
    const confirmation = await signInWithPhoneNumber(getAuth(getApp()), phone);
    return {
      confirm: async (code: string) => {
        try {
          const result = await confirmation.confirm(code);
          // A number that isn't on any account would start an empty one: take it away and say how to add the number.
          if (result?.additionalUserInfo?.isNewUser) {
            await deleteUser(result.user).catch((error) => console.warn('Could not remove the empty phone account', error));
            return failed(`This number isn't on a Waybi account yet. Sign in with Google or Apple, then add it from "Your account".`);
          }
          return { ok: true };
        } catch (error) {
          return failed(phoneFailure(error, "Couldn't sign in with that code. Try again."), error);
        }
      },
    };
  } catch (error) {
    return failed(phoneFailure(error, "Couldn't send a code. Try again."), error);
  }
}
