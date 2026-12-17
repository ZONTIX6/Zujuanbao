const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('DesktopBridge', {
  platform: 'windows',
  saveFile: function (filename, mime, content) {
    return ipcRenderer.invoke('desktop:save-file', { filename: filename, mime: mime, content: content });
  },
  copyText: function (text) {
    return ipcRenderer.invoke('desktop:copy-text', String(text == null ? '' : text));
  },
  readClipboard: function () {
    return ipcRenderer.invoke('desktop:read-clipboard');
  },
  getVersion: function () {
    return ipcRenderer.invoke('desktop:version');
  },
  openExternal: function (url) {
    return ipcRenderer.invoke('desktop:open-external', String(url == null ? '' : url));
  }
});