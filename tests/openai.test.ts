import { expect, it } from "vitest";
import {
  extractWithOpenAI,
  openAiSchema,
} from "../apps/server/src/providers/openai";
import { extractFixture } from "../apps/server/src/providers/extraction";
import { sampleSegments } from "../packages/contracts/src/fixtures";

const config = { key: "test-key", model: "gpt-4.1-mini" };
const reply = (content: unknown, status = 200) =>
  new Response(
    JSON.stringify({ choices: [{ message: { content: content } }] }),
    { status },
  );

it("requests strict structured output and validates the returned note", async () => {
  const segments = sampleSegments("en-IN");
  let request: {
    temperature?: number;
    response_format?: { json_schema?: { strict?: boolean } };
  } = {};
  let url = "";
  let auth = "";
  const transport: typeof fetch = async (input, init) => {
    url = String(input);
    auth = new Headers(init?.headers).get("authorization") ?? "";
    request = JSON.parse(String(init?.body));
    return reply(JSON.stringify(extractFixture(segments)));
  };
  const result = await extractWithOpenAI(segments, "en-IN", config, transport);
  expect(url).toBe("https://api.openai.com/v1/chat/completions");
  expect(auth).toBe("Bearer test-key");
  expect(request.response_format?.json_schema?.strict).toBe(true);
  expect(request.temperature).toBe(0);
  expect(result.fields.complaint.value).toBe("Headache for three days");
  expect(result.fields.complaint.origin).toBe("ai");
});
it("omits temperature for models that only accept the default", async () => {
  let request: Record<string, unknown> = {};
  const segments = sampleSegments("en-IN");
  await extractWithOpenAI(
    segments,
    "en-IN",
    { ...config, model: "gpt-6-luna" },
    async (_input, init) => {
      request = JSON.parse(String(init?.body));
      return reply(JSON.stringify(extractFixture(segments)));
    },
  );
  expect(request).not.toHaveProperty("temperature");
});
it("strips schema keywords strict mode rejects", () => {
  const text = JSON.stringify(openAiSchema());
  expect(text).not.toMatch(/"(\$schema|minLength|maxLength|maxItems)"/);
});
it("explains a rejected key without echoing the upstream body", async () => {
  await expect(
    extractWithOpenAI(sampleSegments("en-IN"), "en-IN", config, async () =>
      reply("secret upstream detail", 401),
    ),
  ).rejects.toThrow("OPENAI_API_KEY");
});
it("rejects malformed output instead of filling the form with guesses", async () => {
  await expect(
    extractWithOpenAI(sampleSegments("en-IN"), "en-IN", config, async () =>
      reply('{"fields":{}}'),
    ),
  ).rejects.toThrow("invalid consultation note");
});
