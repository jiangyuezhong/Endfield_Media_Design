@echo off
net session >nul 2>&1
if errorlevel 1 (
  echo Please right-click this file and choose "Run as administrator".
  pause
  exit /b 1
)
echo Opening Windows Firewall ports for EFMD...
netsh advfirewall firewall delete rule name="EFMD Archive UDP 45888" >nul 2>&1
netsh advfirewall firewall delete rule name="EFMD Archive HTTP" >nul 2>&1
netsh advfirewall firewall add rule name="EFMD Archive UDP 45888" dir=in action=allow protocol=UDP localport=45888
netsh advfirewall firewall add rule name="EFMD Archive HTTP" dir=in action=allow protocol=TCP localport=8787-8797
echo.
echo Opened TCP 8787-8797 and UDP 45888. Press any key to close.
pause
