@echo off
setlocal DisableDelayedExpansion
cd /d "%USERPROFILE%"
for %%F in (jarvis.exe) do set "JARVIS_CLI=%%~$PATH:F"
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
"%JARVIS_CLI%" serve --host 127.0.0.1 --port 8000 --engine ollama --agent simple
if errorlevel 1 pause
endlocal
