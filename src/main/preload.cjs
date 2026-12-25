// The only bridge between the interface and the app: named calls, no direct access to Node.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const call = (channel) => (payload) => ipcRenderer.invoke(channel, payload);

contextBridge.exposeInMainWorld('app', {
  state: call('state'),
  onChange: (listener) => { ipcRenderer.on('changed', (event, state) => listener(state)); },
  onOpen: (listener) => { ipcRenderer.on('open', (event, target) => listener(target)); },
  pathOf: (file) => webUtils.getPathForFile(file),
  chooseFiles: call('choose-files'),
  examine: call('examine'),
  add: call('add'),
  setTerm: call('set-term'),
  extend: call('extend'),
  letGo: call('let-go'),
  remove: call('remove'),
  seen: call('seen'),
  reveal: call('reveal'),
  preview: call('preview'),
  look: call('look'),
  openLook: call('open-look'),
  confirmHold: call('confirm-hold'),
  openBin: call('open-bin'),
  openAuthor: call('open-author'),
  clearHistory: call('clear-history'),
  addRule: call('add-rule'),
  changeRule: call('change-rule'),
  removeRule: call('remove-rule'),
  settings: call('settings'),
  welcome: call('welcome'),
  pickerFiles: call('picker-files'),
  closePicker: call('close-picker'),
  resizePicker: call('resize-picker'),
});
