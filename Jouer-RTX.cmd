@echo off
setlocal
set "chrome=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%chrome%" set "chrome=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not exist "%chrome%" set "chrome=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%chrome%" (echo Chrome introuvable. & pause & exit /b 1)
if not exist "%~dp0dist\index.html" (echo Build introuvable. & pause & exit /b 1)
set "game=%~dp0dist\index.html"
start "" "%chrome%" --no-first-run --no-default-browser-check --user-data-dir="%LocalAppData%\Gravipoulpe\Profil-RTX" --force_high_performance_gpu --force-high-performance-gpu --use-angle=d3d11 --disable-features=SkiaGraphite --start-maximized --kiosk "file:///%game:\=/%?rtx"
