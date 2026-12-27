const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("hud", {
  onState: (fn) => {
    ipcRenderer.on("hud:state", (_, state) => fn(state));
  },
  action: (name, data) => ipcRenderer.send("hud:action", name, data),
  setClickThrough: (ignore) => ipcRenderer.send("hud:ignore", Boolean(ignore)),
});
