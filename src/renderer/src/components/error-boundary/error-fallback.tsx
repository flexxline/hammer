import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AppTitleBar } from "../app-title-bar/app-title-bar";
import { Button } from "../button/button";
import { CloudsBackground } from "../clouds-background/clouds-background";
import "./error-fallback.scss";

export interface ErrorFallbackProps {
  error: unknown;
  componentStack?: string;
}

export function ErrorFallback({
  error,
  componentStack,
}: Readonly<ErrorFallbackProps>) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const message =
    error instanceof Error ? error.message : String(error ?? "Unknown error");
  const stack = error instanceof Error ? error.stack ?? "" : "";

  const handleRestart = () => {
    globalThis.location.reload();
  };

  const handleCopy = () => {
    const payload = [
      message,
      stack,
      componentStack ? `Component trace:\n${componentStack.trim()}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    navigator.clipboard
      .writeText(payload)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => undefined);
  };

  return (
    <div className="hydra-root">
      <CloudsBackground />
      <AppTitleBar busy={false} visible />
      <main className="error-fallback" role="alert">
        <div className="error-fallback__wrap">
          <div className="hydra-error-panel">
            <svg className="hydra-error-panel__icon" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <path
                d="M10 3 L17.5 16 L2.5 16 Z"
                fill="none"
                stroke="#ff6b6b"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <line x1="10" y1="8" x2="10" y2="12" stroke="#ff6b6b" strokeWidth="1.6" strokeLinecap="round" />
              <circle cx="10" cy="14" r="0.8" fill="#ff6b6b" />
            </svg>
            <div className="hydra-error-panel__copy">
              <div className="hydra-error-panel__title">{t("Something went wrong")}</div>
              <div className="hydra-error-panel__body">
                {t("Hamm encountered an unexpected interface error. You can reload the window or copy the details below.")}
              </div>
              <div className="hydra-error-panel__raw">{message}</div>
            </div>
          </div>

          {(stack || componentStack) && (
            <details className="error-fallback__trace">
              <summary>{t("Technical details")}</summary>
              <pre className="error-fallback__stack">
                <code>{[stack, componentStack?.trim()].filter(Boolean).join("\n\n")}</code>
              </pre>
            </details>
          )}

          <div className="error-fallback__actions">
            <Button theme="primary" onClick={handleRestart}>
              {t("Try again")}
            </Button>
            <Button theme="outline" onClick={handleCopy}>
              {copied ? t("Copied") : t("Copy details")}
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
