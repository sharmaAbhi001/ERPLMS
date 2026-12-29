import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import en from "@/locales/en.json";
import hi from "@/locales/hi.json";
import hiWords from "@/locales/hi-words.json";

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: { en: { translation: en }, hi: { translation: hi, words: hiWords } },
    fallbackLng: "en",
    interpolation: { escapeValue: false },
    detection: { order: ["localStorage", "navigator"], caches: ["localStorage"] },
  });

/** Tells the browser and screen readers the language; dates follow it too (see `uiLocale`). */
function setPageLanguage() {
  if (typeof document !== "undefined") document.documentElement.lang = i18n.language?.startsWith("hi") ? "hi" : "en";
}
setPageLanguage();
i18n.on("languageChanged", setPageLanguage);

export default i18n;
