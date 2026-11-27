type FeedbackEvent = "ready" | "draft" | "saved";
const messages: Record<string, Record<FeedbackEvent, string>> = {
  "en-IN": {
    ready:
      "Ready when you are. Start your consultation, and I will prepare the notes.",
    draft: "Your draft is ready. Please review the highlighted details.",
    saved: "Consultation submitted successfully.",
  },
  "hi-IN": {
    ready: "मैं तैयार हूँ। आप बातचीत शुरू कर सकते हैं।",
    draft: "आपका ड्राफ्ट तैयार है। कृपया विवरण जाँच लें।",
    saved: "परामर्श का रिकॉर्ड सेव हो गया है।",
  },
  "ta-IN": {
    ready: "தயார். உங்கள் ஆலோசனையைத் தொடங்கலாம்.",
    draft: "உங்கள் குறிப்புகள் தயார். விவரங்களைச் சரிபார்க்கவும்.",
    saved: "ஆலோசனைப் பதிவு சேமிக்கப்பட்டது.",
  },
  "kn-IN": {
    ready: "ಸಿದ್ಧವಾಗಿದೆ. ನಿಮ್ಮ ಸಮಾಲೋಚನೆಯನ್ನು ಪ್ರಾರಂಭಿಸಿ.",
    draft: "ನಿಮ್ಮ ಕರಡು ಸಿದ್ಧವಾಗಿದೆ. ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.",
    saved: "ಸಮಾಲೋಚನೆಯ ದಾಖಲೆ ಉಳಿಸಲಾಗಿದೆ.",
  },
};
export function feedbackText(
  event: FeedbackEvent,
  language: string,
): string | null {
  return messages[language]?.[event] ?? null;
}
export function speakFeedback(event: FeedbackEvent, language: string): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window))
    return false;
  const text = feedbackText(event, language),
    voice = window.speechSynthesis
      .getVoices()
      .find((v) =>
        v.lang.toLowerCase().startsWith(language.split("-")[0].toLowerCase()),
      );
  if (!text || !voice) return false;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
  return true;
}
