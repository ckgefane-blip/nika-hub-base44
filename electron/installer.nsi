; NIKA Hub — NSIS installer script
; Per-user install ($LOCALAPPDATA\Programs\NIKA AI HUB), no admin needed.
; Build AFTER electron-builder produces dist\win-unpacked (logo already
; embedded in the App exe BEFORE packaging). MUI_ICON must be defined
; BEFORE the MUI2 include or NSIS silently uses its default globe icon.
; NEVER modify the Setup exe after makensis compiles it — any post-edit
; breaks the NSIS integrity CRC and Windows refuses the installer.
; Paths are overridable: makensis -DUNPACKED=... -DOUTFILE=... -DICON=...
; CI compiles this script on every source push to rc77-installer-branding-2
; (.github/workflows/build-windows-installer.yml); docs-only pushes skip it.

Unicode True
; rc.77: the installer/uninstaller carry the brand-book navy+teal mark
; (scripts/installer-branding.mjs): Hub Navy #0B1F33, Signal Teal #17C3AE.
!ifndef ICON
  !define ICON "installer-icon.ico"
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
!define APPVERSION "1.0.0-rc.84"
!define /date INSTALLDATE "%Y%m%d"
; EstimatedSize KB = unpacked payload (measured du -sk win-unpacked); update per release. Standard for all OTSI installers incl. Studio.
!define ESTIMATEDSIZE_KB 370824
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
VIProductVersion "1.0.0.84"
VIFileVersion "1.0.0.84"
VIAddVersionKey "CompanyName" "${PUBLISHER}"
VIAddVersionKey "ProductName" "${APPNAME}"
VIAddVersionKey "FileDescription" "${APPNAME} Setup - private gateway for Jael"
VIAddVersionKey "LegalCopyright" "Copyright (C) ${PUBLISHER}"
VIAddVersionKey "OriginalFilename" "NIKA-AI-HUB-Setup-${APPVERSION}.exe"
VIAddVersionKey "ProductVersion" "${APPVERSION}"
VIAddVersionKey "FileVersion" "${APPVERSION}"

!define MUI_ABORTWARNING
; NIKA Hub brand book: Hub Navy #0B1F33, Signal Teal #17C3AE, white, Cloud
; #F5F8FA, Dark Gray #2A3A4A. The bitmaps are generated from the shipped,
; unmodified wordmark by scripts/installer-branding.mjs, so installer,
; uninstaller and app show one logo.
;   header.bmp / unheader.bmp   150x57  navy strip, reversed logo, teal base line
;   welcome.bmp / unwelcome.bmp 164x314 navy panel, reversed logo, teal rule
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_BITMAP "header.bmp"
; rc.77: the uninstaller gets the same strip instead of NSIS's default art.
!define MUI_HEADERIMAGE_UNBITMAP "unheader.bmp"
!define MUI_WELCOMEFINISHPAGE_BITMAP "welcome.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "unwelcome.bmp"
; Installing/removing page: Dark Gray text on a Cloud details area
; instead of the plain white box (InstallColors <text> <bg>).
!define MUI_INSTFILESPAGE_COLORS "2A3A4A F5F8FA"
; Classic progress bar so the teal fill below is actually honoured by
; Windows (a themed bar ignores the colour message on Win10/11).
!define MUI_INSTFILESPAGE_PROGRESSBAR "smooth colored"
!define MUI_CUSTOMFUNCTION_GUIINIT UpdateGUIInit
; rc.63 /UPDATE mode (bell update, Antigravity-style): Setup window shows
; only "Installing, please wait..." + progress bar, closes the Hub,
; installs, relaunches the Hub, then closes itself. No welcome/directory/
; finish pages, no language dialog. Normal double-click Setup unchanged.
Var UpdateMode
Var UpdateParams
Var CloseResult
Var StageDir
Var BackupDir
Var HadExisting
Var FinaliseFail
Var OldDisplayVersion
Var HadReg
Var FailedDir
Var UniqueSuffix
Var PathCounter
Var RecoverDir
Var OldRegName
Var OldRegPublisher
Var OldRegComments
Var OldRegIcon
Var OldRegUninstall
Var OldRegQuietUninstall
Var OldRegUrl
Var OldRegSize
Var OldRegLocation
Var OldRegDate
Var OldRegNoModify
Var OldRegNoRepair
Var OldLang
Var OldLangId
Var HadLang
!include "FileFunc.nsh"
Function SkipIfUpdate
  ${If} $UpdateMode == 1
    Abort
  ${EndIf}
FunctionEnd
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXENAME}"
!define MUI_FINISHPAGE_RUN_TEXT "$(StartNow)"

; rc.77: branded welcome wording instead of the stock MUI sentence. The
; string is defined for the five release languages below and falls back to
; English (the first loaded language) for the rest.
!define MUI_WELCOMEPAGE_TITLE "$(WelcomeTitle)"
!define MUI_WELCOMEPAGE_TEXT "$(WelcomeText)"
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfUpdate
!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfUpdate
!insertmacro MUI_PAGE_DIRECTORY
!define MUI_PAGE_HEADER_TEXT "Installing, please wait..."
!define MUI_PAGE_HEADER_SUBTEXT "NIKA Hub is updating. Your data, keys and settings are preserved."
; rc.66: force-show from instfiles PRE, after NSIS dialog exists
; (.onGUIInit was too early and hidden launcher state re-hid it).
!define MUI_PAGE_CUSTOMFUNCTION_PRE ShowUpdateWindow
; Teal progress fill on the Cloud details area.
!define MUI_PAGE_CUSTOMFUNCTION_SHOW BrandProgressArea
!insertmacro MUI_PAGE_INSTFILES
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfUpdate
!insertmacro MUI_PAGE_FINISH

; --- Uninstaller: same identity, same controls, honest wording ------------
; rc.77: the uninstaller used to show only the stock NSIS confirm/log/finish
; pages with NSIS's own artwork. It now walks welcome -> confirm -> progress
; -> completion with the NIKA Hub bitmaps, and every page states that the
; owner's data is kept.
!define MUI_UNCONFIRMPAGE_TEXT_TOP "$(UnConfirmTop)"
!insertmacro MUI_UNPAGE_WELCOME
!insertmacro MUI_UNPAGE_CONFIRM
!define MUI_PAGE_CUSTOMFUNCTION_SHOW un.BrandProgressArea
!insertmacro MUI_UNPAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "$(UnFinishTitle)"
!define MUI_FINISHPAGE_TEXT "$(UnFinishText)"
!define MUI_UNFINISHPAGE_NOAUTOCLOSE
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
LangString HubStillRunning ${LANG_ENGLISH} "NIKA Hub is still running and its files are locked. Nothing has been overwritten. Close NIKA Hub (including the system-tray icon), then click Retry. Cancel stops Setup and leaves your current version and data untouched."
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

; rc.77 branded page wording. Defined for English plus the four main release
; languages; every other language falls back to English (the first loaded
; MUI language), so no page is ever blank.
LangString WelcomeTitle ${LANG_ENGLISH} "Welcome to NIKA Hub"
LangString WelcomeTitle ${LANG_RUSSIAN} "Добро пожаловать в NIKA Hub"
LangString WelcomeTitle ${LANG_SPANISHINTERNATIONAL} "Bienvenido a NIKA Hub"
LangString WelcomeTitle ${LANG_FRENCH} "Bienvenue dans NIKA Hub"
LangString WelcomeTitle ${LANG_GERMAN} "Willkommen bei NIKA Hub"
LangString WelcomeText ${LANG_ENGLISH} "This will install NIKA Hub ${APPVERSION} on this computer.$\r$\n$\r$\nNIKA Hub is your private local AI gateway: providers, models and every request stay on this PC.$\r$\n$\r$\nClick Next to continue."
LangString WelcomeText ${LANG_RUSSIAN} "NIKA Hub ${APPVERSION} будет установлен на этот компьютер.$\r$\n$\r$\nNIKA Hub — ваш частный локальный шлюз к ИИ: провайдеры, модели и все запросы остаются на этом ПК.$\r$\n$\r$\nНажмите «Далее», чтобы продолжить."
LangString WelcomeText ${LANG_SPANISHINTERNATIONAL} "NIKA Hub ${APPVERSION} se instalará en este equipo.$\r$\n$\r$\nNIKA Hub es su pasarela de IA local y privada: los proveedores, los modelos y todas las peticiones permanecen en este equipo.$\r$\n$\r$\nHaga clic en Siguiente para continuar."
LangString WelcomeText ${LANG_FRENCH} "NIKA Hub ${APPVERSION} va être installé sur cet ordinateur.$\r$\n$\r$\nNIKA Hub est votre passerelle IA locale et privée : les fournisseurs, les modèles et toutes les requêtes restent sur ce PC.$\r$\n$\r$\nCliquez sur Suivant pour continuer."
LangString WelcomeText ${LANG_GERMAN} "NIKA Hub ${APPVERSION} wird auf diesem Computer installiert.$\r$\n$\r$\nNIKA Hub ist Ihr privates lokales KI-Gateway: Anbieter, Modelle und alle Anfragen bleiben auf diesem PC.$\r$\n$\r$\nKlicken Sie auf Weiter."
LangString UnConfirmTop ${LANG_ENGLISH} "NIKA Hub will be removed from this computer. Your data, provider keys and settings are kept, so a later reinstall continues where you left off."
LangString UnConfirmTop ${LANG_RUSSIAN} "NIKA Hub будет удалён с этого компьютера. Ваши данные, ключи провайдеров и настройки сохраняются, поэтому повторная установка продолжит с того же места."
LangString UnConfirmTop ${LANG_SPANISHINTERNATIONAL} "NIKA Hub se quitará de este equipo. Sus datos, claves de proveedor y ajustes se conservan, de modo que una reinstalación posterior continúa donde lo dejó."
LangString UnConfirmTop ${LANG_FRENCH} "NIKA Hub va être supprimé de cet ordinateur. Vos données, clés de fournisseur et réglages sont conservés : une réinstallation reprendra là où vous en étiez."
LangString UnConfirmTop ${LANG_GERMAN} "NIKA Hub wird von diesem Computer entfernt. Ihre Daten, Anbieterschlüssel und Einstellungen bleiben erhalten, sodass eine spätere Neuinstallation dort fortfährt, wo Sie aufgehört haben."
LangString UnFinishTitle ${LANG_ENGLISH} "NIKA Hub has been removed"
LangString UnFinishTitle ${LANG_RUSSIAN} "NIKA Hub удалён"
LangString UnFinishTitle ${LANG_SPANISHINTERNATIONAL} "NIKA Hub se ha quitado"
LangString UnFinishTitle ${LANG_FRENCH} "NIKA Hub a été supprimé"
LangString UnFinishTitle ${LANG_GERMAN} "NIKA Hub wurde entfernt"
LangString UnFinishText ${LANG_ENGLISH} "NIKA Hub was removed from this computer.$\r$\n$\r$\nYour data, provider keys and settings were kept in your Windows user profile, so installing NIKA Hub again finds them exactly as you left them.$\r$\n$\r$\nClick Finish to close Setup."
LangString UnFinishText ${LANG_RUSSIAN} "NIKA Hub удалён с этого компьютера.$\r$\n$\r$\nВаши данные, ключи провайдеров и настройки сохранены в профиле пользователя Windows, поэтому при повторной установке NIKA Hub найдёт их в том же виде.$\r$\n$\r$\nНажмите «Готово», чтобы закрыть программу установки."
LangString UnFinishText ${LANG_SPANISHINTERNATIONAL} "NIKA Hub se ha quitado de este equipo.$\r$\n$\r$\nSus datos, claves de proveedor y ajustes se conservaron en su perfil de usuario de Windows, de modo que al instalar NIKA Hub de nuevo los encontrará tal como los dejó.$\r$\n$\r$\nHaga clic en Finalizar para cerrar el programa de instalación."
LangString UnFinishText ${LANG_FRENCH} "NIKA Hub a été supprimé de cet ordinateur.$\r$\n$\r$\nVos données, clés de fournisseur et réglages ont été conservés dans votre profil utilisateur Windows : une nouvelle installation de NIKA Hub les retrouvera tels quels.$\r$\n$\r$\nCliquez sur Terminer pour fermer le programme d'installation."
LangString UnFinishText ${LANG_GERMAN} "NIKA Hub wurde von diesem Computer entfernt.$\r$\n$\r$\nIhre Daten, Anbieterschlüssel und Einstellungen wurden in Ihrem Windows-Benutzerprofil behalten; eine erneute Installation von NIKA Hub findet sie unverändert vor.$\r$\n$\r$\nKlicken Sie auf Fertig stellen, um Setup zu schließen."
LangString WelcomeTitle ${LANG_PORTUGUESEBR} "Bem-vindo ao NIKA Hub"
LangString WelcomeText ${LANG_PORTUGUESEBR} "O NIKA Hub ${APPVERSION} será instalado neste computador.$\r$\n$\r$\nO NIKA Hub é o seu gateway local e privado de IA: provedores, modelos e todas as solicitações permanecem neste PC.$\r$\n$\r$\nClique em Avançar para continuar."
LangString UnConfirmTop ${LANG_PORTUGUESEBR} "O NIKA Hub será removido deste computador. Seus dados, chaves de provedor e configurações são mantidos, então uma reinstalação posterior continua de onde você parou."
LangString UnFinishTitle ${LANG_PORTUGUESEBR} "O NIKA Hub foi removido"
LangString UnFinishText ${LANG_PORTUGUESEBR} "O NIKA Hub foi removido deste computador.$\r$\n$\r$\nSeus dados, chaves de provedor e configurações foram mantidos no seu perfil de usuário do Windows, então instalar o NIKA Hub novamente os encontrará como você os deixou.$\r$\n$\r$\nClique em Concluir para fechar o programa de instalação."
LangString WelcomeTitle ${LANG_ARABIC} "مرحبًا بك في NIKA Hub"
LangString WelcomeText ${LANG_ARABIC} "سيتم تثبيت NIKA Hub ${APPVERSION} على هذا الكمبيوتر.$\r$\n$\r$\nNIKA Hub هو بوابتك المحلية والخاصة للذكاء الاصطناعي: المزوّدون والنماذج وكل الطلبات تبقى على هذا الجهاز.$\r$\n$\r$\nاضغط «التالي» للمتابعة."
LangString UnConfirmTop ${LANG_ARABIC} "ستتم إزالة NIKA Hub من هذا الكمبيوتر. يتم الاحتفاظ ببياناتك ومفاتيح المزوّدين وإعداداتك، لذا تستأنف إعادة التثبيت من حيث توقفت."
LangString UnFinishTitle ${LANG_ARABIC} "تمت إزالة NIKA Hub"
LangString UnFinishText ${LANG_ARABIC} "تمت إزالة NIKA Hub من هذا الكمبيوتر.$\r$\n$\r$\nتم الاحتفاظ ببياناتك ومفاتيح المزوّدين وإعداداتك في ملف تعريف مستخدم Windows، لذا سيجدها تثبيت NIKA Hub مرة أخرى كما تركتها.$\r$\n$\r$\nاضغط «إنهاء» لإغلاق برنامج الإعداد."
LangString WelcomeTitle ${LANG_SIMPCHINESE} "欢迎使用 NIKA Hub"
LangString WelcomeText ${LANG_SIMPCHINESE} "即将在此计算机上安装 NIKA Hub ${APPVERSION}。$\r$\n$\r$\nNIKA Hub 是您的本地私有 AI 网关：提供商、模型和所有请求都留在这台电脑上。$\r$\n$\r$\n单击“下一步”继续。"
LangString UnConfirmTop ${LANG_SIMPCHINESE} "将从这台计算机上移除 NIKA Hub。您的数据、提供商密钥和设置会保留，之后重新安装即可从原处继续。"
LangString UnFinishTitle ${LANG_SIMPCHINESE} "NIKA Hub 已移除"
LangString UnFinishText ${LANG_SIMPCHINESE} "NIKA Hub 已从这台计算机上移除。$\r$\n$\r$\n您的数据、提供商密钥和设置已保留在 Windows 用户配置文件中，再次安装 NIKA Hub 时会原样找到它们。$\r$\n$\r$\n单击“完成”关闭安装程序。"
LangString WelcomeTitle ${LANG_HINDI} "NIKA Hub में आपका स्वागत है"
LangString WelcomeText ${LANG_HINDI} "यह NIKA Hub ${APPVERSION} को इस कंप्यूटर पर इंस्टॉल करेगा।$\r$\n$\r$\nNIKA Hub आपका निजी स्थानीय AI गेटवे है: प्रदाता, मॉडल और सभी अनुरोध इसी पीसी पर रहते हैं।$\r$\n$\r$\nजारी रखने के लिए अगला क्लिक करें।"
LangString UnConfirmTop ${LANG_HINDI} "NIKA Hub इस कंप्यूटर से हटाया जाएगा। आपका डेटा, प्रदाता कुंजियाँ और सेटिंग्स सुरक्षित रहती हैं, इसलिए बाद में पुनः इंस्टॉल करने पर वहीं से शुरू होगा जहाँ आपने छोड़ा था।"
LangString UnFinishTitle ${LANG_HINDI} "NIKA Hub हटा दिया गया है"
LangString UnFinishText ${LANG_HINDI} "NIKA Hub इस कंप्यूटर से हटा दिया गया है।$\r$\n$\r$\nआपका डेटा, प्रदाता कुंजियाँ और सेटिंग्स आपके Windows उपयोगकर्ता प्रोफ़ाइल में सुरक्षित रखे गए हैं, इसलिए NIKA Hub दोबारा इंस्टॉल करने पर वे वैसे ही मिलेंगे।$\r$\n$\r$\nसेटअप बंद करने के लिए समाप्त पर क्लिक करें।"
; Yoruba: no verified translation of the new page wording exists, so these
; entries carry the English text rather than an invented one — the page is
; never blank and never wrong.
LangString WelcomeTitle ${LANG_YORUBA} "Welcome to NIKA Hub"
LangString WelcomeText ${LANG_YORUBA} "This will install NIKA Hub ${APPVERSION} on this computer.$\r$\n$\r$\nNIKA Hub is your private local AI gateway: providers, models and every request stay on this PC.$\r$\n$\r$\nClick Next to continue."
LangString UnConfirmTop ${LANG_YORUBA} "NIKA Hub will be removed from this computer. Your data, provider keys and settings are kept, so a later reinstall continues where you left off."
LangString UnFinishTitle ${LANG_YORUBA} "NIKA Hub has been removed"
LangString UnFinishText ${LANG_YORUBA} "NIKA Hub was removed from this computer.$\r$\n$\r$\nYour data, provider keys and settings were kept in your Windows user profile, so installing NIKA Hub again finds them exactly as you left them.$\r$\n$\r$\nClick Finish to close Setup."

; ---------------------------------------------------------------------------
; Upgrade lock fix (rc.7, hardened rc.84): the App closes to the system
; tray, so it is usually still running when Setup starts and Windows
; refuses to overwrite the locked exe ("Unable to open file for writing",
; owner rc.83). Verified install-dir shutdown + staged swap below.
; ---------------------------------------------------------------------------
!macro CloseRunningHub UN
Function ${UN}CloseRunningHub
  Push $0
  Push $1
  Push $2
  ; rc.84 exe-lock fix. Root cause of the rc.83 failure: the old code
  ; force-killed by image name for ~30 s and then proceeded REGARDLESS,
  ; so File /r hit the still-locked exe ("Unable to open file for
  ; writing") with an Abort/Retry/Ignore dialog. Now:
  ;  - close-running-hub.ps1 closes ONLY processes whose executable is
  ;    under $INSTDIR (main exe + Electron helpers), never same-name
  ;    processes elsewhere, never Setup itself, never taskkill /T
  ;    (tree-kill would kill Setup, launched by the Hub, before install);
  ;  - graceful --quit-for-update signal, then WM_CLOSE, then force of
  ;    the verified install-dir PIDs, each with a bounded wait;
  ;  - $CloseResult=0 only when NO install-dir process remains, i.e.
  ;    exe/DLL locks are verifiably released. Callers abort/retry BEFORE
  ;    overwriting or deleting anything when it is 1.
  ; Owner data lives outside $INSTDIR and is never touched here.
  StrCpy $CloseResult 1
  DetailPrint "$(ClosingHub)"
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File "/oname=$PLUGINSDIR\close-running-hub.ps1" "close-running-hub.ps1"
  System::Call 'kernel32::GetCurrentProcessId()i.r1'
  nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\close-running-hub.ps1" -InstallDir "$INSTDIR" -ExeName "${EXENAME}" -ExcludePid $1 -SetupPath "$EXEPATH"'
  Pop $0
  Pop $2
  ${If} $0 == 0
    StrCpy $CloseResult 0
    DetailPrint "$(DataKept)"
  ${Else}
    DetailPrint "NIKA Hub still running ($2). Nothing overwritten yet."
  ${EndIf}
  Pop $2
  Pop $1
  Pop $0
FunctionEnd
Function ${UN}CloseHubWithRetry
  Push $3
  StrCpy $3 0
  close_retry:
  Call ${UN}CloseRunningHub
  ${If} $CloseResult == 0
    Goto close_done
  ${EndIf}
  IntOp $3 $3 + 1
  ${If} ${Silent}
    ${If} $3 < 3
      Sleep 2000
      Goto close_retry
    ${EndIf}
  ${Else}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(HubStillRunning)" IDRETRY close_retry
  ${EndIf}
  ; Still locked: stop BEFORE any overwrite/delete. In update mode put
  ; the old Hub back on screen; it and all owner data are untouched.
  !if "${UN}" == ""
    Banner::destroy
    ${If} $UpdateMode == 1
    ${AndIf} ${FileExists} "$INSTDIR\${EXENAME}"
      Exec '"$INSTDIR\${EXENAME}"'
    ${EndIf}
  !endif
  Abort
  close_done:
  Pop $3
FunctionEnd
!macroend
!insertmacro CloseRunningHub ""
!insertmacro CloseRunningHub "un."

; rc.84 crash recovery (HIGH audit finding): power loss/kill between the
; swap renames (install -> .nika-backup-*, staging -> install) leaves
; $INSTDIR missing/incomplete and the previous install orphaned as a
; sibling backup. On the next Setup launch, before anything else, detect
; that state and restore the backup. A backup is valid only with the
; install marker AND the exe (the .nika-backup note is written after the
; first rename, so a crash may precede it — never require it). The only
; recoverable backup is NEVER deleted here: it is consumed by renaming
; it back, and every failure path aborts with it preserved and named.
; Other backup siblings are left untouched. Stale staging siblings are
; removed only when their marker CONTENT validates as ours and they carry
; no install marker (never on marker existence alone).
Function RecoverInterruptedSwap
  IfFileExists "$RecoverDir\.nika-ai-hub-install" 0 recover_check
  IfFileExists "$RecoverDir\${EXENAME}" recover_complete 0
  recover_check:
  StrCpy $BackupDir ""
  ${GetParent} $RecoverDir $R5
  FindFirst $R7 $R6 "$RecoverDir.nika-backup-*"
  recover_scan:
    StrCmp $R6 "" recover_scan_done
    IfFileExists "$R5\$R6\.nika-ai-hub-install" 0 recover_next
    IfFileExists "$R5\$R6\${EXENAME}" 0 recover_next
      StrCpy $BackupDir "$R5\$R6"
      Goto recover_scan_done
    recover_next:
    FindNext $R7 $R6
    Goto recover_scan
  recover_scan_done:
  FindClose $R7
  StrCmp $BackupDir "" recover_complete
  ; Close anything running from the backup or the incomplete folder so
  ; the restore renames cannot fail on a lock. Failure aborts with the
  ; backup preserved — Setup must not proceed over a missing install.
  StrCpy $INSTDIR $BackupDir
  Call CloseRunningHub
  ${If} $CloseResult != 0
    MessageBox MB_OK|MB_ICONSTOP "A previous update was interrupted and NIKA Hub is still running from the preserved copy at $BackupDir. Close NIKA Hub (including the system-tray icon) and run Setup again. Nothing was deleted."
    Abort
  ${EndIf}
  IfFileExists "$RecoverDir\*.*" 0 recover_rename
    StrCpy $INSTDIR $RecoverDir
    Call CloseRunningHub
    ${If} $CloseResult != 0
      MessageBox MB_OK|MB_ICONSTOP "A previous update was interrupted and files in $RecoverDir are still locked. Your previous version is preserved at $BackupDir. Close NIKA Hub and run Setup again. Nothing was deleted."
      Abort
    ${EndIf}
    ; Incomplete folder renamed aside (never deleted in place) so the
    ; backup can take its place; removed only after restore succeeds.
    System::Call 'kernel32::GetTickCount()i.r9'
    System::Call 'kernel32::GetCurrentProcessId()i.r8'
    StrCpy $FailedDir "$RecoverDir.nika-failed-recovery-$R9-$R8"
    StrCpy $PathCounter 0
    recover_failed_name:
    IfFileExists "$FailedDir\*.*" 0 recover_failed_ok
      IntOp $PathCounter $PathCounter + 1
      StrCpy $FailedDir "$RecoverDir.nika-failed-recovery-$R9-$R8-$PathCounter"
      Goto recover_failed_name
    recover_failed_ok:
    ClearErrors
    Rename "$RecoverDir" "$FailedDir"
    IfErrors 0 recover_rename
      MessageBox MB_OK|MB_ICONSTOP "A previous update was interrupted and Setup could not move the incomplete folder aside. Your previous version is preserved at $BackupDir. Close NIKA Hub and run Setup again. Nothing was deleted."
      Abort
  recover_rename:
  ClearErrors
  Rename "$BackupDir" "$RecoverDir"
  IfErrors 0 recover_restored
    ; Put the incomplete folder back if we moved it; backup stays put.
    IfFileExists "$FailedDir\*.*" 0 recover_abort
      Rename "$FailedDir" "$RecoverDir"
    recover_abort:
    MessageBox MB_OK|MB_ICONSTOP "A previous update was interrupted and Setup could not restore your previous version. It is preserved at $BackupDir and your data is untouched. Close NIKA Hub and run Setup again."
    Abort
  recover_restored:
  Delete "$RecoverDir\.nika-backup"
  IfFileExists "$FailedDir\*.*" 0 recover_staging
    RMDir /r "$FailedDir"
  recover_staging:
  ; Validated stale-staging cleanup: one sibling per run, only when the
  ; marker content is ours and no install marker is present.
  StrCpy $StageDir ""
  FindFirst $R7 $R6 "$RecoverDir.nika-staging-*"
  staging_scan:
    StrCmp $R6 "" staging_scan_done
    IfFileExists "$R5\$R6\.nika-staging" 0 staging_next
    IfFileExists "$R5\$R6\.nika-ai-hub-install" staging_next 0
      StrCpy $StageDir "$R5\$R6"
      Goto staging_scan_done
    staging_next:
    FindNext $R7 $R6
    Goto staging_scan
  staging_scan_done:
  FindClose $R7
  StrCmp $StageDir "" recover_complete
  ClearErrors
  FileOpen $4 "$StageDir\.nika-staging" r
  IfErrors recover_complete
  FileRead $4 $5
  FileClose $4
  Push $5
  Push "NIKA Hub staging"
  Call StrContains
  Pop $5
  StrCmp $5 "" recover_complete
  RMDir /r "$StageDir"
  recover_complete:
FunctionEnd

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
  ; rc.73 repair-in-place: a previous install can be broken (owner lost
  ; Uninstall.exe, or the folder was only partly removed) and the owner
  ; then runs Setup by hand. Adopt the recorded install location in EVERY
  ; mode, so this build repairs that same folder instead of leaving a
  ; second copy behind. Setup never launches the old uninstaller: it only
  ; closes the Hub image and overwrites the app files in place.
  ReadRegStr $1 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "InstallLocation"
  ${If} $1 == ""
    StrCpy $1 "$LOCALAPPDATA\Programs\NIKA AI HUB"
  ${EndIf}
  ; Crash recovery first: an interrupted swap may have left this folder
  ; missing/incomplete with the previous install as a backup sibling.
  StrCpy $RecoverDir $1
  Call RecoverInterruptedSwap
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
    Call CloseHubWithRetry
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
  ; Marker check BEFORE closing any process: pointed at a wrong folder,
  ; the uninstaller must not close that folder's processes then abort.
  IfFileExists "$INSTDIR\.nika-ai-hub-install" un_init_ok 0
    MessageBox MB_OK|MB_ICONSTOP "This folder is not a NIKA Hub installation (marker missing). Uninstall stopped; nothing was closed or deleted."
    Abort
  un_init_ok:
  Call un.CloseHubWithRetry
FunctionEnd

; rc.77: paint the installing / removing page in the installer palette.
; The details area is already Cloud (MUI_INSTFILESPAGE_COLORS); this
; turns the progress fill Signal Teal (#17C3AE) instead of the stock green.
; COLORREF is 0x00BBGGRR, so 17C3AE -> 0x00AEC317, the trough DCE5ED ->
; 0x00EDE5DC and Cloud F5F8FA -> 0x00FAF8F5.
; A themed progress bar on Windows 10/11 ignores PBM_SETBARCOLOR and uses
; the system accent instead; the message is harmless there.
!macro BrandProgressArea UN
Function ${UN}BrandProgressArea
  Push $0
  Push $1
  Push $2
  FindWindow $0 "#32770" "" $HWNDPARENT
  ; A themed progress bar / list view ignores the colour messages, so each
  ; control is un-themed first (SetWindowTheme with empty names), then painted.
  GetDlgItem $1 $0 1004
  System::Call 'uxtheme::SetWindowTheme(p r1, w "", w "")'
  ; PBM_SETBARCOLOR = WM_USER+9 (0x409), PBM_SETBKCOLOR = CCM_SETBKCOLOR (0x2001)
  SendMessage $1 0x409 0 0x00AEC317
  SendMessage $1 0x2001 0 0x00EDE5DC
  ; details list 1016: Dark Gray on the Cloud page colour
  ; LVM_SETBKCOLOR 0x1001, LVM_SETTEXTCOLOR 0x1024, LVM_SETTEXTBKCOLOR 0x1026
  GetDlgItem $2 $0 1016
  System::Call 'uxtheme::SetWindowTheme(p r2, w "", w "")'
  SendMessage $2 0x1001 0 0x00FAF8F5
  SendMessage $2 0x1026 0 0x00FAF8F5
  SendMessage $2 0x1024 0 0x004A3A2A
  ; status line 1006
  GetDlgItem $2 $0 1006
  SetCtlColors $2 "2A3A4A" "F5F8FA"
  Pop $2
  Pop $1
  Pop $0
FunctionEnd
!macroend
!insertmacro BrandProgressArea ""
!insertmacro BrandProgressArea "un."

Section "Install"
  ; rc.68: dialog + instfiles page exist now — force-show again and
  ; raise the Banner pop-up so progress is visible no matter what
  ; window state the launcher/main dialog arrived in.
  Call ForceShowUpdateWindow
  ${If} $UpdateMode == 1
    Banner::show /NOUNLOAD "NIKA Hub update$\r$\nInstalling, please wait..."
  ${EndIf}
  ; Belt and braces: user may have relaunched the Hub from the tray
  ; while sitting on the Welcome/Directory pages. Aborts BEFORE any
  ; overwrite if install-dir processes cannot be verifiably closed.
  Call CloseHubWithRetry
  ; rc.84 staged install: extract + verify in a sibling staging folder,
  ; then swap directories by rename. The running/locked exe is never
  ; overwritten in place, a failed extraction leaves the current install
  ; byte-identical, and a failed swap rolls the old folder back. Owner
  ; data/credentials/settings/database live outside $INSTDIR, untouched.
  ; Unique staging/backup paths per run (tick + Setup PID + counter):
  ; a pre-existing folder is NEVER recursively deleted on the strength
  ; of a marker file alone (rc.84 correction). If the unique name is
  ; somehow taken, pick another; leave whatever was there untouched.
  System::Call 'kernel32::GetTickCount()i.r9'
  System::Call 'kernel32::GetCurrentProcessId()i.r8'
  StrCpy $UniqueSuffix "$R9-$R8"
  StrCpy $PathCounter 0
  stage_name:
  StrCpy $StageDir "$INSTDIR.nika-staging-$UniqueSuffix"
  ${If} $PathCounter > 0
    StrCpy $StageDir "$StageDir-$PathCounter"
  ${EndIf}
  IfFileExists "$StageDir\*.*" 0 stage_name_ok
    IntOp $PathCounter $PathCounter + 1
    Goto stage_name
  stage_name_ok:
  StrCpy $PathCounter 0
  backup_name:
  StrCpy $BackupDir "$INSTDIR.nika-backup-$UniqueSuffix"
  ${If} $PathCounter > 0
    StrCpy $BackupDir "$BackupDir-$PathCounter"
  ${EndIf}
  IfFileExists "$BackupDir\*.*" 0 backup_name_ok
    IntOp $PathCounter $PathCounter + 1
    Goto backup_name
  backup_name_ok:
  ; Capture prior registration so a finalisation rollback restores it
  ; exactly (version string included), not just the folder.
  StrCpy $HadReg 0
  ReadRegStr $OldDisplayVersion HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "DisplayVersion"
  ReadRegStr $OldRegName HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "DisplayName"
  ReadRegStr $OldRegPublisher HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "Publisher"
  ReadRegStr $OldRegComments HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "Comments"
  ReadRegStr $OldRegIcon HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "DisplayIcon"
  ReadRegStr $OldRegUninstall HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "UninstallString"
  ReadRegStr $OldRegQuietUninstall HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "QuietUninstallString"
  ReadRegStr $OldRegUrl HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "URLInfoAbout"
  ReadRegDWORD $OldRegSize HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "EstimatedSize"
  ReadRegStr $OldRegLocation HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "InstallLocation"
  ReadRegStr $OldRegDate HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "InstallDate"
  ReadRegDWORD $OldRegNoModify HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "NoModify"
  ReadRegDWORD $OldRegNoRepair HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "NoRepair"
  ReadRegStr $OldLang HKCU "Software\NIKA Hub" "InstallerLanguage"
  ReadRegDWORD $OldLangId HKCU "Software\NIKA Hub" "InstallerLanguageId"
  StrCpy $HadLang 0
  ${If} $OldLang != ""
    StrCpy $HadLang 1
  ${EndIf}
  ${If} $OldRegName != ""
    StrCpy $HadReg 1
  ${EndIf}
  ${GetParent} $INSTDIR $R8
  CreateDirectory "$R8"
  CreateDirectory "$StageDir"
  ClearErrors
  FileOpen $4 "$StageDir\.nika-staging" w
  IfErrors stage_create_failed
  FileWrite $4 "NIKA Hub staging ${APPVERSION} $UniqueSuffix"
  FileClose $4
  Goto stage_created
  stage_create_failed:
    Banner::destroy
    MessageBox MB_OK|MB_ICONSTOP "Setup could not create its staging folder $StageDir. Nothing was overwritten; your current version and data are untouched."
    ${If} $UpdateMode == 1
    ${AndIf} ${FileExists} "$INSTDIR\${EXENAME}"
      Exec '"$INSTDIR\${EXENAME}"'
    ${EndIf}
    Abort
  stage_created:
  SetOutPath "$StageDir"
  File /r "${UNPACKED}/*.*"
  ; rc.56: large payload files may ship split as .partNNN (build-cell
  ; mmap limit corrupts makensis on >~12MB inputs; rc.55 shipped zero-byte
  ; payload files and would not open). Reassemble + verify + clean parts.
  ; No-op when payload was not split (normal Windows build).
  !macro Reassemble NAME ID
    IfFileExists "$StageDir\${NAME}.part000" 0 reasm_done_${ID}
      DetailPrint "Assembling ${NAME}..."
      nsExec::ExecToStack '"$SYSDIR\cmd.exe" /c copy /b "$StageDir\${NAME}.part*" "$StageDir\${NAME}" >nul'
      Pop $0
      Pop $2
      Delete "$StageDir\${NAME}.part*"
    reasm_done_${ID}:
  !macroend
  !insertmacro Reassemble "NIKA AI HUB.exe" exe
  !insertmacro Reassemble "dxcompiler.dll" dxc
  !insertmacro Reassemble "icudtl.dat" icu
  !insertmacro Reassemble "resources.pak" pak
  ; Staged payload must be complete AND non-empty before any swap; a
  ; zero-byte exe/asar (rc.55 class) aborts with the old install intact.
  !macro VerifyStaged REL ID
    IfFileExists "$StageDir\${REL}" staged_exists_${ID} 0
      Goto staged_bad
    staged_exists_${ID}:
    ClearErrors
    FileOpen $4 "$StageDir\${REL}" r
    IfErrors staged_bad
    FileSeek $4 0 END $5
    FileClose $4
    ${If} $5 == 0
      Goto staged_bad
    ${EndIf}
  !macroend
  !insertmacro VerifyStaged "${EXENAME}" exe
  !insertmacro VerifyStaged "resources\app.asar" asar
  IfFileExists "$StageDir\.nika-staging" staged_ok 0
  staged_bad:
    RMDir /r "$StageDir"
    Banner::destroy
    MessageBox MB_OK|MB_ICONSTOP "NIKA Hub install incomplete: the staged payload failed verification. Your current version and data are untouched; please run Setup again."
    ${If} $UpdateMode == 1
    ${AndIf} ${FileExists} "$INSTDIR\${EXENAME}"
      Exec '"$INSTDIR\${EXENAME}"'
    ${EndIf}
    Abort
  staged_ok:
  Delete "$StageDir\.nika-staging"
  ; CRITICAL (owner acceptance rc.84): SetOutPath "$StageDir" above made
  ; the staging folder Setup's own current directory, and Windows refuses
  ; to rename a process's cwd — old->backup succeeded, staging->install
  ; then failed deterministically ("could not move the new version into
  ; place and rolled back"). Move cwd to the parent folder before swap.
  ${GetParent} $INSTDIR $R8
  SetOutPath "$R8"
  ; Swap: current install -> backup, staging -> install. Directory rename
  ; is the lock probe: if anything still holds the old folder open, the
  ; first rename fails and we abort with the old install untouched
  ; (one close-and-retry first), never an Ignore-the-exe dialog.
  StrCpy $HadExisting 0
  IfFileExists "$INSTDIR\*.*" 0 swap_fresh
    StrCpy $HadExisting 1
    ClearErrors
    Rename "$INSTDIR" "$BackupDir"
    IfErrors 0 swap_moved
    Call CloseRunningHub
    ClearErrors
    Rename "$INSTDIR" "$BackupDir"
    IfErrors 0 swap_moved
    RMDir /r "$StageDir"
    Banner::destroy
    MessageBox MB_OK|MB_ICONSTOP "NIKA Hub files are still locked, so Setup stopped before overwriting anything. Your current version and data are untouched. Close NIKA Hub (including the system-tray icon) and run Setup again."
    ${If} $UpdateMode == 1
    ${AndIf} ${FileExists} "$INSTDIR\${EXENAME}"
      Exec '"$INSTDIR\${EXENAME}"'
    ${EndIf}
    Abort
    swap_moved:
    FileOpen $4 "$BackupDir\.nika-backup" w
    FileWrite $4 "NIKA Hub previous install $UniqueSuffix, kept until finalisation verified"
    FileClose $4
  swap_fresh:
  ; Bounded retries: antivirus/indexer may briefly hold freshly extracted
  ; files. Capture the Windows error code for the details log.
  StrCpy $PathCounter 0
  swap_stage_retry:
  ClearErrors
  Rename "$StageDir" "$INSTDIR"
  IfErrors 0 swap_done
  System::Call 'kernel32::GetLastError()i.r6'
  IntOp $PathCounter $PathCounter + 1
  DetailPrint "Staging rename attempt $PathCounter failed (Windows error $6): $StageDir -> $INSTDIR"
  ${If} $PathCounter < 5
    Sleep 1000
    Goto swap_stage_retry
  ${EndIf}
    ; Roll back: restore the previous install folder exactly as it was.
    ; Verify the restore before deleting staging or claiming untouched.
    ${If} $HadExisting == 1
      ClearErrors
      Rename "$BackupDir" "$INSTDIR"
      IfErrors 0 rollback_ok
      Banner::destroy
      MessageBox MB_OK|MB_ICONSTOP "Setup could not move the new version into place, and could not restore the previous folder automatically. Your previous version is preserved at $BackupDir, the new version at $StageDir, and your data is untouched. Close NIKA Hub and run Setup again; delete nothing."
      Abort
      rollback_ok:
    ${EndIf}
    RMDir /r "$StageDir"
    Banner::destroy
    MessageBox MB_OK|MB_ICONSTOP "Setup could not move the new version into place (Windows error $6) and rolled back. Your previous version and data are untouched; please run Setup again."
    ${If} $UpdateMode == 1
    ${AndIf} ${FileExists} "$INSTDIR\${EXENAME}"
      Exec '"$INSTDIR\${EXENAME}"'
    ${EndIf}
    Abort
  swap_done:
  SetOutPath "$INSTDIR"
  ; FINALISATION (rc.84 correction): $BackupDir is KEPT until every
  ; critical step below succeeds — exe/app.asar verification in place,
  ; Uninstall.exe creation, install marker, essential registration
  ; (written AND read back). Any failure restores the previous install
  ; and registration; the backup is deleted only once the new install
  ; is fully finalised. Owner data is outside $INSTDIR throughout.
  StrCpy $FinaliseFail ""
  IfFileExists "$INSTDIR\${EXENAME}" fin_exe_ok 0
    StrCpy $FinaliseFail "executable missing after swap"
    Goto finalise_failed
  fin_exe_ok:
  IfFileExists "$INSTDIR\resources\app.asar" fin_asar_ok 0
    StrCpy $FinaliseFail "app.asar missing after swap"
    Goto finalise_failed
  fin_asar_ok:
  ; rc.73: recreate the uninstaller BEFORE registering it, so a broken
  ; previous install (Uninstall.exe missing or corrupt) ends up with a
  ; real file and a registration that points at it. Retried once; a
  ; second failure is now a finalisation failure (rollback), not a
  ; warning that leaves a half-registered install.
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  IfFileExists "$INSTDIR\Uninstall.exe" uninst_ready 0
    Sleep 500
    WriteUninstaller "$INSTDIR\Uninstall.exe"
    IfFileExists "$INSTDIR\Uninstall.exe" uninst_ready 0
      StrCpy $FinaliseFail "Uninstall.exe could not be created"
      Goto finalise_failed
  uninst_ready:
  ClearErrors
  FileOpen $4 "$INSTDIR\.nika-ai-hub-install" w
  IfErrors fin_marker_failed
  FileWrite $4 "${APPNAME} ${APPVERSION} by ${PUBLISHER}"
  FileClose $4
  IfFileExists "$INSTDIR\.nika-ai-hub-install" fin_marker_ok 0
  fin_marker_failed:
    StrCpy $FinaliseFail "installation marker could not be created"
    Goto finalise_failed
  fin_marker_ok:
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
  ; Read back the essential registration; a silent registry failure must
  ; not be reported as a successful install.
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "DisplayVersion"
  ReadRegStr $1 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "InstallLocation"
  ReadRegStr $2 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "UninstallString"
  ${If} $0 != "${APPVERSION}"
  ${OrIf} $1 != "$INSTDIR"
  ${OrIf} $2 == ""
    StrCpy $FinaliseFail "uninstall registration could not be verified"
    Goto finalise_failed
  ${EndIf}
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
  ; Language persistence is critical finalisation: file + registry are
  ; written AND read back before the backup may be deleted.
  ClearErrors
  FileOpen $3 "$INSTDIR\installer-language.txt" w
  IfErrors fin_lang_failed
  FileWrite $3 $2
  FileClose $3
  WriteRegStr HKCU "Software\NIKA Hub" "InstallerLanguage" $2
  WriteRegDWORD HKCU "Software\NIKA Hub" "InstallerLanguageId" $LANGUAGE
  ClearErrors
  FileOpen $3 "$INSTDIR\installer-language.txt" r
  IfErrors fin_lang_failed
  FileRead $3 $0
  FileClose $3
  ReadRegStr $1 HKCU "Software\NIKA Hub" "InstallerLanguage"
  ${If} $0 != $2
  ${OrIf} $1 != $2
    Goto fin_lang_failed
  ${EndIf}
  Goto fin_lang_ok
  fin_lang_failed:
    StrCpy $FinaliseFail "installer language could not be saved and verified"
    Goto finalise_failed
  fin_lang_ok:
  ; Shortcuts are explicitly NON-CRITICAL: verified and reported, but a
  ; shortcut failure (e.g. redirected Desktop) never rolls back a working
  ; install. The warning is shown in the details log before backup removal.
  ClearErrors
  CreateShortcut "$DESKTOP\NIKA Hub.lnk" "$INSTDIR\${EXENAME}" "" "$INSTDIR\${EXENAME}"
  CreateDirectory "$SMPROGRAMS\NIKA Hub"
  CreateShortcut "$SMPROGRAMS\NIKA Hub\NIKA Hub.lnk" "$INSTDIR\${EXENAME}" "" "$INSTDIR\${EXENAME}"
  CreateShortcut "$SMPROGRAMS\NIKA Hub\Uninstall.lnk" "$INSTDIR\Uninstall.exe" "" "$INSTDIR\${EXENAME}"
  IfErrors 0 shortcuts_ok
    DetailPrint "Warning (non-critical): some shortcuts could not be created."
  shortcuts_ok:
  IfFileExists "$SMPROGRAMS\NIKA Hub\NIKA Hub.lnk" shortcuts_verified 0
    DetailPrint "Warning (non-critical): Start-menu shortcut not verified."
  shortcuts_verified:
  ; rc.70: refresh Windows shell/icon cache so a stale duplicate/old
  ; logo cannot survive the upgrade (hidden, best-effort).
  nsExec::ExecToStack '"$SYSDIR\ie4uinit.exe" -show'
  Pop $0
  Pop $2
  ; Fully finalised: only NOW may the previous installation be removed
  ; (reboot-ok if a scanner still holds a file in it).
  ${If} $HadExisting == 1
    Delete "$BackupDir\.nika-backup"
    RMDir /r /REBOOTOK "$BackupDir"
  ${EndIf}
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
  Goto install_done
  finalise_failed:
  ; Restore the previous installation and registration. The new folder
  ; is renamed aside first (never deleted in place), the backup renamed
  ; back, prior registration rewritten, and only then is the failed
  ; folder removed. If a rename itself fails, the backup is KEPT and
  ; its path reported — nothing is silently discarded.
  Banner::destroy
  DetailPrint "Finalisation failed: $FinaliseFail. Restoring previous version..."
  ; cwd must leave $INSTDIR before renaming/removing it (see swap note).
  ${GetParent} $INSTDIR $R8
  SetOutPath "$R8"
  ${If} $HadExisting == 1
    StrCpy $PathCounter 0
    failed_name:
    StrCpy $FailedDir "$INSTDIR.nika-failed-$UniqueSuffix"
    ${If} $PathCounter > 0
      StrCpy $FailedDir "$FailedDir-$PathCounter"
    ${EndIf}
    IfFileExists "$FailedDir\*.*" 0 failed_name_ok
      IntOp $PathCounter $PathCounter + 1
      Goto failed_name
    failed_name_ok:
    ClearErrors
    Rename "$INSTDIR" "$FailedDir"
    IfErrors 0 fin_moved_aside
      MessageBox MB_OK|MB_ICONSTOP "Setup could not finish ($FinaliseFail) and could not move the incomplete install aside. Your previous version is preserved at $BackupDir and your data is untouched. Close NIKA Hub and run Setup again."
      Abort
    fin_moved_aside:
    ClearErrors
    Rename "$BackupDir" "$INSTDIR"
    IfErrors 0 fin_restored
      Rename "$FailedDir" "$INSTDIR"
      MessageBox MB_OK|MB_ICONSTOP "Setup could not finish ($FinaliseFail) and could not restore the previous folder. It is preserved at $BackupDir and your data is untouched. Close NIKA Hub and run Setup again."
      Abort
    fin_restored:
    Delete "$INSTDIR\.nika-backup"
    RMDir /r "$FailedDir"
  ${Else}
    ; Fresh install that failed finalisation: remove the incomplete
    ; folder this run swapped in, leaving no partial installation.
    RMDir /r "$INSTDIR"
  ${EndIf}
  ${If} $HadReg == 1
    ; Full prior registration restored, not just version/location/string.
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "DisplayName" "$OldRegName"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "DisplayVersion" "$OldDisplayVersion"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "Publisher" "$OldRegPublisher"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "Comments" "$OldRegComments"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "DisplayIcon" "$OldRegIcon"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "UninstallString" "$OldRegUninstall"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "QuietUninstallString" "$OldRegQuietUninstall"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "URLInfoAbout" "$OldRegUrl"
    WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "EstimatedSize" $OldRegSize
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "InstallLocation" "$OldRegLocation"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "InstallDate" "$OldRegDate"
    WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "NoModify" $OldRegNoModify
    WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub" "NoRepair" $OldRegNoRepair
  ${Else}
    DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub"
  ${EndIf}
  ${If} $HadLang == 1
    WriteRegStr HKCU "Software\NIKA Hub" "InstallerLanguage" "$OldLang"
    WriteRegDWORD HKCU "Software\NIKA Hub" "InstallerLanguageId" $OldLangId
  ${Else}
    DeleteRegValue HKCU "Software\NIKA Hub" "InstallerLanguage"
    DeleteRegValue HKCU "Software\NIKA Hub" "InstallerLanguageId"
  ${EndIf}
  MessageBox MB_OK|MB_ICONSTOP "Setup could not finish ($FinaliseFail), so it restored your previous version. Your data, keys and settings are untouched. Please run Setup again."
  ${If} $UpdateMode == 1
  ${AndIf} ${FileExists} "$INSTDIR\${EXENAME}"
    Exec '"$INSTDIR\${EXENAME}"'
  ${EndIf}
  Abort
  install_done:
SectionEnd

Section "Uninstall"
  ; Safety first: never close processes in, or RMDir /r, a folder that
  ; is not a NIKA Hub install (marker verified before any close).
  IfFileExists "$INSTDIR\.nika-ai-hub-install" un_marker_ok 0
    MessageBox MB_OK|MB_ICONSTOP "This folder is not a NIKA Hub installation (marker missing). Uninstall stopped; nothing was closed or deleted."
    Abort
  un_marker_ok:
  Call un.CloseHubWithRetry
  ; App files only. Owner data (database, vault, Jael token) lives in
  ; the per-user app-data folder and is deliberately NOT deleted here.
  RMDir /r "$INSTDIR"
  Delete "$DESKTOP\NIKA Hub.lnk"
  RMDir /r "$SMPROGRAMS\NIKA Hub"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NIKA Hub"
SectionEnd
