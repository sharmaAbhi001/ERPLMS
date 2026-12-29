import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";

/**
 * Tells everyone which page they are on: names the browser tab after the page heading, and
 * after a move inside the app says it to screen readers and puts the keyboard at the page.
 */
export function RouteAnnouncer() {
  const { pathname } = useLocation();
  const [spoken, setSpoken] = useState("");
  const first = useRef(true);

  useEffect(() => {
    const moved = !first.current;
    first.current = false;
    let told = false;
    const read = () => {
      const heading = document.querySelector("main h1, h1")?.textContent?.trim();
      document.title = heading ? `${heading} | ERPLMS` : "ERPLMS";
      if (!heading || told) return;
      told = true;
      if (!moved) return;
      setSpoken(heading);
      const main = document.getElementById("page");
      // Not when the page already put the cursor in a field.
      if (main && !main.contains(document.activeElement)) main.focus({ preventScroll: true });
    };
    // The heading arrives after the page has loaded, and can change with the child or school chosen.
    const timer = setInterval(read, 400);
    read();
    return () => clearInterval(timer);
  }, [pathname]);

  return <p aria-live="polite" className="sr-only">{spoken}</p>;
}

/** First thing the Tab key reaches: jumps over the menu. */
export function SkipLink() {
  const { t } = useTranslation();
  return (
    <a
      href="#page"
      onClick={(e) => {
        e.preventDefault();
        document.getElementById("page")?.focus();
      }}
      className="sr-only z-50 rounded-[8px] bg-background px-4 py-3 text-sm font-medium text-foreground focus:not-sr-only focus:fixed focus:px-4 focus:py-3 focus:top-2 focus:left-2 focus:outline-2 focus:outline-ring"
    >
      {t("app.skip")}
    </a>
  );
}
