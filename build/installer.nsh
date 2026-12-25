; Additions to the installer made by electron-builder.

!macro customHeader
  !ifdef BUILD_UNINSTALLER
    LangString bbRemoveList 1033 "Also remove your list of dates, history and settings?$\r$\n$\r$\nYour files stay where they are."
    LangString bbRemoveList 1045 "Usunąć także listę terminów, historię i ustawienia?$\r$\n$\r$\nTwoje pliki zostają na swoich miejscach."
    LangString bbRemoveList 2052 "是否同时删除期限列表、历史记录和设置？$\r$\n$\r$\n您的文件会保留在原处。"
    LangString bbRemoveList 1049 "Удалить также список сроков, историю и настройки?$\r$\n$\r$\nВаши файлы останутся на своих местах."
  !endif
!macroend

; Always for the current user, so no administrator rights are needed.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; The app starts in the language chosen here.
!macro customInstall
  StrCpy $R8 "en"
  ${If} $LANGUAGE == 1045
    StrCpy $R8 "pl"
  ${ElseIf} $LANGUAGE == 2052
    StrCpy $R8 "zh-CN"
  ${ElseIf} $LANGUAGE == 1049
    StrCpy $R8 "ru"
  ${EndIf}
  FileOpen $R9 "$INSTDIR\resources\language.txt" w
  FileWrite $R9 $R8
  FileClose $R9
!macroend

!macro customUnInit
  ClearErrors
  FileOpen $R9 "$INSTDIR\resources\language.txt" r
  ${IfNot} ${Errors}
    FileRead $R9 $R8
    FileClose $R9
    ${If} $R8 == "pl"
      StrCpy $LANGUAGE 1045
    ${ElseIf} $R8 == "zh-CN"
      StrCpy $LANGUAGE 2052
    ${ElseIf} $R8 == "ru"
      StrCpy $LANGUAGE 1049
    ${Else}
      StrCpy $LANGUAGE 1033
    ${EndIf}
  ${EndIf}
  ClearErrors
!macroend

; Everything the app added to Windows goes away. An update keeps it.
!macro customUnInstall
  ${IfNot} ${isUpdated}
    DeleteRegKey HKCU "Software\Classes\*\shell\BestBefore"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "BestBefore"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "BestBefore"
    DeleteRegKey HKCU "Software\Classes\CLSID\{7E0B6B55-6C0F-4C0B-9A57-0C6B1C1E5D21}"
    DeleteRegKey HKCU "Software\Classes\AppUserModelId\io.github.bestbefore.desktop"
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$(bbRemoveList)" /SD IDNO IDNO bbKeepList
      RMDir /r "$APPDATA\BestBefore"
    bbKeepList:
  ${EndIf}
!macroend
