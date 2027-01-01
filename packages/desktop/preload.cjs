const {contextBridge,ipcRenderer} = require('electron')
contextBridge.exposeInMainWorld('desktop',{
  assistant:(id,action,params)=>ipcRenderer.invoke('assistant',id,action,params),
  store:(action,id,value)=>ipcRenderer.sendSync('store',action,id,value),
  request:(method,path,body)=>ipcRenderer.invoke('request',method,path,body)
})
