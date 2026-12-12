// Renders assets/icon.svg and assets/toolbar.svg to every PNG the extension
// and the Xcode app need, using Playwright's WebKit (text uses macOS system
// fonts, so run it on a Mac). Run with `make icons`.

import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { webkit } from 'playwright';

const ROOT = join(import.meta.dirname, '..');
const APPICON = 'xcode/MyKeys/MyKeys/Assets.xcassets/AppIcon.appiconset';

/** [source svg, pixel size, output path] */
const outputs: Array<[string, number, string]> = [
  // Extension icons (Safari settings, extension lists).
  ...[48, 64, 96, 128, 256, 512].map((s): [string, number, string] => ['assets/icon.svg', s, `extension/icons/icon-${s}.png`]),
  // Toolbar button (template image).
  ...[16, 19, 32, 38].map((s): [string, number, string] => ['assets/toolbar.svg', s, `extension/icons/toolbar-${s}.png`]),
  // macOS app icon: 16–512 pt at 1x and 2x, file names from Contents.json.
  ...[16, 32, 128, 256, 512].flatMap((pt): Array<[string, number, string]> => [
    ['assets/icon.svg', pt, `${APPICON}/mac-icon-${pt}@1x.png`],
    ['assets/icon.svg', pt * 2, `${APPICON}/mac-icon-${pt}@2x.png`],
  ]),
  // Image in the app window (shown at 128 pt).
  ['assets/icon.svg', 256, 'xcode/MyKeys/MyKeys/Resources/Icon.png'],
];

const browser = await webkit.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const sources = new Map<string, string>();
  for (const [source, size, out] of outputs) {
    let svg = sources.get(source);
    if (svg === undefined) {
      svg = await readFile(join(ROOT, source), 'utf8');
      sources.set(source, svg);
    }
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<!doctype html><html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`,
    );
    await mkdir(dirname(join(ROOT, out)), { recursive: true });
    await page.screenshot({ path: join(ROOT, out), omitBackground: true });
    console.log(`${out} (${size}px)`);
  }
} finally {
  await browser.close();
}
