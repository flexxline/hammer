import react from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";

export default defineConfig(({ mode }) => {
  const build = {
    minify: mode === "production",
    sourcemap: mode !== "production",
  };
  return {
    main: { build },
    preload: { build },
    renderer: {
      build,
      plugins: [
        react(),
        {
          name: "hamm-content-security-policy",
          transformIndexHtml(html) {
            const devScripts = mode === "development" ? " 'unsafe-inline'" : "";
            const connect = mode === "development" ? " 'self' ws:" : " 'none'";
            const policy = [
              "default-src 'none'",
              "script-src 'self'" + devScripts,
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data:",
              "media-src 'self'",
              "font-src 'self'",
              "connect-src" + connect,
              "base-uri 'none'",
              "form-action 'none'",
            ].join("; ");
            return html.replace(
              "<!-- Content Security Policy -->",
              `<meta http-equiv="Content-Security-Policy" content="${policy}">`,
            );
          },
        },
      ],
    },
  };
});
