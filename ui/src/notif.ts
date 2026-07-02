// ── Notification store ────────────────────────────────────────────────────────
// Singleton pub/sub so any module can push a notification and any subscriber
// (App.tsx) renders the toast + persists to the panel list.

export type NotifType = "info" | "success" | "warning" | "error" | "agent";

export interface Notif {
  id: string;
  type: NotifType;
  title: string;
  body?: string;
  ts: number;
  read: boolean;
}

type Listener = (n: Notif) => void;
const listeners = new Set<Listener>();

export function onNotif(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function pushNotif(type: NotifType, title: string, body?: string): Notif {
  const n: Notif = { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, type, title, body: body ?? "", ts: Date.now(), read: false };
  listeners.forEach(fn => fn(n));
  return n;
}

// Convenience helpers
export const notifInfo    = (title: string, body?: string) => pushNotif("info",    title, body);
export const notifSuccess = (title: string, body?: string) => pushNotif("success", title, body);
export const notifWarn    = (title: string, body?: string) => pushNotif("warning", title, body);
export const notifError   = (title: string, body?: string) => pushNotif("error",   title, body);
export const notifAgent   = (title: string, body?: string) => pushNotif("agent",   title, body);
