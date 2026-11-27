# Hamm

Hamm is a bilingual maintenance dashboard for Windows 10 and 11. The compact home screen runs local diagnostics automatically and checks for available software updates through Windows Update Agent. It stays open after the check, with maintenance tools under View details. It reads the installed Visual C++ x86 and x64 runtimes and checks for the legacy DirectX compiler DLL. Missing runtime packages can be downloaded from Microsoft and opened from Hamm after their Authenticode signature is checked. Existing packages are skipped and the runtime inventory is refreshed after installation. Microsoft installers can show their own license, installation and restart prompts. Windows Settings handles updates, optional drivers, clock synchronization, time zone selection and recovery.

The FiveM cache action moves the standard `cache` and `data/cache` folders to the Recycle Bin after confirmation. It checks that FiveM is closed first. Windows repair uses the built-in DISM and SFC tools with Windows administrator approval. DISM restores the component store when it reports corruption that can be repaired. SFC checks system files afterward.

English is the default. Use the language menu to switch to Spanish. Hamm remembers the choice.

## Local development

Use Node.js 22.18 or later on Windows.

```powershell
npm ci
npm run dev
npm test
npm run build
npm start
```

Run `npm run build:win -- --x64` to generate the portable executable and NSIS installer in `dist/`. A signing certificate is required for Authenticode signatures.

See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt) for bundled components and fonts.

The clock action requests standard Windows administrator approval and calls the configured Windows Time source. Time zone selection stays in Windows Settings.
