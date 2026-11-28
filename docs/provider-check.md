# Provider capability checkpoint

## Default

No live provider is enabled. Sample mode uses a labelled prepared conversation and form. Manual transcript entry is available, including text dictated through Wispr Flow.

## Sarvam adapter

Implemented from the documented Saaras v4 realtime protocol: authenticated server-side WebSocket; 16 kHz mono PCM; partial/final transcript events; code-mixed original-script output; automatic language detection; end/session acknowledgment. It does not assume streaming speaker diarization or manufacture clinical confidence scores.

All 22 scheduled Indian languages plus English are listed. The current real-time endpoint uses `or-IN` for Odia. Supported is not the same as tested. Credentials were deliberately left unconfigured at the user's request; no live accuracy or latency result is claimed.

## Extraction adapters

OpenAI, Gemini and local Ollama share the same clinical-note schema and evidence validation. Provider-generated origin is forced to AI; nulls remain unknown; doctor review is required. Only the explicitly selected provider is used. A local failure does not activate a hosted fallback.

The sample fixture path is separate and cannot process arbitrary transcripts. User-entered values and medication corrections are protected from regeneration.

## Known limits

Overlapping speakers, medicine names, negation, accents, and missing audio may be transcribed incorrectly without a warning. Source links establish provenance only. Real-provider tests and clinician review are required before making accuracy claims.
