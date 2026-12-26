Unicode true
!include "MUI2.nsh"

Name "页间"
OutFile "..\dist\页间-安装包.exe"
InstallDir "F:\Yejian"
RequestExecutionLevel user

!define MUI_ICON "..\src-tauri\icons\icon.ico"
!define MUI_UNICON "..\src-tauri\icons\icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\页间.exe"
!define MUI_FINISHPAGE_RUN_TEXT "立即启动 页间"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"

Section "页间" SecMain
  nsExec::Exec 'taskkill /F /IM "页间.exe"'
  Sleep 300

  SetOutPath "$INSTDIR"
  File "/oname=页间.exe" "..\dist\页间.exe"

  IfFileExists "$INSTDIR\data\state.json" skip_seed_data 0
    SetOutPath "$INSTDIR\data"
    File /r "..\dist\data\*.*"
  skip_seed_data:

  CreateShortcut "$DESKTOP\页间.lnk" "$INSTDIR\页间.exe" "" "$INSTDIR\页间.exe" 0
  CreateDirectory "$SMPROGRAMS\页间"
  CreateShortcut "$SMPROGRAMS\页间\页间.lnk" "$INSTDIR\页间.exe" "" "$INSTDIR\页间.exe" 0
  CreateShortcut "$SMPROGRAMS\页间\卸载页间.lnk" "$INSTDIR\uninstall.exe"

  WriteUninstaller "$INSTDIR\uninstall.exe"
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\页间.lnk"
  Delete "$SMPROGRAMS\页间\页间.lnk"
  Delete "$SMPROGRAMS\页间\卸载页间.lnk"
  RMDir "$SMPROGRAMS\页间"
  Delete "$INSTDIR\页间.exe"
  Delete "$INSTDIR\uninstall.exe"
  RMDir /r "$INSTDIR\data"
  RMDir "$INSTDIR"
SectionEnd
