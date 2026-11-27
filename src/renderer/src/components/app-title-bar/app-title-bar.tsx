import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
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
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number>();
  const current = languages.find(({ code }) => code === i18n.language) ?? languages[0];

  const clearTimer = () => {
    if (closeTimer.current !== undefined) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = undefined;
    }
  };

  useEffect(() => () => clearTimer(), []);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) {
        clearTimer();
        setPinned(false);
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  function selectLanguage(code: string) {
    clearTimer();
    localStorage.setItem("hamm.language", code);
    void i18n.changeLanguage(code);
    trigger.current?.focus();
    setPinned(false);
    setOpen(false);
  }

  return (
    <header className={`hydra-topbar${visible ? " hydra-topbar--visible" : ""}`}>
      <div
        ref={wrapper}
        className="hydra-lang"
        onMouseEnter={() => {
          clearTimer();
          setOpen(true);
        }}
        onMouseLeave={() => {
          if (pinned) return;
          clearTimer();
          closeTimer.current = window.setTimeout(() => {
            setOpen(false);
          }, 220);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            clearTimer();
            setPinned(false);
            setOpen(false);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) {
            event.stopPropagation();
            clearTimer();
            trigger.current?.focus();
            setPinned(false);
            setOpen(false);
          }
        }}
      >
        <button
          ref={trigger}
          type="button"
          className="hydra-lang__trigger"
          aria-label={t("Language") + " · " + current.label}
          aria-expanded={open}
          aria-controls="hamm-language-options"
          onClick={() => {
            clearTimer();
            if (!open) {
              setOpen(true);
              setPinned(true);
            } else if (!pinned) {
              setPinned(true);
            } else {
              setPinned(false);
              setOpen(false);
            }
          }}
        >
          <svg
            className="hydra-lang__globe"
            width="16"
            height="16"
            viewBox="0 0 18 18"
            aria-hidden="true"
          >
            <circle cx="9" cy="9" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.3" />
            <ellipse cx="9" cy="9" rx="3" ry="6.6" fill="none" stroke="currentColor" strokeWidth="1" />
            <line x1="2.5" y1="9" x2="15.5" y2="9" stroke="currentColor" strokeWidth="1" />
          </svg>
          <span>{current.label}</span>
          <svg
            className={`hydra-lang__chevron${open ? " hydra-lang__chevron--open" : ""}`}
            width="12"
            height="12"
            viewBox="0 0 12 12"
            aria-hidden="true"
          >
            <path
              d="M2 4 L6 8 L10 4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        {open && (
          <div id="hamm-language-options" className="hydra-lang__menu" role="group" aria-label={t("Language")}>
            {languages.map(({ code, label }) => (
              <button
                type="button"
                key={code}
                lang={code}
                aria-pressed={current.code === code}
                onClick={() => selectLanguage(code)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="hydra-wincontrols">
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
