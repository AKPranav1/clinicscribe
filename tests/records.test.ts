import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ClinicService, DomainError } from "../apps/server/src/services/clinic";
import { FileRepository } from "../apps/server/src/repository";

const dirs: string[] = [];
const doctor = {
  doctorId: "doctor-demo",
  clinicId: "clinic-demo",
  mode: "demo" as const,
};
async function setup() {
  const dir = await mkdtemp(join(tmpdir(), "clinicscribe-"));
  dirs.push(dir);
  const path = join(dir, "records.json");
  return { service: new ClinicService(new FileRepository(path)), path };
}
afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((p) => rm(p, { recursive: true, force: true })),
  );
});

describe("clinic records", () => {
  it("denies access to a patient in another clinic", async () => {
    const { service } = await setup();
    await expect(
      service.patient({ ...doctor, clinicId: "another-clinic" }, "pt-meera"),
    ).rejects.toThrow("Patient not found");
  });
  it("requires consent before creating a recording consultation", async () => {
    const { service } = await setup();
    await expect(
      service.start(doctor, {
        patientId: "pt-meera",
        consent: false,
        language: "auto",
        noteLanguage: "en-IN",
        sourceMode: "live",
      }),
    ).rejects.toThrow("Consent");
  });
  it("saves and reloads a doctor-edited draft without approving it", async () => {
    const { service, path } = await setup();
    const draft = await service.start(doctor, {
      patientId: "pt-meera",
      consent: true,
      language: "en-IN",
      noteLanguage: "en-IN",
      sourceMode: "sample",
    });
    const changed = await service.save(doctor, draft.id, draft.revision, {
      fields: {
        followUp: {
          ...draft.fields.followUp,
          value: "Review next Friday",
          origin: "doctor",
          review: "pending",
        },
      },
    });
    const reloaded = await new ClinicService(new FileRepository(path)).draft(
      doctor,
      draft.id,
    );
    expect(reloaded.fields.followUp.value).toBe("Review next Friday");
    expect(reloaded.status).toBe("draft");
    expect(changed.revision).toBe(2);
  });
  it("rejects stale edits instead of overwriting newer work", async () => {
    const { service } = await setup();
    const draft = await service.start(doctor, {
      patientId: "pt-meera",
      consent: true,
      language: "en-IN",
      noteLanguage: "en-IN",
      sourceMode: "sample",
    });
    await service.save(doctor, draft.id, 1, {});
    await expect(service.save(doctor, draft.id, 1, {})).rejects.toThrow(
      "changed",
    );
  });
  it("blocks submission until the doctor reviews every field and acknowledges unknowns", async () => {
    const { service } = await setup();
    const draft = await service.start(doctor, {
      patientId: "pt-meera",
      consent: true,
      language: "en-IN",
      noteLanguage: "en-IN",
      sourceMode: "sample",
    });
    await expect(
      service.approve(doctor, draft.id, 1, "idempotency-1"),
    ).rejects.toThrow("Review");
  });
  it("makes repeated concurrent approval idempotent and immutable after reloading", async () => {
    const { service, path } = await setup();
    const draft = await service.start(doctor, {
      patientId: "pt-meera",
      consent: true,
      language: "en-IN",
      noteLanguage: "en-IN",
      sourceMode: "sample",
    });
    const fields = Object.fromEntries(
      Object.entries(draft.fields).map(([key, field]) => [
        key,
        { ...field, review: "confirmed" },
      ]),
    );
    const saved = await service.save(doctor, draft.id, 1, {
      fields,
      unknownsAcknowledged: true,
      reviewComplete: true,
    });
    const [a, b] = await Promise.all([
      service.approve(doctor, draft.id, saved.revision, "same-key"),
      service.approve(doctor, draft.id, saved.revision, "same-key"),
    ]);
    expect(a.id).toBe(b.id);
    const reloaded = new ClinicService(new FileRepository(path));
    expect(
      (await reloaded.visits(doctor, "pt-meera")).filter((v) => v.id === a.id),
    ).toHaveLength(1);
    await expect(
      reloaded.save(doctor, draft.id, saved.revision, {}),
    ).rejects.toThrow("approved");
  });
  it("cannot submit an unresolved audio gap", async () => {
    const { service } = await setup();
    const draft = await service.start(doctor, {
      patientId: "pt-meera",
      consent: true,
      language: "en-IN",
      noteLanguage: "en-IN",
      sourceMode: "live",
    });
    const fields = Object.fromEntries(
      Object.entries(draft.fields).map(([key, field]) => [
        key,
        { ...field, review: "confirmed" },
      ]),
    );
    const saved = await service.save(doctor, draft.id, 1, {
      fields,
      unknownsAcknowledged: true,
      reviewComplete: true,
      captureGaps: ["Connection lost"],
    });
    await expect(
      service.approve(doctor, draft.id, saved.revision, "gap"),
    ).rejects.toThrow("gap");
  });
  it("requires a written correction for an acknowledged audio gap", async () => {
    const { service } = await setup();
    const d = await service.start(doctor, {
      patientId: "pt-meera",
      consent: true,
      language: "en-IN",
      noteLanguage: "en-IN",
      sourceMode: "live",
    });
    const fields = Object.fromEntries(
      Object.entries(d.fields).map(([k, f]) => [
        k,
        { ...f, review: "confirmed" },
      ]),
    );
    const saved = await service.save(doctor, d.id, 1, {
      fields,
      reviewComplete: true,
      unknownsAcknowledged: true,
      captureGaps: ["Missing audio"],
      gapsAcknowledged: true,
    });
    await expect(
      service.approve(doctor, d.id, saved.revision, "unresolved"),
    ).rejects.toThrow("gap");
  });
  it("invalidates review and AI origin when a doctor changes an extracted value", async () => {
    const { service } = await setup();
    const d = await service.start(doctor, {
      patientId: "pt-meera",
      consent: true,
      language: "en-IN",
      noteLanguage: "en-IN",
      sourceMode: "manual",
    });
    const saved = await service.save(doctor, d.id, 1, {
      fields: {
        assessment: {
          ...d.fields.assessment,
          value: "Doctor-entered assessment",
          origin: "ai",
          review: "confirmed",
        },
      },
    });
    expect(saved.fields.assessment.origin).toBe("doctor");
    expect(saved.fields.assessment.review).toBe("pending");
    expect(saved.reviewComplete).toBe(false);
  });
  it("preserves origin when unchanged content is relabelled by a client", async () => {
    const { service } = await setup();
    const d = await service.start(doctor, {
      patientId: "pt-meera",
      consent: true,
      language: "en-IN",
      noteLanguage: "en-IN",
      sourceMode: "sample",
    });
    const s = await service.save(
      doctor,
      d.id,
      1,
      {
        fields: {
          complaint: {
            ...d.fields.complaint,
            value: "Headache",
            origin: "sample",
            evidence: [{ segmentId: "missing", quote: "Headache" }],
          },
        },
      },
      true,
    );
    const changed = await service.save(doctor, d.id, s.revision, {
      fields: {
        complaint: {
          ...s.fields.complaint,
          origin: "doctor",
          review: "confirmed",
        },
      },
    });
    expect(changed.fields.complaint.origin).toBe("sample");
  });
  it("keeps a confirmation the doctor made after editing, when stated explicitly", async () => {
    const { service } = await setup();
    const d = await service.start(doctor, {
      patientId: "pt-meera",
      consent: true,
      language: "en-IN",
      noteLanguage: "en-IN",
      sourceMode: "manual",
    });
    const saved = await service.save(doctor, d.id, 1, {
      fields: {
        assessment: {
          ...d.fields.assessment,
          value: "Tension-type headache",
          review: "confirmed",
        },
      },
      reviewComplete: true,
      confirmations: { fields: ["assessment"], reviewComplete: true },
    });
    expect(saved.fields.assessment.origin).toBe("doctor");
    expect(saved.fields.assessment.review).toBe("confirmed");
    expect(saved.reviewComplete).toBe(true);
  });
  it("still resets generated values when the transcript changes without confirmation", async () => {
    const { service } = await setup();
    const d = await service.start(doctor, {
      patientId: "pt-meera",
      consent: true,
      language: "en-IN",
      noteLanguage: "en-IN",
      sourceMode: "manual",
    });
    const g = await service.save(
      doctor,
      d.id,
      1,
      { fields: { complaint: { ...d.fields.complaint, review: "confirmed" } } },
      true,
    );
    const changed = await service.save(doctor, d.id, g.revision, {
      reviewComplete: true,
      transcript: [
        {
          id: "x",
          sequence: 0,
          startMs: 0,
          endMs: 0,
          text: "New text",
          languageCode: "en-IN",
          speakerId: null,
          speakerRole: "unknown",
          final: true,
        },
      ],
    });
    expect(changed.fields.complaint.review).toBe("pending");
    expect(changed.reviewComplete).toBe(false);
  });
  it("names the fields that block approval", async () => {
    const { service } = await setup();
    const d = await service.start(doctor, {
      patientId: "pt-meera",
      consent: true,
      language: "en-IN",
      noteLanguage: "en-IN",
      sourceMode: "manual",
    });
    const fields = Object.fromEntries(
      Object.entries(d.fields).map(([k, f]) => [
        k,
        { ...f, review: k === "allergies" ? "pending" : "confirmed" },
      ]),
    );
    const saved = await service.save(doctor, d.id, 1, {
      fields,
      reviewComplete: true,
      unknownsAcknowledged: true,
    });
    const error = (await service
      .approve(doctor, d.id, saved.revision, "k")
      .catch((e: unknown) => e)) as DomainError;
    expect(error.message).toContain("Allergies");
    expect(error.details?.fields).toEqual(["allergies"]);
  });
  it("amends an approved visit as a new linked record without changing it", async () => {
    const { service } = await setup();
    const d = await service.start(doctor, {
      patientId: "pt-meera",
      consent: true,
      language: "en-IN",
      noteLanguage: "en-IN",
      sourceMode: "manual",
    });
    const confirmAll = (fields: Record<string, object>) =>
      Object.fromEntries(
        Object.entries(fields).map(([k, f]) => [
          k,
          { ...f, review: "confirmed" },
        ]),
      );
    const s1 = await service.save(doctor, d.id, 1, {
      fields: confirmAll(d.fields) as never,
      reviewComplete: true,
      unknownsAcknowledged: true,
    });
    const original = await service.approve(doctor, d.id, s1.revision, "a1");
    const amendment = await service.amend(
      doctor,
      original.id,
      "Allergy reported after visit",
    );
    expect(amendment.amendsVisitId).toBe(original.id);
    expect(amendment.fields.complaint.review).toBe("pending");
    expect(
      (await service.amend(doctor, original.id, "Second attempt")).id,
    ).toBe(amendment.id);
    const s2 = await service.save(doctor, amendment.id, 1, {
      fields: {
        ...(confirmAll(amendment.fields) as typeof amendment.fields),
        allergies: {
          ...amendment.fields.allergies,
          value: "Penicillin",
          review: "confirmed",
        },
      },
      confirmations: { fields: ["allergies"], reviewComplete: true },
      reviewComplete: true,
      unknownsAcknowledged: true,
    });
    const amended = await service.approve(
      doctor,
      amendment.id,
      s2.revision,
      "a2",
    );
    expect(amended.amendsVisitId).toBe(original.id);
    expect(amended.fields.allergies.value).toBe("Penicillin");
    const reread = await service.visit(doctor, original.id);
    expect(reread.fields.allergies.value).toBe(null);
    await expect(
      service.amend(doctor, original.id, "Stale amendment"),
    ).rejects.toThrow("already been amended");
  });
});
