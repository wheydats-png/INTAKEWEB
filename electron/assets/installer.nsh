!macro customInstall
  ; Ensure Desktop and Start Menu shortcuts explicitly display the custom BNIS Intake icon
  CreateDirectory "$SMPROGRAMS\DSWD Region XII"
  CreateShortCut "$DESKTOP\BNIS Intake (DSWD XII).lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\resources\icon.ico" 0
  CreateShortCut "$SMPROGRAMS\DSWD Region XII\BNIS Intake (DSWD XII).lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\resources\icon.ico" 0
  CreateShortCut "$SMPROGRAMS\DSWD Region XII\Uninstall BNIS Intake.lnk" "$INSTDIR\${UNINSTALL_FILENAME}" "" "$INSTDIR\resources\icon.ico" 0
!macroend

!macro customUnInstall
  Delete "$DESKTOP\BNIS Intake (DSWD XII).lnk"
  Delete "$SMPROGRAMS\DSWD Region XII\BNIS Intake (DSWD XII).lnk"
  Delete "$SMPROGRAMS\DSWD Region XII\Uninstall BNIS Intake.lnk"
  RMDir "$SMPROGRAMS\DSWD Region XII"
!macroend
