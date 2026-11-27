import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type {
  Reply,
  RuntimesReport,
  ToolsStatus,
} from "../../../../shared/hamm";
import { Button } from "../button/button";
import { Modal } from "../modal/modal";
import "./tools-modal.scss";

async function unwrap<T>(promise: Promise<Reply<T>>): Promise<T> {
  const response = await promise;
  if (!response.ok) throw new Error(response.error);
  return response.value;
}

export interface ToolsModalProps {
  visible: boolean;
  onClose: () => void;
  runtimes: RuntimesReport | null;
  onRefreshRuntimes: () => Promise<void>;
}

export function ToolsModal({
  visible,
  onClose,
  runtimes,
  onRefreshRuntimes,
}: Readonly<ToolsModalProps>) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<ToolsStatus | null>(null);
  const [busyTask, setBusyTask] = useState<string | null>(null);
  const [emptyBin, setEmptyBin] = useState(true);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      setStatus(await unwrap(window.hamm.getToolsStatus()));
    } catch (error) {
      setFeedback({ kind: "err", text: t((error as Error).message) });
    }
  }, [t]);

  useEffect(() => {
    if (!visible) return;
    setFeedback(null);
    void loadStatus();
    void onRefreshRuntimes();
  }, [visible, loadStatus, onRefreshRuntimes]);

  async function handleInstallRuntimes() {
    if (busyTask) return;
    setBusyTask("runtimes");
    setFeedback(null);
    try {
      const res = await unwrap(window.hamm.installMissingRuntimes());
      await onRefreshRuntimes();
      setFeedback({
        kind: res.failedCount > 0 ? "err" : "ok",
        text:
          res.restartRequired
            ? t("Components installed. Restart Windows to complete setup.")
            : res.failedCount > 0
              ? t("Some components could not be installed.")
              : res.installedCount > 0
                ? t("All missing VC++ & DirectX components are now installed.")
                : t("All Visual C++ and DirectX runtimes are already installed."),
      });
    } catch (error) {
      setFeedback({ kind: "err", text: t((error as Error).message) });
    } finally {
      setBusyTask(null);
    }
  }

  async function handleWindowsUpdates() {
    if (busyTask) return;
    setBusyTask("updates");
    setFeedback(null);
    try {
      const res = await unwrap(window.hamm.installWindowsUpdates());
      await loadStatus();
      if (res.needsSettingsFallback) {
        await unwrap(window.hamm.openExternal("updates"));
      }
      setFeedback({
        kind: "ok",
        text:
          res.installedCount > 0
            ? res.restartRequired
              ? t("Installed {{count}} Windows update(s). Restart required.", {
                  count: res.installedCount,
                })
              : t("Installed {{count}} Windows update(s).", {
                  count: res.installedCount,
                })
            : res.needsSettingsFallback
              ? t("Opened Windows Update to complete updates requiring interaction.")
              : t("Windows is up to date."),
      });
    } catch (error) {
      setFeedback({ kind: "err", text: t((error as Error).message) });
    } finally {
      setBusyTask(null);
    }
  }

  async function handleFiveMCache() {
    if (busyTask) return;
    setBusyTask("fivem");
    setFeedback(null);
    try {
      const res = await unwrap(window.hamm.cleanFiveMCache(emptyBin));
      await loadStatus();
      setFeedback({
        kind: res.remainingCount > 0 ? "err" : "ok",
        text:
          res.cleanedCount > 0
            ? t("Cleared {{count}} FiveM cache folder(s) ({{mb}} MB).", {
                count: res.cleanedCount,
                mb: res.freedMb,
              })
            : t("No FiveM cache folders found."),
      });
    } catch (error) {
      setFeedback({ kind: "err", text: t((error as Error).message) });
    } finally {
      setBusyTask(null);
    }
  }

  async function handleClockSync() {
    if (busyTask) return;
    setBusyTask("clock");
    setFeedback(null);
    try {
      const res = await unwrap(window.hamm.syncClock());
      setStatus((prev) => (prev ? { ...prev, zone: res.zone } : prev));
      setFeedback({
        kind: "ok",
        text: t("Clock synchronized ({{time}} · {{zone}}).", {
          time: res.localTime,
          zone: res.zone,
        }),
      });
    } catch (error) {
      setFeedback({ kind: "err", text: t((error as Error).message) });
    } finally {
      setBusyTask(null);
    }
  }

  const cppReady = runtimes ? runtimes.cpp.filter((c) => c.installed).length : 0;
  const cppTotal = runtimes ? runtimes.cpp.length : 8;
  const dxReady = runtimes ? runtimes.directx.length : 0;
  const missingRuntimes = runtimes?.missingCount ?? 0;

  return (
    <Modal
      visible={visible}
      title={t("System Tools")}
      description={t("Runtimes, Windows Update, FiveM cache & clock sync")}
      closeDisabled={!!busyTask}
      onClose={onClose}
    >
      <div className="tools-modal">
        {feedback && (
          <div className={`tools-modal__banner tools-modal__banner--${feedback.kind}`}>
            {feedback.text}
          </div>
        )}

        <div className="tools-modal__row">
          <div className="tools-modal__info">
            <strong>{t("Visual C++ & DirectX")}</strong>
            <span>
              VC++ {cppReady}/{cppTotal} · DirectX {dxReady}/2
            </span>
          </div>
          <Button
            theme="primary"
            size="small"
            disabled={!!busyTask || missingRuntimes === 0}
            onClick={() => void handleInstallRuntimes()}
          >
            {busyTask === "runtimes"
              ? t("Installing…")
              : missingRuntimes === 0
                ? t("Ready")
                : t("Install ({{count}})", { count: missingRuntimes })}
          </Button>
        </div>

        <div className="tools-modal__row">
          <div className="tools-modal__info">
            <strong>{t("Windows Update")}</strong>
            <span>
              {status
                ? status.softwareUpdates === null
                  ? t("Check Windows Update in Settings")
                  : t("Pending: {{soft}} updates · {{drv}} drivers", {
                      soft: status.softwareUpdates,
                      drv: status.driverUpdates ?? 0,
                    })
                : t("Checking…")}
            </span>
          </div>
          <div className="tools-modal__btns">
            <Button
              theme="primary"
              size="small"
              disabled={!!busyTask}
              onClick={() => void handleWindowsUpdates()}
            >
              {busyTask === "updates" ? t("Updating…") : t("Update")}
            </Button>
            <Button
              theme="outline"
              size="small"
              disabled={!!busyTask}
              onClick={() => void window.hamm.openExternal("drivers")}
            >
              {t("Drivers")}
            </Button>
          </div>
        </div>

        <div className="tools-modal__row tools-modal__row--stack">
          <div className="tools-modal__top">
            <div className="tools-modal__info">
              <strong>{t("FiveM Cache")}</strong>
              <span>
                {status
                  ? status.fiveMRunning
                    ? t("FiveM is currently running")
                    : status.fiveMCacheCount > 0
                      ? t("{{count}} folder(s) · {{mb}} MB", {
                          count: status.fiveMCacheCount,
                          mb: status.fiveMCacheMb,
                        })
                      : t("No cache folders found")
                  : t("Checking…")}
              </span>
            </div>
            <Button
              theme="primary"
              size="small"
              disabled={!!busyTask || !status || status.fiveMCacheCount === 0}
              onClick={() => void handleFiveMCache()}
            >
              {busyTask === "fivem" ? t("Cleaning…") : t("Clear cache")}
            </Button>
          </div>
          <label className="tools-modal__check">
            <input
              type="checkbox"
              checked={emptyBin}
              onChange={(event) => setEmptyBin(event.target.checked)}
            />
            <span>{t("Empty Recycle Bin after clearing FiveM cache")}</span>
          </label>
        </div>

        <div className="tools-modal__row">
          <div className="tools-modal__info">
            <strong>{t("Clock & Timezone")}</strong>
            <span>{status ? status.zone : t("Checking…")}</span>
          </div>
          <div className="tools-modal__btns">
            <Button
              theme="primary"
              size="small"
              disabled={!!busyTask}
              onClick={() => void handleClockSync()}
            >
              {busyTask === "clock" ? t("Syncing…") : t("Sync")}
            </Button>
            <Button
              theme="outline"
              size="small"
              disabled={!!busyTask}
              onClick={() => void window.hamm.openExternal("clock")}
            >
              {t("Timezone")}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
