import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import type { DoctorContext } from "@clinicscribe/contracts";

/** Sign out after this long without activity. */
export const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
/** Sign out after this long regardless of activity. */
export const ABSOLUTE_TIMEOUT_MS = 12 * 60 * 60 * 1000;
/** Persist a new last-seen time at most this often. */
const TOUCH_INTERVAL_MS = 60 * 1000;

export type StoredSession = {
  ctx: DoctorContext;
  createdAt: number;
  lastSeen: number;
  /** Supabase refresh token and access-token expiry (clinic mode only). */
  refreshToken?: string;
  tokenExpiresAt?: number;
};

export interface SessionStore {
  get(id: string): Promise<StoredSession | undefined>;
  set(id: string, session: StoredSession): Promise<void>;
  delete(id: string): Promise<void>;
  sweep(now: number): Promise<void>;
}

export function expired(s: StoredSession, now: number): boolean {
  return (
    now - s.lastSeen > IDLE_TIMEOUT_MS ||
    now - s.createdAt > ABSOLUTE_TIMEOUT_MS
  );
}
export function needsTouch(s: StoredSession, now: number): boolean {
  return now - s.lastSeen > TOUCH_INTERVAL_MS;
}

export class MemorySessionStore implements SessionStore {
  protected sessions = new Map<string, StoredSession>();
  async get(id: string) {
    return this.sessions.get(id);
  }
  async set(id: string, session: StoredSession) {
    this.sessions.set(id, session);
  }
  async delete(id: string) {
    this.sessions.delete(id);
  }
  async sweep(now: number) {
    for (const [id, s] of this.sessions)
      if (expired(s, now)) this.sessions.delete(id);
  }
}

/**
 * Keeps sessions across server restarts in a 0600 JSON file. Entries are
 * keyed by a SHA-256 of the cookie value, so the file alone cannot be
 * replayed as cookies. In clinic mode it also holds Supabase refresh tokens:
 * protect it like a credential, or use a shared store in production.
 */
export class FileSessionStore extends MemorySessionStore {
  private path: string;
  private loaded: Promise<void> | null = null;
  private writing: Promise<void> = Promise.resolve();
  constructor(path: string) {
    super();
    this.path = resolve(path);
  }
  private key(id: string) {
    return createHash("sha256").update(id).digest("hex");
  }
  private load() {
    this.loaded ??= readFile(this.path, "utf8")
      .then((raw) => {
        const entries = JSON.parse(raw) as Record<string, StoredSession>;
        for (const [k, v] of Object.entries(entries)) this.sessions.set(k, v);
      })
      .catch((error: NodeJS.ErrnoException) => {
        // A missing or unreadable file means everyone signs in again.
        if (error.code !== "ENOENT" && !(error instanceof SyntaxError))
          throw error;
      });
    return this.loaded;
  }
  private persist() {
    const snapshot = JSON.stringify(Object.fromEntries(this.sessions));
    this.writing = this.writing
      .catch(() => {})
      .then(async () => {
        await mkdir(dirname(this.path), { recursive: true });
        const temp = `${this.path}.${randomUUID()}.tmp`;
        await writeFile(temp, snapshot, { encoding: "utf8", mode: 0o600 });
        await rename(temp, this.path);
      });
    return this.writing;
  }
  async get(id: string) {
    await this.load();
    return super.get(this.key(id));
  }
  async set(id: string, session: StoredSession) {
    await this.load();
    await super.set(this.key(id), session);
    await this.persist();
  }
  async delete(id: string) {
    await this.load();
    await super.delete(this.key(id));
    await this.persist();
  }
  async sweep(now: number) {
    await this.load();
    const before = this.sessions.size;
    await super.sweep(now);
    if (this.sessions.size !== before) await this.persist();
  }
}
