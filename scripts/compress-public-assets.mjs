import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const pubDir = path.resolve("frontend/public");
const logoSrc = path.join(pubDir, "logos", "gencar.png");
const iconDir = path.join(pubDir, "icons");

fs.mkdirSync(iconDir, { recursive: true });
await sharp(logoSrc)
  .resize(192, 192, { fit: "contain", background: { r: 27, g: 15, b: 10, alpha: 1 } })
  .png({ compressionLevel: 9 })
  .toFile(path.join(iconDir, "icon-192.png"));

await sharp(logoSrc)
  .resize(512, 512, { fit: "contain", background: { r: 27, g: 15, b: 10, alpha: 1 } })
  .png({ compressionLevel: 9 })
  .toFile(path.join(iconDir, "icon-512.png"));

console.log("PWA icons ready: icons/icon-192.png, icons/icon-512.png");

let beforeBytes = 0;
let afterBytes = 0;
let compressedCount = 0;

for (const sub of ["avatars", "achievements"]) {
  const dir = path.join(pubDir, sub);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir)) {
    const ext = path.extname(f).toLowerCase();
    if (ext !== ".webp" && ext !== ".png") continue;
    const fp = path.join(dir, f);
    const stat = fs.statSync(fp);
    beforeBytes += stat.size;
    if (stat.size < 35000) {
      afterBytes += stat.size;
      continue;
    }
    const buf = fs.readFileSync(fp);
    const out =
      ext === ".webp"
        ? await sharp(buf).resize(512, 512, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80, effort: 5 }).toBuffer()
        : await sharp(buf).resize(512, 512, { fit: "inside", withoutEnlargement: true }).png({ compressionLevel: 9, palette: true, quality: 80 }).toBuffer();

    if (out.length < stat.size) {
      fs.writeFileSync(fp, out);
      afterBytes += out.length;
      compressedCount++;
    } else {
      afterBytes += stat.size;
    }
  }
}

console.log(
  `Compressed ${compressedCount} assets: ${(beforeBytes / 1048576).toFixed(2)} MB -> ${(afterBytes / 1048576).toFixed(2)} MB (saved ${((beforeBytes - afterBytes) / 1048576).toFixed(2)} MB)`
);
