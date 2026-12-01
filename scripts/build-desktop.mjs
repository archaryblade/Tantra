#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_BASE = path.join(ROOT, 'dist-electron');
const RUNTIME_DIR = path.join(OUT_BASE, 'app-runtime');
const ICON_SIZES = [16, 32, 48, 64, 128, 256, 512];

function runNodeTool(relScriptPath, args) {
  const fullScript = path.join(ROOT, relScriptPath);
  if (!fs.existsSync(fullScript)) {
    throw new Error(`Missing build tool entry: ${fullScript}`);
  }
  execFileSync(process.execPath, [fullScript, ...args], {
    cwd: ROOT,
    stdio: 'inherit',
  });
}

function writePngWrappedIco(pngPath, icoPath) {
  const pngBytes = fs.readFileSync(pngPath);
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: 1 = icon
  header.writeUInt16LE(1, 4); // count: 1 image

  const entry = Buffer.alloc(16);
  entry.writeUInt8(0, 0); // width (0 => 256px+)
  entry.writeUInt8(0, 1); // height (0 => 256px+)
  entry.writeUInt8(0, 2); // palette colors
  entry.writeUInt8(0, 3); // reserved
  entry.writeUInt16LE(1, 4); // planes
  entry.writeUInt16LE(32, 6); // bpp
  entry.writeUInt32LE(pngBytes.length, 8);
  entry.writeUInt32LE(22, 12); // image data offset (6 + 16)

  fs.mkdirSync(path.dirname(icoPath), { recursive: true });
  fs.writeFileSync(icoPath, Buffer.concat([header, entry, pngBytes]));
}

function ensureDesktopIcons() {
  const buildDir = path.join(ROOT, 'build');
  const srcIcon = path.join(buildDir, 'icon.png');
  const fallbackLogo = path.join(ROOT, 'public', 'assets', 'aistudio', 'main_logo_14281a03.png');
  fs.mkdirSync(buildDir, { recursive: true });

  if (!fs.existsSync(srcIcon)) {
    if (!fs.existsSync(fallbackLogo)) {
      throw new Error('Missing build/icon.png and fallback main_logo_14281a03.png');
    }
    fs.copyFileSync(fallbackLogo, srcIcon);
  }

  const iconsDir = path.join(buildDir, 'icons');
  fs.mkdirSync(iconsDir, { recursive: true });
  const hasConvert =
    process.platform !== 'win32' &&
    spawnSync('convert', ['-version'], { stdio: 'ignore' }).status === 0;

  for (const size of ICON_SIZES) {
    const outPng = path.join(iconsDir, `${size}x${size}.png`);
    if (hasConvert) {
      const res = spawnSync(
        'convert',
        [
          srcIcon,
          '-background',
          'none',
          '-gravity',
          'center',
          '-resize',
          `${size}x${size}`,
          '-extent',
          `${size}x${size}`,
          outPng,
        ],
        { stdio: 'ignore' }
      );
      if (res.status === 0) continue;
    }
    if (size === 256 || size === 512) {
      fs.copyFileSync(srcIcon, outPng);
    }
  }

  const icoPath = path.join(buildDir, 'icon.ico');
  if (!fs.existsSync(icoPath)) {
    const icon256 = path.join(iconsDir, '256x256.png');
    writePngWrappedIco(fs.existsSync(icon256) ? icon256 : srcIcon, icoPath);
  }
}

console.log('[1/4] Building frontend bundle with Vite...');
runNodeTool(path.join('node_modules', 'vite', 'bin', 'vite.js'), ['build']);

console.log('[2/4] Preparing desktop icons & Electron app-runtime...');
ensureDesktopIcons();
fs.rmSync(RUNTIME_DIR, { recursive: true, force: true });
fs.mkdirSync(path.join(RUNTIME_DIR, 'public', 'assets', 'aistudio'), { recursive: true });
fs.mkdirSync(path.join(RUNTIME_DIR, 'public', 'mediapipe-wasm'), { recursive: true });

console.log('[3/4] Bundling server.ts into dist-electron/app-runtime/server.cjs...');
runNodeTool(path.join('node_modules', 'esbuild', 'bin', 'esbuild'), [
  'server.ts',
  '--bundle',
  '--platform=node',
  '--target=node22',
  '--format=cjs',
  `--outfile=${path.join(RUNTIME_DIR, 'server.cjs')}`,
  '--external:vite',
]);

console.log('[4/4] Copying dist, icons, and MediaPipe WASM...');
fs.cpSync(path.join(ROOT, 'dist'), path.join(RUNTIME_DIR, 'dist'), { recursive: true });

const userPngIcon = path.join(ROOT, 'build', 'icon.png');
if (fs.existsSync(userPngIcon)) {
  fs.copyFileSync(userPngIcon, path.join(RUNTIME_DIR, 'icon.png'));
}

const logoSrc = path.join(ROOT, 'public', 'assets', 'aistudio', 'main_logo_14281a03.png');
if (fs.existsSync(logoSrc)) {
  fs.copyFileSync(
    logoSrc,
    path.join(RUNTIME_DIR, 'public', 'assets', 'aistudio', 'main_logo_14281a03.png')
  );
}

const wasmSrc = path.join(ROOT, 'public', 'mediapipe-wasm');
const wasmNodeSrc = path.join(ROOT, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const wasmDst = path.join(RUNTIME_DIR, 'public', 'mediapipe-wasm');
if (fs.existsSync(wasmNodeSrc)) {
  fs.cpSync(wasmNodeSrc, wasmDst, { recursive: true });
} else if (fs.existsSync(wasmSrc)) {
  fs.cpSync(wasmSrc, wasmDst, { recursive: true });
}

console.log(`Prepared Electron app-runtime at ${RUNTIME_DIR}`);
