# Evaluation record

Verified locally on 27 November 2026: 37 unit/API tests and six Chromium browser tests passed; ESLint, TypeScript (with route generation), and the optimized Next.js production build passed. The final browser suite ran against the production preview. These results cover the fictional-data workflow and adapter boundaries, not live provider accuracy.

The working sample flow is covered by automated API and browser tests. Unit tests cover consent, language validation, transcript merging, source references, medication confirmation, stale revisions, clinic filtering, write serialization, and repeated approval. Browser tests exercise real HTTP requests, editable fields, approval, reload, and unsaved-change protection.

## What is not yet established

No live Sarvam, Gemini, Ollama model, or Supabase account has been configured. Adapter boundary tests do not prove real-provider compatibility, language accuracy, latency, or clinical safety. No Docker runtime was available for executing the image or database migration. These checks remain explicit setup gates, not completed results.

The English, Hindi, Tamil, and Kannada sample transcripts are illustrative authored fixtures, not fluent-speaker validation. No language is labelled clinically validated.

## Proposed pilot measurements

For synthetic consultation scripts, compare typing the record manually against using ClinicScribe. Include all review and correction time. Record language, script duration, transcription errors, missing information, unsupported additions, medication errors, required edits, save success, and final documentation time.

The earlier 30–60 minutes saved per doctor per day remains a hypothesis. Do not publish it as an observed result. A clinically meaningful pilot would require an appropriate operational and privacy review beyond this fictional-data hackathon prototype.

## Automated extraction harness

`npm run eval -- --provider fixture|gemini|ollama` runs the synthetic cases in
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
