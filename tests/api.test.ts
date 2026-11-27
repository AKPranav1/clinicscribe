import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { createApp, type AppOptions } from "../apps/server/src/app";

const apps: FastifyInstance[] = [],
  dirs: string[] = [];
async function setup(extra: Partial<AppOptions> = {}) {
  const dir = await mkdtemp(join(tmpdir(), "cs-api-"));
  dirs.push(dir);
  const app = await createApp({
    mode: "demo",
    dataFile: join(dir, "db.json"),
    webOrigin: "http://127.0.0.1:3000",
    ...extra,
  });
  apps.push(app);
  return app;
}
async function session(app: FastifyInstance) {
  const res = await app.inject({
    method: "POST",
    url: "/auth/demo",
    headers: { origin: "http://127.0.0.1:3000" },
  });
  expect(res.statusCode).toBe(200);
  return res.headers["set-cookie"]!.toString().split(";")[0];
}
afterEach(async () => {
  await Promise.all(apps.splice(0).map((a) => a.close()));
  await Promise.all(
    dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })),
  );
});
describe("authenticated clinical API", () => {
  it("permits browser preflight for authenticated draft updates", async () => {
    const app = await setup();
    const response = await app.inject({
      method: "OPTIONS",
      url: "/drafts/example",
      headers: {
        origin: "http://127.0.0.1:3000",
        "access-control-request-method": "PATCH",
        "access-control-request-headers": "content-type",
      },
    });
    expect(response.headers["access-control-allow-methods"]).toContain("PATCH");
  });
  it("requires a doctor session to read records", async () => {
    const app = await setup();
    expect((await app.inject("/patients")).statusCode).toBe(401);
  });
  it("returns fictional records only after entering demo mode", async () => {
    const app = await setup(),
      cookie = await session(app);
    const res = await app.inject({ url: "/patients", headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json()[0].name).toBe("Meera Krishnan");
  });
  it("rejects cross-origin writes even with a valid session", async () => {
    const app = await setup(),
      cookie = await session(app);
    const res = await app.inject({
      method: "POST",
      url: "/consultations",
      headers: { cookie, origin: "https://untrusted.example" },
      payload: {},
    });
    expect(res.statusCode).toBe(403);
  });
  it("rejects patient ownership fields in a draft update", async () => {
    const app = await setup(),
      cookie = await session(app);
    const res = await app.inject({
      method: "PATCH",
      url: "/drafts/fake",
      headers: { cookie },
      payload: { revision: 1, patch: { patientId: "other-patient" } },
    });
    expect(res.statusCode).toBe(400);
  });
  it("supports the complete persisted sample workflow without provider keys", async () => {
    const app = await setup(),
      cookie = await session(app),
      headers = { cookie };
    const start = await app.inject({
      method: "POST",
      url: "/consultations",
      headers,
      payload: {
        patientId: "pt-meera",
        consent: true,
        language: "hi-IN",
        noteLanguage: "en-IN",
        sourceMode: "sample",
      },
    });
    expect(start.statusCode).toBe(200);
    const draft = start.json();
    const sample = await app.inject({
      method: "POST",
      url: `/consultations/${draft.id}/sample`,
      headers,
      payload: { revision: 1, language: "hi-IN" },
    });
    expect(sample.statusCode).toBe(200);
    const generated = await app.inject({
      method: "POST",
      url: `/consultations/${draft.id}/extract`,
      headers,
      payload: { revision: sample.json().revision },
    });
    expect(generated.statusCode).toBe(200);
    const note = generated.json();
    expect(note.fields.complaint.value).toBe("Headache for three days");
    const fields = Object.fromEntries(
      Object.entries(note.fields).map(([k, v]) => [
        k,
        { ...(v as object), review: "confirmed", flags: [] },
      ]),
    );
    const meds = note.medications.map((m: Record<string, unknown>) => ({
      ...m,
      confirmed: true,
      ...Object.fromEntries(
        ["name", "dose", "unit", "route", "frequency", "duration"].map((k) => [
          k,
          { ...(m[k] as object), flags: [], review: "confirmed" },
        ]),
      ),
    }));
    const saved = await app.inject({
      method: "PATCH",
      url: `/drafts/${draft.id}`,
      headers,
      payload: {
        revision: note.revision,
        patch: {
          fields,
          medications: meds,
          reviewComplete: true,
          unknownsAcknowledged: true,
        },
      },
    });
    expect(saved.statusCode).toBe(200);
    const submit = await app.inject({
      method: "POST",
      url: `/drafts/${draft.id}/submit`,
      headers,
      payload: { revision: saved.json().revision, idempotencyKey: "api-demo" },
    });
    expect(submit.statusCode).toBe(200);
    const visit = await app.inject({
      url: `/visits/${submit.json().id}`,
      headers,
    });
    expect(visit.json().fields.complaint.value).toBe("Headache for three days");
    expect(visit.json().status).toBe("approved");
  });
  it("does not regenerate over a doctor-edited medication", async () => {
    const app = await setup(),
      cookie = await session(app),
      headers = { cookie };
    const start = await app.inject({
      method: "POST",
      url: "/consultations",
      headers,
      payload: {
        patientId: "pt-meera",
        consent: true,
        language: "en-IN",
        noteLanguage: "en-IN",
        sourceMode: "sample",
      },
    });
    const d = start.json();
    const sample = await app.inject({
      method: "POST",
      url: `/consultations/${d.id}/sample`,
      headers,
      payload: { revision: 1, language: "en-IN" },
    });
    const generated = await app.inject({
      method: "POST",
      url: `/consultations/${d.id}/extract`,
      headers,
      payload: { revision: sample.json().revision },
    });
    const note = generated.json();
    note.medications[0].dose.value = "Doctor correction";
    const save = await app.inject({
      method: "PATCH",
      url: `/drafts/${d.id}`,
      headers,
      payload: {
        revision: note.revision,
        patch: { medications: note.medications },
      },
    });
    const again = await app.inject({
      method: "POST",
      url: `/consultations/${d.id}/extract`,
      headers,
      payload: { revision: save.json().revision },
    });
    expect(again.statusCode).toBe(409);
  });
  it("explains why a sample cannot be loaded for an unsupported language", async () => {
    const app = await setup(),
      cookie = await session(app),
      headers = { cookie };
    const d = (
      await app.inject({
        method: "POST",
        url: "/consultations",
        headers,
        payload: {
          patientId: "pt-meera",
          consent: true,
          language: "ml-IN",
          noteLanguage: "en-IN",
          sourceMode: "sample",
        },
      })
    ).json();
    const res = await app.inject({
      method: "POST",
      url: `/consultations/${d.id}/sample`,
      headers,
      payload: { revision: 1, language: "ml-IN" },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain("No sample conversation");
  });
  it("tells the doctor when local AI is unreachable instead of a generic failure", async () => {
    const app = await setup({
        extractionProvider: "ollama",
        ollamaUrl: "http://127.0.0.1:9",
      }),
      cookie = await session(app),
      headers = { cookie };
    const d = (
      await app.inject({
        method: "POST",
        url: "/consultations",
        headers,
        payload: {
          patientId: "pt-meera",
          consent: true,
          language: "en-IN",
          noteLanguage: "en-IN",
          sourceMode: "manual",
        },
      })
    ).json();
    const saved = await app.inject({
      method: "PATCH",
      url: `/drafts/${d.id}`,
      headers,
      payload: {
        revision: 1,
        patch: {
          transcript: [
            {
              id: "m1",
              sequence: 0,
              startMs: 0,
              endMs: 0,
              text: "Headache for two days.",
              languageCode: "en-IN",
              speakerId: null,
              speakerRole: "patient",
              final: true,
            },
          ],
        },
      },
    });
    const res = await app.inject({
      method: "POST",
      url: `/consultations/${d.id}/extract`,
      headers,
      payload: { revision: saved.json().revision },
    });
    expect(res.statusCode).toBe(503);
    expect(res.json().message).toContain("Ollama");
  });
});
