/**
 * Plausibility checks for dictated vitals ("BP 130/80, pulse 88, temp
 * 99.1 F, SpO2 98%, weight 62 kg"). A value outside the range a living
 * patient could have usually means a misheard number. Warnings only.
 */
type Range = { label: string; min: number; max: number; unit: string };

const checks: {
  pattern: RegExp;
  ranges: (m: RegExpMatchArray) => [number, Range][];
}[] = [
  {
    pattern: /\b(?:bp|blood pressure)\D{0,12}(\d{2,4})\s*\/\s*(\d{2,4})/i,
    ranges: (m) => [
      [Number(m[1]), { label: "Systolic BP", min: 60, max: 260, unit: "mmHg" }],
      [
        Number(m[2]),
        { label: "Diastolic BP", min: 30, max: 160, unit: "mmHg" },
      ],
    ],
  },
  {
    pattern: /\b(?:pulse|heart rate|hr|pr)\D{0,12}(\d{1,3})/i,
    ranges: (m) => [
      [Number(m[1]), { label: "Pulse", min: 30, max: 220, unit: "/min" }],
    ],
  },
  {
    pattern: /\b(?:temp|temperature)\D{0,12}(\d{2,3}(?:\.\d)?)\s*°?\s*([cf])?/i,
    ranges: (m) => {
      const v = Number(m[1]);
      const celsius = m[2] ? m[2].toLowerCase() === "c" : v < 50;
      return [
        [
          v,
          celsius
            ? { label: "Temperature", min: 34, max: 42, unit: "°C" }
            : { label: "Temperature", min: 93, max: 108, unit: "°F" },
        ],
      ];
    },
  },
  {
    pattern: /\b(?:spo2|sp02|saturation|oxygen)\D{0,12}(\d{1,3})/i,
    ranges: (m) => [
      [Number(m[1]), { label: "SpO2", min: 50, max: 100, unit: "%" }],
    ],
  },
  {
    pattern: /\b(?:rr|resp(?:iratory)? rate|respiration)\D{0,12}(\d{1,2})/i,
    ranges: (m) => [
      [
        Number(m[1]),
        { label: "Respiratory rate", min: 6, max: 60, unit: "/min" },
      ],
    ],
  },
  {
    pattern: /\b(?:weight|wt)\D{0,12}(\d{1,3}(?:\.\d)?)\s*(kg)?/i,
    ranges: (m) => [
      [Number(m[1]), { label: "Weight", min: 1, max: 300, unit: "kg" }],
    ],
  },
];

export function vitalsWarnings(text: string | null): string[] {
  if (!text?.trim()) return [];
  const out: string[] = [];
  for (const c of checks) {
    const m = text.match(c.pattern);
    if (!m) continue;
    for (const [value, r] of c.ranges(m))
      if (value < r.min || value > r.max)
        out.push(
          `${r.label} ${value} ${r.unit} is outside ${r.min}–${r.max}. Check it was heard correctly.`,
        );
  }
  return out;
}
