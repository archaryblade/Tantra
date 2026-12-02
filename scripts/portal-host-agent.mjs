#!/usr/bin/env node
/**
 * Tantra Nous — Companion Host Input Bridge Agent
 *
 * Connects to a Tantra Nous `/ws/portal` room with a one-time pairing token
 * and translates sanitized pointer / keyboard / paste commands into native OS
 * input when explicitly armed (`--arm`). Starts disarmed by default (`--dry-run`)
 * unless `--arm` is passed, and automatically disarms on any `panic_disarm`.
 *
 * Requirements: Node.js >= 22.18 (uses built-in global WebSocket).
 * Optional native tools on host:
 *   - Linux X11: `xdotool` (and `xclip` / `xsel` for fast text paste)
 *   - Linux Wayland: `ydotool`
 *   - macOS: `osascript` / Accessibility permission
 *   - Windows: PowerShell (`user32.dll` SendInput + System.Windows.Forms)
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import process from 'node:process';

function parseArgs(argv) {
  const out = {
    url: 'ws://127.0.0.1:3000/ws/portal',
    room: '',
    token: '',
    arm: false,
    screenW: 1920,
    screenH: 1080,
    offsetX: 0,
    offsetY: 0,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--url' && argv[i + 1]) out.url = argv[++i];
    else if (arg === '--room' && argv[i + 1]) out.room = argv[++i].toUpperCase();
    else if (arg === '--token' && argv[i + 1]) out.token = argv[++i];
    else if (arg === '--arm') out.arm = true;
    else if (arg === '--dry-run') out.arm = false;
    else if (arg === '--screen-w' && argv[i + 1]) out.screenW = Math.max(320, Number(argv[++i]) || 1920);
    else if (arg === '--screen-h' && argv[i + 1]) out.screenH = Math.max(240, Number(argv[++i]) || 1080);
    else if (arg === '--offset-x' && argv[i + 1]) out.offsetX = Number(argv[++i]) || 0;
    else if (arg === '--offset-y' && argv[i + 1]) out.offsetY = Number(argv[++i]) || 0;
  }
  return out;
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.room || !opts.token) {
  console.error('Usage: node portal-host-agent.mjs --url ws://127.0.0.1:3000/ws/portal --room <ROOM> --token <TOKEN> [--arm] [--screen-w 1920 --screen-h 1080]');
  process.exit(1);
}

let armed = Boolean(opts.arm);

function hasCmd(cmd) {
  try {
    const probe = process.platform === 'win32' ? 'where' : 'which';
    return spawnSync(probe, [cmd], { stdio: 'ignore' }).status === 0;
  } catch {
    return false;
  }
}

function detectDisplayGeometry() {
  if (process.platform === 'linux' && hasCmd('xdotool')) {
    try {
      const out = execFileSync('xdotool', ['getdisplaygeometry'], { encoding: 'utf8' }).trim();
      const [w, h] = out.split(/\s+/).map(Number);
      if (w > 0 && h > 0) {
        opts.screenW = w;
        opts.screenH = h;
      }
    } catch {
      // Keep configured geometry
    }
  }
}

detectDisplayGeometry();

const linuxBackend =
  process.platform === 'linux'
    ? hasCmd('xdotool')
      ? 'xdotool'
      : hasCmd('ydotool')
        ? 'ydotool'
        : 'none'
    : process.platform === 'darwin'
      ? 'osascript'
      : process.platform === 'win32'
        ? 'powershell'
        : 'none';

const isDryRun = !armed || linuxBackend === 'none';

let psChild = null;
function sendWinCommand(line) {
  if (!psChild) {
    const initScript = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class WinInput {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);
}
"@
while ($line = [Console]::In.ReadLine()) {
  $parts = $line -split "\\t", 4
  $cmd = $parts[0]
  if ($cmd -eq "MOVE") { [WinInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null }
  elseif ($cmd -eq "CLICK") { [WinInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null; [WinInput]::mouse_event(0x02,0,0,0,[UIntPtr]::Zero); [WinInput]::mouse_event(0x04,0,0,0,[UIntPtr]::Zero) }
  elseif ($cmd -eq "DOWN") { [WinInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null; [WinInput]::mouse_event(0x02,0,0,0,[UIntPtr]::Zero) }
  elseif ($cmd -eq "UP") { [WinInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null; [WinInput]::mouse_event(0x04,0,0,0,[UIntPtr]::Zero) }
  elseif ($cmd -eq "WHEEL") { [WinInput]::mouse_event(0x0800,0,0,[int]$parts[1],[UIntPtr]::Zero) }
  elseif ($cmd -eq "TEXT") {
    $bytes = [Convert]::FromBase64String($parts[1])
    $txt = [Text.Encoding]::UTF8.GetString($bytes)
    [System.Windows.Forms.Clipboard]::SetText($txt)
    [System.Windows.Forms.SendKeys]::SendWait("^v")
  }
}
`;
    psChild = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', initScript], {
      stdio: ['pipe', 'ignore', 'inherit'],
    });
  }
  psChild.stdin?.write(`${line}\n`);
}

function mapKeyForXdotool(key) {
  const map = {
    Enter: 'Return',
    Escape: 'Escape',
    Backspace: 'BackSpace',
    Tab: 'Tab',
    Delete: 'Delete',
    Home: 'Home',
    End: 'End',
    PageUp: 'Page_Up',
    PageDown: 'Page_Down',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    ' ': 'space',
  };
  return map[key] || key;
}

function toPixelCoords(nx, ny) {
  const clampedX = Math.max(0, Math.min(1, Number(nx) || 0));
  const clampedY = Math.max(0, Math.min(1, Number(ny) || 0));
  return {
    x: Math.round(opts.offsetX + clampedX * opts.screenW),
    y: Math.round(opts.offsetY + clampedY * opts.screenH),
  };
}

function injectInput(evt) {
  if (!evt || typeof evt !== 'object') return;

  if (evt.type === 'panic_disarm') {
    armed = false;
    console.warn('[agent] PANIC DISARM received — native injection halted.');
    return;
  }

  if (!armed || linuxBackend === 'none') {
    if (evt.type !== 'pointer_move') {
      console.log(`[dry-run] ${evt.type}`, evt);
    }
    return;
  }

  try {
    if (linuxBackend === 'xdotool') {
      if (evt.type === 'pointer_move') {
        const { x, y } = toPixelCoords(evt.nx, evt.ny);
        execFileSync('xdotool', ['mousemove', '--sync', String(x), String(y)]);
      } else if (evt.type === 'click' || evt.type === 'dblclick') {
        const { x, y } = toPixelCoords(evt.nx, evt.ny);
        const btn = evt.button === 'right' ? '3' : evt.button === 'middle' ? '2' : '1';
        execFileSync('xdotool', ['mousemove', '--sync', String(x), String(y)]);
        execFileSync('xdotool', [
          'click',
          ...(evt.type === 'dblclick' ? ['--repeat', '2'] : []),
          btn,
        ]);
      } else if (evt.type === 'pointer_down' || evt.type === 'pointer_up') {
        const { x, y } = toPixelCoords(evt.nx, evt.ny);
        const btn = evt.button === 'right' ? '3' : evt.button === 'middle' ? '2' : '1';
        execFileSync('xdotool', ['mousemove', '--sync', String(x), String(y)]);
        execFileSync('xdotool', [evt.type === 'pointer_down' ? 'mousedown' : 'mouseup', btn]);
      } else if (evt.type === 'wheel') {
        const clicks = Math.max(1, Math.min(6, Math.round(Math.abs(evt.deltaY || 120) / 100)));
        const btn = (evt.deltaY || 0) >= 0 ? '5' : '4';
        execFileSync('xdotool', ['click', '--repeat', String(clicks), btn]);
      } else if (evt.type === 'key_down' && typeof evt.key === 'string') {
        const mods = [
          ...(evt.ctrl ? ['ctrl'] : []),
          ...(evt.alt ? ['alt'] : []),
          ...(evt.shift ? ['shift'] : []),
        ];
        const mapped = mapKeyForXdotool(evt.key);
        const combo = mods.length > 0 ? `${mods.join('+')}+${mapped}` : mapped;
        if (evt.key.length === 1 && mods.length === 0) {
          execFileSync('xdotool', ['type', '--clearmodifiers', '--delay', '4', '--', evt.key]);
        } else {
          execFileSync('xdotool', ['key', combo]);
        }
      } else if (evt.type === 'text_paste' && typeof evt.text === 'string') {
        execFileSync('xdotool', ['type', '--clearmodifiers', '--delay', '4', '--', evt.text]);
      }
      return;
    }

    if (linuxBackend === 'powershell') {
      if (evt.type === 'pointer_move') {
        const { x, y } = toPixelCoords(evt.nx, evt.ny);
        sendWinCommand(`MOVE\t${x}\t${y}`);
      } else if (evt.type === 'click') {
        const { x, y } = toPixelCoords(evt.nx, evt.ny);
        sendWinCommand(`CLICK\t${x}\t${y}`);
      } else if (evt.type === 'pointer_down') {
        const { x, y } = toPixelCoords(evt.nx, evt.ny);
        sendWinCommand(`DOWN\t${x}\t${y}`);
      } else if (evt.type === 'pointer_up') {
        const { x, y } = toPixelCoords(evt.nx, evt.ny);
        sendWinCommand(`UP\t${x}\t${y}`);
      } else if (evt.type === 'wheel') {
        sendWinCommand(`WHEEL\t${-(Number(evt.deltaY) || 0)}`);
      } else if (evt.type === 'text_paste' && typeof evt.text === 'string') {
        sendWinCommand(`TEXT\t${Buffer.from(evt.text, 'utf8').toString('base64')}`);
      }
      return;
    }

    if (linuxBackend === 'osascript') {
      if (evt.type === 'text_paste' && typeof evt.text === 'string') {
        execFileSync('pbcopy', [], { input: evt.text, encoding: 'utf8' });
        execFileSync('osascript', [
          '-e',
          'tell application "System Events" to keystroke "v" using command down',
        ]);
      } else if (evt.type === 'key_down' && evt.key === 'Enter') {
        execFileSync('osascript', ['-e', 'tell application "System Events" to key code 36']);
      } else if (evt.type === 'key_down' && evt.key === 'Escape') {
        execFileSync('osascript', ['-e', 'tell application "System Events" to key code 53']);
      } else {
        console.log(`[osascript-log] ${evt.type}`, evt);
      }
    }
  } catch (err) {
    console.warn('[agent] input step failed:', err?.message || err);
  }
}

console.log(
  `Tantra Nous Host Agent starting (platform=${process.platform}, backend=${linuxBackend}, screen=${opts.screenW}x${opts.screenH}, armed=${!isDryRun})`
);

function connect() {
  const ws = new WebSocket(opts.url);

  ws.addEventListener('open', () => {
    ws.send(
      JSON.stringify({
        type: 'auth',
        roomId: opts.room,
        role: 'agent',
        token: opts.token,
        platform: `${process.platform}/${linuxBackend}`,
        armed: !isDryRun,
        dryRun: isDryRun,
      })
    );
  });

  ws.addEventListener('message', (msgEvent) => {
    try {
      const msg = JSON.parse(String(msgEvent.data));
      if (msg.type === 'auth_ok') {
        console.log(`[agent] Authenticated to room ${opts.room}`);
      } else if (msg.type === 'portal_input' && msg.event) {
        injectInput(msg.event);
        if (msg.event.type === 'panic_disarm') {
          ws.send(
            JSON.stringify({
              type: 'agent_status',
              armed: false,
              dryRun: true,
              platform: `${process.platform}/${linuxBackend}`,
            })
          );
        }
      } else if (msg.type === 'agent_arm') {
        armed = Boolean(msg.armed) && linuxBackend !== 'none';
        ws.send(
          JSON.stringify({
            type: 'agent_status',
            armed,
            dryRun: !armed,
            platform: `${process.platform}/${linuxBackend}`,
          })
        );
        console.log(`[agent] Armed state changed -> ${armed}`);
      }
    } catch {
      // Ignore malformed payloads
    }
  });

  ws.addEventListener('close', (ev) => {
    console.log(`[agent] Disconnected (code=${ev.code}). Reconnecting in 2.5s...`);
    setTimeout(connect, 2500);
  });

  ws.addEventListener('error', (err) => {
    console.warn('[agent] WebSocket error:', err?.message || 'connection issue');
  });
}

connect();
