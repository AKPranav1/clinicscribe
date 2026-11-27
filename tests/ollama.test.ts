import { expect, it } from "vitest";
import { extractWithOllama } from "../apps/server/src/providers/ollama";
import { extractFixture } from "../apps/server/src/providers/extraction";
import { sampleSegments } from "../packages/contracts/src/fixtures";

it("uses a local JSON-schema extraction endpoint without an API key", async () => {
  const segments = sampleSegments("en-IN");
  let request: Record<string, unknown> = {};
  let url = "";
  const transport: typeof fetch = async (input, init) => {
    url = String(input);
    request = JSON.parse(String(init?.body));
    return new Response(
      JSON.stringify({
        message: { content: JSON.stringify(extractFixture(segments)) },
      }),
      { status: 200 },
    );
  };
  const result = await extractWithOllama(
    segments,
    "en-IN",
    { baseUrl: "http://127.0.0.1:11434", model: "local-test" },
    transport,
  );
  expect(url).toBe("http://127.0.0.1:11434/api/chat");
  expect(request.stream).toBe(false);
  expect(request.format).toHaveProperty("type", "object");
  expect(result.fields.complaint.value).toBe("Headache for three days");
  expect(result.fields.complaint.origin).toBe("ai");
});
it("rejects malformed local-model output instead of filling the form with guesses", async () => {
  const transport: typeof fetch = async () =>
    new Response(JSON.stringify({ message: { content: '{"fields":{}}' } }), {
      status: 200,
    });
  await expect(
    extractWithOllama(
      sampleSegments("en-IN"),
      "en-IN",
      { baseUrl: "http://127.0.0.1:11434", model: "local-test" },
      transport,
    ),
  ).rejects.toThrow("invalid consultation note");
});
it("explains when a thinking model returns reasoning but no answer", async () => {
  const transport: typeof fetch = async () =>
    new Response(
      JSON.stringify({ message: { content: "", thinking: "Let me think..." } }),
      { status: 200 },
    );
  await expect(
    extractWithOllama(
      sampleSegments("en-IN"),
      "en-IN",
      { baseUrl: "http://127.0.0.1:11434", model: "thinker" },
      transport,
    ),
  ).rejects.toThrow("only its reasoning");
});
