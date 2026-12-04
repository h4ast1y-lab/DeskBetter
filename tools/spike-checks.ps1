# Verificações do teste do vidro: Win+D, clique sem foco, arrastar, clique através do painel.
param([string]$OutDir)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class U {
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int dx, int dy, uint data, UIntPtr extra);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  public static string Cls(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
}
"@
function WinD { [U]::keybd_event(0x5B,0,0,[UIntPtr]::Zero); [U]::keybd_event(0x44,0,0,[UIntPtr]::Zero); [U]::keybd_event(0x44,0,2,[UIntPtr]::Zero); [U]::keybd_event(0x5B,0,2,[UIntPtr]::Zero) }
function Click($x,$y) { [U]::SetCursorPos($x,$y); Start-Sleep -Milliseconds 80; [U]::mouse_event(2,0,0,0,[UIntPtr]::Zero); [U]::mouse_event(4,0,0,0,[UIntPtr]::Zero) }
function Shot($name) {
  $bmp = New-Object System.Drawing.Bitmap 1160, 520
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen(700, 220, 0, 0, (New-Object System.Drawing.Size 1160, 520))
  $small = New-Object System.Drawing.Bitmap $bmp, 580, 260
  $small.Save((Join-Path $OutDir $name), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose(); $small.Dispose()
}
function Pt($x,$y){ $p = New-Object U+POINT; $p.X=$x; $p.Y=$y; [U]::Cls([U]::WindowFromPoint($p)) }

$before = [U]::Cls([U]::GetForegroundWindow())
WinD; Start-Sleep -Milliseconds 1500
Shot 'check-wind.png'
"janela sob o cartão A depois do Win+D: " + (Pt 900 400)
Click 900 420; Start-Sleep -Milliseconds 500
"primeiro plano depois de clicar no cartão A: " + [U]::Cls([U]::GetForegroundWindow())
# arrastar o chip do cartão A até o cartão B
[U]::SetCursorPos(836,325); Start-Sleep -Milliseconds 100
[U]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
for ($i=1; $i -le 25; $i++) { [U]::SetCursorPos(836 + [int](404*$i/25), 325 + [int](5*$i/25)); Start-Sleep -Milliseconds 30 }
Start-Sleep -Milliseconds 200
[U]::mouse_event(4,0,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 400
# clique através do painel
"janela no ponto 500,800 (painel): " + (Pt 500 800)
Click 500 800; Start-Sleep -Milliseconds 400
"primeiro plano depois de clicar no painel: " + [U]::Cls([U]::GetForegroundWindow())
Shot 'check-after.png'
WinD; Start-Sleep -Milliseconds 800
"primeiro plano antes: $before"
