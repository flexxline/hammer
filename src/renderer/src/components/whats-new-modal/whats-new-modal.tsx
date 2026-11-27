import { useEffect } from "react";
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

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visible, onClose]);

  if (!visible) return null;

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
          <img className="hydra-gift-modal__logo-img" src={logo} alt="" />
          <span className="hydra-gift-modal__logo-shine" />
        </div>

        <section data-glass-host="" className="hydra-gift-modal__panel">
          <GlassLayer
            material="clear"
            tint={0.7}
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

            <ul className="hydra-gift-modal__list">
              {RELEASE_NOTES.flatMap((release) => [
                <li key={`ver-${release.version}`} className="hydra-gift-modal__group">
                  <span>Ver. {release.version}</span>
                </li>,
                ...release.entries.map((entry) => (
                  <li
                    key={`${release.version}-${entry.textKey}`}
                    className="hydra-gift-modal__item"
                  >
                    <span
                      className={`hydra-gift-modal__badge hydra-gift-modal__badge--${
                        entry.kind === "+" ? "add" : entry.kind === "/" ? "fix" : "del"
                      }`}
                    >
                      [{entry.kind}]
                    </span>
                    <span>{t(entry.textKey)}</span>
                  </li>
                )),
              ])}
            </ul>
          </div>

          <Button theme="primary" onClick={onClose}>
            {t("Continue")}
          </Button>
        </section>
      </div>
    </div>,
    document.body,
  );
}
