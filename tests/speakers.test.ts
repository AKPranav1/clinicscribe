import { expect, it } from "vitest";
import {
  splitSentences,
  spokenLabel,
  suggestSpeakers,
} from "../apps/server/src/providers/speakers";
import { scoreSpeakers } from "../apps/server/src/eval/speakers";

const config = { key: "test-key", model: "gpt-6-luna" };
const reply = (labels: { index: number; role: string }[]) =>
  (async () =>
    new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ labels }) } }],
      }),
    )) as typeof fetch;

it("splits dictation at sentence ends, dandas and line breaks", () => {
  expect(
    splitSentences("Since when? Two days doctor. मुझे बुखार है। ठीक है\nOkay"),
  ).toEqual(["Since when?", "Two days doctor.", "मुझे बुखार है।", "ठीक है", "Okay"]);
});

it("reads spoken speaker labels in English and Hindi", () => {
  expect(spokenLabel("Doctor: any allergies?")).toEqual({
    role: "doctor",
    text: "any allergies?",
  });
  expect(spokenLabel("मरीज़: सिर में दर्द है")).toEqual({
    role: "patient",
    text: "सिर में दर्द है",
  });
  expect(spokenLabel("Mother - he is not eating")?.role).toBe("other");
  expect(spokenLabel("Doctor sahab, I have fever")).toBeNull();
});

it("keeps spoken labels and lets the model label the rest", async () => {
  let prompt = "";
  const turns = await suggestSpeakers(
    [{ text: "Patient: I have fever. Since when? Two days.", atMs: 0 }],
    config,
    async (_input, init) => {
      prompt = JSON.parse(String(init?.body)).messages[1].content;
      return reply([
        { index: 0, role: "doctor" },
        { index: 1, role: "doctor" },
        { index: 2, role: "patient" },
      ])(_input, init);
    },
  );
  expect(prompt).toContain("0. [patient] I have fever.");
  expect(turns.map((t) => [t.speakerRole, t.basis])).toEqual([
    ["patient", "spoken-label"],
    ["doctor", "model"],
    ["patient", "model"],
  ]);
});

it("leaves sentences unknown without a model or a usable answer", async () => {
  const offline = await suggestSpeakers([{ text: "Since when?", atMs: 0 }]);
  expect(offline[0]).toMatchObject({ speakerRole: "unknown", basis: "none" });
  const garbled = await suggestSpeakers(
    [{ text: "Since when?", atMs: 0 }],
    config,
    async () =>
      new Response(
        JSON.stringify({ choices: [{ message: { content: '{"x":1}' } }] }),
      ),
  );
  expect(garbled[0].speakerRole).toBe("unknown");
});

it("scores suggestions against the original turns", () => {
  const score = scoreSpeakers(
    [
      { text: "Since when?", speakerRole: "doctor" },
      { text: "Two days.", speakerRole: "patient" },
    ],
    [
      { text: "Since when?", speakerRole: "doctor" },
      { text: "Two days.", speakerRole: "doctor" },
    ],
  );
  expect(score).toMatchObject({
    sentences: 2,
    correct: 1,
    doctorPredicted: 2,
    doctorCorrect: 1,
  });
});
