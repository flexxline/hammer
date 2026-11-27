import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectLabel,
  SelectList,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select";
import { useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { isSoundEnabled, setSoundEnabled } from "../../services/ui-sound";
import {
  GlassPopupAnchor,
  GlassPopupSurface,
  useGlassPopup,
} from "../liquid-glass/glass-popup";
import "./app-title-bar.scss";

const languages = [
  { code: "en", label: "English" },
  { code: "de", label: "Deutsch" },
  { code: "fr", label: "Français" },
  { code: "es", label: "Español" },
];

export function AppTitleBar({
  busy,
  visible = true,
  onOpenChangelog,
}: {
  busy: boolean;
  visible?: boolean;
  onOpenChangelog?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const popup = useGlassPopup({ matchWidth: true, opening: "stretch" });
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  const current = languages.find(({ code }) => code === i18n.language) ?? languages[0];

  function toggleSound() {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    void window.hamm.savePref("sound", next ? "1" : "0");
  }

  function selectLanguage(code: string | null) {
    if (!code) return;
    localStorage.setItem("hamm.language", code);
    void window.hamm.savePref("language", code);
    void i18n.changeLanguage(code);
  }

  return (
    <header className={`hydra-topbar${visible ? " hydra-topbar--visible" : ""}`}>
      <div className="hydra-lang">
        <Select
          value={current.code}
          onValueChange={(next) => selectLanguage(typeof next === "string" ? next : null)}
        >
          <SelectLabel className="sr-only">{t("Language")}</SelectLabel>
          <SelectTrigger
            data-glass-host=""
            className="hydra-lang__trigger"
            aria-label={t("Language") + " · " + current.label}
          >
            <GlassPopupAnchor popup={popup} />
            <span className="hydra-lang__trigger-inner">
              <svg
                className="hydra-lang__globe"
                width="15"
                height="15"
                viewBox="0 0 18 18"
                aria-hidden="true"
              >
                <circle cx="9" cy="9" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.35" />
                <ellipse cx="9" cy="9" rx="3" ry="6.6" fill="none" stroke="currentColor" strokeWidth="1.05" />
                <line x1="2.5" y1="9" x2="15.5" y2="9" stroke="currentColor" strokeWidth="1.05" />
              </svg>
              <span className="hydra-lang__value">
                <SelectValue />
              </span>
              <svg
                className="hydra-lang__chevron"
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </span>
          </SelectTrigger>

          <SelectContent
            data-glass-popup=""
            data-glass-skip=""
            side="bottom"
            align="start"
            sideOffset={12}
            alignItemWithTrigger={false}
            className="hydra-lang__content"
          >
            <GlassPopupSurface popup={popup} />
            <SelectList className="hydra-lang__list">
              {languages.map(({ code, label }, index) => (
                <SelectItem
                  key={code}
                  value={code}
                  lang={code}
                  style={{ "--glass-i": index } as CSSProperties}
                  className="hydra-lang__item"
                >
                  <span className="hydra-lang__item-label">{label}</span>
                  <SelectItemIndicator className="hydra-lang__check" aria-hidden="true">
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path data-glass-draw="" d="M5 13l4 4L19 7" />
                    </svg>
                  </SelectItemIndicator>
                </SelectItem>
              ))}
            </SelectList>
          </SelectContent>
        </Select>
      </div>

      <div className="hydra-wincontrols">
        <button
          type="button"
          className="hydra-wincontrols__btn"
          aria-label={t("Ambient sounds")}
          aria-pressed={soundOn}
          title={t("Ambient sounds")}
          onClick={toggleSound}
        >
          {soundOn ? (
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2.5 6.2H5.2L8.6 3.3V12.7L5.2 9.8H2.5Z" />
              <path d="M11 5.4C11.8 6.2 12.2 7.1 12.2 8C12.2 8.9 11.8 9.8 11 10.6" />
              <path d="M13 3.7C14.2 4.9 14.8 6.4 14.8 8C14.8 9.6 14.2 11.1 13 12.3" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2.5 6.2H5.2L8.6 3.3V12.7L5.2 9.8H2.5Z" />
              <line x1="11.2" y1="5.6" x2="14.6" y2="10.4" />
              <line x1="14.6" y1="5.6" x2="11.2" y2="10.4" />
            </svg>
          )}
        </button>
        {onOpenChangelog && (
          <button
            type="button"
            className="hydra-wincontrols__btn"
            aria-label={t("What's new in Hamm")}
            title={t("What's new in Hamm")}
            onClick={onOpenChangelog}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
              <path
                d="M8 1.5 L9.4 6.2 L14.2 7.5 L9.4 8.8 L8 13.5 L6.6 8.8 L1.8 7.5 L6.6 6.2 Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        )}
        <button
          type="button"
          className="hydra-wincontrols__btn"
          aria-label={t("Minimize")}
          onClick={() => void window.hamm.minimize()}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <line x1="1" y1="7" x2="13" y2="7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
        </button>
        <button
          type="button"
          className="hydra-wincontrols__btn"
          disabled={busy}
          aria-label={t("Close Hamm")}
          onClick={() => void window.hamm.close()}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <line x1="3" y1="3" x2="11" y2="11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            <line x1="11" y1="3" x2="3" y2="11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </header>
  );
}
