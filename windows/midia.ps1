param([string]$Acao = "monitor")
# Musica tocando no Windows, pelos controles de midia do sistema (SMTC).
# Precisa do Windows PowerShell 5.1 (powershell.exe) e do Windows 10 1809 ou mais novo.
#   midia.ps1 monitor    -> escreve uma linha JSON a cada 2 segundos
#   midia.ps1 alternar | proxima | anterior -> envia o comando e termina
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Aguardar($operacao, $tipo) {
    $tarefa = $asTask.MakeGenericMethod($tipo).Invoke($null, @($operacao))
    $tarefa.Wait(-1) | Out-Null
    $tarefa.Result
}

$tipoGerente = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$tipoDados = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
$gerente = Aguardar ($tipoGerente::RequestAsync()) $tipoGerente

if ($Acao -ne "monitor") {
    $sessao = $gerente.GetCurrentSession()
    if ($sessao) {
        if ($Acao -eq "alternar") { Aguardar ($sessao.TryTogglePlayPauseAsync()) ([bool]) | Out-Null }
        elseif ($Acao -eq "proxima") { Aguardar ($sessao.TrySkipNextAsync()) ([bool]) | Out-Null }
        elseif ($Acao -eq "anterior") { Aguardar ($sessao.TrySkipPreviousAsync()) ([bool]) | Out-Null }
    }
    exit 0
}

while ($true) {
    $saida = @{ ativo = $false; tocando = $false; titulo = ""; artista = ""; app = "" }
    try {
        $sessao = $gerente.GetCurrentSession()
        if ($sessao) {
            $dados = Aguardar ($sessao.TryGetMediaPropertiesAsync()) $tipoDados
            $saida.ativo = $true
            $saida.tocando = ($sessao.GetPlaybackInfo().PlaybackStatus.ToString() -eq "Playing")
            $saida.titulo = [string]$dados.Title
            $saida.artista = [string]$dados.Artist
            $saida.app = [string]$sessao.SourceAppUserModelId
        }
    } catch {
        $saida.ativo = $false
    }
    # se o servidor fechar, esta escrita falha e o script termina sozinho
    [Console]::Out.WriteLine(($saida | ConvertTo-Json -Compress))
    Start-Sleep -Milliseconds 2000
}
