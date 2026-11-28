import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import type {
  AuditAction,
  AuditEvent,
  DoctorContext,
} from "@clinicscribe/contracts";

/**
 * Append-only record of who opened, changed or exported which clinical
 * record. Recording failures fail the request: an access that cannot be
 * logged does not happen.
 */
export interface AuditLog {
  record(
    ctx: DoctorContext,
    action: AuditAction,
    targetId: string,
    patientId?: string,
  ): Promise<void>;
  list(ctx: DoctorContext, limit: number): Promise<AuditEvent[]>;
}

/** Demo storage: one JSON line per event beside the records file. */
export class FileAuditLog implements AuditLog {
  private path: string;
  constructor(path: string) {
    this.path = resolve(path);
  }
  async record(
    ctx: DoctorContext,
    action: AuditAction,
    targetId: string,
    patientId?: string,
  ) {
    const event: AuditEvent = {
      at: new Date().toISOString(),
      clinicId: ctx.clinicId,
      doctorId: ctx.doctorId,
      action,
      targetId,
      ...(patientId ? { patientId } : {}),
    };
    await mkdir(dirname(this.path), { recursive: true });
    await appendFile(this.path, `${JSON.stringify(event)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
  }
  async list(ctx: DoctorContext, limit: number) {
    let text = "";
    try {
      text = await readFile(this.path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    return text
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as AuditEvent)
      .filter((e) => e.clinicId === ctx.clinicId)
      .slice(-limit)
      .reverse();
  }
}

/** Clinic storage: the insert-only clinic_audit table (migration 003). */
export class SupabaseAuditLog implements AuditLog {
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
  async record(
    ctx: DoctorContext,
    action: AuditAction,
    targetId: string,
    patientId?: string,
  ) {
    const { error } = await this.client(ctx)
      .from("clinic_audit")
      .insert({
        clinic_id: ctx.clinicId,
        doctor_id: ctx.doctorId,
        action,
        target_id: targetId,
        patient_id: patientId ?? null,
      });
    if (error) throw new Error("Access log unavailable. Check migration 003.");
  }
  async list(ctx: DoctorContext, limit: number) {
    const { data, error } = await this.client(ctx)
      .from("clinic_audit")
      .select("at, clinic_id, doctor_id, action, target_id, patient_id")
      .eq("clinic_id", ctx.clinicId)
      .order("at", { ascending: false })
      .limit(limit);
    if (error) throw new Error("Access log unavailable. Check migration 003.");
    return (data ?? []).map((r) => ({
      at: r.at,
      clinicId: r.clinic_id,
      doctorId: r.doctor_id,
      action: r.action,
      targetId: r.target_id,
      ...(r.patient_id ? { patientId: r.patient_id } : {}),
    }));
  }
}
