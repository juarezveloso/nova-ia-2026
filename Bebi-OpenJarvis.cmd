@echo off
setlocal DisableDelayedExpansion
cd /d "%USERPROFILE%"
set "JARVIS_CLI="
set "BEBI_JARVIS_DIR=%OPENJARVIS_HOME%"
if not defined BEBI_JARVIS_DIR set "BEBI_JARVIS_DIR=%LOCALAPPDATA%\OpenJarvis"
if exist "%BEBI_JARVIS_DIR%\src\.venv\Scripts\jarvis.exe" set "JARVIS_CLI=%BEBI_JARVIS_DIR%\src\.venv\Scripts\jarvis.exe"
if not defined JARVIS_CLI for %%F in (jarvis.exe jarvis.cmd) do if not "%%~$PATH:F"=="" set "JARVIS_CLI=%%~$PATH:F"
if not defined JARVIS_CLI (
  echo OpenJarvis CLI nao encontrado. Instale e configure o OpenJarvis e o Ollama primeiro.
  echo https://github.com/open-jarvis/OpenJarvis
  pause
  exit /b 1
)
set "OPENJARVIS_API_KEY="
for /f %%K in ('powershell.exe -NoProfile -NonInteractive -Command "[guid]::NewGuid().ToString('N')"') do set "OPENJARVIS_API_KEY=%%K"
if not defined OPENJARVIS_API_KEY (
  echo Falha ao criar a chave da sessao. Servidor nao iniciado.
  pause
  exit /b 1
)
set "OPENJARVIS_CORS_ORIGINS=https://juarezveloso.github.io"
echo Bebi - OpenJarvis / conexao apenas neste PC
echo Cole a chave abaixo no painel OpenJarvis da Bebi. Nao a envie no chat.
echo %OPENJARVIS_API_KEY%
echo Mantenha esta janela aberta. Use Ctrl+C para sair.
if /i "%JARVIS_CLI:~-4%"==".cmd" (
  call "%JARVIS_CLI%" serve --host 127.0.0.1 --port 8000 --engine ollama --agent simple
) else (
  "%JARVIS_CLI%" serve --host 127.0.0.1 --port 8000 --engine ollama --agent simple
)
if errorlevel 1 pause
endlocal
