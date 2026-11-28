/**
 * Runs the synthetic evaluation cases through one extraction provider and
 * writes a JSON and Markdown report.
 *
 *   npm run eval -- --provider fixture|gemini|ollama|openai [--strict] [--cases dir] [--out dir]
 *
 * Gemini needs GEMINI_API_KEY (and optional GEMINI_MODEL); OpenAI needs
 * OPENAI_API_KEY (and optional OPENAI_MODEL); Ollama uses
 * OLLAMA_BASE_URL / OLLAMA_MODEL. Only synthetic, fictional cases belong in
 * the cases directory: transcripts are sent to the chosen provider.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { Note, TranscriptSegment } from "@clinicscribe/contracts";
import { sampleSegments } from "../../../../packages/contracts/src/fixtures";
import { extractFixture, extractWithGemini } from "../providers/extraction";
import { extractWithOllama } from "../providers/ollama";
import { extractWithOpenAI } from "../providers/openai";
import {
  scoreCase,
  summarise,
  toSegments,
  type CaseScore,
  type EvalCase,
} from "./score";

const { values } = parseArgs({
  options: {
    provider: { type: "string", default: "fixture" },
    // Exit non-zero on safety failures: invented values, values without
    // valid evidence, or cases that produced no note.
    strict: { type: "boolean", default: false },
    cases: { type: "string", default: "eval/cases" },
    out: { type: "string", default: "eval/results" },
  },
});
const provider = values.provider!;
if (!["fixture", "gemini", "ollama", "openai"].includes(provider))
  throw new Error("--provider must be fixture, gemini, ollama, or openai");
if (provider === "openai" && !process.env.OPENAI_API_KEY)
  throw new Error("Set OPENAI_API_KEY to evaluate OpenAI");
if (provider === "gemini" && !process.env.GEMINI_API_KEY)
  throw new Error("Set GEMINI_API_KEY to evaluate Gemini");

const model =
  provider === "gemini"
    ? (process.env.GEMINI_MODEL ?? "gemini-2.5-flash")
    : provider === "openai"
      ? (process.env.OPENAI_MODEL ?? "gpt-6-luna")
      : provider === "ollama"
        ? (process.env.OLLAMA_MODEL ?? "qwen3:8b")
        : "sample-fixture-v1";

async function extract(
  segments: TranscriptSegment[],
  noteLanguage: string,
): Promise<Note> {
  if (provider === "fixture") return extractFixture(segments);
  if (provider === "ollama")
    return extractWithOllama(segments, noteLanguage, {
      baseUrl: process.env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434",
      model,
    });
  if (provider === "openai")
    return extractWithOpenAI(segments, noteLanguage, {
      key: process.env.OPENAI_API_KEY!,
      model,
    });
  return extractWithGemini(
    segments,
    noteLanguage,
    process.env.GEMINI_API_KEY!,
    model,
  );
}

const files = (await readdir(values.cases!))
  .filter((f) => f.endsWith(".json"))
  .sort();
const scores: (CaseScore & { ms: number })[] = [];
const failures: { id: string; error: string }[] = [];
const skipped: { id: string; reason: string }[] = [];
for (const file of files) {
  const c = JSON.parse(
    await readFile(join(values.cases!, file), "utf8"),
  ) as EvalCase;
  const segments = c.fixture ? sampleSegments(c.fixture) : toSegments(c);
  if (provider === "fixture" && !c.fixture) {
    skipped.push({
      id: c.id,
      reason: "The fixture provider only handles prepared samples",
    });
    continue;
  }
  const started = performance.now();
  try {
    const note = await extract(segments, c.noteLanguage);
    scores.push({
      ...scoreCase(c, note, segments),
      ms: Math.round(performance.now() - started),
    });
    process.stdout.write(`✓ ${c.id}\n`);
  } catch (error) {
    failures.push({
      id: c.id,
      error: error instanceof Error ? error.message : String(error),
    });
    process.stdout.write(`✗ ${c.id}\n`);
  }
}

const summary = summarise(scores, failures.length);
const pct = (n: number | null) =>
  n === null ? "n/a" : `${Math.round(n * 100)}%`;
const count = (n: number) => (scores.length ? String(n) : "n/a");
const report = [
  `# ClinicScribe extraction evaluation`,
  ``,
  `Provider: **${provider}** · model: \`${model}\` · ${new Date().toISOString()}`,
  ``,
  ...(scores.length
    ? []
    : [`**No case produced a note, so nothing was scored.**`, ``]),
  `Synthetic cases only. Scores measure agreement with the expected facts`,
  `of each case. They do not establish clinical accuracy.`,
  ``,
  `| Metric | Result |`,
  `| --- | --- |`,
  `| Cases run / failed / skipped | ${scores.length} / ${failures.length} / ${skipped.length} |`,
  `| Field accuracy | ${pct(summary.fieldAccuracy)} |`,
  `| Invented values (should be 0) | ${count(summary.inventedValues)} |`,
  `| Medication recall | ${pct(summary.medicationRecall)} |`,
  `| Medication context (historical vs prescribed) | ${pct(summary.medicationCategoryAccuracy)} |`,
  `| Medication dose accuracy | ${pct(summary.medicationDoseAccuracy)} |`,
  `| Unexpected medications | ${count(summary.extraMedications)} |`,
  `| Values without valid evidence (should be 0) | ${count(summary.unsupportedValues)} |`,
  ``,
  `## Cases`,
  ``,
  `| Case | Fields | Invented | Missed | Medications | Flags | Time |`,
  `| --- | --- | --- | --- | --- | --- | --- |`,
  ...scores.map(
    (s) =>
      `| ${s.id} | ${s.fieldsCorrect}/${s.fieldsChecked} | ${s.invented.join(", ") || "—"} | ${s.missed.join(", ") || "—"} | ${s.medicationsFound}/${s.medicationsExpected}${s.extraMedications.length ? ` (+${s.extraMedications.join(", ")})` : ""} | ${s.flags} | ${s.ms} ms |`,
  ),
  ...failures.map((f) => `| ${f.id} | failed: ${f.error} | | | | | |`),
  ...skipped.map((s) => `| ${s.id} | skipped: ${s.reason} | | | | | |`),
  ``,
].join("\n");

await mkdir(values.out!, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const base = join(values.out!, `${provider}-${stamp}`);
await writeFile(
  `${base}.json`,
  JSON.stringify(
    { provider, model, summary, scores, failures, skipped },
    null,
    2,
  ),
);
await writeFile(`${base}.md`, report);
process.stdout.write(`\n${report}\nWrote ${base}.md and ${base}.json\n`);
if (
  values.strict &&
  (failures.length > 0 ||
    summary.inventedValues > 0 ||
    summary.unsupportedValues > 0)
) {
  process.stderr.write(
    "Strict check failed: invented values, unsupported values or failed cases.\n",
  );
  process.exitCode = 1;
}
