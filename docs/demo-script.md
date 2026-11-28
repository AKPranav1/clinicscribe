# ClinicScribe demonstration

1. Start `npm run dev` and open http://127.0.0.1:3000.
2. Enter the fictional-data workspace and open Meera Krishnan.
3. Select **New consultation**, choose a sample language, and check the consent box.
4. Start the sample. Explain that it is a prepared transcript, not live recognition.
5. Select **Prepare consultation form**. Show the complaint, symptom history, historical medication, unknown dose, and follow-up.
6. Open a **Source** link to show the exact original-language passage behind an entry.
7. Edit the follow-up and select **Save draft**. The server resets review of changed content.
8. Confirm each field, including unknown information. Check the medication context and missing dose before confirming it.
9. Acknowledge unknowns and the final review. **Approve and submit** becomes available.
10. Submit, refresh, and show the approved visit in patient history. Earlier visits remain unchanged.

## Voice and AI extraction (requires `EXTRACTION_PROVIDER=openai`)

1. Open **Service status** and show "OpenAI configured" for AI form extraction.
2. Start a new consultation for a fictional patient and choose **Paste a transcript**.
3. Click into the transcript box and dictate a fictional consultation with Wispr Flow (or paste one).
4. Select **Prepare consultation form**. It takes about 7–10 seconds.
5. Open **Source** links to show each value quoting the dictated text. Point out fields left empty because they were not discussed.
6. Show that the medication is marked "unclear" with "Verify doctor attribution": dictated text has no speaker labels, so the doctor confirms who prescribed it.
7. Review, confirm and approve as in the sample flow.

Additional demonstrations: create another fictional patient; save a draft and return to it; use the correction dialog to preview a replacement; demonstrate the unsaved-edits warning; open Service status to distinguish sample support from configured live services.

Live Sarvam speech and Gemini/Ollama demonstrations require their corresponding setup. Never describe the prepared sample output as an AI accuracy benchmark or evidence of time savings.
