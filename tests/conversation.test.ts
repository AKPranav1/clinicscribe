import { afterEach, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { createApp } from "../apps/server/src/app";
import {
  blankField,
  emptyNote,
  medicationKeys,
  SPEAKER_SUGGESTED_FLAG,
  type Medication,
  type TranscriptSegment,
} from "@clinicscribe/contracts";

const origin = "http://127.0.0.1:3000";
const apps: FastifyInstance[] = [],
  dirs: string[] = [];
afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(apps.splice(0).map((a) => a.close()));
  await Promise.all(
    dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })),
  );
});

/** Fake OpenAI: labels speakers, then writes a note from the labelled turns. */
function fakeOpenAI(labels: string[]) {
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    const answer = (content: unknown) =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(content) } }],
        }),
      );
    if (body.response_format.json_schema.name === "speaker_labels")
      return answer({
        labels: labels.map((role, index) => ({ index, role })),
      });
    const { segments } = JSON.parse(body.messages[1].content) as {
      segments: TranscriptSegment[];
    };
    const note = emptyNote();
    note.fields.complaint = {
      ...blankField("complaint"),
      value: "Fever for two days",
      evidence: [{ segmentId: segments[1].id, quote: segments[1].text }],
    };
    const med = {
      id: "m1",
      category: "doctor-prescribed",
      confirmed: false,
      ...Object.fromEntries(medicationKeys.map((k) => [k, blankField(k)])),
    } as Medication;
    med.name = {
      ...blankField("name"),
      value: "paracetamol",
      evidence: [{ segmentId: segments[2].id, quote: segments[2].text }],
    };
    note.medications = [med];
    return answer(note);
  });
}

async function startConversation(text: string) {
  const dir = await mkdtemp(join(tmpdir(), "cs-conv-"));
  dirs.push(dir);
  const app = await createApp({
    mode: "demo",
    dataFile: join(dir, "db.json"),
    webOrigin: origin,
    extractionProvider: "openai",
    openaiKey: "test-key",
    openaiModel: "gpt-6-luna",
  });
  apps.push(app);
  const login = await app.inject({
    method: "POST",
    url: "/auth/demo",
    headers: { origin },
  });
  const headers = {
    origin,
    cookie: String(login.headers["set-cookie"]).split(";")[0],
  };
  const draft = (
    await app.inject({
      method: "POST",
      url: "/consultations",
      headers,
      payload: {
        patientId: "pt-meera",
        consent: true,
        language: "en-IN",
        noteLanguage: "en-IN",
        sourceMode: "conversation",
      },
    })
  ).json();
  const saved = (
    await app.inject({
      method: "PATCH",
      url: `/drafts/${draft.id}`,
      headers,
      payload: {
        revision: draft.revision,
        patch: {
          transcript: [
            {
              id: `raw-${draft.id}`,
              sequence: 0,
              startMs: 0,
              endMs: 0,
              text,
              languageCode: "en-IN",
              speakerId: null,
              speakerRole: "unknown",
              final: true,
            },
          ],
        },
      },
    })
  ).json();
  return app.inject({
    method: "POST",
    url: `/consultations/${draft.id}/extract`,
    headers,
    payload: { revision: saved.revision },
  });
}

it("splits hands-free text into turns with suggested speakers, then fills the form", async () => {
  fakeOpenAI(["doctor", "patient", "doctor"]);
  const res = await startConversation(
    "Since when do you have fever? Two days doctor. Take paracetamol 650 three times a day.",
  );
  expect(res.statusCode).toBe(200);
  const d = res.json();
  expect(
    d.transcript.map((s: TranscriptSegment) => [
      s.speakerRole,
      s.speakerSource,
    ]),
  ).toEqual([
    ["doctor", "suggested"],
    ["patient", "suggested"],
    ["doctor", "suggested"],
  ]);
  expect(d.fields.complaint.value).toBe("Fever for two days");
  expect(d.medications[0].category).toBe("doctor-prescribed");
  expect(d.medications[0].name.flags).toContain(SPEAKER_SUGGESTED_FLAG);
  expect(d.model).toMatch(
    /^openai:gpt-6-luna · prompt [\d.-]+ · speakers suggested$/,
  );
});

it("treats spoken labels as decided and does not flag them", async () => {
  fakeOpenAI([]);
  const res = await startConversation(
    "Doctor: Since when do you have fever? Patient: Two days doctor. Doctor: Take paracetamol 650 three times a day.",
  );
  const d = res.json();
  expect(d.transcript[0]).toMatchObject({
    speakerRole: "doctor",
    speakerSource: "confirmed",
    text: "Since when do you have fever?",
  });
  expect(d.medications[0].name.flags).not.toContain(SPEAKER_SUGGESTED_FLAG);
});
