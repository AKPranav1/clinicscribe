import { randomUUID } from "node:crypto";
import {
  approvalBlockers,
  canApprove,
  describeBlockers,
  hasBlockers,
  emptyNote,
  fieldKeys,
  fieldLabels,
  medicationKeys,
  type ClinicState,
  type DoctorContext,
  type Draft,
  type DraftPatch,
  type FieldKey,
  type Patient,
  type StartInput,
  type DaySummary,
  type Visit,
  type VisitSearchHit,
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
  /** Open drafts (oldest first) and visits approved since `since`. */
  async today(ctx: DoctorContext, since: string): Promise<DaySummary> {
    const state = await this.repository.read(ctx);
    const name = (id: string) =>
      state.patients.find((p) => p.id === id)?.name ?? "Unknown patient";
    return {
      drafts: state.drafts
        .filter((d) => d.clinicId === ctx.clinicId && d.status === "draft")
        .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
        .map((d) => ({
          id: d.id,
          patientId: d.patientId,
          patientName: name(d.patientId),
          updatedAt: d.updatedAt,
          complaint: d.fields.complaint.value,
          amendment: Boolean(d.amendsVisitId),
        })),
      approved: state.visits
        .filter((v) => v.clinicId === ctx.clinicId && v.approvedAt >= since)
        .sort((a, b) => b.approvedAt.localeCompare(a.approvedAt))
        .map((v) => ({
          id: v.id,
          patientId: v.patientId,
          patientName: name(v.patientId),
          approvedAt: v.approvedAt,
          complaint: v.fields.complaint.value,
        })),
    };
  }
  /**
   * Approved visits whose record mentions the term (symptom, finding,
   * medicine). Superseded originals are skipped in favour of amendments.
   */
  async searchVisits(ctx: DoctorContext, query: string) {
    const term = query.trim().toLowerCase();
    if (term.length < 3) return [];
    const state = await this.repository.read(ctx);
    const visits = state.visits.filter((v) => v.clinicId === ctx.clinicId);
    const hits: VisitSearchHit[] = [];
    const snippet = (text: string) => {
      const at = text.toLowerCase().indexOf(term);
      const start = Math.max(0, at - 40);
      return `${start ? "…" : ""}${text.slice(start, at + term.length + 60)}${at + term.length + 60 < text.length ? "…" : ""}`;
    };
    for (const v of visits) {
      if (visits.some((x) => x.amendsVisitId === v.id)) continue;
      const patient = state.patients.find((p) => p.id === v.patientId);
      const base = {
        visitId: v.id,
        patientId: v.patientId,
        patientName: patient?.name ?? "Unknown patient",
        approvedAt: v.approvedAt,
      };
      const field = fieldKeys.find((k) =>
        v.fields[k].value?.toLowerCase().includes(term),
      );
      const med = v.medications.find((m) =>
        m.name.value?.toLowerCase().includes(term),
      );
      if (field)
        hits.push({
          ...base,
          where: fieldLabels[field],
          snippet: snippet(v.fields[field].value!),
        });
      else if (med)
        hits.push({
          ...base,
          where: "Medication",
          snippet: [
            med.name.value,
            med.dose.value,
            med.unit.value,
            med.frequency.value,
          ]
            .filter(Boolean)
            .join(" "),
        });
    }
    return hits
      .sort((a, b) => b.approvedAt.localeCompare(a.approvedAt))
      .slice(0, 20);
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
  /**
   * Opens a draft that amends an approved visit. The original visit is never
   * changed; approving the draft creates a new visit linked to it. Reuses an
   * open amendment draft for the same visit if one exists.
   */
  async amend(
    ctx: DoctorContext,
    visitId: string,
    reason: string,
  ): Promise<Draft> {
    return this.repository.transact(ctx, (state) => {
      const v = state.visits.find(
        (v) => v.id === visitId && v.clinicId === ctx.clinicId,
      );
      if (!v) throw new DomainError("Visit not found", 404);
      findPatient(state, ctx, v.patientId);
      const open = state.drafts.find(
        (d) =>
          d.amendsVisitId === visitId &&
          d.status === "draft" &&
          d.clinicId === ctx.clinicId &&
          d.doctorId === ctx.doctorId,
      );
      if (open) return open;
      if (state.visits.some((x) => x.amendsVisitId === visitId))
        throw new DomainError(
          "This record has already been amended. Amend the latest version instead.",
          409,
        );
      const copy: Partial<Visit> = structuredClone(v);
      for (const key of [
        "draftId",
        "approvedAt",
        "idempotencyKey",
        "approvedVisitId",
      ] as const)
        delete copy[key];
      const record = copy as Draft;
      const now = new Date().toISOString();
      const pending = <T extends { review: string; flags: string[] }>(
        f: T,
      ) => ({
        ...f,
        review: "pending" as const,
      });
      const d: Draft = {
        ...record,
        id: randomUUID(),
        doctorId: ctx.doctorId,
        status: "draft",
        revision: 1,
        fields: Object.fromEntries(
          Object.entries(record.fields).map(([k, f]) => [k, pending(f)]),
        ) as Draft["fields"],
        medications: record.medications.map((m) => ({
          ...m,
          confirmed: false,
          ...Object.fromEntries(medicationKeys.map((k) => [k, pending(m[k])])),
        })),
        reviewComplete: false,
        unknownsAcknowledged: false,
        createdAt: now,
        updatedAt: now,
        amendsVisitId: v.id,
        amendmentReason: reason.trim(),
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
      const blockers = approvalBlockers(d);
      if (hasBlockers(blockers) || !canApprove(d)) {
        const steps = describeBlockers(blockers, d.medications);
        throw new DomainError(
          blockers.gaps
            ? `Resolve and acknowledge the audio gap with a written correction before submitting. ${steps.join(". ")}.`
            : blockers.evidence.length
              ? `Source evidence is missing or changed. ${steps.join(". ")}.`
              : `Review every field, confirm medications, and acknowledge missing information before submitting. ${steps.join(". ")}.`,
          400,
          {
            fields: [...new Set([...blockers.evidence, ...blockers.fields])],
            medications: blockers.medications,
          },
        );
      }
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
