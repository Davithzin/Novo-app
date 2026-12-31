import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

const REDIRECT_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
  'auth/web-storage-unsupported',
]);

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Login cancelado antes de concluir. Tente novamente.';
    case 'auth/cancelled-popup-request':
      return 'Outra janela de login já estava aberta. Tente novamente.';
    case 'auth/popup-blocked':
      return 'O navegador bloqueou o pop-up do Google. Redirecionando para entrar na mesma guia...';
    case 'auth/unauthorized-domain':
      return `Domínio não autorizado no Firebase (${window.location.hostname}). Abra pela URL publicada do app ou adicione este domínio em Firebase → Authentication → Settings → Authorized domains.`;
    case 'auth/network-request-failed':
      return 'Falha de rede ao conectar ao Google. Verifique sua conexão e tente novamente.';
    case 'auth/operation-not-allowed':
      return 'Login com Google não está ativado neste projeto Firebase.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Este ambiente (ex.: WebView/APK) não suporta pop-up do Google. Use o link para abrir no navegador.';
    default:
      return code
        ? `Não foi possível entrar com o Google (${code}). Tente abrir o app em uma nova guia.`
        : 'Não foi possível entrar com o Google. Tente abrir o app em uma nova guia.';
  }
}

function shouldUseRedirectFlow(): boolean {
  if (typeof window === 'undefined') return false;
  const inIframe = window.self !== window.top;
  if (inIframe) return false;
  const ua = window.navigator.userAgent || '';
  const hasCapacitor = 'Capacitor' in window;
  const isAndroidWebView = /; wv\)/i.test(ua) || /Version\/\d+\.\d+.*Chrome/i.test(ua);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return hasCapacitor || isAndroidWebView || isStandalone;
}

export const signInWithGoogle = async () => {
  if (shouldUseRedirectFlow()) {
    await signInWithRedirect(auth, googleAuthProvider);
    return null;
  }
  try {
    return await signInWithPopup(auth, googleAuthProvider);
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
    if (REDIRECT_FALLBACK_CODES.has(code)) {
      const inIframe = typeof window !== 'undefined' && window.self !== window.top;
      if (!inIframe) {
        await signInWithRedirect(auth, googleAuthProvider);
        return null;
      }
    }
    throw err;
  }
};

export const handleGoogleRedirectResult = () => getRedirectResult(auth);

export const logOut = () => signOut(auth);

export async function getIdToken(): Promise<string> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Usuário não autenticado.');
  }
  return user.getIdToken();
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const token = await getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
