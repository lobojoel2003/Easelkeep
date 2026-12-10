// Renders assets/icon.svg to a 1024px PNG with Chromium and lets the Tauri
// CLI produce every platform icon (ICO, ICNS, PNG sizes) from it.
//   npm run icons
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const svg = readFileSync('assets/icon.svg', 'utf8');
mkdirSync('assets/build', { recursive: true });
const browser = await chromium.launch(
  process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
);
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
await page.locator('svg').screenshot({ path: 'assets/build/icon-1024.png', omitBackground: true });
await browser.close();

execFileSync('npx', ['tauri', 'icon', 'assets/build/icon-1024.png', '-o', 'src-tauri/icons'], {
  stdio: 'inherit',
});
mkdirSync('public', { recursive: true });
copyFileSync('src-tauri/icons/128x128@2x.png', 'public/icon-256.png');
copyFileSync('assets/icon.svg', 'public/favicon.svg');
console.log('Icons written to src-tauri/icons and public/');
