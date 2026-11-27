import { useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { version } from "../../../../../package.json";
import logo from "../../assets/ham.png";
import { MODAL_CARD_OPTICS } from "../../services/glass-optics";
import { Button } from "../button/button";
import { GlassLayer } from "../liquid-glass/glass-layer";
import { RELEASE_NOTES } from "./changelog";
import "./whats-new-modal.scss";

export interface WhatsNewModalProps {
  visible: boolean;
  onClose: () => void;
}

export function WhatsNewModal({ visible, onClose }: Readonly<WhatsNewModalProps>) {
  const { t } = useTranslation();
  const [selectedVer, setSelectedVer] = useState<string>("all");

  useEffect(() => {
    if (!visible) return;
    setSelectedVer("all");
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visible, onClose]);

  if (!visible) return null;

  const visibleReleases =
    selectedVer === "all"
      ? RELEASE_NOTES
      : RELEASE_NOTES.filter((release) => release.version === selectedVer);

  let rowIndex = 0;

  return createPortal(
    <div
      className="hydra-gift-modal__overlay"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="hydra-gift-modal__stage"
        role="dialog"
        aria-modal="true"
        aria-labelledby="whats-new-title"
      >
        <div className="hydra-gift-modal__logo" aria-hidden="true">
          <span className="hydra-gift-modal__aura" />
          <div className="hydra-gift-modal__orb">
            <img className="hydra-gift-modal__logo-img" src={logo} alt="" />
            <span className="hydra-gift-modal__logo-shine" />
          </div>
        </div>

        <section data-glass-host="" className="hydra-gift-modal__panel">
          <GlassLayer
            material="clear"
            tint={0.72}
            blur={6}
            live
            swell={false}
            pull={false}
            optics={MODAL_CARD_OPTICS}
          />
          <div className="hydra-gift-modal__body">
            <span className="hydra-gift-modal__eyebrow">Ver. {version}</span>
            <h2 id="whats-new-title" className="hydra-gift-modal__title">
              {t("What's new in Hamm")}
            </h2>

            <div className="hydra-gift-modal__tabs" role="tablist" aria-label={t("Versions")}>
              <button
                type="button"
                role="tab"
                aria-selected={selectedVer === "all"}
                className={`hydra-gift-modal__tab${selectedVer === "all" ? " hydra-gift-modal__tab--active" : ""}`}
                onClick={() => setSelectedVer("all")}
              >
                {t("All")}
              </button>
              {RELEASE_NOTES.map((release) => (
                <button
                  key={release.version}
                  type="button"
                  role="tab"
                  aria-selected={selectedVer === release.version}
                  className={`hydra-gift-modal__tab${selectedVer === release.version ? " hydra-gift-modal__tab--active" : ""}`}
                  onClick={() => setSelectedVer(release.version)}
                >
                  {release.version}
                </button>
              ))}
            </div>

            <ul className="hydra-gift-modal__list" key={selectedVer}>
              {visibleReleases.flatMap((release) => [
                <li key={`ver-${release.version}`} className="hydra-gift-modal__group">
                  <span className="hydra-gift-modal__group-pill">v{release.version}</span>
                </li>,
                ...release.entries.map((entry) => {
                  const idx = rowIndex++;
                  const variant = entry.kind === "+" ? "add" : entry.kind === "/" ? "fix" : "del";
                  return (
                    <li
                      key={`${release.version}-${entry.textKey}`}
                      style={{ "--item-i": idx } as CSSProperties}
                      className={`hydra-gift-modal__item hydra-gift-modal__item--${variant}`}
                    >
                      <span className={`hydra-gift-modal__badge hydra-gift-modal__badge--${variant}`}>
                        [{entry.kind}]
                      </span>
                      <span className="hydra-gift-modal__item-text">{t(entry.textKey)}</span>
                    </li>
                  );
                }),
              ])}
            </ul>
          </div>

          <Button theme="primary" className="hydra-gift-modal__cta" onClick={onClose}>
            {t("Continue")}
          </Button>
        </section>
      </div>
    </div>,
    document.body,
  );
}
