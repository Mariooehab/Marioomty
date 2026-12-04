import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const webDir = path.join(root, "www");
const excluded = new Set([".git", ".github", "node_modules", "android", "www", "scripts"]);
const excludedFiles = new Set(["package.json", "package-lock.json", "capacitor.config.json"]);

fs.rmSync(webDir, { recursive: true, force: true });
fs.mkdirSync(webDir, { recursive: true });

function copyWebFiles(source, destination, relative = "") {
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (!relative && (excluded.has(entry.name) || excludedFiles.has(entry.name))) continue;
    const src = path.join(source, entry.name);
    const dest = path.join(destination, entry.name);
    if (entry.isDirectory()) {
      fs.mkdirSync(dest, { recursive: true });
      copyWebFiles(src, dest, entry.name);
    } else if (entry.isFile()) {
      fs.copyFileSync(src, dest);
    }
  }
}

copyWebFiles(root, webDir);

const iconSource = path.join(root, "images", "eyes.png");
if (!fs.existsSync(iconSource)) throw new Error("Missing images/eyes.png");

// Optimize copied web images without changing their filenames or breaking HTML/CSS references.
async function optimizeImages(folder) {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      await optimizeImages(file);
      continue;
    }
    if (!entry.isFile() || fs.statSync(file).size < 80 * 1024) continue;

    const ext = path.extname(file).toLowerCase();
    const temp = file + ".optimized";
    try {
      const image = sharp(file, { animated: false }).rotate().resize({ width: 1440, height: 1440, fit: "inside", withoutEnlargement: true });
      if ([".jpg", ".jpeg"].includes(ext)) {
        await image.jpeg({ quality: 72, mozjpeg: true, progressive: true, chromaSubsampling: "4:2:0" }).toFile(temp);
      } else if (ext === ".png") {
        await image.png({ compressionLevel: 9, adaptiveFiltering: true, palette: true }).toFile(temp);
      } else if (ext === ".webp") {
        await image.webp({ quality: 72, effort: 4 }).toFile(temp);
      } else {
        continue;
      }

      const before = fs.statSync(file).size;
      const after = fs.statSync(temp).size;
      if (after < before) fs.renameSync(temp, file);
      else fs.rmSync(temp, { force: true });
    } catch (error) {
      fs.rmSync(temp, { force: true });
      console.warn("Skipping image optimization:", file, error.message);
    }
  }
}
await optimizeImages(webDir);

const androidDir = path.join(root, "android");
if (!fs.existsSync(androidDir)) {
  console.log("Web assets copied and optimized. Android project will be created by Capacitor.");
  process.exit(0);
}

const res = path.join(androidDir, "app", "src", "main", "res");
const sizes = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };

for (const [density, size] of Object.entries(sizes)) {
  const folder = path.join(res, `mipmap-${density}`);
  fs.mkdirSync(folder, { recursive: true });

  const baseIcon = sharp(iconSource).rotate().resize(size, size, {
    fit: "contain",
    background: { r: 255, g: 255, b: 255, alpha: 1 }
  });
  await baseIcon.clone().png().toFile(path.join(folder, "ic_launcher.png"));
  await baseIcon.clone().png().toFile(path.join(folder, "ic_launcher_round.png"));
}

const drawable = path.join(res, "drawable");
const adaptive = path.join(res, "mipmap-anydpi-v26");
const values = path.join(res, "values");
fs.mkdirSync(drawable, { recursive: true });
fs.mkdirSync(adaptive, { recursive: true });
fs.mkdirSync(values, { recursive: true });

// Android adaptive icons use a 108dp canvas; keep artwork inside the central safe area.
await sharp(iconSource).rotate().resize(288, 288, {
  fit: "contain",
  background: { r: 255, g: 255, b: 255, alpha: 0 }
}).extend({
  top: 72, bottom: 72, left: 72, right: 72,
  background: { r: 255, g: 255, b: 255, alpha: 0 }
}).png().toFile(path.join(drawable, "ic_launcher_foreground.png"));

// Capacitor already generates ic_launcher_background.xml; reuse it to avoid duplicate resources.
const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`;
fs.writeFileSync(path.join(adaptive, "ic_launcher.xml"), adaptiveXml);
fs.writeFileSync(path.join(adaptive, "ic_launcher_round.xml"), adaptiveXml);

const stringsFile = path.join(values, "strings.xml");
let strings = fs.existsSync(stringsFile)
  ? fs.readFileSync(stringsFile, "utf8")
  : `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n</resources>\n`;
const appNameStart = strings.indexOf('<string name="app_name">');
if (appNameStart >= 0) {
  const appNameEnd = strings.indexOf("</string>", appNameStart) + "</string>".length;
  strings = strings.slice(0, appNameStart) + '<string name="app_name">Mariomty</string>' + strings.slice(appNameEnd);
} else {
  strings = strings.replace("</resources>", '    <string name="app_name">Mariomty</string>\n</resources>');
}
fs.writeFileSync(stringsFile, strings);

const manifest = path.join(androidDir, "app", "src", "main", "AndroidManifest.xml");
let xml = fs.readFileSync(manifest, "utf8");
xml = xml.replace(/android:icon="[^"]*"/, 'android:icon="@mipmap/ic_launcher"');
if (/android:roundIcon="[^"]*"/.test(xml)) {
  xml = xml.replace(/android:roundIcon="[^"]*"/, 'android:roundIcon="@mipmap/ic_launcher_round"');
} else {
  xml = xml.replace("<application", '<application android:roundIcon="@mipmap/ic_launcher_round"');
}
if (!xml.includes('android:icon="@mipmap/ic_launcher"')) {
  throw new Error("Failed to set Android launcher icon in AndroidManifest.xml");
}
if (!xml.includes('android:roundIcon="@mipmap/ic_launcher_round"')) {
  throw new Error("Failed to set Android round icon in AndroidManifest.xml");
}
fs.writeFileSync(manifest, xml);

console.log("Mariomty: app name and launcher icons are configured from images/eyes.png.");
