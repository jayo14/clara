import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import type { ScreenInput } from "../../../../shared/bridge/protocol";
import { powershellArgv } from "../programs";
import type { FrontWindow, Picture, ScreenDriver } from "./control";

/** Windows, with PowerShell and the .NET classes it ships with. An app's name is its process name. */

/**
 * One PowerShell stays open while Clara works, because starting it takes seconds. It reads one JSON
 * request per line and answers with one line. The script is fixed: what varies is only ever data.
 */
const HOST = `$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$utf8 = New-Object Text.UTF8Encoding $false
$in = New-Object IO.StreamReader ([Console]::OpenStandardInput()), $utf8
$out = New-Object IO.StreamWriter ([Console]::OpenStandardOutput()), $utf8
$out.AutoFlush = $true
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class W {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Rt, B; }
  [StructLayout(LayoutKind.Sequential)] public struct P { public int X, Y; }
  public delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool on);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out R r, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool EnumWindows(Each e, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr h, Each e, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, int d, UIntPtr e);
  public static uint Pid(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
  public static string Title(IntPtr h) { var s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }
  static string Name(uint p) { try { return System.Diagnostics.Process.GetProcessById((int)p).ProcessName; } catch { return ""; } }
  // Store apps sit inside a frame that belongs to Windows. The app is whoever owns the inside.
  public static string App(IntPtr h) {
    uint own = Pid(h); string name = Name(own);
    if (name != "ApplicationFrameHost") return name;
    uint inner = 0;
    EnumChildWindows(h, (c, l) => { uint p = Pid(c); if (p != own) { inner = p; return false; } return true; }, IntPtr.Zero);
    return inner == 0 ? name : Name(inner);
  }
  public static IntPtr[] Tops() {
    var found = new List<IntPtr>();
    EnumWindows((h, l) => { if (IsWindowVisible(h) && Title(h) != "") found.Add(h); return true; }, IntPtr.Zero);
    return found.ToArray();
  }
  // The window as seen, without the invisible border Windows adds around it.
  public static R Box(IntPtr h) { R r; if (DwmGetWindowAttribute(h, 9, out r, 16) != 0) GetWindowRect(h, out r); return r; }
  // Windows only lets the app in front hand over that place, so join its input for a moment.
  public static void Front(IntPtr h) {
    if (IsIconic(h)) ShowWindow(h, 9);
    uint p, me = GetCurrentThreadId(), other = GetWindowThreadProcessId(GetForegroundWindow(), out p);
    bool joined = other != 0 && other != me && AttachThreadInput(me, other, true);
    BringWindowToTop(h); SetForegroundWindow(h);
    if (joined) AttachThreadInput(me, other, false);
  }
}
'@
try { if ([W]::SetProcessDpiAwarenessContext([IntPtr]-4) -eq [IntPtr]::Zero) { [void][W]::SetProcessDPIAware() } } catch { [void][W]::SetProcessDPIAware() }
function Press($down, $up) { [W]::mouse_event($down, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40; [W]::mouse_event($up, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40 }
function Find($app) { foreach ($h in [W]::Tops()) { if ([W]::App($h) -eq $app) { return $h } }; return [IntPtr]::Zero }
function Handle($i) {
  switch ($i.op) {
    'windows' { return ,@([W]::Tops() | ForEach-Object { @{ app = [W]::App($_); title = [W]::Title($_) } }) }
    'front' {
      $h = [W]::GetForegroundWindow()
      if ($h -eq [IntPtr]::Zero) { return $null }
      $r = [W]::Box($h)
      return @{ id = $h.ToString(); app = [W]::App($h); title = [W]::Title($h); x = $r.L; y = $r.T; width = $r.Rt - $r.L; height = $r.B - $r.T }
    }
    'pointer' { $p = New-Object W+P; [void][W]::GetCursorPos([ref]$p); return @{ x = $p.X; y = $p.Y } }
    'owns' {
      $at = New-Object W+P; $at.X = $i.x; $at.Y = $i.y
      $top = [W]::GetAncestor([W]::WindowFromPoint($at), 2)
      return ($top -ne [IntPtr]::Zero) -and ([W]::App($top) -eq [W]::App([IntPtr][long]$i.id)) -and ([W]::Pid($top) -eq [W]::Pid([IntPtr][long]$i.id))
    }
    'capture' {
      $full = New-Object Drawing.Bitmap $i.width, $i.height
      $g = [Drawing.Graphics]::FromImage($full); $g.CopyFromScreen($i.x, $i.y, 0, 0, $full.Size); $g.Dispose()
      $k = [Math]::Min(1, $i.maxSide / [Math]::Max($i.width, $i.height))
      $small = New-Object Drawing.Bitmap ([int]($i.width * $k)), ([int]($i.height * $k))
      $g = [Drawing.Graphics]::FromImage($small); $g.InterpolationMode = 'HighQualityBicubic'; $g.DrawImage($full, 0, 0, $small.Width, $small.Height); $g.Dispose()
      $codec = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
      $q = New-Object Drawing.Imaging.EncoderParameters 1
      $q.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality), ([long]70)
      $m = New-Object IO.MemoryStream; $small.Save($m, $codec, $q)
      $picture = @{ image = [Convert]::ToBase64String($m.ToArray()); width = $small.Width; height = $small.Height }
      $full.Dispose(); $small.Dispose(); $m.Dispose()
      return $picture
    }
    'open' {
      $h = Find $i.app
      if ($h -eq [IntPtr]::Zero) {
        try { Start-Process -FilePath $i.app } catch {
          $plain = $i.app -replace 'App$', ''
          $entry = Get-StartApps | Where-Object { $_.Name -eq $i.app -or $_.Name -eq $plain } | Select-Object -First 1
          if (-not $entry) { throw "Couldn't find an app called $($i.app)." }
          Start-Process ('shell:AppsFolder\\' + $entry.AppID)
        }
        for ($n = 0; $n -lt 40 -and $h -eq [IntPtr]::Zero; $n++) { Start-Sleep -Milliseconds 200; $h = Find $i.app }
      }
      if ($h -ne [IntPtr]::Zero) { [W]::Front($h) }
      return $true
    }
    'keys' { [Windows.Forms.SendKeys]::SendWait($i.keys); return $true }
  }
  [void][W]::SetCursorPos($i.x, $i.y); Start-Sleep -Milliseconds 40
  switch ($i.op) {
    'click' { for ($n = 0; $n -lt $i.count; $n++) { if ($i.button -eq 'right') { Press 8 16 } else { Press 2 4 } } }
    'drag' {
      [W]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)
      for ($n = 1; $n -le 10; $n++) { [void][W]::SetCursorPos($i.x + ($i.toX - $i.x) * $n / 10, $i.y + ($i.toY - $i.y) * $n / 10); Start-Sleep -Milliseconds 20 }
      [W]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
    }
    'scroll' { $d = 120; if ($i.direction -eq 'down') { $d = -120 }; for ($n = 0; $n -lt $i.amount; $n++) { [W]::mouse_event(2048, 0, 0, $d, [UIntPtr]::Zero); Start-Sleep -Milliseconds 20 } }
  }
  return $true
}
while ($null -ne ($line = $in.ReadLine())) {
  try { $answer = @{ ok = $true; data = (Handle ($line | ConvertFrom-Json)) } } catch { $answer = @{ ok = $false; error = $_.Exception.Message } }
  $out.WriteLine(($answer | ConvertTo-Json -Compress -Depth 5))
}`;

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

const ANSWER_MS = 60_000;

/** The PowerShell that answers requests, started when first needed and again if it ends. */
class Host {
  private child: ChildProcessWithoutNullStreams | undefined;
  private waiting: { resolve: (line: string) => void; reject: (e: Error) => void } | undefined;
  private queue: Promise<unknown> = Promise.resolve();

  /** Requests take turns, so each answer belongs to the request before it. */
  ask<T>(request: object): Promise<T> {
    const turn = this.queue.then(() => this.send(request));
    this.queue = turn.catch(() => undefined);
    return turn.then((line) => {
      const answer = JSON.parse(line) as { ok: true; data: T } | { ok: false; error: string };
      if (!answer.ok) throw new Error(answer.error);
      return answer.data;
    });
  }

  private send(request: object): Promise<string> {
    const child = (this.child ??= this.start());
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => child.kill(), ANSWER_MS);
      const settle = <A>(done: (a: A) => void) => (a: A) => {
        clearTimeout(timer);
        this.waiting = undefined;
        this.hold(child, false);
        done(a);
      };
      this.waiting = { resolve: settle(resolve), reject: settle(reject) };
      this.hold(child, true);
      child.stdin.write(`${JSON.stringify(request)}\n`);
    });
  }

  /** Between requests it mustn't keep the bridge running. It ends when the bridge does. */
  private hold(child: ChildProcessWithoutNullStreams, on: boolean): void {
    for (const part of [child, child.stdout, child.stderr, child.stdin] as { ref?: () => void; unref?: () => void }[]) (on ? part.ref : part.unref)?.call(part);
  }

  private start(): ChildProcessWithoutNullStreams {
    const [file, ...args] = powershellArgv(HOST);
    const child = spawn(file!, args, { stdio: "pipe", windowsHide: true });
    let errors = "";
    const ended = (e: Error) => {
      if (this.child === child) this.child = undefined;
      this.waiting?.reject(e);
    };
    child.stderr.on("data", (c: Buffer) => (errors = (errors + c.toString("utf8")).slice(-2000)));
    child.stdin.on("error", () => undefined);
    child.on("error", ended);
    child.on("close", () => ended(new Error(errors.trim().slice(0, 500) || "PowerShell stopped answering.")));
    createInterface({ input: child.stdout }).on("line", (line) => this.waiting?.resolve(line));
    return child;
  }
}

export function windowsDriver(): ScreenDriver {
  const host = new Host();
  return {
    windows: () => host.ask<{ app: string; title: string }[]>({ op: "windows" }),
    front: () => host.ask<FrontWindow | null>({ op: "front" }),
    pointer: () => host.ask<{ x: number; y: number }>({ op: "pointer" }),
    owns: (w, at) => host.ask<boolean>({ op: "owns", id: w.id, ...at }),
    capture: (w, maxSide) => host.ask<Picture>({ op: "capture", x: w.x, y: w.y, width: w.width, height: w.height, maxSide }),
    open: async (app) => void (await host.ask({ op: "open", app })),
    async input(input: ScreenInput) {
      const keys = input.type === "type" ? sendKeysText(input.text) : input.type === "key" ? sendKeysCombo(input.key) : null;
      await host.ask(keys === null ? { ...input, op: input.type } : { op: "keys", keys });
    },
  };
}
