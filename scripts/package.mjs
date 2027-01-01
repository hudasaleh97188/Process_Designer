import { build, Platform, Arch } from 'electron-builder'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
const require=createRequire(import.meta.url)
await build({
  projectDir:resolve('packages/desktop'),
  targets:Platform.WINDOWS.createTarget(['nsis'],Arch.x64),
  config:{
    compression:'normal',publish:null,
    appId:'org.processdesigner.desktop',
    productName:'Process Designer',
    electronVersion:require('electron/package.json').version,
    directories:{output:resolve('dist')},
    extraResources:[{from:'dist/assistant',to:'assistant'},{from:'dist/practice.cjs',to:'practice.cjs'}],
    files:['*.cjs','package.json',{from:'../web/dist',to:'web',filter:['**/*']}],
    artifactName:'Process-Designer-${version}-${arch}.${ext}',
    win:{icon:'designer.ico',signExecutable:false},
    nsis:{script:'install.nsi',multiLanguageInstaller:false,differentialPackage:false,packElevateHelper:false,oneClick:false,perMachine:false,allowToChangeInstallationDirectory:true,createStartMenuShortcut:true,
      deleteAppDataOnUninstall:false,installerIcon:'designer.ico',uninstallerIcon:'designer.ico'},
  },
  publish:'never'
})
