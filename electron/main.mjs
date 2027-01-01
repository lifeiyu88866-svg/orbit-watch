import { app, BrowserWindow, shell } from 'electron';
import { isAllowedExternalUrl, isAppOriginUrl, waitForServerListening } from '../server/http-utils.mjs';

const PORT = 41739;
process.env.PORT = String(PORT);

async function createWindow() {
  const { server } = await import('../server/serve.mjs');
  await waitForServerListening(server);
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    autoHideMenuBar: true,
    title: 'ORBIT WATCH',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  const appOrigin = `http://127.0.0.1:${PORT}`;
  const guardNavigation = (event, url) => {
    if (isAppOriginUrl(url, appOrigin)) return;
    event.preventDefault();
    if (isAllowedExternalUrl(url)) void shell.openExternal(url);
  };
  win.webContents.on('will-navigate', guardNavigation);
  win.webContents.on('will-redirect', guardNavigation);
  await win.loadURL(`http://127.0.0.1:${PORT}/`);
}

app.whenReady().then(createWindow).catch((err) => {
  console.error('ORBIT WATCH failed to start:', err);
  app.exit(1);
});
app.on('window-all-closed', () => app.quit());
