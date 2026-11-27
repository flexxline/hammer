export interface ChangelogEntry {
  kind: "+" | "/" | "-";
  textKey: string;
}

export const RELEASE_CHANGELOG: readonly ChangelogEntry[] = [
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
];
