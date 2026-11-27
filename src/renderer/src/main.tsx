import { createRoot } from "react-dom/client";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import "./app.scss";
import de from "./de.json";
import es from "./es.json";
import fr from "./fr.json";
import { App } from "./app";
import { ErrorBoundary } from "./components/error-boundary/error-boundary";

const supported = ["en", "de", "fr", "es"] as const;

void (async () => {
  let handoff = false;
  let prefLanguage: string | undefined;
  let prefLastVersion: string | undefined;
  let prefSound: string | undefined;

  try {
    const reply = await window.hamm.getLaunchContext();
    if (reply.ok) {
      handoff = reply.value.handoff;
      prefLanguage = reply.value.language;
      prefLastVersion = reply.value.lastVersion;
      prefSound = reply.value.sound;
    }
  } catch {
    // Fallback to localStorage defaults when launch context is unavailable.
  }

  if (prefLanguage) localStorage.setItem("hamm.language", prefLanguage);
  if (prefLastVersion && !localStorage.getItem("hamm.lastVersion")) {
    localStorage.setItem("hamm.lastVersion", prefLastVersion);
  }
  if (prefSound) localStorage.setItem("hamm.sound", prefSound);

  const saved = localStorage.getItem("hamm.language");
  const detected = supported.find((code) =>
    navigator.language.toLowerCase().startsWith(code),
  );
  const initialLanguage =
    saved && (supported as readonly string[]).includes(saved)
      ? saved
      : detected ?? "en";

  document.documentElement.lang = initialLanguage;
  i18n.on("languageChanged", (language) => {
    document.documentElement.lang = language;
  });

  await i18n
    .use(initReactI18next)
    .init({
      lng: initialLanguage,
      keySeparator: false,
      nsSeparator: false,
      fallbackLng: "en",
      resources: {
        en: { modal: { close: "Close" } },
        de: { translation: de, modal: { close: "Schließen" } },
        fr: { translation: fr, modal: { close: "Fermer" } },
        es: { translation: es, modal: { close: "Cerrar" } },
      },
      interpolation: { escapeValue: false },
    });

  createRoot(document.getElementById("root")!).render(
    <ErrorBoundary>
      <App handoff={handoff} />
    </ErrorBoundary>,
  );
})();
