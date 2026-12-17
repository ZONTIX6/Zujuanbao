const { app, BrowserWindow, Menu, ipcMain, dialog, clipboard, screen, shell } = require('electron');
const path = require('path');
const fs = require('fs');

// 数据目录固定在 %APPDATA%\Zujuanbao，避免升级或更换启动方式后记录丢失
// （可用环境变量 ZJUANBAO_USER_DATA 指向其他目录，便于测试或便携使用）
app.setPath('userData', process.env.ZJUANBAO_USER_DATA || path.join(app.getPath('appData'), 'Zujuanbao'));

const gotLock = app.requestSingleInstanceLock();
let mainWindow = null;

function createWindow() {
  const area = screen.getPrimaryDisplay().workAreaSize;
  const winW = Math.max(760, Math.min(1280, area.width - 40));
  const winH = Math.max(600, Math.min(840, area.height - 60));
  mainWindow = new BrowserWindow({
    width: winW,
    height: winH,
    minWidth: Math.min(960, winW),
    minHeight: Math.min(640, winH),
    center: true,
    title: '组卷宝',
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    backgroundColor: '#071A34',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  });

  Menu.setApplicationMenu(null);

  mainWindow.once('ready-to-show', function () {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    mainWindow.setSize(winW, winH);
    mainWindow.center();
    mainWindow.show();
  });

  mainWindow.loadFile(path.join(__dirname, 'www', 'index.html'));

  // 应用内不需要打开新窗口或跳转到外部页面
  mainWindow.webContents.setWindowOpenHandler(function () {
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', function (event, url) {
    if (!/^file:\/\//i.test(url)) event.preventDefault();
  });

  mainWindow.on('closed', function () {
    mainWindow = null;
  });
}

if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', function () {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(function () {
    Menu.setApplicationMenu(null);
    createWindow();
    app.on('activate', function () {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', function () {
    if (process.platform !== 'darwin') app.quit();
  });
}

/* ---------------- 桌面端桥接 ---------------- */
ipcMain.handle('desktop:save-file', async function (event, payload) {
  try {
    const rawName = String((payload && payload.filename) || '导出文件.txt');
    const fname = rawName.replace(/[\\/:*?"<>|\r\n]+/g, '_').trim().slice(0, 80) || '导出文件.txt';
    const content = String(payload && payload.content != null ? payload.content : '');
    const filters = [];
    if (/\.json$/i.test(fname)) filters.push({ name: 'JSON 文件', extensions: ['json'] });
    else if (/\.csv$/i.test(fname)) filters.push({ name: 'CSV 表格', extensions: ['csv'] });
    else if (/\.txt$/i.test(fname)) filters.push({ name: '文本文件', extensions: ['txt'] });
    filters.push({ name: '所有文件', extensions: ['*'] });

    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const result = await dialog.showSaveDialog(win, {
      title: '导出文件',
      defaultPath: path.join(app.getPath('documents'), fname),
      filters: filters
    });
    if (result.canceled || !result.filePath) {
      return { ok: false, canceled: true };
    }
    fs.writeFileSync(result.filePath, content, 'utf8');
    return { ok: true, path: result.filePath };
  } catch (e) {
    return { ok: false, error: e && e.message ? e.message : String(e) };
  }
});

ipcMain.handle('desktop:copy-text', function (event, text) {
  clipboard.writeText(String(text == null ? '' : text));
  return true;
});

ipcMain.handle('desktop:read-clipboard', function () {
  return clipboard.readText() || '';
});

ipcMain.handle('desktop:version', function () {
  return app.getVersion();
});

ipcMain.handle('desktop:open-external', async function (event, url) {
  try {
    const target = String(url == null ? '' : url).trim();
    if (!/^https?:\/\//i.test(target)) return { ok: false, error: 'invalid url' };
    await shell.openExternal(target);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e && e.message ? e.message : String(e) };
  }
});