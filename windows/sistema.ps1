param([string]$Acao = "monitor")
# Som e bateria de aparelhos Bluetooth no Windows.
# Fica rodando: a cada 2 segundos escreve uma linha JSON com o volume e as baterias, e
# recebe comandos pela entrada padrao, um por linha: "volume 40" ou "mudo".
# Precisa do Windows PowerShell 5.1 (powershell.exe).
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int f(); int g(); int h(); int i();
  int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
  int j();
  int GetMasterVolumeLevelScalar(out float pfLevel);
  int k(); int l(); int m(); int n();
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
  int GetMute(out bool pbMute);
}

[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  int Activate(ref Guid id, int clsCtx, int activationParams, out IAudioEndpointVolume aev);
}

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  int f();
  int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
}

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumeratorComObject { }

public class SomMordomo {
  // fluxo 0 = saida (alto-falante, fone), 1 = entrada (microfone)
  static IAudioEndpointVolume Endpoint(int fluxo) {
    IMMDeviceEnumerator enumerador = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
    IMMDevice dispositivo = null;
    Marshal.ThrowExceptionForHR(enumerador.GetDefaultAudioEndpoint(fluxo, 1, out dispositivo));
    IAudioEndpointVolume volume = null;
    Guid id = typeof(IAudioEndpointVolume).GUID;
    Marshal.ThrowExceptionForHR(dispositivo.Activate(ref id, 23, 0, out volume));
    return volume;
  }
  static IAudioEndpointVolume Saida() { return Endpoint(0); }
  public static bool MicrofoneMudo {
    get { bool m; Marshal.ThrowExceptionForHR(Endpoint(1).GetMute(out m)); return m; }
    set { Marshal.ThrowExceptionForHR(Endpoint(1).SetMute(value, Guid.Empty)); }
  }
  public static float Volume {
    get { float v = -1; Marshal.ThrowExceptionForHR(Saida().GetMasterVolumeLevelScalar(out v)); return v; }
    set { Marshal.ThrowExceptionForHR(Saida().SetMasterVolumeLevelScalar(value, Guid.Empty)); }
  }
  public static bool Mudo {
    get { bool m; Marshal.ThrowExceptionForHR(Saida().GetMute(out m)); return m; }
    set { Marshal.ThrowExceptionForHR(Saida().SetMute(value, Guid.Empty)); }
  }
}
'@

# Quanto tempo sem mexer no mouse ou no teclado (para saber se voce esta no computador).
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public class OciosoMordomo {
  [StructLayout(LayoutKind.Sequential)]
  struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")]
  static extern bool GetLastInputInfo(ref LASTINPUTINFO info);
  public static int Segundos() {
    LASTINPUTINFO info = new LASTINPUTINFO();
    info.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO));
    if (!GetLastInputInfo(ref info)) return -1;
    return (int)(unchecked((uint)Environment.TickCount - info.dwTime) / 1000);
  }
}
'@

function Ler-Ocioso {
    try { return [OciosoMordomo]::Segundos() } catch { return -1 }
}

# Camera ou microfone em uso por algum app (Meet, Zoom, Teams, WhatsApp...): o Windows marca
# LastUsedTimeStop = 0 enquanto o app esta usando. Entradas esquecidas ha mais de 12 horas nao contam.
$consentimento = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore'

function Ler-EmUso {
    $r = @{ microfone = $false; camera = $false; apps = @() }
    $limite = (Get-Date).ToUniversalTime().AddHours(-12).ToFileTimeUtc()
    foreach ($par in @(@('microphone', 'microfone'), @('webcam', 'camera'))) {
        try {
            $base = Join-Path $consentimento $par[0]
            $chaves = @(Get-ChildItem -Path $base -ErrorAction SilentlyContinue) + @(Get-ChildItem -Path (Join-Path $base 'NonPackaged') -ErrorAction SilentlyContinue)
            foreach ($c in $chaves) {
                $p = Get-ItemProperty -LiteralPath $c.PSPath -ErrorAction SilentlyContinue
                if ($p -and $null -ne $p.LastUsedTimeStop -and [int64]$p.LastUsedTimeStop -eq 0 -and [int64]$p.LastUsedTimeStart -gt $limite) {
                    $r[$par[1]] = $true
                    # nome do app: "C:#Program Files#Zen Browser#zen.exe" vira "zen.exe"; pacotes perdem o sufixo
                    $r.apps += (($c.PSChildName -split '#')[-1] -split '_')[0]
                }
            }
        } catch { }
    }
    return $r
}

# Bateria que o Windows conhece (a mesma de Configuracoes > Bluetooth).
$chaveBateria = '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2'
$sufixos = '\s+(Hands-Free( AG)?( Audio)?|Avrcp Transport|A2DP SNK|Stereo|Audio)$'

function Ler-Baterias {
    $porNome = @{}
    try {
        $aparelhos = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue |
            Where-Object { $_.Status -eq 'OK' -and $_.InstanceId -match '^(BTHENUM|BTHLE|BTHLEDEVICE)\\' })
        if ($aparelhos.Count -eq 0) { return @() }
        $nomes = @{}
        foreach ($a in $aparelhos) { $nomes[$a.InstanceId] = [string]$a.FriendlyName }
        $props = @(Get-PnpDeviceProperty -InstanceId @($aparelhos | ForEach-Object { $_.InstanceId }) -KeyName $chaveBateria -ErrorAction SilentlyContinue |
            Where-Object { $_.Type -ne 'Empty' -and $null -ne $_.Data })
        foreach ($p in $props) {
            $nome = ($nomes[$p.InstanceId] -replace $sufixos, '').Trim()
            $nivel = [int]$p.Data
            if (-not $nome -or $nivel -lt 0 -or $nivel -gt 100) { continue }
            if (-not $porNome.ContainsKey($nome) -or $porNome[$nome] -lt $nivel) { $porNome[$nome] = $nivel }
        }
    } catch {
        return @()
    }
    return @($porNome.GetEnumerator() | Sort-Object Name | ForEach-Object { @{ nome = $_.Name; bateria = $_.Value } })
}

function Ler-Som {
    try {
        return @{ volume = [int][Math]::Round([SomMordomo]::Volume * 100); mudo = [bool][SomMordomo]::Mudo }
    } catch {
        return $null
    }
}

function Ler-Microfone {
    try {
        return @{ mudo = [bool][SomMordomo]::MicrofoneMudo }
    } catch {
        return $null   # sem microfone
    }
}

function Executar([string]$comando) {
    try {
        if ($comando -match '^volume (\d{1,3})$') { [SomMordomo]::Volume = [Math]::Min(100, [int]$Matches[1]) / 100.0 }
        elseif ($comando -eq 'mudo') { [SomMordomo]::Mudo = -not [SomMordomo]::Mudo }
        elseif ($comando -eq 'microfone') { [SomMordomo]::MicrofoneMudo = -not [SomMordomo]::MicrofoneMudo }
    } catch {
        # sem saida de audio: ignora o comando
    }
}

# Leitura da entrada sem travar o laco (o Console.In do Windows PowerShell le de forma bloqueante).
$entrada = New-Object System.IO.StreamReader([Console]::OpenStandardInput())
$pendente = $entrada.ReadLineAsync()
$baterias = @()
$ultimaBateria = [datetime]::MinValue
$ultimoEnvio = [datetime]::MinValue

while ($true) {
    $mudou = $false
    while ($pendente.IsCompleted) {
        $linha = $pendente.Result
        if ($null -eq $linha) { exit 0 }   # o servidor fechou: encerra junto
        Executar $linha.Trim()
        $mudou = $true
        $pendente = $entrada.ReadLineAsync()
    }
    $agora = Get-Date
    if (($agora - $ultimaBateria).TotalSeconds -ge 60) {
        $baterias = Ler-Baterias
        $ultimaBateria = Get-Date
        $mudou = $true
    }
    if ($mudou -or ($agora - $ultimoEnvio).TotalSeconds -ge 2) {
        $saida = @{ som = (Ler-Som); microfone = (Ler-Microfone); dispositivos = @($baterias); ocioso = (Ler-Ocioso); emUso = (Ler-EmUso) }
        # se o servidor fechar, esta escrita falha e o script termina
        [Console]::Out.WriteLine(($saida | ConvertTo-Json -Compress -Depth 4))
        $ultimoEnvio = Get-Date
    }
    Start-Sleep -Milliseconds 150
}
