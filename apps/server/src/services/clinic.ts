import { randomUUID } from "node:crypto";
import {
  canApprove,
  emptyNote,
  medicationKeys,
  validateEvidence,
  type ClinicState,
  type DoctorContext,
  type Draft,
  type DraftPatch,
  type FieldKey,
  type Patient,
  type StartInput,
  type Visit,
} from "@clinicscribe/contracts";
import type { Repository } from "../repository";
import { DomainError } from "../errors";
export { DomainError };
function findPatient(
  state: ClinicState,
  ctx: DoctorContext,
  id: string,
): Patient {
  const p = state.patients.find(
    (p) => p.id === id && p.clinicId === ctx.clinicId,
  );
  if (!p) throw new DomainError("Patient not found", 404);
  return p;
}
function findDraft(state: ClinicState, ctx: DoctorContext, id: string): Draft {
  const d = state.drafts.find(
    (d) =>
      d.id === id && d.clinicId === ctx.clinicId && d.doctorId === ctx.doctorId,
  );
  if (!d) throw new DomainError("Draft not found", 404);
  findPatient(state, ctx, d.patientId);
  return d;
}
export class ClinicService {
  constructor(private repository: Repository) {}
  async patients(ctx: DoctorContext, query = "") {
    return (await this.repository.read(ctx)).patients.filter(
      (p) =>
        p.clinicId === ctx.clinicId &&
        `${p.name} ${p.id}`.toLowerCase().includes(query.toLowerCase()),
    );
  }
  async patient(ctx: DoctorContext, id: string) {
    return findPatient(await this.repository.read(ctx), ctx, id);
  }
  async addPatient(
    ctx: DoctorContext,
    input: Pick<Patient, "name" | "age" | "sex" | "language">,
  ) {
    return this.repository.transact(ctx, (state) => {
      const p = {
        ...input,
        id: `pt-${randomUUID()}`,
        clinicId: ctx.clinicId,
        initials: input.name
          .split(/\s+/)
          .slice(0, 2)
          .map((n) => n[0])
          .join(""),
        lastVisit: null,
        concern: "New consultation",
      };
      state.patients.push(p);
      return p;
    });
  }
  async visits(ctx: DoctorContext, patientId: string) {
    const state = await this.repository.read(ctx);
    findPatient(state, ctx, patientId);
    return state.visits
      .filter((v) => v.clinicId === ctx.clinicId && v.patientId === patientId)
      .sort((a, b) => b.approvedAt.localeCompare(a.approvedAt));
  }
  async visit(ctx: DoctorContext, id: string) {
    const v = (await this.repository.read(ctx)).visits.find(
      (v) => v.id === id && v.clinicId === ctx.clinicId,
    );
    if (!v) throw new DomainError("Visit not found", 404);
    return v;
  }
  async drafts(ctx: DoctorContext, patientId: string) {
    const state = await this.repository.read(ctx);
    findPatient(state, ctx, patientId);
    return state.drafts.filter(
      (d) =>
        d.clinicId === ctx.clinicId &&
        d.doctorId === ctx.doctorId &&
        d.patientId === patientId &&
        d.status === "draft",
    );
  }
  async draft(ctx: DoctorContext, id: string) {
    return structuredClone(findDraft(await this.repository.read(ctx), ctx, id));
  }
  async start(ctx: DoctorContext, input: StartInput): Promise<Draft> {
    if (!input.consent)
      throw new DomainError("Consent is required before starting");
    return this.repository.transact(ctx, (state) => {
      findPatient(state, ctx, input.patientId);
      const now = new Date().toISOString();
      const d: Draft = {
        ...emptyNote(),
        ...input,
        id: randomUUID(),
        clinicId: ctx.clinicId,
        doctorId: ctx.doctorId,
        revision: 1,
        status: "draft",
        consentId: randomUUID(),
        consentAt: now,
        consentPolicy: "recording-v1",
        transcript: [],
        captureGaps: [],
        gapsAcknowledged: false,
        unknownsAcknowledged: false,
        reviewComplete: false,
        createdAt: now,
        updatedAt: now,
        model: "manual",
      };
      state.drafts.push(d);
      return d;
    });
  }
  async save(
    ctx: DoctorContext,
    id: string,
    revision: number,
    patch: DraftPatch,
    generated = false,
    model?: string,
  ): Promise<Draft> {
    return this.repository.transact(ctx, (state) => {
      const d = findDraft(state, ctx, id);
      if (d.status === "approved")
        throw new DomainError("Consultation already approved", 409);
      if (d.revision !== revision)
        throw new DomainError("Record changed. Reload before saving.", 409);
      let invalidated = false;
      const confirmedFields = new Set(patch.confirmations?.fields ?? []),
        confirmedMeds = new Set(patch.confirmations?.medications ?? []);
      if (patch.fields)
        for (const key of Object.keys(
          patch.fields,
        ) as (keyof Draft["fields"])[]) {
          const field = patch.fields[key]!;
          const old = d.fields[key];
          const changed =
            field.value !== old.value ||
            JSON.stringify(field.evidence) !== JSON.stringify(old.evidence);
          d.fields[key] = structuredClone(field);
          d.fields[key].id = key;
          if (!generated) {
            if (changed) {
              const kept =
                confirmedFields.has(key) && field.review === "confirmed";
              Object.assign(d.fields[key], {
                origin: "doctor",
                review: kept ? "confirmed" : "pending",
              });
              if (!kept) invalidated = true;
            } else d.fields[key].origin = old.origin;
          }
        }
      if (patch.medications) {
        const old = d.medications;
        d.medications = structuredClone(patch.medications);
        if (!generated)
          for (const m of d.medications) {
            const previous = old.find((p) => p.id === m.id);
            let changed = false;
            const kept = confirmedMeds.has(m.id) && m.confirmed;
            for (const key of medicationKeys) {
              if (
                !previous ||
                m[key].value !== previous[key].value ||
                JSON.stringify(m[key].evidence) !==
                  JSON.stringify(previous[key].evidence)
              ) {
                m[key].origin = "doctor";
                if (!kept) m[key].review = "pending";
                changed = true;
              } else m[key].origin = previous[key].origin;
            }
            if ((changed || previous?.category !== m.category) && !kept) {
              m.confirmed = false;
              invalidated = true;
            }
          }
      }
      const transcriptChanged =
        patch.transcript &&
        JSON.stringify(patch.transcript) !== JSON.stringify(d.transcript);
      for (const k of [
        "transcript",
        "captureGaps",
        "reviewComplete",
        "unknownsAcknowledged",
        "gapsAcknowledged",
        "gapResolution",
      ] as const)
        if (patch[k] !== undefined) Object.assign(d, { [k]: patch[k] });
      if (transcriptChanged) {
        invalidated = true;
        for (const [key, f] of Object.entries(d.fields))
          if (f.origin !== "doctor" && !confirmedFields.has(key as FieldKey)) {
            f.review = "pending";
          }
        for (const m of d.medications)
          if (!confirmedMeds.has(m.id)) m.confirmed = false;
      }
      if (invalidated && !patch.confirmations?.reviewComplete)
        d.reviewComplete = false;
      if (generated && model) d.model = model;
      d.revision++;
      d.updatedAt = new Date().toISOString();
      return d;
    });
  }
  async approve(
    ctx: DoctorContext,
    id: string,
    revision: number,
    key: string,
  ): Promise<Visit> {
    return this.repository.transact(ctx, (state) => {
      const d = findDraft(state, ctx, id);
      const existing = state.visits.find(
        (v) =>
          v.draftId === id &&
          v.clinicId === ctx.clinicId &&
          v.idempotencyKey === key,
      );
      if (existing) return existing;
      if (d.status === "approved")
        throw new DomainError("Consultation already approved", 409);
      if (d.revision !== revision)
        throw new DomainError("Record changed. Reload before saving.", 409);
      if (
        d.captureGaps.length &&
        (!d.gapsAcknowledged || !d.gapResolution?.trim())
      )
        throw new DomainError(
          "Resolve and acknowledge the audio gap with a written correction before submitting",
        );
      for (const f of [
        ...Object.values(d.fields),
        ...d.medications.flatMap((m) => medicationKeys.map((k) => m[k])),
      ])
        if (
          f.origin !== "doctor" &&
          (!validateEvidence(f.evidence, d.transcript) ||
            (f.value !== null && !f.evidence.length))
        )
          throw new DomainError(
            "Source evidence is missing or changed. Review and correct the affected field.",
          );
      if (!canApprove(d))
        throw new DomainError(
          "Review every field, confirm medications, and acknowledge missing information before submitting",
        );
      const now = new Date().toISOString();
      const v: Visit = {
        ...structuredClone(d),
        id: randomUUID(),
        draftId: d.id,
        status: "approved",
        approvedAt: now,
        idempotencyKey: key,
      };
      d.status = "approved";
      d.approvedVisitId = v.id;
      d.revision++;
      state.visits.push(v);
      findPatient(state, ctx, d.patientId).lastVisit = now;
      return v;
    });
  }
}
