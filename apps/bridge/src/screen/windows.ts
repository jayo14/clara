import type { ScreenInput } from "../../../../shared/bridge/protocol";
import type { FrontWindow, Picture, ScreenDriver } from "./control";
import { exec } from "./exec";

/** Windows, with PowerShell and the .NET classes it ships with. An app's name is its process name. */

const PRELUDE = `$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
[Console]::InputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class W {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Rt, B; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [StructLayout(LayoutKind.Sequential)] public struct P { public int X, Y; }
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, int d, UIntPtr e);
}
'@
[void][W]::SetProcessDPIAware()
$raw = [Console]::In.ReadToEnd()
if ($raw) { $i = $raw | ConvertFrom-Json }
`;

const FRONT = `$h = [W]::GetForegroundWindow()
if ($h -eq [IntPtr]::Zero) { 'null'; exit }
$p = [uint32]0; [void][W]::GetWindowThreadProcessId($h, [ref]$p)
$r = New-Object W+R; [void][W]::GetWindowRect($h, [ref]$r)
$s = New-Object Text.StringBuilder 512; [void][W]::GetWindowText($h, $s, 512)
@{ id = $h.ToString(); app = (Get-Process -Id $p).ProcessName; title = $s.ToString(); x = $r.L; y = $r.T; width = $r.Rt - $r.L; height = $r.B - $r.T } | ConvertTo-Json -Compress`;

const WINDOWS = `ConvertTo-Json -Compress -InputObject @(Get-Process | Where-Object { $_.MainWindowTitle } | ForEach-Object { @{ app = $_.ProcessName; title = $_.MainWindowTitle } })`;

const POINTER = `$p = [Windows.Forms.Cursor]::Position; @{ x = $p.X; y = $p.Y } | ConvertTo-Json -Compress`;

const OWNS = `$at = New-Object W+P; $at.X = $i.x; $at.Y = $i.y
$a = [uint32]0; [void][W]::GetWindowThreadProcessId([W]::WindowFromPoint($at), [ref]$a)
$b = [uint32]0; [void][W]::GetWindowThreadProcessId([IntPtr][long]$i.id, [ref]$b)
($a -eq $b).ToString()`;

const CAPTURE = `$full = New-Object Drawing.Bitmap $i.width, $i.height
$g = [Drawing.Graphics]::FromImage($full); $g.CopyFromScreen($i.x, $i.y, 0, 0, $full.Size); $g.Dispose()
$k = [Math]::Min(1, $i.maxSide / [Math]::Max($i.width, $i.height))
$small = New-Object Drawing.Bitmap $full, ([int]($i.width * $k)), ([int]($i.height * $k))
$codec = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$q = New-Object Drawing.Imaging.EncoderParameters 1
$q.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality), ([long]70)
$m = New-Object IO.MemoryStream; $small.Save($m, $codec, $q)
@{ image = [Convert]::ToBase64String($m.ToArray()); width = $small.Width; height = $small.Height } | ConvertTo-Json -Compress`;

const OPEN = `$found = Get-Process | Where-Object { $_.ProcessName -eq $i.app -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if ($found) { [void][W]::ShowWindow($found.MainWindowHandle, 9); [void][W]::SetForegroundWindow($found.MainWindowHandle) } else { Start-Process -FilePath $i.app }`;

const INPUT = `function Press($down, $up) { [W]::mouse_event($down, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40; [W]::mouse_event($up, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40 }
if ($i.type -eq 'keys') { [Windows.Forms.SendKeys]::SendWait($i.keys); exit }
[void][W]::SetCursorPos($i.x, $i.y); Start-Sleep -Milliseconds 40
if ($i.type -eq 'click') { for ($n = 0; $n -lt $i.count; $n++) { if ($i.button -eq 'right') { Press 8 16 } else { Press 2 4 } } }
elseif ($i.type -eq 'drag') { [W]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); for ($n = 1; $n -le 10; $n++) { [void][W]::SetCursorPos($i.x + ($i.toX - $i.x) * $n / 10, $i.y + ($i.toY - $i.y) * $n / 10); Start-Sleep -Milliseconds 20 }; [W]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero) }
elseif ($i.type -eq 'scroll') { $d = 120; if ($i.direction -eq 'down') { $d = -120 }; for ($n = 0; $n -lt $i.amount; $n++) { [W]::mouse_event(2048, 0, 0, $d, [UIntPtr]::Zero); Start-Sleep -Milliseconds 20 } }`;

const KEYS: Record<string, string> = {
  enter: "{ENTER}", tab: "{TAB}", escape: "{ESC}", backspace: "{BACKSPACE}", delete: "{DELETE}", space: " ", up: "{UP}", down: "{DOWN}",
  left: "{LEFT}", right: "{RIGHT}", home: "{HOME}", end: "{END}", pageup: "{PGUP}", pagedown: "{PGDN}",
};
const MODIFIERS: Record<string, string> = { mod: "^", ctrl: "^", alt: "%", shift: "+" };

/** SendKeys gives these characters a meaning, so in text they are wrapped in braces. */
export const sendKeysText = (text: string): string => text.replace(/\r\n?/g, "\n").replace(/[+^%~(){}[\]]/g, "{$&}").replace(/\n/g, "{ENTER}").replace(/\t/g, "{TAB}");

export function sendKeysCombo(combo: string): string {
  const parts = combo.split("+");
  const key = parts.pop()!;
  return parts.map((m) => MODIFIERS[m]).join("") + (KEYS[key] ?? (/^f\d+$/.test(key) ? `{${key.toUpperCase()}}` : key));
}

export function windowsDriver(): ScreenDriver {
  /** The script is fixed and encoded; what varies arrives as JSON on standard input. */
  const powershell = async (script: string, input?: object): Promise<string> => {
    const encoded = Buffer.from(PRELUDE + script, "utf16le").toString("base64");
    const out = await exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Sta", "-EncodedCommand", encoded], { input: input ? JSON.stringify(input) : "", timeoutMs: 60_000 });
    return out.toString("utf8").trim();
  };
  return {
    windows: async () => JSON.parse(await powershell(WINDOWS)) as { app: string; title: string }[],
    front: async () => JSON.parse(await powershell(FRONT)) as FrontWindow | null,
    pointer: async () => JSON.parse(await powershell(POINTER)) as { x: number; y: number },
    owns: async (w, at) => (await powershell(OWNS, { id: w.id, x: at.x, y: at.y })) === "True",
    capture: async (w, maxSide) => JSON.parse(await powershell(CAPTURE, { x: w.x, y: w.y, width: w.width, height: w.height, maxSide })) as Picture,
    open: async (app) => void (await powershell(OPEN, { app })),
    async input(input: ScreenInput) {
      const keys = input.type === "type" ? sendKeysText(input.text) : input.type === "key" ? sendKeysCombo(input.key) : null;
      await powershell(INPUT, keys === null ? input : { type: "keys", keys });
    },
  };
}
