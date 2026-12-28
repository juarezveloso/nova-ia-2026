# Assistente local da Bebi para Windows 10 e 11. Sem servidor nem administrador.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$chave = 'HKCU:\Software\Classes\bebi-pc'
$chaveComando = Join-Path $chave 'shell\open\command'
$pasta = Join-Path $env:LOCALAPPDATA 'BebiPC'
$instalado = Join-Path $pasta 'bebi-pc.ps1'
$windowsPowerShell = Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe'
$registro = '"{0}" -NoProfile -ExecutionPolicy RemoteSigned -File "{1}" "%1"' -f $windowsPowerShell, $instalado

function Confirmar([string]$texto) {
    return [System.Windows.Forms.MessageBox]::Show(
        $texto, 'Bebi PC', 'YesNo', 'Question', 'Button2'
    ) -eq 'Yes'
}

function Informar([string]$texto, [string]$icone = 'Information') {
    [void][System.Windows.Forms.MessageBox]::Show($texto, 'Bebi PC', 'OK', $icone)
}

function AbrirInstalado([string]$relativo) {
    foreach ($base in @($env:ProgramFiles, ${env:ProgramFiles(x86)}, (Join-Path $env:LOCALAPPDATA 'Programs'), $env:LOCALAPPDATA)) {
        if (!$base) { continue }
        $executavel = Join-Path $base $relativo
        if (Test-Path -LiteralPath $executavel -PathType Leaf) {
            Start-Process -FilePath $executavel
            return $true
        }
    }
    return $false
}

function AbrirDoMenu([string]$nome, [switch]$OutlookNovo) {
    if (!(Get-Command Get-StartApps -ErrorAction SilentlyContinue)) { return $false }
    $apps = @(Get-StartApps)
    if ($OutlookNovo) {
        $alvos = @($apps | Where-Object { $_.AppID -like 'Microsoft.OutlookForWindows_8wekyb3d8bbwe!*' })
    } else {
        $alvos = @($apps | Where-Object { $_.Name -eq $nome })
    }
    if ($alvos.Count -ne 1) { return $false }
    $idApp = [string]$alvos[0].AppID
    if ($idApp -notmatch '\A[\w.{}! -]+\z') { return $false }
    Start-Process -FilePath (Join-Path $env:windir 'explorer.exe') -ArgumentList ('"shell:AppsFolder\{0}"' -f $idApp)
    return $true
}

function IniciarOutlook {
    # O registro do Office tambem cobre instalacoes em pastas personalizadas.
    foreach ($raiz in @('HKLM:\SOFTWARE', 'HKLM:\SOFTWARE\WOW6432Node')) {
        $chaveOffice = "$raiz\Microsoft\Windows\CurrentVersion\App Paths\OUTLOOK.EXE"
        if (!(Test-Path -LiteralPath $chaveOffice)) { continue }
        try {
            $exe = ([string](Get-Item -LiteralPath $chaveOffice).GetValue('')).Trim('"')
            if ($exe -match '^[A-Za-z]:\\.*\\OUTLOOK\.EXE\z' -and (Test-Path -LiteralPath $exe -PathType Leaf)) {
                Start-Process -FilePath $exe -ArgumentList '/recycle'
                return $true
            }
        } catch { Write-Warning $_.Exception.Message }
    }
    foreach ($caminho in @('Microsoft Office\root\Office16\OUTLOOK.EXE', 'Microsoft Office\Office16\OUTLOOK.EXE')) {
        try {
            if (AbrirInstalado $caminho) { return $true }
        } catch { Write-Warning $_.Exception.Message }
    }
    foreach ($novo in @($true, $false)) {
        try {
            if (AbrirDoMenu -nome 'Outlook' -OutlookNovo:$novo) { return $true }
        } catch { Write-Warning $_.Exception.Message }
    }
    return $false
}

function AbrirOutlook {
    if (IniciarOutlook) {
        $sessao = [System.Diagnostics.Process]::GetCurrentProcess().SessionId
        for ($i = 0; $i -lt 20; $i++) {
            $janelas = Get-Process -Name OUTLOOK,olk -ErrorAction SilentlyContinue |
                Where-Object { $_.SessionId -eq $sessao -and $_.MainWindowHandle -ne [IntPtr]::Zero }
            if ($janelas) { return }
            Start-Sleep -Milliseconds 500
        }
        if (!(Confirmar 'Nao detectei uma janela do Outlook em 10 segundos. Abrir o Outlook no navegador?')) { return }
    }
    Start-Process 'https://outlook.office.com/mail/'
}

try {
    if ($args.Count -eq 0) {
        if ((Test-Path -LiteralPath $chave) -and
            (!(Test-Path -LiteralPath $chaveComando) -or (Get-Item -LiteralPath $chaveComando).GetValue('') -cne $registro)) {
            throw 'O protocolo bebi-pc pertence a outro aplicativo.'
        }
        if (!(Confirmar 'Instalar ou atualizar o assistente local da Bebi para sua conta?')) { return }
        New-Item -ItemType Directory -Path $pasta -Force | Out-Null
        if ($PSCommandPath -ne $instalado) { Copy-Item -LiteralPath $PSCommandPath -Destination $instalado -Force }
        New-Item -Path $chaveComando -Force | Out-Null
        Set-Item -LiteralPath $chave -Value 'URL:Bebi PC'
        New-ItemProperty -LiteralPath $chave -Name 'URL Protocol' -Value '' -PropertyType String -Force | Out-Null
        Set-Item -LiteralPath $chaveComando -Value $registro
        if (Confirmar 'Bebi PC 2026.54 instalado. Abrir o Outlook agora para testar?') {
            AbrirOutlook
        }
        return
    }

    if ($args.Count -ne 1) { return }
    if ($args[0] -ceq '-Remover') {
        if ((Test-Path -LiteralPath $chaveComando) -and (Get-Item -LiteralPath $chaveComando).GetValue('') -ceq $registro -and
            (Confirmar 'Desativar o protocolo da Bebi para sua conta?')) {
            Remove-Item -LiteralPath $chave -Recurse
            if (Test-Path -LiteralPath $instalado) { Remove-Item -LiteralPath $instalado }
            Informar 'Assistente local removido.'
        }
        return
    }
    $pedido = [string]$args[0]
    if ($pedido.Length -le 260 -and $pedido -cmatch '\Abebi-pc://executar/aplicativo/([a-zA-Z0-9% -]+)/?\z') {
        $nome = [Uri]::UnescapeDataString($Matches[1])
        if ($nome -notmatch '\A[a-z0-9][a-z0-9 -]{0,59}\z') { return }
        if (Confirmar ("Abrir o aplicativo '{0}' do menu Iniciar?" -f $nome)) {
            if (!(AbrirDoMenu $nome)) { Informar 'Nao encontrei um aplicativo unico com esse nome. Confira o nome exato no menu Iniciar.' }
        }
        return
    }
    if ($pedido.Length -gt 80 -or $pedido -cnotmatch '\Abebi-pc://executar/(outlook|navegador|chrome|edge|firefox|calculadora|bloco|downloads|desligar|reiniciar|bloquear)/?\z') { return }
    $acao = $Matches[1]
    $rotulos = @{
        outlook = 'Abrir o Outlook? Se o aplicativo nao estiver instalado, abrir o Outlook na web.'
        navegador = 'Abrir o navegador padrao?'
        chrome = 'Abrir o Google Chrome?'
        edge = 'Abrir o Microsoft Edge?'
        firefox = 'Abrir o Mozilla Firefox?'
        calculadora = 'Abrir a Calculadora?'
        bloco = 'Abrir o Bloco de Notas?'
        downloads = 'Abrir a pasta Downloads?'
        desligar = 'Desligar o computador agora? Salve seus arquivos antes de confirmar.'
        reiniciar = 'Reiniciar o computador agora? Salve seus arquivos antes de confirmar.'
        bloquear = 'Bloquear sua sessao do Windows agora?'
    }
    if (!(Confirmar $rotulos[$acao])) { return }

    $sistema = [Environment]::SystemDirectory
    switch ($acao) {
        'outlook' { AbrirOutlook }
        'navegador' { Start-Process 'https://www.microsoft.com/' }
        'chrome' {
            if (!(AbrirInstalado 'Google\Chrome\Application\chrome.exe')) { Informar 'Google Chrome nao encontrado.' 'Warning' }
        }
        'edge' {
            if (!(AbrirInstalado 'Microsoft\Edge\Application\msedge.exe')) { Informar 'Microsoft Edge nao encontrado.' 'Warning' }
        }
        'firefox' {
            if (!(AbrirInstalado 'Mozilla Firefox\firefox.exe')) { Informar 'Mozilla Firefox nao encontrado.' 'Warning' }
        }
        'calculadora' { Start-Process (Join-Path $sistema 'calc.exe') }
        'bloco' { Start-Process (Join-Path $sistema 'notepad.exe') }
        'downloads' { Start-Process (Join-Path $env:windir 'explorer.exe') -ArgumentList 'shell:Downloads' }
        'desligar' { Start-Process (Join-Path $sistema 'shutdown.exe') -ArgumentList '/s', '/t', '0' }
        'reiniciar' { Start-Process (Join-Path $sistema 'shutdown.exe') -ArgumentList '/r', '/t', '0' }
        'bloquear' {
            Add-Type -Namespace Bebi -Name Sessao -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("user32.dll", SetLastError = true)]
public static extern bool LockWorkStation();
'@
            if (!([Bebi.Sessao]::LockWorkStation())) {
                throw 'O Windows recusou o bloqueio. Execute o assistente na sessao interativa do usuario. Voce tambem pode usar Windows + L.'
            }
        }
    }
} catch {
    Informar ('Nao foi possivel concluir: ' + $_.Exception.Message) 'Error'
}
