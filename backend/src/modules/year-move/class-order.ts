const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const EARLY: Array<[RegExp, number]> = [
  [/\b(PLAY ?GROUP|PLAY|PRE ?NURSERY|MONTESSORI)\b/, -4],
  [/\b(NURSERY|NUR)\b/, -3],
  [/\b(LKG|KG ?1|KG ?I|JR ?KG|JUNIOR KG)\b/, -2],
  [/\b(UKG|KG ?2|KG ?II|SR ?KG|SENIOR KG|PREP|KINDERGARTEN|KG)\b/, -1],
];

/** Where a class stands in the school, read from its name: "LKG" before "Class 1" before "X". */
export function classRank(name: string): number | null {
  const text = name.toUpperCase().replace(/[._-]+/g, " ");
  for (const [re, rank] of EARLY) if (re.test(text)) return rank;
  const digits = text.match(/\d+/);
  if (digits) return Number(digits[0]) >= 1 && Number(digits[0]) <= 12 ? Number(digits[0]) : null;
  const roman = text.match(/\b(XII|XI|IX|X|VIII|VII|VI|IV|V|III|II|I)\b/);
  return roman ? ROMAN.indexOf(roman[1]!) + 1 : null;
}

/** The part after the number, such as SCIENCE in "Class 11 (Science)". */
const stream = (name: string) =>
  name.toUpperCase().replace(/CLASS|GRADE|STD|STANDARD/g, "").replace(/\d+(ST|ND|RD|TH)?|\b(XII|XI|IX|X|VIII|VII|VI|IV|V|III|II|I)\b/g, "").replace(/[^A-Z]/g, "");

type Cls = { id: number; className: string };

/** "leaves" for the last class, a class id when it is clear, or null when a person has to choose. */
export function nextClass(from: Cls, all: Cls[]): number | "leaves" | null {
  const rank = classRank(from.className);
  if (rank === null) return null;
  const above = all.map((c) => ({ c, r: classRank(c.className) })).filter((x): x is { c: Cls; r: number } => x.r !== null && x.r > rank);
  if (!above.length) return all.some((c) => classRank(c.className) === null) ? null : "leaves";
  const r = Math.min(...above.map((x) => x.r));
  if (r > rank + 1 && rank > 0) return null;
  const options = above.filter((x) => x.r === r).map((x) => x.c);
  if (options.length === 1) return options[0]!.id;
  const same = options.filter((c) => stream(c.className) === stream(from.className));
  return same.length === 1 ? same[0]!.id : null;
}

/** "10A", "Nursery A" and "A" are all section A. */
export const sectionKey = (name: string) => (name.trim().match(/[A-Za-z]+$/)?.[0] ?? name.trim()).toUpperCase();

export function nextSection(from: string, options: Array<{ id: number; sectionName: string }>): number | null {
  const same = options.filter((s) => sectionKey(s.sectionName) === sectionKey(from));
  if (same.length === 1) return same[0]!.id;
  return options.length === 1 ? options[0]!.id : null;
}

/** "2026-27" becomes "2027-28". */
export const nextYearName = (name: string) =>
  name.replace(/\d{4}|(?<=\d{4}\s*[-/]\s*)\d{2}(?!\d)/g, (d) => (d.length === 4 ? String(Number(d) + 1) : String((Number(d) + 1) % 100).padStart(2, "0")));
