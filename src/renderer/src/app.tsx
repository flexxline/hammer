import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { version } from "../../../package.json";
import type {
  CheckResult,
  HardwareProfile,
  Kb,
  Removal,
  Reply,
  RuntimeProgress,
  RuntimesReport,
  SelfUpdateProgress,
} from "../../shared/hamm";
import { AppTitleBar } from "./components/app-title-bar/app-title-bar";
import { Button } from "./components/button/button";
import { CloudsBackground } from "./components/clouds-background/clouds-background";
import { ConfirmationModal } from "./components/confirmation-modal/confirmation-modal";
import { InstallProgressBar } from "./components/setup-modal/install-progress-bar";
import { ToolsModal } from "./components/tools-modal/tools-modal";
import { WhatsNewModal } from "./components/whats-new-modal/whats-new-modal";
import logo from "./assets/ham.png";
import "./hamm.scss";

type BusyState = "updating" | "fusing" | "runtimes" | "scan" | "remove" | "restart";
type ConfirmAction = "remove" | "restart";

interface PanelError {
  title: string;
  body: string;
  raw: string;
}

async function unwrap<T>(promise: Promise<Reply<T>>): Promise<T> {
  const response = await promise;
  if (!response.ok) throw new Error(response.error);
  return response.value;
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

function formatMegabytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "...";
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

function computeAdaptiveScanMs(profile: HardwareProfile): number {
  const cpuPenalty = Math.max(0, 12 - profile.cpuThreads) * 140;
  const ramPenalty = Math.max(0, 24 - profile.memoryGb) * 65;
  const packagePenalty = Math.min(1200, Math.max(0, profile.packageCount - 80) * 3);
  const jitter = Math.random() * 900;
  const raw = 3200 + cpuPenalty + ramPenalty + packagePenalty + jitter;
  return Math.round(Math.min(6800, Math.max(3000, raw)));
}

function createRandomPauses() {
  const pick = (min: number, max: number) =>
    Math.floor(min + Math.random() * (max - min));
  return [
    { at: pick(18, 34), ms: pick(180, 380) },
    { at: pick(58, 78), ms: pick(220, 440) },
  ];
}

export function App({ handoff = false }: { handoff?: boolean }) {
  const { t } = useTranslation();
  const [logoShown, setLogoShown] = useState(handoff);
  const [logoTop, setLogoTop] = useState(handoff);
  const [uiVisible, setUiVisible] = useState(handoff);

  const [busy, setBusy] = useState<BusyState | null>(null);
  const [percent, setPercent] = useState(0);
  const [updateVersion, setUpdateVersion] = useState<string | null>(null);
  const [updateProgress, setUpdateProgress] = useState<SelfUpdateProgress>({
    percent: 0,
    downloadedBytes: 0,
    totalBytes: 0,
  });
  const [runtimeProgress, setRuntimeProgress] = useState<RuntimeProgress | null>(null);
  const [runtimes, setRuntimes] = useState<RuntimesReport | null>(null);
  const [showTools, setShowTools] = useState(false);
  const [showWhatsNew, setShowWhatsNew] = useState(false);
  const [profile, setProfile] = useState<HardwareProfile | null>(null);
  const [checkResult, setCheckResult] = useState<CheckResult | null>(null);
  const [removals, setRemovals] = useState<Removal[] | null>(null);
  const [restartRequired, setRestartRequired] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmAction | null>(null);
  const [panelError, setPanelError] = useState<PanelError | null>(null);
  const [overdrive, setOverdrive] = useState(false);
  const logoTap = useRef<{ count: number; lastAt: number }>({ count: 0, lastAt: 0 });
  const overdriveTimer = useRef<number | undefined>(undefined);
  const working = useRef(false);
  const mounted = useRef(true);

  const handleLogoTap = useCallback(() => {
    if (!logoTop || !uiVisible) return;
    const now = performance.now();
    const withinWindow = now - logoTap.current.lastAt < 650;
    const nextCount = withinWindow ? logoTap.current.count + 1 : 1;
    logoTap.current = { count: nextCount, lastAt: now };
    if (nextCount >= 3) {
      logoTap.current.count = 0;
      setOverdrive(true);
      if (overdriveTimer.current !== undefined) {
        window.clearTimeout(overdriveTimer.current);
      }
      overdriveTimer.current = window.setTimeout(() => {
        overdriveTimer.current = undefined;
        if (mounted.current) setOverdrive(false);
      }, 4200);
    }
  }, [logoTop, uiVisible]);

  useEffect(() => () => window.clearTimeout(overdriveTimer.current), []);

  const refreshRuntimes = useCallback(async () => {
    try {
      const report = await unwrap(window.hamm.scanRuntimes());
      if (mounted.current) setRuntimes(report);
    } catch {
      // Ignore transient runtime read errors during modal refresh.
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    const t1 = handoff ? undefined : window.setTimeout(() => setLogoShown(true), 100);
    const t2 = handoff ? undefined : window.setTimeout(() => setLogoTop(true), 1600);
    const t3 = handoff ? undefined : window.setTimeout(() => setUiVisible(true), 2500);
    const raf = handoff
      ? window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            void window.hamm.notifyRendererReady();
          });
        })
      : undefined;
    const unsubUpdate = window.hamm.onSelfUpdateProgress((progress) => {
      if (!mounted.current) return;
      setUpdateProgress(progress);
      setPercent(progress.percent);
    });
    const unsubFusing = window.hamm.onSelfUpdateFusing((nextVersion) => {
      if (!mounted.current) return;
      setUpdateVersion(nextVersion);
      setBusy("fusing");
      setPercent(100);
    });
    const unsubRuntime = window.hamm.onRuntimesProgress((progress) => {
      if (!mounted.current) return;
      setRuntimeProgress(progress);
      setPercent(progress.percent);
    });
    const unsubClose = window.hamm.onCloseBlocked(() => {
      setPanelError({
        title: t("Operation still in progress"),
        body: t("Wait for the current Windows update operation to finish before closing."),
        raw: "servicing lock active",
      });
    });

    const mountedAt = Date.now();
    void (async () => {
      try {
        const info = await unwrap(window.hamm.checkSelfUpdate());
        if (!mounted.current) return;
        if (info.available && !working.current) {
          working.current = true;
          setUpdateVersion(info.version ?? null);
          setBusy("updating");
          setPercent(0);
          setUpdateProgress({ percent: 0, downloadedBytes: 0, totalBytes: 0 });
          await unwrap(window.hamm.installSelfUpdate());
          return;
        }
      } catch (error) {
        if (mounted.current && working.current) {
          const msg = (error as Error).message;
          setPanelError({
            title: t("Update failed"),
            body: t(msg),
            raw: msg,
          });
          setBusy(null);
          working.current = false;
        }
      }

      // Automatically install missing VC++ & DirectX runtimes before doing anything else.
      try {
        const initialRuntimes = await unwrap(window.hamm.scanRuntimes());
        if (!mounted.current) return;
        setRuntimes(initialRuntimes);

        if (initialRuntimes.missingCount > 0 && !working.current) {
          working.current = true;
          setBusy("runtimes");
          setPercent(3);
          setRuntimeProgress({
            label: "Microsoft Visual C++ & DirectX",
            current: 1,
            total: initialRuntimes.missingCount,
            percent: 3,
          });
          const installResult = await unwrap(window.hamm.installMissingRuntimes());
          if (!mounted.current) return;
          setRuntimes(installResult.report);
          if (installResult.restartRequired) {
            setRestartRequired(true);
          }
          setPanelError((prev) => (prev?.raw === "servicing lock active" ? null : prev));
          setBusy(null);
          working.current = false;
        }
      } catch {
        if (mounted.current) {
          setPanelError((prev) => (prev?.raw === "servicing lock active" ? null : prev));
          setBusy(null);
          working.current = false;
        }
      }

      if (mounted.current && localStorage.getItem("hamm.lastVersion") !== version) {
        const waitMs = handoff ? 360 : Math.max(0, 2600 - (Date.now() - mountedAt));
        window.setTimeout(() => {
          if (mounted.current && !working.current) {
            setShowWhatsNew(true);
          }
        }, waitMs);
      }
    })();

    return () => {
      mounted.current = false;
      if (t1 !== undefined) window.clearTimeout(t1);
      if (t2 !== undefined) window.clearTimeout(t2);
      if (t3 !== undefined) window.clearTimeout(t3);
      if (raf !== undefined) window.cancelAnimationFrame(raf);
      unsubUpdate();
      unsubFusing();
      unsubRuntime();
      unsubClose();
    };
  }, [handoff, t]);

  useEffect(() => {
    if (panelError?.raw !== "servicing lock active") return;
    if (!busy) {
      setPanelError(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setPanelError((prev) => (prev?.raw === "servicing lock active" ? null : prev));
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [busy, panelError]);

  const closeWhatsNew = () => {
    localStorage.setItem("hamm.lastVersion", version);
    void window.hamm.savePref("lastVersion", version);
    setShowWhatsNew(false);
  };

  const scan = useCallback(async () => {
    if (working.current) return;
    working.current = true;
    setBusy("scan");
    setPercent(1);
    setPanelError(null);
    setRemovals(null);
    setRestartRequired(false);

    try {
      const hw = await unwrap(window.hamm.profile()).catch(() => ({
        cpuThreads: 8,
        memoryGb: 16,
        packageCount: 160,
      }));
      if (!mounted.current) return;
      setProfile(hw);

      const checkPromise = unwrap(window.hamm.check());
      const targetMs = computeAdaptiveScanMs(hw);
      const pauses = createRandomPauses();
      const totalPauseMs = pauses.reduce((sum, item) => sum + item.ms, 0);
      const activeMs = Math.max(1500, targetMs - totalPauseMs);
      const baseStepMs = activeMs / 99;

      let pauseIndex = 0;
      for (let pct = 1; pct <= 99; pct++) {
        if (!mounted.current) return;
        setPercent(pct);

        if (pauseIndex < pauses.length && pct === pauses[pauseIndex].at) {
          await sleep(pauses[pauseIndex].ms);
          pauseIndex++;
        } else {
          const variance = 0.45 + Math.random() * 1.15;
          await sleep(Math.max(18, Math.round(baseStepMs * variance)));
        }
      }

      const result = await checkPromise;
      if (!mounted.current) return;
      setPercent(100);
      await sleep(220);
      if (!mounted.current) return;

      setCheckResult(result);
      if (!result.system.supported) {
        setPanelError({
          title: t("Unsupported Windows version"),
          body: t("Hamm requires Windows 10 or Windows 11 Client."),
          raw: result.system.name,
        });
      } else if (result.system.restartPending) {
        setPanelError({
          title: t("Restart required"),
          body: t("Windows has a pending restart. Restart before uninstalling updates."),
          raw: "CBS RebootPending / Auto Update RebootRequired",
        });
      }
    } catch (error) {
      if (mounted.current) {
        const msg = (error as Error).message;
        setPanelError({
          title: t("Could not check Windows updates"),
          body: t(msg),
          raw: msg,
        });
      }
    } finally {
      working.current = false;
      if (mounted.current) {
        setBusy((current) => (current === "scan" ? null : current));
      }
    }
  }, [t]);

  async function confirmUninstall() {
    if (working.current || !checkResult?.approval) return;
    working.current = true;
    setConfirm(null);
    setBusy("remove");
    setPercent(1);
    setPanelError(null);

    let done = false;
    const progressDriver = (async () => {
      let current = 1;
      while (!done && mounted.current && current < 94) {
        current += Math.random() < 0.35 ? 2 : 1;
        setPercent(Math.min(94, current));
        await sleep(current > 75 ? 480 + Math.random() * 650 : 220 + Math.random() * 340);
      }
    })();

    try {
      const result = await unwrap(window.hamm.remove(checkResult.approval));
      done = true;
      await progressDriver;
      if (!mounted.current) return;

      setPercent(100);
      await sleep(260);
      if (!mounted.current) return;

      setRemovals(result.updates);
      setRestartRequired(result.restartRequired);
      setCheckResult((current) =>
        current
          ? {
              ...current,
              approval: null,
              updates: current.updates.map((item) => {
                const updated = result.updates.find((entry) => entry.kb === item.kb);
                if (!updated) return item;
                if (updated.state === "removed" || updated.state === "skipped") {
                  return { ...item, state: "absent" };
                }
                return item;
              }),
            }
          : current,
      );

      const failed = result.updates.find(
        (item) => item.state === "failed" || item.state === "unverified",
      );
      if (failed) {
        setPanelError({
          title: t("Some updates could not be uninstalled"),
          body: t(failed.detail),
          raw: `${failed.kb}: ${failed.detail}`,
        });
      }
    } catch (error) {
      done = true;
      await progressDriver;
      if (mounted.current) {
        const msg = (error as Error).message;
        setPanelError({
          title: t("Uninstallation did not complete"),
          body: t(msg),
          raw: msg,
        });
      }
    } finally {
      working.current = false;
      if (mounted.current) {
        setPanelError((prev) => (prev?.raw === "servicing lock active" ? null : prev));
        setBusy(null);
      }
    }
  }

  async function confirmRestart() {
    if (working.current) return;
    working.current = true;
    setConfirm(null);
    setBusy("restart");
    setPanelError(null);

    try {
      await unwrap(window.hamm.restart());
    } catch (error) {
      if (mounted.current) {
        const msg = (error as Error).message;
        setPanelError({
          title: t("Restart could not be started"),
          body: t(msg),
          raw: msg,
        });
      }
      working.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  const installedKbs: Kb[] =
    checkResult?.updates
      .filter((item) => item.state === "installed")
      .map((item) => item.kb) ?? [];

  const hasScanned = checkResult !== null;
  const isWorking = busy !== null;

  const canUninstall =
    !busy &&
    !!checkResult?.approval &&
    installedKbs.length > 0 &&
    checkResult.system.supported &&
    !checkResult.system.restartPending;

  const canRestart =
    !busy &&
    (restartRequired || !!checkResult?.system.restartPending);

  const removedKbs =
    removals
      ?.filter((item) => item.state === "removed" || item.state === "pending-restart")
      .map((item) => item.kb) ?? [];

  const title =
    busy === "fusing"
      ? t("Switching to v{{version}}", { version: updateVersion ?? version })
      : busy === "updating"
        ? t("Updating Hamm")
        : busy === "runtimes"
          ? t("Preparing Components")
          : busy === "scan"
            ? t("Scanning PC")
            : busy === "remove"
              ? t("Uninstalling Updates")
              : busy === "restart"
                ? t("Restarting Windows")
                : canRestart
                  ? t("Restart Required")
                  : canUninstall
                    ? t("Updates Detected")
                    : removals
                      ? t("Process Complete")
                      : hasScanned
                        ? t("System Ready")
                        : t("Hamm");

  const displayVersion =
    (busy === "updating" || busy === "fusing") && updateVersion ? updateVersion : version;

  const scanStageText =
    percent < 24
      ? t("Hardware · {{threads}} threads", { threads: profile?.cpuThreads ?? 8 })
      : percent < 58
        ? t("Servicing · {{count}} packages", { count: profile?.packageCount ?? 120 })
        : percent < 86
          ? t("Checking KB5132061, KB5070311, KB5127648")
          : t("Verifying system state…");

  const description =
    busy === "fusing"
      ? t("Fusing cleanly into the updated version…")
      : busy === "updating"
        ? t("Downloading the latest version from GitHub. Hamm will restart automatically.")
        : busy === "runtimes"
          ? t("Installing missing Visual C++ and DirectX components automatically before continuing.")
          : busy === "scan"
            ? t("Inspecting your system hardware and Windows hotfixes before taking any action.")
            : busy === "remove"
              ? t("Removing detected updates cleanly in the background without automatic restart.")
              : busy === "restart"
                ? t("Windows is preparing to restart your computer.")
                : canUninstall
                  ? t("Found {{kbs}} installed on this PC. Do you want to uninstall them now?", {
                      kbs: installedKbs.join(", "),
                    })
                  : removals
                    ? removedKbs.length > 0
                      ? t("Uninstalled {{kbs}} cleanly. Everything is ready.", {
                          kbs: removedKbs.join(", "),
                        })
                      : t("No installed target updates needed removal.")
                    : hasScanned
                      ? t("None of the target updates (KB5132061, KB5070311, KB5127648) are installed.")
                      : t("We will check if any conflicting Windows updates are installed before making changes.");

  const progress =
    busy === "updating" ||
    busy === "fusing" ||
    busy === "runtimes" ||
    busy === "scan" ||
    busy === "remove"
      ? { phase: busy, loaded: percent, total: 100 }
      : undefined;

  return (
    <div
      className={`hydra-root${handoff ? " hydra-root--handoff" : ""}${
        busy === "fusing" ? " hydra-root--fusing-out" : ""
      }`}
    >
      <CloudsBackground active={isWorking} overdrive={overdrive} />

      <AppTitleBar
        busy={
          busy === "updating" ||
          busy === "fusing" ||
          busy === "runtimes" ||
          busy === "remove" ||
          busy === "restart"
        }
        visible={uiVisible}
        onOpenChangelog={() => setShowWhatsNew(true)}
      />

      <img
        className={`hydra-splash-logo${logoShown ? " hydra-splash-logo--shown" : ""}${
          logoTop ? " hydra-splash-logo--top" : ""
        }${overdrive ? " hydra-splash-logo--overdrive" : ""}`}
        src={logo}
        alt=""
        aria-hidden="true"
        onClick={handleLogoTap}
      />

      <main
        className={`hydra-main${uiVisible ? " hydra-main--visible" : ""}`}
        aria-labelledby="hamm-title"
        ref={(element) => {
          if (element) element.inert = !!confirm || showTools || showWhatsNew;
        }}
      >
        <div className="hydra-content">
          <div className="hydra-phase" data-working={isWorking} aria-hidden="true">
            <i />
            <i />
          </div>

          <h1 id="hamm-title">{title}</h1>
          <p className="hydra-version">Ver. {displayVersion}</p>

          {panelError ? (
            <div className="hydra-error-panel" role="alert">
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
                <div className="hydra-error-panel__title">{panelError.title}</div>
                <div className="hydra-error-panel__body">{panelError.body}</div>
                <div className="hydra-error-panel__raw">{panelError.raw}</div>
              </div>
            </div>
          ) : (
            <p className="hydra-desc">{description}</p>
          )}

          {progress ? (
            <div className="hydra-progress-wrap" aria-live="polite">
              <InstallProgressBar progress={progress} />
              <div className="hydra-progress-meta">
                <strong>{percent}%</strong>
                <span>
                  {busy === "fusing"
                    ? `Ver. ${updateVersion ?? version}`
                    : busy === "updating"
                    ? `${formatMegabytes(updateProgress.downloadedBytes)} / ${formatMegabytes(updateProgress.totalBytes)}`
                    : busy === "runtimes" && runtimeProgress
                      ? `${runtimeProgress.label} (${runtimeProgress.current}/${runtimeProgress.total})`
                      : busy === "scan"
                        ? scanStageText
                        : `${installedKbs.length} KB · DISM`}
                </span>
              </div>
            </div>
          ) : (
            <div className="hydra-actions">
              {panelError ? (
                <Button theme="primary" onClick={() => void scan()}>
                  {t("Try again")}
                </Button>
              ) : canUninstall ? (
                <Button theme="primary" onClick={() => setConfirm("remove")}>
                  {t("Uninstall updates")}
                </Button>
              ) : canRestart ? (
                <Button theme="danger" onClick={() => setConfirm("restart")}>
                  {t("Restart Windows now")}
                </Button>
              ) : (
                <Button theme="primary" onClick={() => void scan()}>
                  {hasScanned ? t("Scan again") : t("Scan PC")}
                </Button>
              )}

              <div className="hydra-secondary-row">
                {(canUninstall || canRestart) && !panelError && (
                  <button
                    type="button"
                    className="hydra-secondary-link"
                    onClick={() => void scan()}
                  >
                    {t("Scan again")}
                  </button>
                )}
                <button
                  type="button"
                  className="hydra-secondary-link"
                  onClick={() => setShowTools(true)}
                >
                  {t("System Tools")}
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      <ToolsModal
        visible={showTools}
        onClose={() => setShowTools(false)}
        runtimes={runtimes}
        onRefreshRuntimes={refreshRuntimes}
      />

      <WhatsNewModal visible={showWhatsNew} onClose={closeWhatsNew} />

      {confirm === "remove" && (
        <ConfirmationModal
          visible
          title={t("Uninstall detected updates?")}
          descriptionText={t(
            "Do you want Hamm to uninstall {{kbs}} silently in the background? Windows will not restart automatically.",
            { kbs: installedKbs.join(", ") },
          )}
          confirmButtonLabel={t("Yes, uninstall")}
          cancelButtonLabel={t("Cancel")}
          onConfirm={() => void confirmUninstall()}
          onCancel={() => setConfirm(null)}
          onClose={() => setConfirm(null)}
        />
      )}

      {confirm === "restart" && (
        <ConfirmationModal
          visible
          title={t("Restart Windows now?")}
          descriptionText={t(
            "Make sure you have saved any open work before restarting your computer.",
          )}
          confirmButtonLabel={t("Restart now")}
          confirmButtonTheme="danger"
          cancelButtonLabel={t("Later")}
          onConfirm={() => void confirmRestart()}
          onCancel={() => setConfirm(null)}
          onClose={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
