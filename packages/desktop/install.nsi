; Single-pass per-user x64 installer. NSIS writes the uninstaller at installation
; time, so building this unsigned distribution does not execute Windows binaries.
!include "MUI2.nsh"
!include "x64.nsh"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_APP_KEY}"
Name "${PRODUCT_NAME}"
InstallDir "$LOCALAPPDATA\Programs\${PRODUCT_FILENAME}"
InstallDirRegKey HKCU "${REGKEY}" "InstallLocation"
RequestExecutionLevel user
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\app\${PRODUCT_FILENAME}.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "This version requires 64-bit Windows."
    Abort
  ${EndIf}
FunctionEnd

Section "Install"
  AddSize ${APP_64_UNPACKED_SIZE}
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File /oname=payload.7z "${APP_64}"
  IfFileExists "$INSTDIR\app\*.*" 0 clean
  IfFileExists "$INSTDIR\app\.process-designer" clean
  Abort "Choose a different folder. The application folder is already in use."
clean:
  ; Extract and check the entire application before touching an earlier build.
  ; Stage on the destination volume so the two directory moves use Rename.
  ClearErrors
  CreateDirectory "$INSTDIR"
  GetTempFileName $R1 "$INSTDIR"
  IfErrors failed
  Delete "$R1"
  SetOutPath "$R1\new"
  IfErrors failed
  Nsis7z::Extract "$PLUGINSDIR\payload.7z"
  IfErrors incomplete
  IfFileExists "$R1\new\${PRODUCT_FILENAME}.exe" 0 incomplete
  IfFileExists "$R1\new\resources\app.asar" 0 incomplete
  IfFileExists "$R1\new\resources\practice.cjs" 0 incomplete
  IfFileExists "$R1\new\resources\assistant\embed.cjs" 0 incomplete
  IfFileExists "$R1\new\resources\assistant\model_quantized.onnx" 0 incomplete
  FileOpen $0 "$R1\new\.process-designer" w
  IfErrors incomplete
  FileWrite $0 "${VERSION}"
  FileClose $0
  IfErrors incomplete
  SetOutPath "$INSTDIR"
  IfFileExists "$INSTDIR\app\*.*" 0 swap
  ClearErrors
  Rename "$INSTDIR\app" "$R1\previous"
  IfErrors incomplete
swap:
  ClearErrors
  Rename "$R1\new" "$INSTDIR\app"
  IfErrors rollback
  IfFileExists "$R1\previous\.process-designer" 0 committed
  RMDir /r "$R1\previous"
committed:
  RMDir "$R1"
  ClearErrors
  WriteUninstaller "$INSTDIR\Uninstall Process Designer.exe"
  CreateShortCut "$SMPROGRAMS\${PRODUCT_FILENAME}.lnk" "$INSTDIR\app\${PRODUCT_FILENAME}.exe"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "${PRODUCT_NAME}"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\app\${PRODUCT_FILENAME}.exe"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall Process Designer.exe"'
  Goto done
rollback:
  IfFileExists "$R1\previous\*.*" 0 incomplete
  ClearErrors
  Rename "$R1\previous" "$INSTDIR\app"
  IfErrors 0 incomplete
  Abort "Unable to restore the previous version. Its files are in $R1\previous."
incomplete:
  SetOutPath "$PLUGINSDIR"
  RMDir /r "$R1\new"
  RMDir "$R1"
failed:
  Abort "Close Process Designer, check free space and retry the installation."
done:
SectionEnd

Section "Uninstall"
  IfFileExists "$INSTDIR\app\.process-designer" 0 unknown
  Delete "$SMPROGRAMS\${PRODUCT_FILENAME}.lnk"
  RMDir /r "$INSTDIR\app"
  Delete "$INSTDIR\Uninstall Process Designer.exe"
  DeleteRegKey HKCU "${REGKEY}"
  RMDir "$INSTDIR"
  Goto done
unknown:
  Abort "No Process Designer installation found here."
done:
SectionEnd
