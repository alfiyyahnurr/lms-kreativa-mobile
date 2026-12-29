import { Platform, NativeModules, TurboModuleRegistry } from 'react-native';

export const GOOGLE_WEB_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || undefined;

let isConfigured = false;
let cachedSdk: any | null = null;

/**
 * Checks whether the native @react-native-google-signin/google-signin module
 * is linked in the current binary (true in EAS APK/AAB builds, false in Expo Go / Web).
 */
export function isNativeGoogleSignInAvailable(): boolean {
  if (Platform.OS === 'web') return false;
  try {
    const turbo =
      typeof TurboModuleRegistry?.get === 'function'
        ? TurboModuleRegistry.get('RNGoogleSignin')
        : null;
    if (turbo) return true;
  } catch {
    // ignore
  }
  return Boolean((NativeModules as any)?.RNGoogleSignin);
}

function getGoogleSignInSdk(): any | null {
  if (!isNativeGoogleSignInAvailable()) return null;
  if (cachedSdk) return cachedSdk;
  try {
    // Lazy require so Expo Go never crashes at module evaluation time
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    cachedSdk = require('@react-native-google-signin/google-signin');
    return cachedSdk;
  } catch (err) {
    console.warn('[GoogleAuth] Failed to load native Google Sign-In SDK:', err);
    return null;
  }
}

export function configureGoogleSignIn(): boolean {
  if (isConfigured) return true;
  const sdk = getGoogleSignInSdk();
  if (!sdk?.GoogleSignin) return false;
  try {
    const config: Record<string, any> = {
      offlineAccess: false,
    };
    if (GOOGLE_WEB_CLIENT_ID) {
      config.webClientId = GOOGLE_WEB_CLIENT_ID;
    }
    sdk.GoogleSignin.configure(config);
    isConfigured = true;
    return true;
  } catch (err) {
    console.warn('[GoogleAuth] Configure warning:', err);
    return false;
  }
}

export interface NativeGoogleSignInResult {
  cancelled: boolean;
  idToken?: string;
  accessToken?: string;
  email?: string;
  name?: string;
}

export async function signInWithNativeGoogle(options?: {
  forceAccountPicker?: boolean;
}): Promise<NativeGoogleSignInResult> {
  const sdk = getGoogleSignInSdk();
  if (!sdk?.GoogleSignin) {
    throw new Error('Native Google Sign-In is not available on this build.');
  }

  configureGoogleSignIn();

  const { GoogleSignin, statusCodes, isSuccessResponse, isCancelledResponse } = sdk;

  try {
    if (Platform.OS === 'android') {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    }

    if (options?.forceAccountPicker) {
      try {
        await GoogleSignin.signOut();
      } catch {
        // Ignore if not currently signed in
      }
    }

    const response = await GoogleSignin.signIn();

    if (typeof isCancelledResponse === 'function' && isCancelledResponse(response)) {
      return { cancelled: true };
    }

    const data =
      typeof isSuccessResponse === 'function'
        ? isSuccessResponse(response)
          ? response.data
          : null
        : response?.data ?? response;

    if (!data) {
      return { cancelled: true };
    }

    let idToken: string | undefined = data.idToken || undefined;
    let accessToken: string | undefined = undefined;

    try {
      const tokens = await GoogleSignin.getTokens();
      if (tokens?.accessToken) accessToken = tokens.accessToken;
      if (!idToken && tokens?.idToken) idToken = tokens.idToken;
    } catch (tokenErr) {
      console.warn('[GoogleAuth] getTokens warning:', tokenErr);
    }

    if (!idToken && !accessToken) {
      throw new Error(
        'Gagal mendapatkan token Google. Pastikan SHA-1 & Package Name sudah sesuai di Google Console.'
      );
    }

    return {
      cancelled: false,
      idToken,
      accessToken,
      email: data.user?.email || undefined,
      name: data.user?.name || undefined,
    };
  } catch (err: any) {
    const code = err?.code;
    if (code === statusCodes?.SIGN_IN_CANCELLED || code === 'SIGN_IN_CANCELLED') {
      return { cancelled: true };
    }
    if (code === statusCodes?.IN_PROGRESS || code === 'IN_PROGRESS') {
      return { cancelled: true };
    }
    if (
      code === statusCodes?.PLAY_SERVICES_NOT_AVAILABLE ||
      code === 'PLAY_SERVICES_NOT_AVAILABLE'
    ) {
      throw new Error(
        'Google Play Services tidak tersedia atau perlu diperbarui di perangkat ini.'
      );
    }
    if (String(err?.message || '').includes('DEVELOPER_ERROR') || code === '10') {
      throw new Error(
        'Konfigurasi Google Sign-In belum cocok (SHA-1 / Client ID). Hubungi administrator.'
      );
    }
    throw err;
  }
}

export async function signOutNativeGoogle(): Promise<void> {
  const sdk = getGoogleSignInSdk();
  if (!sdk?.GoogleSignin) return;
  try {
    await sdk.GoogleSignin.signOut();
  } catch {
    // Ignore sign-out errors if user was not signed in via native SDK
  }
}
