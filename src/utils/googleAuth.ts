import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  Auth,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
];

export interface GoogleAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

interface GisTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleAccountsWindow extends Window {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          prompt?: string;
          callback: (response: GisTokenResponse) => void;
          error_callback?: (error: { type?: string; message?: string }) => void;
        }) => GisTokenClient;
        revoke?: (token: string, done?: () => void) => void;
      };
    };
  };
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedProvider: GoogleAuthProvider | null = null;

function ensureFirebaseAuth(): { auth: Auth; provider: GoogleAuthProvider } {
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
    cachedAuth.languageCode = 'fr';
  }
  if (!cachedProvider) {
    cachedProvider = new GoogleAuthProvider();
    for (const scope of GOOGLE_DRIVE_SCOPES) {
      cachedProvider.addScope(scope);
    }
    cachedProvider.setCustomParameters({ prompt: 'select_account' });
  }
  return { auth: cachedAuth, provider: cachedProvider };
}

let isSigningIn = false;
let lastSignInEndedAt = 0;
const SIGN_IN_LOCK_GRACE_MS = 5000;
// Strictly in-memory OAuth access token and user profile (never stored in localStorage/sessionStorage).
let cachedAccessToken: string | null = null;
let cachedUser: GoogleAuthUser | null = null;
let preferGisDirect = false;
let gisScriptPromise: Promise<boolean> | null = null;

export function isGoogleAuthInProgress(): boolean {
  if (isSigningIn) return true;
  return lastSignInEndedAt > 0 && Date.now() - lastSignInEndedAt < SIGN_IN_LOCK_GRACE_MS;
}

function toGoogleAuthUser(user: User): GoogleAuthUser {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
  };
}

function loadGisScript(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }
  const win = window as GoogleAccountsWindow;
  if (win.google?.accounts?.oauth2?.initTokenClient) {
    return Promise.resolve(true);
  }
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src^="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      const checkReady = () =>
        resolve(Boolean((window as GoogleAccountsWindow).google?.accounts?.oauth2?.initTokenClient));
      if ((window as GoogleAccountsWindow).google?.accounts?.oauth2?.initTokenClient) {
        resolve(true);
        return;
      }
      existing.addEventListener('load', checkReady, { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      window.setTimeout(checkReady, 3500);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    const timeout = window.setTimeout(() => {
      resolve(Boolean((window as GoogleAccountsWindow).google?.accounts?.oauth2?.initTokenClient));
    }, 6000);
    script.onload = () => {
      window.clearTimeout(timeout);
      resolve(Boolean((window as GoogleAccountsWindow).google?.accounts?.oauth2?.initTokenClient));
    };
    script.onerror = () => {
      window.clearTimeout(timeout);
      gisScriptPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

async function fetchGoogleUserInfo(accessToken: string): Promise<GoogleAuthUser> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error('Impossible de récupérer les informations du compte Google.');
  }
  const data = (await res.json()) as {
    sub?: string;
    email?: string;
    name?: string;
    picture?: string;
  };
  if (!data.email) {
    throw new Error('Adresse e-mail Google introuvable sur ce compte.');
  }
  return {
    uid: data.sub || data.email,
    email: data.email,
    displayName: data.name || data.email.split('@')[0] || null,
    photoURL: data.picture || null,
  };
}

async function signInWithGisDirect(options?: {
  forceConsent?: boolean;
}): Promise<{ user: GoogleAuthUser; accessToken: string }> {
  const clientId =
    'oAuthClientId' in firebaseConfig && typeof firebaseConfig.oAuthClientId === 'string'
      ? firebaseConfig.oAuthClientId.trim()
      : '';
  if (!clientId) {
    throw new Error('Client OAuth Google non configuré.');
  }

  const loaded = await loadGisScript();
  const oauth2 = (window as GoogleAccountsWindow).google?.accounts?.oauth2;
  if (!loaded || !oauth2?.initTokenClient) {
    throw new Error(
      'Impossible de contacter les services Google. Vérifiez votre connexion ou les bloqueurs de contenu.'
    );
  }

  const accessToken = await new Promise<string>((resolve, reject) => {
    let settled = false;
    const finishResolve = (token: string) => {
      if (settled) return;
      settled = true;
      resolve(token);
    };
    const finishReject = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: [...GOOGLE_DRIVE_SCOPES, 'openid', 'email', 'profile'].join(' '),
      prompt: options?.forceConsent ? 'consent' : 'select_account',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          if (resp.error === 'access_denied') {
            finishReject(
              new Error('L’autorisation Google Drive a été refusée ou annulée.')
            );
          } else {
            finishReject(
              new Error(
                resp.error_description ||
                  'Impossible de récupérer le jeton d’accès Google Drive.'
              )
            );
          }
          return;
        }
        finishResolve(resp.access_token);
      },
      error_callback: (err) => {
        if (err?.type === 'popup_failed_to_open') {
          finishReject(
            new Error(
              'La fenêtre de connexion Google a été bloquée par votre navigateur. Autorisez les pop-ups puis cliquez de nouveau.'
            )
          );
          return;
        }
        if (err?.type === 'popup_closed') {
          finishReject(
            new Error('La fenêtre de connexion Google a été fermée avant la fin de l’autorisation.')
          );
          return;
        }
        finishReject(
          new Error('La connexion Google n’a pas pu aboutir dans cette fenêtre.')
        );
      },
    });

    client.requestAccessToken({
      prompt: options?.forceConsent ? 'consent' : 'select_account',
    });
  });

  const user = await fetchGoogleUserInfo(accessToken);
  return { user, accessToken };
}

export function initGoogleAuth(
  onAuthSuccess?: (user: GoogleAuthUser, token: string) => void,
  onAuthFailure?: () => void
): () => void {
  // Pre-warm GIS script in background when Agencies view opens (safe if blocked/offline).
  void loadGisScript();

  if (cachedUser && cachedAccessToken) {
    onAuthSuccess?.(cachedUser, cachedAccessToken);
  }

  try {
    const { auth } = ensureFirebaseAuth();
    return onAuthStateChanged(
      auth,
      (user: User | null) => {
        if (cachedUser && cachedAccessToken) {
          onAuthSuccess?.(cachedUser, cachedAccessToken);
          return;
        }
        if (user && cachedAccessToken) {
          const mapped = toGoogleAuthUser(user);
          cachedUser = mapped;
          onAuthSuccess?.(mapped, cachedAccessToken);
        } else if (!isSigningIn) {
          cachedAccessToken = null;
          cachedUser = null;
          onAuthFailure?.();
        }
      },
      () => {
        if (!isSigningIn && !(cachedUser && cachedAccessToken)) {
          cachedAccessToken = null;
          cachedUser = null;
          onAuthFailure?.();
        }
      }
    );
  } catch {
    if (!isSigningIn && !(cachedUser && cachedAccessToken)) {
      onAuthFailure?.();
    }
    return () => undefined;
  }
}

function getFirebaseErrorCode(err: unknown): string {
  return err && typeof err === 'object' && 'code' in err
    ? String((err as { code?: unknown }).code || '')
    : '';
}

function mapFirebaseAuthError(err: unknown): Error {
  const code = getFirebaseErrorCode(err);
  const host =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'ce domaine';

  switch (code) {
    case 'auth/unauthorized-domain':
      return new Error(
        `Le domaine « ${host} » n’est pas encore autorisé dans Firebase Authentication (Domaines autorisés). Ajoutez-le dans la console Firebase pour activer Google Drive.`
      );
    case 'auth/popup-blocked':
      return new Error(
        'La fenêtre de connexion Google a été bloquée par votre navigateur. Autorisez les pop-ups pour ce site puis réessayez.'
      );
    case 'auth/popup-closed-by-user':
      return new Error(
        'La fenêtre de connexion Google a été fermée avant la fin de l’autorisation.'
      );
    case 'auth/cancelled-popup-request':
      return new Error('Une autre fenêtre de connexion Google est déjà ouverte.');
    case 'auth/operation-not-allowed':
      return new Error(
        'La connexion Google n’est pas activée dans Firebase Authentication.'
      );
    case 'auth/network-request-failed':
      return new Error(
        'Impossible de contacter Google/Firebase. Vérifiez votre connexion ou les bloqueurs de contenu, puis réessayez.'
      );
    case 'auth/web-storage-unsupported':
      return new Error(
        'Le stockage navigateur ou les cookies tiers sont bloqués. Essayez dans un onglet normal (hors navigation privée).'
      );
    case 'auth/internal-error':
      return new Error(
        `Erreur interne lors de l’authentification Google sur « ${host} » (auth/internal-error). Vérifiez les bloqueurs de pop-up/cookies ou réessayez.`
      );
    case 'auth/api-key-not-valid':
    case 'auth/invalid-api-key':
      return new Error(
        `La clé API Firebase refuse les requêtes depuis « ${host} ». Vérifiez ses restrictions HTTP referrer dans Google Cloud Console.`
      );
    default:
      if (err instanceof Error && err.message) {
        return new Error(code ? `${err.message} (${code})` : err.message);
      }
      return new Error(
        code ? `La connexion Google a échoué (${code}).` : 'La connexion Google a échoué.'
      );
  }
}

export async function googleSignIn(options?: {
  forceConsent?: boolean;
}): Promise<{ user: GoogleAuthUser; accessToken: string }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'Vous êtes hors-ligne. Connectez-vous à Internet pour accéder à Google Drive.'
    );
  }

  try {
    isSigningIn = true;

    if (preferGisDirect) {
      const gisResult = await signInWithGisDirect(options);
      cachedAccessToken = gisResult.accessToken;
      cachedUser = gisResult.user;
      return gisResult;
    }

    try {
      const { auth, provider } = ensureFirebaseAuth();
      provider.setCustomParameters({
        prompt: options?.forceConsent ? 'consent select_account' : 'select_account',
      });
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error(
          'Impossible de récupérer le jeton d’accès Google Drive. Autorisez les cases Google Drive lors de la connexion.'
        );
      }
      const mapped = toGoogleAuthUser(result.user);
      cachedAccessToken = credential.accessToken;
      cachedUser = mapped;
      return { user: mapped, accessToken: cachedAccessToken };
    } catch (firebaseErr) {
      const code = getFirebaseErrorCode(firebaseErr);
      const shouldFallbackToGis =
        code === 'auth/network-request-failed' || code === 'auth/internal-error';

      if (shouldFallbackToGis) {
        preferGisDirect = true;
        try {
          const gisResult = await signInWithGisDirect(options);
          cachedAccessToken = gisResult.accessToken;
          cachedUser = gisResult.user;
          return gisResult;
        } catch (gisErr) {
          if (gisErr instanceof Error && gisErr.message) {
            throw gisErr;
          }
          throw mapFirebaseAuthError(firebaseErr);
        }
      }

      throw mapFirebaseAuthError(firebaseErr);
    }
  } finally {
    isSigningIn = false;
    lastSignInEndedAt = Date.now();
  }
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearCachedAccessToken(): void {
  cachedAccessToken = null;
}

export async function googleSignOut(): Promise<void> {
  const tokenToRevoke = cachedAccessToken;
  cachedAccessToken = null;
  cachedUser = null;

  if (tokenToRevoke && typeof window !== 'undefined') {
    try {
      (window as GoogleAccountsWindow).google?.accounts?.oauth2?.revoke?.(tokenToRevoke);
    } catch {
      // ignore token revoke errors when offline
    }
  }

  if (cachedAuth) {
    try {
      await cachedAuth.signOut();
    } catch {
      // ignore signOut errors
    }
  }
}
