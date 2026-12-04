import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const source = path.join(root, "images", "eyes.png");
const res = path.join(root, "android", "app", "src", "main", "res");

if (!fs.existsSync(source)) {
  throw new Error("App icon source not found: images/eyes.png");
}

const sizes = {
  mdpi: 48,
  hdpi: 72,
  xhdpi: 96,
  xxhdpi: 144,
  xxxhdpi: 192
};

for (const [density, size] of Object.entries(sizes)) {
  const folder = path.join(res, `mipmap-${density}`);
  fs.mkdirSync(folder, { recursive: true });
  await sharp(source)
    .rotate()
    .resize(size, size, {
      fit: "contain",
      background: { r: 255, g: 255, b: 255, alpha: 1 }
    })
    .png()
    .toFile(path.join(folder, "ic_launcher.png"));
}

const drawable = path.join(res, "drawable");
const adaptive = path.join(res, "mipmap-anydpi-v26");
fs.mkdirSync(drawable, { recursive: true });
fs.mkdirSync(adaptive, { recursive: true });

await sharp(source)
  .rotate()
  .resize(288, 288, {
    fit: "contain",
    background: { r: 255, g: 255, b: 255, alpha: 0 }
  })
  .extend({
    top: 72,
    bottom: 72,
    left: 72,
    right: 72,
    background: { r: 255, g: 255, b: 255, alpha: 0 }
  })
  .png()
  .toFile(path.join(drawable, "ic_launcher_foreground.png"));

fs.writeFileSync(
  path.join(drawable, "ic_launcher_background.xml"),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#FFFFFF</color>
</resources>
`
);

fs.writeFileSync(
  path.join(adaptive, "ic_launcher.xml"),
  `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`
);

const stringsFile = path.join(res, "values", "strings.xml");
if (fs.existsSync(stringsFile)) {
  let xml = fs.readFileSync(stringsFile, "utf8");
  if (/<string name="app_name">[\\s\\S]*?<\\/string>/.test(xml)) {
    xml = xml.replace(/<string name="app_name">[\\s\\S]*?<\\/string>/, '<string name="app_name">Mariomty</string>');
  } else {
    xml = xml.replace("</resources>", '    <string name="app_name">Mariomty</string>\\n</resources>');
  }
  fs.writeFileSync(stringsFile, xml);
}

const manifest = path.join(root, "android", "app", "src", "main", "AndroidManifest.xml");
if (fs.existsSync(manifest)) {
  let xml = fs.readFileSync(manifest, "utf8");
  if (/android:icon="[^"]*"/.test(xml)) {
    xml = xml.replace(/android:icon="[^"]*"/, 'android:icon="@mipmap/ic_launcher"');
  } else {
    xml = xml.replace("<application", '<application android:icon="@mipmap/ic_launcher"');
  }
  fs.writeFileSync(manifest, xml);
}

console.log("Mariomty app name and launcher icons generated from images/eyes.png");
