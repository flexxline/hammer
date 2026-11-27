import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { XIcon } from "@primer/octicons-react";

import "./modal.scss";

import { MODAL_CARD_OPTICS } from "../../services/glass-optics";
import { Backdrop } from "../backdrop/backdrop";
import { GlassLayer } from "../liquid-glass/glass-layer";
import { useTranslation } from "react-i18next";
import cn from "classnames";

export interface ModalProps {
  visible: boolean;
  title?: React.ReactNode;
  headerContent?: React.ReactNode;
  description?: React.ReactNode;
  onClose: () => void;
  onCloseStart?: () => void;
  large?: boolean;
  noContentPadding?: boolean;
  children: React.ReactNode;
  clickOutsideToClose?: boolean;
  closeDisabled?: boolean;
  className?: string;
}

export function Modal({
  visible,
  title,
  headerContent,
  description,
  onClose,
  onCloseStart,
  large,
  noContentPadding,
  children,
  clickOutsideToClose = true,
  closeDisabled = false,
  className,
}: ModalProps) {
  const [isClosing, setIsClosing] = useState(false);
  const [portalTarget, setPortalTarget] = useState<Element | null>(null);
  const modalContentRef = useRef<HTMLDivElement | null>(null);
  const descriptionId = useId();
  const titleId = useId();
  const closingRef = useRef(false);
  const closeTimer = useRef<number | undefined>(undefined);

  const { t } = useTranslation("modal");

  const handleCloseClick = useCallback(() => {
    if (closeDisabled || closingRef.current) return;
    closingRef.current = true;
    onCloseStart?.();
    setIsClosing(true);
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = undefined;
      closingRef.current = false;
      setIsClosing(false);
      onClose();
    }, 400);
  }, [closeDisabled, onClose, onCloseStart]);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  const isTopMostModal = () => {
    const openModals = document.querySelectorAll("[role=dialog], dialog[open]");

    return (
      openModals.length &&
      openModals[openModals.length - 1] === modalContentRef.current
    );
  };

  useEffect(() => {
    if (visible) {
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape" && isTopMostModal()) {
          handleCloseClick();
        }
      };

      window.addEventListener("keydown", onKeyDown);

      return () => {
        window.removeEventListener("keydown", onKeyDown);
      };
    }

    return () => {};
  }, [handleCloseClick, visible]);

  useEffect(() => {
    if (clickOutsideToClose) {
      const onPointerDown = (e: PointerEvent) => {
        if (!isTopMostModal()) return;
        const target = e.target as Element | null;

        const hasOpenDropdownMenu =
          document.querySelector(".dropdown-menu__content") !== null;

        if (hasOpenDropdownMenu && !modalContentRef.current?.contains(target)) {
          return;
        }

        if (modalContentRef.current) {
          const clickedWithinModal = modalContentRef.current.contains(
            e.target as Node,
          );

          if (!clickedWithinModal) {
            handleCloseClick();
          }
        }
      };

      window.addEventListener("pointerdown", onPointerDown, true);

      return () => {
        window.removeEventListener("pointerdown", onPointerDown, true);
      };
    }

    return () => {};
  }, [clickOutsideToClose, handleCloseClick]);

  useEffect(() => {
    if (!visible || !portalTarget) return;
    const modal = modalContentRef.current;
    if (!modal) return;
    const previousFocus = document.activeElement;
    modal.focus();

    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !isTopMostModal()) return;
      const controls = modal.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], input:not(:disabled), [tabindex="0"]',
      );
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (!first || !last) {
        event.preventDefault();
      } else if (
        event.shiftKey &&
        (document.activeElement === first || document.activeElement === modal)
      ) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    modal.addEventListener("keydown", trapFocus);
    return () => {
      modal.removeEventListener("keydown", trapFocus);
      if (
        previousFocus instanceof HTMLElement &&
        document.body.contains(previousFocus)
      )
        previousFocus.focus();
    };
  }, [visible, portalTarget]);

  if (visible && portalTarget === null) {
    setPortalTarget(document.fullscreenElement ?? document.body);
  } else if (!visible && portalTarget !== null) {
    setPortalTarget(null);
  }

  if (!visible) return null;

  return createPortal(
    <Backdrop isClosing={isClosing}>
      <div
        data-glass-host=""
        className={cn(
          "modal",
          {
            "modal--closing": isClosing,
            "modal--large": large,
          },
          className,
        )}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title && !headerContent ? titleId : undefined}
        tabIndex={-1}
        aria-describedby={description ? descriptionId : undefined}
        ref={modalContentRef}
        data-hamm-dialog
      >
        <GlassLayer
          material="clear"
          tint={0.72}
          blur={6}
          live
          swell={false}
          pull={false}
          optics={MODAL_CARD_OPTICS}
        />
        <div
          className={cn("modal__header", {
            "modal__header--custom": headerContent,
          })}
        >
          {headerContent ?? (
            <div className="modal__header-title">
              <h3 id={titleId}>{title}</h3>
              {description && <p id={descriptionId}>{description}</p>}
            </div>
          )}

          <button
            type="button"
            onClick={handleCloseClick}
            disabled={closeDisabled}
            className="modal__close-button"
            aria-label={t("close")}
          >
            <XIcon className="modal__close-button-icon" size={24} />
          </button>
        </div>
        <div
          className={cn("modal__content", {
            "modal__content--no-padding": noContentPadding,
          })}
        >
          {children}
        </div>
      </div>
    </Backdrop>,
    portalTarget ?? document.body,
  );
}
