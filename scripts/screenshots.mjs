/* global window */
// Regenerates the README images from the browser demo.
//   npm run screenshots
// Needs Playwright's Chromium (npx playwright install chromium), and
// pdftoppm + ImageMagick for the paperwork image.
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { chromium } from '@playwright/test';

const PORT = 5176;
const OUT = 'docs/images';
const TMP = 'docs/images/.tmp';
mkdirSync(TMP, { recursive: true });

// Run Vite's own entry point so stopping it really stops the server.
const server = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--mode', 'demo', '--port', String(PORT), '--strictPort'],
  { stdio: 'ignore' },
);
const stop = () => server.kill('SIGTERM');
process.on('exit', stop);

async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(`http://localhost:${PORT}/`);
      if (res.ok) return;
    } catch {
      /* not yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('demo server did not start');
}

await waitForServer();
const browser = await chromium.launch(
  process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
);

async function session(colorScheme = 'light') {
  const context = await browser.newContext({
    viewport: { width: 1360, height: 860 },
    deviceScaleFactor: 2,
    colorScheme,
  });
  const page = await context.newPage();
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForSelector('.sidebar', { timeout: 60_000 });
  await page.waitForTimeout(600);
  return { context, page };
}

const go = async (page, hash, wait = 700) => {
  await page.evaluate((h) => (window.location.hash = h), hash);
  await page.waitForTimeout(wait);
};
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });

// Light mode tour
{
  const { context, page } = await session();
  await shot(page, 'home');
  await go(page, '/inventory');
  await shot(page, 'inventory');
  await page.locator('.art-card', { hasText: 'Heron at Dusk' }).click();
  await page.waitForSelector('.edition-grid');
  await page.waitForTimeout(500);
  await shot(page, 'work');

  // A gallery's page, with its state's law and when it was checked.
  await go(page, '/places');
  await page.locator('.place-card', { hasText: 'Harbor Light Gallery' }).click();
  await page.waitForSelector('.callout.law');
  await page.waitForTimeout(400);
  await shot(page, 'place');

  await go(page, '/inventory?filter=available');
  for (const t of ['Quiet Harbor', 'Cedar Shadows', 'Tidepool Studies']) {
    const card = page.locator('.art-card', { hasText: t });
    await card.hover();
    await card.locator('.art-check').click();
  }
  await page.locator('.selection-bar .btn.primary').click();
  await page.locator('.modal .option', { hasText: 'Harbor Light' }).click();
  await page.waitForTimeout(400);
  await shot(page, 'consign');
  await page.keyboard.press('Escape');

  await go(page, '/sales');
  await page
    .locator('.card', { hasText: 'Fern Street Gallery' })
    .getByRole('button', { name: 'Send reminder' })
    .click();
  await page.waitForTimeout(400);
  await page.getByRole('tab', { name: 'Gentle follow-up' }).click();
  await page.waitForTimeout(300);
  await shot(page, 'reminder');
  await page.keyboard.press('Escape');

  // Pull the generated PDFs out of the demo's memory.
  await go(page, '/documents');
  const wanted = {
    agreement: 'C-2026-003 Harbor Light Gallery - Agreement.pdf',
    receipt: 'C-2026-003 Harbor Light Gallery - Receipt.pdf',
    certificate: 'Certificate of Authenticity.pdf',
  };
  for (const [name, fileName] of Object.entries(wanted)) {
    const row = page.locator('.list-item', { hasText: fileName }).first();
    const popup = page.waitForEvent('popup');
    await row.click();
    const p = await popup;
    const url = p.url();
    await p.close();
    const bytes = await page.evaluate(
      async (u) => Array.from(new Uint8Array(await (await fetch(u)).arrayBuffer())),
      url,
    );
    writeFileSync(`${TMP}/${name}.pdf`, Buffer.from(bytes));
    execFileSync('pdftoppm', [
      '-r',
      '110',
      '-png',
      '-f',
      '1',
      '-l',
      '1',
      '-singlefile',
      `${TMP}/${name}.pdf`,
      `${TMP}/${name}`,
    ]);
  }
  await context.close();
}

// Dark mode
{
  const { context, page } = await session('dark');
  await shot(page, 'home-dark');
  await context.close();
}
await browser.close();
stop();

// Paperwork: three pages side by side with soft shadows on the paper colour.
const pageImg = (name) => [
  '(',
  `${TMP}/${name}.png`,
  '-resize',
  'x880',
  '(',
  '+clone',
  '-background',
  '#3a2a1f',
  '-shadow',
  '28x14+0+10',
  ')',
  '+swap',
  '-background',
  'none',
  '-layers',
  'merge',
  '+repage',
  ')',
];
execFileSync('convert', [
  '-background',
  '#efe9dd',
  ...pageImg('agreement'),
  ...pageImg('receipt'),
  ...pageImg('certificate'),
  '-gravity',
  'center',
  '+append',
  '-bordercolor',
  '#efe9dd',
  '-border',
  '40x40',
  `${OUT}/paperwork.png`,
]);
rmSync(TMP, { recursive: true, force: true });
console.log(`Screenshots written to ${OUT}/`);
process.exit(0);
