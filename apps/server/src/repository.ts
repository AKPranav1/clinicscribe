import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import {
  upgradeState,
  type ClinicState,
  type DoctorContext,
} from "@clinicscribe/contracts";
import { seedState } from "../../../packages/contracts/src/fixtures";
export interface Repository {
  read(ctx: DoctorContext): Promise<ClinicState>;
  transact<T>(
    ctx: DoctorContext,
    mutate: (state: ClinicState) => T,
  ): Promise<T>;
}
const locks = new Map<string, Promise<unknown>>();
export class FileRepository implements Repository {
  private path: string;
  constructor(path: string) {
    this.path = resolve(path);
  }
  async read(_ctx: DoctorContext): Promise<ClinicState> {
    try {
      return upgradeState(
        JSON.parse(await readFile(this.path, "utf8")) as ClinicState,
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT")
        return seedState();
      throw error;
    }
  }
  /** Restores the fictional starting records (demo mode only). */
  async reset(): Promise<void> {
    const previous = locks.get(this.path) ?? Promise.resolve();
    const work = previous
      .catch(() => {})
      .then(() => rm(this.path, { force: true }));
    locks.set(this.path, work);
    try {
      await work;
    } finally {
      if (locks.get(this.path) === work) locks.delete(this.path);
    }
  }
  async transact<T>(
    ctx: DoctorContext,
    mutate: (state: ClinicState) => T,
  ): Promise<T> {
    const previous = locks.get(this.path) ?? Promise.resolve();
    const work = previous
      .catch(() => {})
      .then(async () => {
        const state = await this.read(ctx),
          result = mutate(state);
        state.version++;
        await mkdir(dirname(this.path), { recursive: true });
        const temp = `${this.path}.${randomUUID()}.tmp`;
        await writeFile(temp, JSON.stringify(state), {
          encoding: "utf8",
          mode: 0o600,
        });
        await rename(temp, this.path);
        return structuredClone(result);
      });
    locks.set(this.path, work);
    try {
      return await work;
    } finally {
      if (locks.get(this.path) === work) locks.delete(this.path);
    }
  }
}
/** Rows that a transaction added or changed, per table. */
export type StateChanges = Pick<ClinicState, "patients" | "drafts" | "visits">;
/**
 * Compares clinic state before and after a mutation. Records are never
 * deleted, and approved visits never change: either one signals a bug, so it
 * throws rather than silently writing.
 */
export function diffState(
  before: ClinicState,
  after: ClinicState,
): StateChanges {
  const changed = <T extends { id: string }>(a: T[], b: T[]) => {
    const previous = new Map(a.map((x) => [x.id, JSON.stringify(x)]));
    const ids = new Set(b.map((x) => x.id));
    if (a.some((x) => !ids.has(x.id)))
      throw new Error("Clinic records cannot be deleted");
    return b.filter((x) => previous.get(x.id) !== JSON.stringify(x));
  };
  const visits = changed(before.visits, after.visits);
  const known = new Set(before.visits.map((v) => v.id));
  if (visits.some((v) => known.has(v.id)))
    throw new Error("Approved visits are immutable");
  return {
    patients: changed(before.patients, after.patients),
    drafts: changed(before.drafts, after.drafts),
    visits,
  };
}
const PAGE = 1000;
export class SupabaseRepository implements Repository {
  constructor(
    private url: string,
    private anonKey: string,
  ) {}
  private client(ctx: DoctorContext) {
    return createClient(this.url, this.anonKey, {
      global: { headers: { Authorization: `Bearer ${ctx.token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  /** Reads every payload row for the clinic, paging past the API row cap. */
  private async rows<T>(
    ctx: DoctorContext,
    table: string,
    order: string,
  ): Promise<T[]> {
    const out: T[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await this.client(ctx)
        .from(table)
        .select("payload")
        .eq("clinic_id", ctx.clinicId)
        .order(order)
        .range(from, from + PAGE - 1);
      if (error)
        throw new Error(
          "Clinic storage unavailable. Check membership and migrations.",
        );
      out.push(...data.map((r) => r.payload as T));
      if (data.length < PAGE) return out;
    }
  }
  async read(ctx: DoctorContext): Promise<ClinicState> {
    const [clinic, patients, drafts, visits] = await Promise.all([
      this.client(ctx)
        .from("clinics")
        .select("records_version")
        .eq("id", ctx.clinicId)
        .single(),
      this.rows<ClinicState["patients"][number]>(ctx, "clinic_patients", "id"),
      this.rows<ClinicState["drafts"][number]>(ctx, "clinic_drafts", "id"),
      this.rows<ClinicState["visits"][number]>(
        ctx,
        "clinic_visits",
        "approved_at",
      ),
    ]);
    if (clinic.error)
      throw new Error(
        "Clinic storage unavailable. Check membership and migrations.",
      );
    return upgradeState({
      version: clinic.data.records_version,
      patients,
      drafts,
      visits,
    });
  }
  async transact<T>(
    ctx: DoctorContext,
    mutate: (state: ClinicState) => T,
  ): Promise<T> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const state = await this.read(ctx),
        before = structuredClone(state),
        result = mutate(state),
        changes = diffState(before, state);
      if (
        !changes.patients.length &&
        !changes.drafts.length &&
        !changes.visits.length
      )
        return result;
      const { error } = await this.client(ctx).rpc("save_clinic_changes", {
        p_clinic: ctx.clinicId,
        p_expected: before.version,
        p_patients: changes.patients,
        p_drafts: changes.drafts,
        p_visits: changes.visits,
      });
      if (!error) return result;
      if (error.code !== "40001")
        throw new Error("Could not save clinic records");
    }
    throw new Error("Record changed. Reload before saving.");
  }
}
