import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Db } from './db/db';
import { ensureHome } from './domain/places';
import { loadSettings } from './domain/settings';
import { createPlatform } from './platform';
import { App } from './ui/App';
import { applyTheme, savedTheme } from './ui/theme';
import './styles/app.css';

applyTheme(savedTheme());

function fatal(message: string) {
  const root = document.getElementById('root')!;
  root.innerHTML = '';
  const box = document.createElement('div');
  box.style.cssText =
    'max-width:520px;margin:15vh auto;padding:24px;font:15px/1.5 system-ui;color:#1f1b16';
  const h = document.createElement('h1');
  h.textContent = 'Easelkeep could not open your library';
  h.style.cssText = 'font:500 24px Georgia,serif;margin:0 0 8px';
  const p = document.createElement('p');
  p.textContent = message;
  box.append(h, p);
  root.append(box);
}

async function start() {
  const platform = await createPlatform();
  const db = new Db(platform.driver);
  await db.migrate();
  if (platform.kind === 'demo') {
    const { seedDemo } = await import('./demo/seed');
    await seedDemo(db, platform as Parameters<typeof seedDemo>[1]);
  } else {
    await ensureHome(db);
  }
  const [info, settings] = await Promise.all([platform.info(), loadSettings(db)]);
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App db={db} platform={platform} info={info} settings={settings} />
    </StrictMode>,
  );
}

start().catch((e: unknown) => {
  console.error(e);
  fatal(e instanceof Error ? e.message : String(e));
});
