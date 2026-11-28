import { expect, it } from "vitest";
import { writeHandout } from "../apps/server/src/providers/handout";
import {
  blankField,
  emptyNote,
  medicationKeys,
  type Medication,
  type Visit,
} from "@clinicscribe/contracts";

const med = (
  id: string,
  category: Medication["category"],
  name: string,
  dose: string,
) =>
  ({
    id,
    category,
    confirmed: true,
    ...Object.fromEntries(medicationKeys.map((k) => [k, blankField(k)])),
    name: { ...blankField("name"), value: name },
    dose: { ...blankField("dose"), value: dose },
  }) as Medication;
const note = emptyNote();
note.fields.complaint.value = "Sore throat";
note.fields.followUp.value = "Review in 3 days";
const visit = {
  ...note,
  medications: [
    med("old", "historical", "Crocin", "650"),
    med("rx", "doctor-prescribed", "Azithromycin", "500"),
  ],
} as unknown as Visit;
const config = { key: "test-key", model: "gpt-6-luna" };

it("copies medicine names and doses from the record and drops sections it lacks", async () => {
  let sent: { medicines: { name: string }[] } = { medicines: [] };
  const handout = await writeHandout(
    visit,
    "hi-IN",
    config,
    async (_u, init) => {
      sent = JSON.parse(JSON.parse(String(init?.body)).messages[1].content);
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  summary: "गले में दर्द।",
                  medicines: [{ id: "rx", instructions: "दिन में एक बार।" }],
                  tests: "Invented blood test",
                  followUp: "3 दिन बाद आएँ।",
                  allergies: "Invented allergy",
                }),
              },
            },
          ],
        }),
      );
    },
  );
  expect(sent.medicines.map((m) => m.name)).toEqual(["Azithromycin"]);
  expect(handout.medicines).toEqual([
    { name: "Azithromycin", dose: "500", instructions: "दिन में एक बार।" },
  ]);
  expect(handout.tests).toBeNull();
  expect(handout.allergies).toBeNull();
  expect(handout.followUp).toBe("3 दिन बाद आएँ।");
});

it("needs a concrete patient language", async () => {
  await expect(writeHandout(visit, "auto", config)).rejects.toThrow(
    "patient's language",
  );
});
