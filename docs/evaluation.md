# Evaluation record

Verified locally on 27 November 2026: 37 unit/API tests and six Chromium browser tests passed; ESLint, TypeScript (with route generation), and the optimized Next.js production build passed. The final browser suite ran against the production preview. These results cover the fictional-data workflow and adapter boundaries, not live provider accuracy.

The working sample flow is covered by automated API and browser tests. Unit tests cover consent, language validation, transcript merging, source references, medication confirmation, stale revisions, clinic filtering, write serialization, and repeated approval. Browser tests exercise real HTTP requests, editable fields, approval, reload, and unsaved-change protection.

## What is not yet established

OpenAI extraction has been run live on the synthetic cases (see below). No live Sarvam, Gemini, Ollama model, or Supabase account has been configured. Adapter boundary tests do not prove real-provider compatibility, language accuracy, latency, or clinical safety. No Docker runtime was available for executing the image or database migration. These checks remain explicit setup gates, not completed results.

The English, Hindi, Tamil, and Kannada sample transcripts are illustrative authored fixtures, not fluent-speaker validation. No language is labelled clinically validated.

## Proposed pilot measurements

For synthetic consultation scripts, compare typing the record manually against using ClinicScribe. Include all review and correction time. Record language, script duration, transcription errors, missing information, unsupported additions, medication errors, required edits, save success, and final documentation time.

The earlier 30–60 minutes saved per doctor per day remains a hypothesis. Do not publish it as an observed result. A clinically meaningful pilot would require an appropriate operational and privacy review beyond this fictional-data hackathon prototype.

## Automated extraction harness

`npm run eval -- --provider fixture|openai|gemini|ollama` runs the synthetic cases in
`eval/cases/` through one extraction provider. It writes a Markdown and JSON
report to `eval/results/`, which git ignores. Each case lists the facts a
correct note must contain. A field expected as `null` must stay empty because
nothing was said, and filling it counts as an invented value. Medications are
scored on name, context (historical or prescribed) and dose.

The cases cover an English and a Hindi sample, a Hindi-English allergy with a
prescription, fields that were never discussed, Tamil-English history and tests,
a Kannada-English doctor assessment, a prompt-injection attempt, and a
medication the patient mentioned but the doctor did not prescribe. Add cases as
fictional JSON files. Transcripts are sent to the provider you choose. The
scores measure agreement with these cases only. They do not establish clinical
accuracy.

## OpenAI results (29 Nov 2026)

Live runs with `gpt-6-luna` on the 11 synthetic cases. Agreement with expected facts only; not clinical accuracy.

### Extraction (`npm run eval -- --provider openai`)

Latest runs, 16 cases (adding spoken vitals, Bengali-English, Marathi-English with negated symptoms, Telugu-English, and a dose corrected midway): two consecutive runs both scored 100% field accuracy, 100% medication recall, context and dose, 0 invented values and 0 values without evidence; one of the two listed one unexpected medication. The table below is the earlier 11-case run.

`npm run eval -- --provider openai --strict` exits non-zero on the safety metrics only (invented values, values without valid evidence, failed cases). The CI `eval` job runs it when the repository has an `OPENAI_API_KEY` secret and keeps the reports for 30 days.

| Metric | 11 cases, `gpt-6-luna` | First 8 cases, `gpt-4.1-mini` |
| --- | --- | --- |
| Field accuracy | 100% | 84% |
| Invented values | 0 | 0 |
| Values without valid evidence | 0 | 0 |
| Medication recall / context / dose | 100% / 100% / 100% | 100% / 100% / 100% |
| Unexpected medications | 0 | 1 |

The prompts now say to list only medicines that were taken or prescribed (not ones merely suggested or advised against) and to write quantities with digits. The scorer treats number words and digits as equal ("seven days" matches "7 days"). One run of 11 cases; results vary slightly between runs because `gpt-6-luna` uses its default temperature.

### Speakers (`npm run eval:speakers`)

Each case's labelled conversation is stripped of speakers and fed in as hands-free dictation would arrive: once as a single block, once as one insertion per turn.

| Metric | One block | Per turn |
| --- | --- | --- |
| Sentences labelled correctly | 98% (59/60) | 98% (59/60) |
| Labelled doctor and really the doctor | 97% | 100% |
| Doctor sentences found | 100% | 100% |

Cases 09–11 target hands-free capture: a mother answering for her child, a doctor repeating the patient's words with one-word replies, and Devanagari Hindi with the same speaker talking several times in a row. The cases are punctuated; real dictation without punctuation would score lower, because sentences are the unit of splitting.
