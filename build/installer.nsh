; Offers HeronCAD in "Open with" and Default apps for DWG and DXF.
; Deliberately does not use electron-builder's fileAssociations: that also writes the default value of .dwg and .dxf,
; which would take the files away from AutoCAD. Choosing the default stays with the user.
!macro heronType EXT NAME
  WriteRegStr SHELL_CONTEXT "Software\Classes\HeronCAD.${EXT}" "" "${NAME}"
  WriteRegStr SHELL_CONTEXT "Software\Classes\HeronCAD.${EXT}\DefaultIcon" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\HeronCAD.${EXT}\shell\open" "FriendlyAppName" "HeronCAD"
  WriteRegStr SHELL_CONTEXT "Software\Classes\HeronCAD.${EXT}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  WriteRegNone SHELL_CONTEXT "Software\Classes\.${EXT}\OpenWithProgids" "HeronCAD.${EXT}"
  WriteRegStr SHELL_CONTEXT "Software\HeronCAD\Capabilities\FileAssociations" ".${EXT}" "HeronCAD.${EXT}"
!macroend

!macro customInstall
  WriteRegStr SHELL_CONTEXT "Software\HeronCAD\Capabilities" "ApplicationName" "HeronCAD"
  WriteRegStr SHELL_CONTEXT "Software\HeronCAD\Capabilities" "ApplicationDescription" "2D drafting for DWG and DXF drawings"
  !insertmacro heronType "dwg" "DWG drawing"
  !insertmacro heronType "dxf" "DXF drawing"
  WriteRegStr SHELL_CONTEXT "Software\RegisteredApplications" "HeronCAD" "Software\HeronCAD\Capabilities"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

; Removes only what customInstall wrote. The .dwg and .dxf keys are left alone because other programs keep values there.
!macro customUnInstall
  DeleteRegValue SHELL_CONTEXT "Software\RegisteredApplications" "HeronCAD"
  DeleteRegKey SHELL_CONTEXT "Software\HeronCAD\Capabilities"
  DeleteRegKey /ifempty SHELL_CONTEXT "Software\HeronCAD"
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.dwg\OpenWithProgids" "HeronCAD.dwg"
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.dxf\OpenWithProgids" "HeronCAD.dxf"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\HeronCAD.dwg"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\HeronCAD.dxf"
!macroend
