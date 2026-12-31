import type { NexusUser } from '../types/nexus.ts';

type SessionListener = (user: NexusUser | null) => void;

let currentToken: string | null = null;
let currentUser: NexusUser | null = null;
const listeners = new Set<SessionListener>();

function notify() {
  for (const listener of listeners) {
    listener(currentUser);
  }
}

export function onSessionChange(listener: SessionListener): () => void {
  listeners.add(listener);
  listener(currentUser);
  return () => {
    listeners.delete(listener);
  };
}

export async function enterNexus(displayName: string): Promise<NexusUser> {
  const res = await fetch('/api/auth/enter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: NexusUser;
    error?: string;
  };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Não foi possível entrar agora.');
  }
  currentToken = data.token;
  currentUser = data.user;
  notify();
  return data.user;
}

export const logOut = async () => {
  currentToken = null;
  currentUser = null;
  notify();
};

export async function getIdToken(): Promise<string> {
  if (!currentToken) {
    throw new Error('Sessão não iniciada.');
  }
  return currentToken;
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
