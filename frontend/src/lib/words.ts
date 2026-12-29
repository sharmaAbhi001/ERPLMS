import { useTranslation } from "react-i18next";
import i18n from "@/i18n";

/**
 * Says an English sentence in the reader's language. The sentence itself is the key, so a page
 * stays readable; its Hindi goes in `locales/hi-words.json`. Without one, English is shown.
 */
export function say(english: string, values?: Record<string, string | number | null | undefined>): string {
  return String(i18n.t(english, { ns: "words", nsSeparator: false, keySeparator: false, defaultValue: english, ...values }));
}

/** `say` for components: the page is drawn again when the language changes. */
export function useSay() {
  useTranslation();
  return say;
}
