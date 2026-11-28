import type { Draft } from "@clinicscribe/contracts";

/**
 * Unsaved draft edits kept in this browser tab, so a dropped connection or
 * a reload loses nothing. Session storage, not local storage: the copy is
 * gone when the tab closes, which suits shared clinic computers.
 */
const PREFIX = "clinicscribe:unsaved:";
type LocalCopy = { savedAt: number; draft: Draft };

const store = () =>
  typeof window === "undefined" ? undefined : window.sessionStorage;

export function keepLocally(draft: Draft) {
  try {
    store()?.setItem(
      PREFIX + draft.id,
      JSON.stringify({ savedAt: Date.now(), draft } satisfies LocalCopy),
    );
  } catch {
    // Storage full or disabled: the server copy remains the source.
  }
}

export function localCopy(id: string): LocalCopy | null {
  try {
    const raw = store()?.getItem(PREFIX + id);
    return raw ? (JSON.parse(raw) as LocalCopy) : null;
  } catch {
    return null;
  }
}

export function forgetLocal(id: string) {
  store()?.removeItem(PREFIX + id);
}

export function forgetAllLocal() {
  const s = store();
  if (!s) return;
  for (const key of Object.keys(s))
    if (key.startsWith(PREFIX)) s.removeItem(key);
}

/** A local copy worth offering: same revision as the server, different content. */
export function restorable(server: Draft): LocalCopy | null {
  const local = localCopy(server.id);
  if (!local || local.draft.revision !== server.revision) return null;
  return JSON.stringify(local.draft) === JSON.stringify(server) ? null : local;
}
