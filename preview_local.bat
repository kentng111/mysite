@echo off
setlocal
cd /d "%~dp0"

echo ==============================
echo  snu site preview
echo  Close this window to stop the preview.
echo ==============================

REM Hugo check (installed with winget, or hugo.exe placed in this folder)
where hugo >nul 2>&1
if errorlevel 1 if not exist "%~dp0hugo.exe" (
  echo.
  echo ERROR: Hugo was not found.
  echo Please see the setup manual, file 02, step 3.
  echo.
  pause
  exit /b 1
)

REM Already running? (port 1313 in use) -> just open the browser, do not start a second one
netstat -ano | findstr /r /c:":1313 .*LISTENING" >nul 2>&1
if not errorlevel 1 (
  echo.
  echo The preview is already running. Opening the browser...
  echo To restart it, close the other black preview window first.
  start "" "http://localhost:1313/"
  timeout /t 5 >nul
  exit /b 0
)

REM Open the browser when the server is ready (waits up to 2 minutes)
start "" /min powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 120;$i++){try{$c=New-Object Net.Sockets.TcpClient;$c.Connect('127.0.0.1',1313);$c.Close();Start-Process 'http://localhost:1313/';break}catch{Start-Sleep -Seconds 1}}"

hugo server --port 1313 --disableFastRender --buildDrafts --poll 700ms

pause
