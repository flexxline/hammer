import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const version = String(pkg.version);
const fileName = `Hamm-${version}-x64-portable.exe`;
const exePath = join(root, "dist", fileName);
const outPath = join(root, "dist", "latest-portable.json");

if (!existsSync(exePath)) {
  console.error(`Portable executable not found: ${exePath}`);
  process.exit(1);
}

const sha256 = await new Promise((resolve, reject) => {
  const hash = createHash("sha256");
  const stream = createReadStream(exePath);
  stream.on("data", (chunk) => hash.update(chunk));
  stream.on("error", reject);
  stream.on("end", () => resolve(hash.digest("hex")));
});

const manifest = {
  version,
  url: `https://github.com/flexxline/hammer/releases/download/v${version}/${fileName}`,
  sha256,
};

writeFileSync(outPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log(`Generated ${outPath}:`, manifest);
