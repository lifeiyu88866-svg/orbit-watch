import './style.css';
import { startApp } from './ui/app';

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* offline cache is best-effort */
    });
  });
}

startApp().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack || error.message : String(error);
  const pre = document.createElement('pre');
  pre.className = 'fatal';
  pre.textContent = message;
  document.body.replaceChildren(pre);
});
