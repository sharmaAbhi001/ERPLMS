/** "Nursery" + "Nursery A" is "Nursery A", "Class 1" + "1A" is "Class 1A", "Class 11 (Arts)" + "11A" is "Class 11A (Arts)". */
export function classAndSection(className: string, sectionName?: string | null): string {
  const cls = className.trim();
  const section = sectionName?.trim() ?? "";
  if (!section) return cls;
  if (section.toLowerCase().startsWith(cls.toLowerCase())) return section;
  const number = cls.match(/^(\D*)(\d+)(.*)$/);
  if (number && section.startsWith(number[2]!) && !/^\d/.test(section.slice(number[2]!.length))) return `${number[1]}${section}${number[3]}`;
  return `${cls} ${section}`;
}
