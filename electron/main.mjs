import { app, BrowserWindow, shell } from 'electron';
import { createNavigationGuards, waitForServerListening } from '../server/http-utils.mjs';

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
  const appOrigin = `http://127.0.0.1:${PORT}`;
  const { handleWindowOpen, handleNavigation } = createNavigationGuards(appOrigin, (url) => {
    void shell.openExternal(url);
  });
  win.webContents.setWindowOpenHandler(handleWindowOpen);
  win.webContents.on('will-navigate', handleNavigation);
  win.webContents.on('will-redirect', handleNavigation);
  await win.loadURL(`http://127.0.0.1:${PORT}/`);
}

app.whenReady().then(createWindow).catch((err) => {
  console.error('ORBIT WATCH failed to start:', err);
  app.exit(1);
});
app.on('window-all-closed', () => app.quit());
