@echo off
rem Builds "Broom Maker.exe" with the compiler that comes with Windows.
cd /d "%~dp0"
if not exist icon.ico powershell -NoProfile -ExecutionPolicy Bypass -File icon.ps1
"%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /win32icon:icon.ico /win32manifest:app.manifest /r:lib\Microsoft.Web.WebView2.Core.dll /res:lib\Microsoft.Web.WebView2.Core.dll,core /res:lib\WebView2Loader.dll,loader /res:icon.ico,icon /out:"..\Broom Maker.exe" app.cs
