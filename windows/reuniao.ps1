param([string]$Navegador = "")
# Nova reuniao no Google Meet: abre https://meet.new no navegador, espera a sala nascer,
# copia o link para a area de transferencia e escreve {"link": "..."} na saida.
# 1. le o titulo das janelas (o Meet poe o codigo da sala no titulo: "Meet - abc-defg-hij");
# 2. se nao achar, clica na barra de endereco do navegador (Ctrl+L), copia (Ctrl+C) e fecha (Esc).
# Precisa do Windows PowerShell 5.1 (powershell.exe).
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false

Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public class JanelasMordomo {
  delegate bool Visitar(IntPtr janela, IntPtr extra);
  [DllImport("user32.dll")] static extern bool EnumWindows(Visitar visitar, IntPtr extra);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr janela, StringBuilder texto, int tamanho);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr janela);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr janela);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr janela, int modo);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr janela);
  [DllImport("user32.dll")] static extern void keybd_event(byte tecla, byte scan, uint flags, UIntPtr extra);

  // O Windows so deixa um programa em segundo plano trazer outra janela para a frente
  // logo depois de uma tecla; um toque no Alt resolve.
  public static bool TrazerParaFrente(IntPtr janela) {
    if (IsIconic(janela)) ShowWindow(janela, 9);
    keybd_event(0x12, 0, 0, UIntPtr.Zero);
    keybd_event(0x12, 0, 2, UIntPtr.Zero);
    return SetForegroundWindow(janela);
  }

  public static List<string> Titulos() {
    List<string> lista = new List<string>();
    Visitar visitar = delegate (IntPtr janela, IntPtr extra) {
      if (IsWindowVisible(janela)) {
        StringBuilder texto = new StringBuilder(512);
        if (GetWindowText(janela, texto, 512) > 0) lista.Add(texto.ToString());
      }
      return true;
    };
    EnumWindows(visitar, IntPtr.Zero);
    GC.KeepAlive(visitar);
    return lista;
  }

  public static string Titulo(IntPtr janela) {
    StringBuilder texto = new StringBuilder(512);
    GetWindowText(janela, texto, 512);
    return texto.ToString();
  }
}
'@

$codigo = '\b([a-z]{3}-[a-z]{4}-[a-z]{3})\b'

function Responder($objeto) {
    [Console]::Out.WriteLine(($objeto | ConvertTo-Json -Compress))
    exit 0
}

# A janela do navegador: a que mostra o Meet, senao a principal do processo.
function Janela-Do-Navegador {
    $nomes = @('zen', 'firefox', 'chrome', 'msedge', 'brave', 'opera', 'vivaldi')
    $procs = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $nomes -contains $_.ProcessName.ToLower() -and $_.MainWindowHandle -ne [IntPtr]::Zero })
    $meet = @($procs | Where-Object { $_.MainWindowTitle -match 'Meet' })
    if ($meet.Count) { return $meet[0].MainWindowHandle }
    $zen = @($procs | Where-Object { $_.ProcessName -ieq 'zen' })
    if ($zen.Count) { return $zen[0].MainWindowHandle }
    if ($procs.Count) { return $procs[0].MainWindowHandle }
    return [IntPtr]::Zero
}

function Pelo-Teclado {
    $janela = Janela-Do-Navegador
    if ($janela -eq [IntPtr]::Zero) { return $null }
    $shell = New-Object -ComObject WScript.Shell
    [void][JanelasMordomo]::TrazerParaFrente($janela)
    Start-Sleep -Milliseconds 400
    if ([JanelasMordomo]::GetForegroundWindow() -ne $janela) { return $null }
    $shell.SendKeys('^l'); Start-Sleep -Milliseconds 250
    $shell.SendKeys('^c'); Start-Sleep -Milliseconds 250
    $shell.SendKeys('{ESC}'); Start-Sleep -Milliseconds 200
    $m = [regex]::Match([string](Get-Clipboard -Raw), "meet\.google\.com/$codigo")
    if ($m.Success) { return "https://meet.google.com/" + $m.Groups[1].Value }
    return $null
}

function Codigos {
    $achados = @{}
    foreach ($t in [JanelasMordomo]::Titulos()) {
        foreach ($m in [regex]::Matches($t, $codigo)) { $achados[$m.Groups[1].Value] = $true }
    }
    return $achados
}

# O navegador: o que estiver no mordomo.config.json, senao o Zen nos lugares de costume,
# senao o navegador padrao do Windows.
function Achar-Navegador {
    if ($Navegador -and (Test-Path -LiteralPath $Navegador)) { return $Navegador }
    $lugares = @(
        (Join-Path $env:ProgramFiles 'Zen Browser\zen.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'Zen Browser\zen.exe'),
        (Join-Path $env:LOCALAPPDATA 'Zen Browser\zen.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\Zen Browser\zen.exe')
    )
    foreach ($l in $lugares) { if ($l -and (Test-Path -LiteralPath $l)) { return $l } }
    foreach ($raiz in @('HKCU:', 'HKLM:')) {
        try {
            $p = (Get-ItemProperty -Path "$raiz\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\zen.exe" -ErrorAction Stop).'(default)'
            if ($p -and (Test-Path -LiteralPath $p)) { return $p }
        } catch { }
    }
    return $null
}

try {
    $antes = Codigos   # salas que ja estavam abertas nao contam
    $exe = Achar-Navegador
    if ($exe) { Start-Process -FilePath $exe -ArgumentList 'https://meet.new' }
    else { Start-Process 'https://meet.new' }

    # Primeiro o titulo da janela (sem mexer no teclado). Depois de 12 segundos, tenta tambem
    # a barra de endereco, a cada 5 segundos, ate 45 segundos (o aviso de camera pode atrasar).
    $inicio = Get-Date
    $proximaTecla = 12
    while (((Get-Date) - $inicio).TotalSeconds -lt 45) {
        Start-Sleep -Milliseconds 500
        foreach ($c in (Codigos).Keys) {
            if (-not $antes.ContainsKey($c)) {
                $link = "https://meet.google.com/$c"
                Set-Clipboard -Value $link
                Responder @{ link = $link; jeito = 'titulo' }
            }
        }
        if (((Get-Date) - $inicio).TotalSeconds -ge $proximaTecla) {
            $proximaTecla += 5
            $link = Pelo-Teclado
            if ($link -and -not $antes.ContainsKey($link.Substring($link.Length - 12))) {
                Set-Clipboard -Value $link
                Responder @{ link = $link; jeito = 'teclado' }
            }
        }
    }
    $titulos = (Janela-Do-Navegador | ForEach-Object { [JanelasMordomo]::Titulo($_) })
    Responder @{ erro = "a sala nao apareceu em 45 segundos (janela do navegador: $titulos)" }
} catch {
    Responder @{ erro = $_.Exception.Message }
}
