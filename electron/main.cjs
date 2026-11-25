// The desktop app (Electron): one window opening the built page from disk (dist/index.html). WebGPU is on in
// Electron's Chromium; where the machine lacks it, three falls back to WebGL2 by itself.
const { app, BrowserWindow } = require('electron');
const path = require('node:path');

app.commandLine.appendSwitch('enable-unsafe-webgpu');

function open() {
  const win = new BrowserWindow({ width: 1600, height: 900, backgroundColor: '#1b1f24', autoHideMenuBar: true, title: 'Strike Defender' });
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

app.whenReady().then(open);
app.on('window-all-closed', () => app.quit());
