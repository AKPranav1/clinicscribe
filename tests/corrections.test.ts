import { expect, it } from "vitest";
import { interpretCorrection } from "../apps/server/src/providers/corrections";
import { extractFixture } from "../apps/server/src/providers/extraction";
import { sampleSegments } from "../packages/contracts/src/fixtures";

const draft = extractFixture(sampleSegments("en-IN"));
const config = { key: "test-key", model: "gpt-6-luna" };
const answer = (content: object) =>
  (async () =>
    new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(content) } }],
      }),
    )) as typeof fetch;
const base = { field: "", medicationId: "", medicationField: "", note: "" };

it("proposes a field change with its current value for the preview", async () => {
  const p = await interpretCorrection(
    "Follow-up in ten days",
    draft,
    config,
    answer({ ...base, kind: "field", field: "followUp", value: "Ten days." }),
  );
  expect(p).toMatchObject({
    kind: "field",
    field: "followUp",
    before: "Return for review in seven days.",
    after: "Ten days.",
  });
});

it("targets one attribute of an existing medication", async () => {
  const p = await interpretCorrection(
    "Paracetamol 500",
    draft,
    config,
    answer({
      ...base,
      kind: "medication",
      medicationId: "sample-medication",
      medicationField: "dose",
      value: "500",
    }),
  );
  expect(p).toMatchObject({ kind: "medication", before: null, after: "500" });
});

it("refuses unclear instructions and unknown targets", async () => {
  await expect(
    interpretCorrection(
      "make it better",
      draft,
      config,
      answer({ ...base, kind: "none", value: null, note: "No clear edit." }),
    ),
  ).rejects.toThrow("No clear edit.");
  await expect(
    interpretCorrection(
      "dose 5",
      draft,
      config,
      answer({
        ...base,
        kind: "medication",
        medicationId: "invented",
        medicationField: "dose",
        value: "5",
      }),
    ),
  ).rejects.toThrow("Could not tell which field");
});
