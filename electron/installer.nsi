; NIKA Hub — NSIS installer script
; Per-user install ($LOCALAPPDATA\Programs\NIKA AI HUB), no admin needed.
; Build AFTER electron-builder produces dist\win-unpacked (logo already
; embedded in the App exe BEFORE packaging). MUI_ICON must be defined
; BEFORE the MUI2 include or NSIS silently uses its default globe icon.
; NEVER modify the Setup exe after makensis compiles it — any post-edit
; breaks the NSIS integrity CRC and Windows refuses the installer.
; Paths are overridable: makensis -DUNPACKED=... -DOUTFILE=... -DICON=...

Unicode True
!ifndef ICON
  !define ICON "icon.ico"
!endif
!ifndef MUI_ICON
  !define MUI_ICON "${ICON}"
!endif
!ifndef MUI_UNICON
  !define MUI_UNICON "${ICON}"
!endif
!include "MUI2.nsh"
!include "LogicLib.nsh"

!define APPNAME "NIKA Hub"
!define APPVERSION "1.0.0-rc.72"
!define /date INSTALLDATE "%Y%m%d"
; EstimatedSize KB = unpacked payload (measured du -sk win-unpacked); update per release. Standard for all OTSI installers incl. Studio.
!define ESTIMATEDSIZE_KB 370536
!define PUBLISHER "OTSI Ltd"
!define EXENAME "NIKA AI HUB.exe"
!ifndef UNPACKED
  !define UNPACKED "..\dist\win-unpacked"
!endif
!ifndef OUTFILE
  !define OUTFILE "..\release\NIKA-AI-HUB-Setup-${APPVERSION}.exe"
!endif

Name "${APPNAME}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\NIKA AI HUB"
RequestExecutionLevel user
SetCompressor lzma
SetCompressorDictSize 4
BrandingText "${APPNAME} ${APPVERSION} - ${PUBLISHER} - $(BrandSub)"
; Setup exe metadata (Properties > Details): owner/publisher OTSI Ltd.
VIProductVersion "1.0.0.72"
VIFileVersion "1.0.0.72"
VIAddVersionKey "CompanyName" "${PUBLISHER}"
VIAddVersionKey "ProductName" "${APPNAME}"
VIAddVersionKey "FileDescription" "${APPNAME} Setup - private gateway for Jael"
VIAddVersionKey "LegalCopyright" "Copyright (C) ${PUBLISHER}"
VIAddVersionKey "OriginalFilename" "NIKA-AI-HUB-Setup-${APPVERSION}.exe"
VIAddVersionKey "ProductVersion" "${APPVERSION}"
VIAddVersionKey "FileVersion" "${APPVERSION}"

!define MUI_ABORTWARNING
; rc.67: branded Setup window — NIKA Hub logo in the page header
; (instfiles/update page included) and on welcome/finish pages.
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_BITMAP "header.bmp"
!define MUI_HEADERIMAGE_RIGHT
!define MUI_WELCOMEFINISHPAGE_BITMAP "welcome.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "welcome.bmp"
!define MUI_CUSTOMFUNCTION_GUIINIT UpdateGUIInit
; rc.63 /UPDATE mode (bell update, Antigravity-style): Setup window shows
; only "Installing, please wait..." + progress bar, closes the Hub,
; installs, relaunches the Hub, then closes itself. No welcome/directory/
; finish pages, no language dialog. Normal double-click Setup unchanged.
Var UpdateMode
Var UpdateParams
!include "FileFunc.nsh"
Function SkipIfUpdate
  ${If} $UpdateMode == 1
    Abort
  ${EndIf}
FunctionEnd
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXENAME}"
!define MUI_FINISHPAGE_RUN_TEXT "$(StartNow)"

!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfUpdate
!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfUpdate
!insertmacro MUI_PAGE_DIRECTORY
!define MUI_PAGE_HEADER_TEXT "Installing, please wait..."
!define MUI_PAGE_HEADER_SUBTEXT "NIKA Hub is updating. Your data, keys and settings are preserved."
; rc.66: force-show from instfiles PRE, after NSIS dialog exists
; (.onGUIInit was too early and hidden launcher state re-hid it).
!define MUI_PAGE_CUSTOMFUNCTION_PRE ShowUpdateWindow
!insertmacro MUI_PAGE_INSTFILES
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfUpdate
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH
; --- 10 installer languages (same set as App) ---
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Russian"
!insertmacro MUI_LANGUAGE "SpanishInternational"
!insertmacro MUI_LANGUAGE "French"
!insertmacro MUI_LANGUAGE "German"
!insertmacro MUI_LANGUAGE "PortugueseBR"
!insertmacro MUI_LANGUAGE "Arabic"
!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "Hindi"
!insertmacro MUI_LANGUAGEEX "${__FILEDIR__}/lang" "Yoruba" ; fixed custom Yoruba (upstream .nsh has unquoted string)
; Custom strings per language (welcome/finish/closing/branding)
LangString BrandSub ${LANG_ENGLISH} "private gateway for Jael"
LangString BrandSub ${LANG_RUSSIAN} "частный шлюз для Jael"
LangString BrandSub ${LANG_SPANISHINTERNATIONAL} "pasarela privada para Jael"
LangString BrandSub ${LANG_FRENCH} "passerelle privée pour Jael"
LangString BrandSub ${LANG_GERMAN} "privates Gateway für Jael"
LangString BrandSub ${LANG_PORTUGUESEBR} "gateway privado para o Jael"
LangString BrandSub ${LANG_ARABIC} "بوابة خاصة لـ Jael"
LangString BrandSub ${LANG_SIMPCHINESE} "Jael 私有网关"
LangString BrandSub ${LANG_HINDI} "Jael के लिए निजी गेटवे"
LangString BrandSub ${LANG_YORUBA} "ẹnu-ọ̀nà aládàáni fún Jael"
LangString StartNow ${LANG_ENGLISH} "Start NIKA Hub now"
LangString StartNow ${LANG_RUSSIAN} "Запустить NIKA Hub сейчас"
LangString StartNow ${LANG_SPANISHINTERNATIONAL} "Iniciar NIKA Hub ahora"
LangString StartNow ${LANG_FRENCH} "Démarrer NIKA Hub maintenant"
LangString StartNow ${LANG_GERMAN} "NIKA Hub jetzt starten"
LangString StartNow ${LANG_PORTUGUESEBR} "Iniciar o NIKA Hub agora"
LangString StartNow ${LANG_ARABIC} "تشغيل NIKA Hub الآن"
LangString StartNow ${LANG_SIMPCHINESE} "立即启动 NIKA Hub"
LangString StartNow ${LANG_HINDI} "NIKA Hub अभी शुरू करें"
LangString StartNow ${LANG_YORUBA} "Bẹ̀rẹ̀ NIKA Hub nísinsìnyí"
LangString ClosingHub ${LANG_ENGLISH} "Closing running NIKA Hub before installing..."
LangString ClosingHub ${LANG_RUSSIAN} "Закрытие работающего NIKA Hub перед установкой..."
LangString ClosingHub ${LANG_SPANISHINTERNATIONAL} "Cerrando NIKA Hub en ejecución antes de instalar..."
LangString ClosingHub ${LANG_FRENCH} "Fermeture de NIKA Hub en cours avant l'installation..."
LangString ClosingHub ${LANG_GERMAN} "Laufendes NIKA Hub wird vor der Installation geschlossen..."
LangString ClosingHub ${LANG_PORTUGUESEBR} "Fechando o NIKA Hub em execução antes de instalar..."
LangString ClosingHub ${LANG_ARABIC} "إغلاق NIKA Hub قيد التشغيل قبل التثبيت..."
LangString ClosingHub ${LANG_SIMPCHINESE} "安装前正在关闭运行中的 NIKA Hub..."
LangString ClosingHub ${LANG_HINDI} "इंस्टॉल करने से पहले चल रहा NIKA Hub बंद किया जा रहा है..."
LangString ClosingHub ${LANG_YORUBA} "Ń pa NIKA Hub tó ń ṣiṣẹ́ dé ṣáájú fífi sípò..."
LangString DataKept ${LANG_ENGLISH} "NIKA Hub closed. Your data is preserved."
LangString DataKept ${LANG_RUSSIAN} "NIKA Hub закрыт. Ваши данные сохранены."
LangString DataKept ${LANG_SPANISHINTERNATIONAL} "NIKA Hub cerrado. Sus datos se conservan."
LangString DataKept ${LANG_FRENCH} "NIKA Hub fermé. Vos données sont préservées."
LangString DataKept ${LANG_GERMAN} "NIKA Hub geschlossen. Ihre Daten bleiben erhalten."
LangString DataKept ${LANG_PORTUGUESEBR} "NIKA Hub fechado. Seus dados foram preservados."
LangString DataKept ${LANG_ARABIC} "تم إغلاق NIKA Hub. تم الحفاظ على بياناتك."
LangString DataKept ${LANG_SIMPCHINESE} "NIKA Hub 已关闭。您的数据已保留。"
LangString DataKept ${LANG_HINDI} "NIKA Hub बंद हो गया। आपका डेटा सुरक्षित है।"
LangString DataKept ${LANG_YORUBA} "NIKA Hub ti pa dé. A pa dátà rẹ mọ́."

; ---------------------------------------------------------------------------
; Upgrade lock fix (rc.7): the App closes to the system tray, so it is
; usually still running when a new Setup starts, and Windows then refuses
; to overwrite the locked exe ("Error opening file for writing").
; Close ONLY the Hub image before extracting: graceful taskkill first
; (WM_CLOSE), wait, then force if the tray app is still alive, wait until
; the process is really gone. Owner data lives in the per-user app-data
; folder (outside $INSTDIR) and is never touched here.
; ---------------------------------------------------------------------------
!macro CloseRunningHub UN
Function ${UN}CloseRunningHub
  Push $0
  Push $1
  Push $2
  ; rc.47: nsExec runs console tools (cmd/tasklist/taskkill) HIDDEN.
  ; Plain ExecWait flashes a visible console window per call, and this
  ; function polls in a loop and runs twice per install, so owners saw
  ; many PowerShell/console windows during reinstall/update. nsExec
  ; captures output with no window at all. $0 = exit code, $2 = output.
  ; Is the Hub running at all? (tray instance included: same image name)
  nsExec::ExecToStack '"$SYSDIR\cmd.exe" /c tasklist /FI "IMAGENAME eq ${EXENAME}" /NH | find /I "${EXENAME}" >nul'
  Pop $0
  Pop $2
  ${If} $0 == 0
    DetailPrint "$(ClosingHub)"
    ; 1) Graceful close request (no /F). NEVER /T: in-app update launches
    ;    Setup from the Hub, so /T (kill process tree) kills Setup itself
    ;    before it installs. /IM alone kills every Hub process (same image);
    ;    Setup has a different image name and survives.
    nsExec::ExecToStack '"$SYSDIR\taskkill.exe" /IM "${EXENAME}"'
    Pop $0
    Pop $2
    Sleep 2000
    ; 2) Still alive (close-to-tray intercepts WM_CLOSE)? Force it,
    ;    repeatedly, until the image is really gone (max ~30 s) so the
    ;    exe/port locks are released before extraction and relaunch.
    StrCpy $1 0
    ${Do}
      nsExec::ExecToStack '"$SYSDIR\cmd.exe" /c tasklist /FI "IMAGENAME eq ${EXENAME}" /NH | find /I "${EXENAME}" >nul'
      Pop $0
      Pop $2
      ${If} $0 != 0
        ${ExitDo}
      ${EndIf}
      nsExec::ExecToStack '"$SYSDIR\taskkill.exe" /F /IM "${EXENAME}"'
      Pop $0
      Pop $2
      Sleep 1000
      IntOp $1 $1 + 1
    ${LoopWhile} $1 < 30
    DetailPrint "$(DataKept)"
  ${EndIf}
  Pop $2
  Pop $1
  Pop $0
FunctionEnd
!macroend
!insertmacro CloseRunningHub ""
!insertmacro CloseRunningHub "un."

Function .onInit
  StrCpy $UpdateMode 0
  ${GetParameters} $R0
  StrCpy $UpdateParams $R0
  ; rc.66 robust substring parse of full command line (GetOptions
  ; behaviour was assumed, never runtime-proven on Windows).
  Push $R0
  Push "/UPDATE"
  Call StrContains
  Pop $R1
  ${If} $R1 != ""
    StrCpy $UpdateMode 1
  ${EndIf}
  ; rc.65: an OLD installed Hub (<=rc.62) launches the bell update
  ; SILENTLY (/S, hidden waiter) — that code cannot be changed after
  ; the fact, and the owner saw the old invisible update. So Setup
  ; itself converts a silent launch OVER AN EXISTING INSTALL into the
  ; visible update window: un-silence, skip welcome/directory/finish,
  ; show "Installing, please wait..." + progress, relaunch, auto-close.
  ; A silent FRESH install (no existing install) stays silent.
  ; rc.72 repair-in-place: a previous install can be broken (owner lost
  ; Uninstall.exe, or the folder was only partly removed) and the owner
  ; then runs Setup by hand. Adopt the recorded install location in EVERY
  ; mode, so this build repairs that same folder instead of leaving a
  ; second copy behind. Setup never launches the old uninstaller: it only
  ; closes the Hub image and overwrites the app files in place.
  ReadRegStr $1 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "InstallLocation"
  ${If} $1 == ""
    StrCpy $1 "$LOCALAPPDATA\Programs\NIKA AI HUB"
  ${EndIf}
  IfFileExists "$1\.nika-ai-hub-install" 0 repair_none
    StrCpy $INSTDIR $1
  repair_none:
  ${If} $UpdateMode == 0
  ${AndIf} ${Silent}
    ReadRegStr $1 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "InstallLocation"
    ${If} $1 == ""
      StrCpy $1 "$LOCALAPPDATA\Programs\NIKA AI HUB"
    ${EndIf}
    IfFileExists "$1\.nika-ai-hub-install" 0 silent_fresh
      StrCpy $UpdateMode 1
      SetSilent normal
      StrCpy $INSTDIR $1
    silent_fresh:
  ${EndIf}
  ${If} $UpdateMode == 1
    SetAutoClose true
    SetDetailsView show
    ; Preserve the owner's installer language (no language dialog in
    ; update mode; without this the section would rewrite it to "en").
    ReadRegDWORD $0 HKCU "Software\NIKA Hub" "InstallerLanguageId"
    ${If} $0 != 0
      StrCpy $LANGUAGE $0
    ${EndIf}
    ; Window first (instfiles page), Hub closes inside the section with
    ; progress visible — owner sees App close, Setup progress, reopen.
  ${Else}
    !insertmacro MUI_LANGDLL_DISPLAY
    Call CloseRunningHub
  ${EndIf}
FunctionEnd

; rc.66: substring search (returns match tail or "").
Function StrContains
  Exch $R2
  Exch
  Exch $R3
  Push $R4
  Push $R5
  Push $R6
  StrLen $R4 $R2
  StrLen $R5 $R3
  StrCpy $R6 0
  loop:
    StrCpy $R1 $R3 $R4 $R6
    ${If} $R1 == $R2
      StrCpy $R1 $R3 "" $R6
      Goto done
    ${EndIf}
    IntOp $R6 $R6 + 1
    ${If} $R6 > $R5
      StrCpy $R1 ""
      Goto done
    ${EndIf}
    Goto loop
  done:
  Pop $R6
  Pop $R5
  Pop $R4
  Pop $R3
  Pop $R2
  Push $R1
FunctionEnd

; rc.66 launch-mode log: provable evidence of mode/flags/window.
Function LogUpdateMode
  Push $0
  Push $1
  StrCpy $1 "no"
  ${If} ${Silent}
    StrCpy $1 "yes"
  ${EndIf}
  FileOpen $0 "$TEMP\nika-hub-update.log" a
  FileWrite $0 "setup version=${APPVERSION} updateMode=$UpdateMode silent=$1 params=$UpdateParams instdir=$INSTDIR$\r$\n"
  FileClose $0
  Pop $1
  Pop $0
FunctionEnd

; rc.66: force Setup window visible+foreground from instfiles PRE,
; after the NSIS dialog exists (GUIInit ran before dialog creation).
; rc.68: owner rc.66->rc.67 saw NO Setup pop-up at all, despite direct
; visible spawn + ShowWindow in GUIInit/instfiles PRE (string-tested
; only, never Windows-proven). Force-show must therefore not depend on
; one early call: restore + topmost-toggle + foreground, repeated at
; GUIInit, instfiles PRE and section start (dialog definitely exists),
; PLUS a Banner topmost pop-up (own window, cannot sit behind the Hub
; or inherit a hidden main-dialog state) for the whole install.
Function ForceShowUpdateWindow
  ${If} $UpdateMode == 1
    System::Call 'user32::ShowWindow(p $HWNDPARENT, i 9)'
    System::Call 'user32::SetWindowPos(p $HWNDPARENT, p -1, i 0, i 0, i 0, i 0, i 0x0043)'
    System::Call 'user32::SetWindowPos(p $HWNDPARENT, p -2, i 0, i 0, i 0, i 0, i 0x0043)'
    System::Call 'user32::SetForegroundWindow(p $HWNDPARENT)'
    BringToFront
  ${EndIf}
FunctionEnd

Function ShowUpdateWindow
  Call LogUpdateMode
  Call ForceShowUpdateWindow
FunctionEnd

; rc.65: old launchers start Setup with a HIDDEN window style, which
; would keep even the un-silenced update window invisible. Force the
; Setup window visible + foreground in update mode.
Function UpdateGUIInit
  Call ForceShowUpdateWindow
FunctionEnd

Function un.onInit
  Call un.CloseRunningHub
FunctionEnd

Section "Install"
  ; rc.68: dialog + instfiles page exist now — force-show again and
  ; raise the Banner pop-up so progress is visible no matter what
  ; window state the launcher/main dialog arrived in.
  Call ForceShowUpdateWindow
  ${If} $UpdateMode == 1
    Banner::show /NOUNLOAD "NIKA Hub update$\r$\nInstalling, please wait..."
  ${EndIf}
  ; Belt and braces: user may have relaunched the Hub from the tray
  ; while sitting on the Welcome/Directory pages.
  Call CloseRunningHub
  SetOutPath "$INSTDIR"
  File /r "${UNPACKED}/*.*"
  ; rc.56: large payload files may ship split as .partNNN (build-cell
  ; mmap limit corrupts makensis on >~12MB inputs; rc.55 shipped zero-byte
  ; payload files and would not open). Reassemble + verify + clean parts.
  ; No-op when payload was not split (normal Windows build).
  !macro Reassemble NAME ID
    IfFileExists "$INSTDIR\${NAME}.part000" 0 reasm_done_${ID}
      DetailPrint "Assembling ${NAME}..."
      nsExec::ExecToStack '"$SYSDIR\cmd.exe" /c copy /b "$INSTDIR\${NAME}.part*" "$INSTDIR\${NAME}" >nul'
      Pop $0
      Pop $2
      Delete "$INSTDIR\${NAME}.part*"
    reasm_done_${ID}:
  !macroend
  !insertmacro Reassemble "NIKA AI HUB.exe" exe
  !insertmacro Reassemble "dxcompiler.dll" dxc
  !insertmacro Reassemble "icudtl.dat" icu
  !insertmacro Reassemble "resources.pak" pak
  IfFileExists "$INSTDIR\${EXENAME}" verify_asar 0
    Banner::destroy
    MessageBox MB_OK|MB_ICONSTOP "NIKA Hub install incomplete: ${EXENAME} missing. Your data is preserved; please run Setup again."
    Abort
  verify_asar:
  IfFileExists "$INSTDIR\resources\app.asar" verify_done 0
    Banner::destroy
    MessageBox MB_OK|MB_ICONSTOP "NIKA Hub install incomplete: app.asar missing. Your data is preserved; please run Setup again."
    Abort
  verify_done:

  ; rc.72: recreate the uninstaller BEFORE registering it, so a broken
  ; previous install (Uninstall.exe missing or corrupt) ends up with a
  ; real file and a registration that points at it. Overwrites any stale
  ; copy; retried once if the first write did not land.
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  IfFileExists "$INSTDIR\Uninstall.exe" uninst_ready 0
    Sleep 500
    WriteUninstaller "$INSTDIR\Uninstall.exe"
    IfFileExists "$INSTDIR\Uninstall.exe" uninst_ready 0
      MessageBox MB_OK|MB_ICONEXCLAMATION "NIKA Hub is installed, but Setup could not create Uninstall.exe in $INSTDIR. Uninstall registration may be incomplete — close any program locking that folder and run Setup again. Your data is preserved."
  uninst_ready:

  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "DisplayVersion" "${APPVERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "Publisher" "${PUBLISHER}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "Comments" "${APPNAME} by ${PUBLISHER} - private gateway for Jael"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "DisplayIcon" "$INSTDIR\${EXENAME}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "URLInfoAbout" "https://otsi.cc"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "EstimatedSize" ${ESTIMATEDSIZE_KB}
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "InstallDate" "${INSTALLDATE}"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "NoRepair" 1
  FileOpen $4 "$INSTDIR\.nika-ai-hub-install" w
  FileWrite $4 "${APPNAME} ${APPVERSION} by ${PUBLISHER}"
  FileClose $4
  ; Chosen installer language -> App first launch adopts it.
  StrCpy $2 "en"
  ${If} $LANGUAGE == 1049
    StrCpy $2 "ru"
  ${ElseIf} $LANGUAGE == 3082
    StrCpy $2 "es"
  ${ElseIf} $LANGUAGE == 1036
    StrCpy $2 "fr"
  ${ElseIf} $LANGUAGE == 1031
    StrCpy $2 "de"
  ${ElseIf} $LANGUAGE == 1046
    StrCpy $2 "pt"
  ${ElseIf} $LANGUAGE == 1025
    StrCpy $2 "ar"
  ${ElseIf} $LANGUAGE == 2052
    StrCpy $2 "zh"
  ${ElseIf} $LANGUAGE == 1081
    StrCpy $2 "hi"
  ${ElseIf} $LANGUAGE == 1130
    StrCpy $2 "yo"
  ${EndIf}
  FileOpen $3 "$INSTDIR\installer-language.txt" w
  FileWrite $3 $2
  FileClose $3
  WriteRegStr HKCU "Software\NIKA Hub" "InstallerLanguage" $2
  WriteRegDWORD HKCU "Software\NIKA Hub" "InstallerLanguageId" $LANGUAGE

  CreateShortcut "$DESKTOP\NIKA Hub.lnk" "$INSTDIR\${EXENAME}" "" "$INSTDIR\${EXENAME}"
  CreateDirectory "$SMPROGRAMS\NIKA Hub"
  CreateShortcut "$SMPROGRAMS\NIKA Hub\NIKA Hub.lnk" "$INSTDIR\${EXENAME}" "" "$INSTDIR\${EXENAME}"
  CreateShortcut "$SMPROGRAMS\NIKA Hub\Uninstall.lnk" "$INSTDIR\Uninstall.exe" "" "$INSTDIR\${EXENAME}"
  ; rc.70: refresh Windows shell/icon cache so a stale duplicate/old
  ; logo cannot survive the upgrade (hidden, best-effort).
  nsExec::ExecToStack '"$SYSDIR\ie4uinit.exe" -show'
  Pop $0
  Pop $2
  ; In-app update runs Setup silently (/S), which skips the finish page
  ; and its "Start now" checkbox — so a silent install must relaunch the
  ; Hub itself, or the App closes for the update and never reopens.
  ; Data lives outside $INSTDIR and is preserved across the upgrade.
  Banner::destroy
  ${If} ${Silent}
  ${OrIf} $UpdateMode == 1
    DetailPrint "Reopening NIKA Hub..."
    Exec '"$INSTDIR\${EXENAME}"'
  ${EndIf}
SectionEnd

Section "Uninstall"
  Call un.CloseRunningHub
  ; Safety: never RMDir /r a folder that is not a NIKA Hub install
  ; (e.g. user pointed Setup at an existing unrelated folder).
  IfFileExists "$INSTDIR\.nika-ai-hub-install" un_marker_ok 0
    MessageBox MB_OK|MB_ICONSTOP "This folder is not a NIKA Hub installation (marker missing). Uninstall stopped; nothing was deleted."
    Abort
  un_marker_ok:
  ; App files only. Owner data (database, vault, Jael token) lives in
  ; the per-user app-data folder and is deliberately NOT deleted here.
  RMDir /r "$INSTDIR"
  Delete "$DESKTOP\NIKA Hub.lnk"
  RMDir /r "$SMPROGRAMS\NIKA Hub"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub"
SectionEnd
