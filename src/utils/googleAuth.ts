import { initializeApp, getApps, getApp } from 'firebase/app';
import {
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

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
auth.languageCode = 'fr';

const provider = new GoogleAuthProvider();
for (const scope of GOOGLE_DRIVE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
let lastSignInEndedAt = 0;
const SIGN_IN_LOCK_GRACE_MS = 5000;
// Strictly in-memory OAuth access token (never stored in localStorage or sessionStorage).
let cachedAccessToken: string | null = null;

export function isGoogleAuthInProgress(): boolean {
  if (isSigningIn) return true;
  return lastSignInEndedAt > 0 && Date.now() - lastSignInEndedAt < SIGN_IN_LOCK_GRACE_MS;
}

export function initGoogleAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

function mapFirebaseAuthError(err: unknown): Error {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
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
        'Impossible de contacter Google/Firebase. Vérifiez votre connexion ou les bloqueurs de contenu.'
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
}): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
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
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err) {
    console.error('[GoogleAuth] Sign-in failed:', err);
    throw mapFirebaseAuthError(err);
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
  cachedAccessToken = null;
  await auth.signOut();
}
