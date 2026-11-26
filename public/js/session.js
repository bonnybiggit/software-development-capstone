const key = 'group38-session';

export function currentSession() {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function saveSession(session) {
  sessionStorage.setItem(key, JSON.stringify(session));
}

export function clearSession() {
  globalThis.sessionStorage?.removeItem(key);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('sessionchange'));
}
