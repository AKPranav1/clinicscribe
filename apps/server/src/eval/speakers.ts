/**
 * Measures speaker suggestions on the synthetic cases. Each case's labelled
 * conversation is stripped of speakers and fed in as dictation would arrive:
 *
 *   blob  – the whole conversation as one insertion (worst case)
 *   turns – one insertion per original turn (Wispr Flow pausing between speakers)
 *
 *   npm run eval:speakers [-- --cases dir --out dir]
 *
 * Needs OPENAI_API_KEY (OPENAI_MODEL optional). Synthetic cases only.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { TranscriptSegment } from "@clinicscribe/contracts";
import { sampleSegments } from "../../../../packages/contracts/src/fixtures";
import { suggestSpeakers, type Chunk, type Role } from "../providers/speakers";
import { toSegments, type EvalCase } from "./score";

export type SpeakerScore = {
  sentences: number;
  correct: number;
  unknown: number;
  /** Sentences that ran two speakers together and cannot be split. */
  merged: number;
  doctorPredicted: number;
  doctorCorrect: number;
  doctorActual: number;
};

/** Truth for each sentence of the joined text: the role of the turn it starts in. */
export function scoreSpeakers(
  segments: Pick<TranscriptSegment, "text" | "speakerRole">[],
  predicted: { text: string; speakerRole: Role }[],
): SpeakerScore {
  const ranges: { start: number; end: number; role: Role }[] = [];
  let offset = 0;
  for (const s of segments) {
    ranges.push({
      start: offset,
      end: offset + s.text.length,
      role: s.speakerRole,
    });
    offset += s.text.length + 1;
  }
  const joined = segments.map((s) => s.text).join(" ");
  const score: SpeakerScore = {
    sentences: 0,
    correct: 0,
    unknown: 0,
    merged: 0,
    doctorPredicted: 0,
    doctorCorrect: 0,
    doctorActual: 0,
  };
  let cursor = 0;
  for (const p of predicted) {
    const at = joined.indexOf(p.text, cursor);
    const start = at < 0 ? cursor : at;
    cursor = start + p.text.length;
    const first = ranges.find((r) => start >= r.start && start <= r.end);
    const last = ranges.find((r) => cursor > r.start && cursor <= r.end + 1);
    const truth = first?.role ?? "unknown";
    score.sentences++;
    if (first && last && first !== last && first.role !== last.role)
      score.merged++;
    if (p.speakerRole === "unknown") score.unknown++;
    if (p.speakerRole === truth) score.correct++;
    if (truth === "doctor") score.doctorActual++;
    if (p.speakerRole === "doctor") {
      score.doctorPredicted++;
      if (truth === "doctor") score.doctorCorrect++;
    }
  }
  return score;
}

const add = (a: SpeakerScore, b: SpeakerScore): SpeakerScore =>
  Object.fromEntries(
    Object.keys(a).map((k) => [
      k,
      a[k as keyof SpeakerScore] + b[k as keyof SpeakerScore],
    ]),
  ) as SpeakerScore;

async function main() {
  const { values } = parseArgs({
    options: {
      cases: { type: "string", default: "eval/cases" },
      out: { type: "string", default: "eval/results" },
    },
  });
  if (!process.env.OPENAI_API_KEY)
    throw new Error("Set OPENAI_API_KEY to evaluate speaker suggestions");
  const config = {
    key: process.env.OPENAI_API_KEY,
    model: process.env.OPENAI_MODEL ?? "gpt-6-luna",
  };
  const empty: SpeakerScore = {
    sentences: 0,
    correct: 0,
    unknown: 0,
    merged: 0,
    doctorPredicted: 0,
    doctorCorrect: 0,
    doctorActual: 0,
  };
  const totals = { blob: { ...empty }, turns: { ...empty } };
  const rows: string[] = [];
  const files = (await readdir(values.cases!))
    .filter((f) => f.endsWith(".json"))
    .sort();
  for (const file of files) {
    const c = JSON.parse(
      await readFile(join(values.cases!, file), "utf8"),
    ) as EvalCase;
    const segments = c.fixture ? sampleSegments(c.fixture) : toSegments(c);
    const runs: Record<"blob" | "turns", Chunk[]> = {
      blob: [{ text: segments.map((s) => s.text).join(" "), atMs: 0 }],
      turns: segments.map((s, i) => ({ text: s.text, atMs: i * 4000 })),
    };
    const cells: string[] = [];
    for (const mode of ["blob", "turns"] as const) {
      try {
        const turns = await suggestSpeakers(runs[mode], config);
        const s = scoreSpeakers(segments, turns);
        totals[mode] = add(totals[mode], s);
        cells.push(
          `${s.correct}/${s.sentences}${s.merged ? ` (${s.merged} merged)` : ""}`,
        );
      } catch (error) {
        cells.push(`failed: ${error instanceof Error ? error.message : error}`);
      }
    }
    rows.push(`| ${c.id} | ${cells.join(" | ")} |`);
    process.stdout.write(`✓ ${c.id}\n`);
  }
  const pct = (n: number, d: number) =>
    d ? `${Math.round((n / d) * 100)}%` : "n/a";
  const line = (label: string, f: (s: SpeakerScore) => string) =>
    `| ${label} | ${f(totals.blob)} | ${f(totals.turns)} |`;
  const report = [
    `# Speaker suggestion evaluation`,
    ``,
    `Model: \`${config.model}\` · ${new Date().toISOString()}`,
    ``,
    `Synthetic cases with their speaker labels removed. "One block" sends the whole conversation as one insertion; "per turn" sends one insertion per original turn.`,
    ``,
    `| Metric | One block | Per turn |`,
    `| --- | --- | --- |`,
    line(
      "Sentences labelled correctly",
      (s) => `${pct(s.correct, s.sentences)} (${s.correct}/${s.sentences})`,
    ),
    line("Labelled doctor and really the doctor (precision)", (s) =>
      pct(s.doctorCorrect, s.doctorPredicted),
    ),
    line("Doctor sentences found (recall)", (s) =>
      pct(s.doctorCorrect, s.doctorActual),
    ),
    line("Left unknown", (s) => String(s.unknown)),
    line("Sentences mixing two speakers", (s) => String(s.merged)),
    ``,
    `| Case | One block | Per turn |`,
    `| --- | --- | --- |`,
    ...rows,
    ``,
  ].join("\n");
  await mkdir(values.out!, { recursive: true });
  const path = join(
    values.out!,
    `speakers-${new Date().toISOString().replace(/[:.]/g, "-")}.md`,
  );
  await writeFile(path, report);
  process.stdout.write(`\n${report}\nWrote ${path}\n`);
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("eval/speakers.ts"))
  await main();
