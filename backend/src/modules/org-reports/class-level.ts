export const CLASS_LEVELS = ["Pre-primary", "Primary (1 to 5)", "Middle (6 to 8)", "Secondary (9 and 10)", "Senior secondary (11 and 12)", "Other classes"] as const;
export type ClassLevel = (typeof CLASS_LEVELS)[number];

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

/** Classes have no level field, so it is read from the name: "Class 7", "VII", "LKG", "XI Science". */
export function classLevel(name: string): ClassLevel {
  const text = name.toUpperCase();
  if (/\b(PRE|NURSERY|NUR|LKG|UKG|KG|KG1|KG2|PLAYGROUP|PLAY|PREP|KINDERGARTEN|MONTESSORI)\b/.test(text)) return "Pre-primary";
  const digits = text.match(/\d+/);
  const roman = text.match(/\b(XII|XI|IX|X|VIII|VII|VI|IV|V|III|II|I)\b/);
  const n = digits ? Number(digits[0]) : roman ? ROMAN.indexOf(roman[1]!) + 1 : 0;
  if (n >= 1 && n <= 5) return "Primary (1 to 5)";
  if (n >= 6 && n <= 8) return "Middle (6 to 8)";
  if (n === 9 || n === 10) return "Secondary (9 and 10)";
  if (n === 11 || n === 12) return "Senior secondary (11 and 12)";
  return "Other classes";
}
