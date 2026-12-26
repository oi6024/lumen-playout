const {contextBridge,ipcRenderer:r,webUtils}=require('electron');
contextBridge.exposeInMainWorld('lumen',{send:(c,...a)=>r.send(c,...a),call:(c,...a)=>r.invoke(c,...a),on:(c,f)=>r.on(c,(e,...a)=>f(...a)),pathOf:f=>webUtils.getPathForFile(f)});
