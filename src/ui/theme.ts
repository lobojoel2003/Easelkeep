export type Theme = 'system' | 'light' | 'dark';

export function savedTheme(): Theme {
  const t = localStorage.getItem('easelkeep.theme');
  return t === 'light' || t === 'dark' ? t : 'system';
}

export function applyTheme(theme: Theme): void {
  if (theme === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('easelkeep.theme', theme);
}
