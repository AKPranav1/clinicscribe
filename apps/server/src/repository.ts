import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { ClinicState, DoctorContext } from "@clinicscribe/contracts";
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
      return JSON.parse(await readFile(this.path, "utf8")) as ClinicState;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT")
        return seedState();
      throw error;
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
  async read(ctx: DoctorContext): Promise<ClinicState> {
    const { data, error } = await this.client(ctx)
      .from("clinic_records")
      .select("payload,version")
      .eq("clinic_id", ctx.clinicId)
      .single();
    if (error)
      throw new Error(
        "Clinic storage unavailable. Check membership and migrations.",
      );
    return { ...data.payload, version: data.version } as ClinicState;
  }
  async transact<T>(
    ctx: DoctorContext,
    mutate: (state: ClinicState) => T,
  ): Promise<T> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const state = await this.read(ctx),
        expected = state.version,
        result = mutate(state);
      const { error } = await this.client(ctx).rpc("save_clinic_records", {
        p_clinic: ctx.clinicId,
        p_expected: expected,
        p_payload: state,
      });
      if (!error) return result;
      if (error.code !== "40001")
        throw new Error("Could not save clinic records");
    }
    throw new Error("Record changed. Reload before saving.");
  }
}
