export interface ChangelogEntry {
  kind: "+" | "/" | "-";
  textKey: string;
}

export interface ChangelogRelease {
  version: string;
  entries: readonly ChangelogEntry[];
}

export const RELEASE_NOTES: readonly ChangelogRelease[] = [
  {
    version: "1.5.8",
    entries: [
      {
        kind: "+",
        textKey: "Added cursor-reactive crimson aurora and drifting particles synced to progress",
      },
      {
        kind: "+",
        textKey: "Added triple-click Overdrive visual pulse on the Hamm logo",
      },
    ],
  },
  {
    version: "1.5.7",
    entries: [
      {
        kind: "+",
        textKey: "Added animated elastic Liquid Glass dropdown for language selection",
      },
      {
        kind: "/",
        textKey: "Made Clock Sync and Windows Update checks instant in System Tools",
      },
      {
        kind: "/",
        textKey: "Redesigned What's New modal with version tabs and sleek dark scrollbars",
      },
      {
        kind: "-",
        textKey: "Removed UI hover and click sounds per user request",
      },
    ],
  },
  {
    version: "1.5.6",
    entries: [
      {
        kind: "/",
        textKey: "Updated modals with frosted Liquid Glass borders while keeping classic Hydra buttons",
      },
    ],
  },
  {
    version: "1.5.5",
    entries: [
      {
        kind: "+",
        textKey: "Added seamless animated cross-fade update transition with in-place replacement",
      },
      {
        kind: "/",
        textKey: "Preserved original portable executable path and settings during instant self-updates",
      },
    ],
  },
  {
    version: "1.5.4",
    entries: [
      {
        kind: "+",
        textKey: "Added animated Liquid Glass language selector with WebGL2 stretch physics",
      },
      {
        kind: "/",
        textKey: "Auto-dismiss transient close-lock warnings and ensure clean quit behavior",
      },
    ],
  },
  {
    version: "1.5.3",
    entries: [
      {
        kind: "/",
        textKey: "Fixed portable auto-updater deadlock at 100% so Hamm closes and restarts automatically",
      },
      {
        kind: "+",
        textKey: "Added file-lock retry loop on portable binary replacement and throttled download updates",
      },
      {
        kind: "/",
        textKey: "Added runtime installer timeout guard and cleared transient close-lock warnings",
      },
    ],
  },
  {
    version: "1.5.2",
    entries: [
      {
        kind: "+",
        textKey: "Added automatic Visual C++ (2010-2022) & DirectX (D3DCompiler_43) setup check on startup",
      },
      {
        kind: "+",
        textKey: "Added Windows Update, FiveM cache cleaner and Clock/Timezone sync in System Tools",
      },
      {
        kind: "+",
        textKey: "Added automatic portable self-updater and Hydra-style What's New popup",
      },
      {
        kind: "+",
        textKey: "Added German & French languages and Administrator launch manifest",
      },
      {
        kind: "/",
        textKey: "Fixed language selector menu and Windows 11 KB removal via DISM",
      },
    ],
  },
];
