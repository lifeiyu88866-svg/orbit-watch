import { app, BrowserWindow, shell } from 'electron';
import { isAllowedExternalUrl } from '../server/http-utils.mjs';

const PORT = 41739;
process.env.PORT = String(PORT);

async function createWindow() {
  await import('../server/serve.mjs');
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    autoHideMenuBar: true,
    title: 'ORBIT WATCH',
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  const appOrigin = `http://127.0.0.1:${PORT}`;
  win.webContents.on('will-navigate', (event, url) => {
    try {
      if (new URL(url).origin === appOrigin) return;
    } catch {
      // Treat unparseable URLs as non-app navigations and block them.
    }
    event.preventDefault();
    if (isAllowedExternalUrl(url)) void shell.openExternal(url);
  });
  await win.loadURL(`http://127.0.0.1:${PORT}/`);
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
