import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const ROOT = process.cwd();
const DEBOUNCE_MS = 5000;
const IGNORED_PREFIXES = ['.git', 'node_modules'];

let timer = null;
let isSyncing = false;
let pendingSync = false;

function shouldIgnore(filename) {
  if (!filename) return true;
  const normalized = filename.replace(/\\/g, '/');
  return (
    IGNORED_PREFIXES.some(
      (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
    ) ||
    normalized.endsWith('.tmp') ||
    normalized.endsWith('~')
  );
}

function formatTimestamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

function runGit(command) {
  return execSync(command, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function syncToGitHub() {
  if (isSyncing) {
    pendingSync = true;
    return;
  }

  isSyncing = true;
  try {
    const status = runGit('git status --porcelain');
    if (!status) {
      return;
    }

    const changedFiles = status
      .split(/\r?\n/)
      .map((line) => line.slice(3).trim())
      .filter(Boolean);

    const summary =
      changedFiles.length <= 3
        ? changedFiles.join(', ')
        : `${changedFiles.slice(0, 3).join(', ')} (+${changedFiles.length - 3} lainnya)`;

    const message = `Auto-sync: ${summary} (${formatTimestamp()})`;

    console.log(`[auto-sync] Perubahan terdeteksi: ${summary}`);
    runGit('git add -A');
    runGit(`git commit -m "${message.replace(/"/g, "'")}"`);
    runGit('git push origin main');
    console.log(`[auto-sync] Berhasil push ke GitHub pada ${formatTimestamp()}`);
  } catch (err) {
    const detail = err.stderr ? err.stderr.toString().trim() : err.message;
    console.error(`[auto-sync] Gagal sinkronisasi: ${detail}`);
  } finally {
    isSyncing = false;
    if (pendingSync) {
      pendingSync = false;
      scheduleSync();
    }
  }
}

function scheduleSync() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    syncToGitHub();
  }, DEBOUNCE_MS);
}

console.log(`[auto-sync] Memantau perubahan di ${path.basename(ROOT)}...`);
console.log('[auto-sync] Setiap perubahan yang disimpan akan otomatis di-push ke GitHub dalam 5 detik.');
console.log('[auto-sync] Tekan Ctrl+C untuk berhenti.\n');

fs.watch(ROOT, { recursive: true }, (_eventType, filename) => {
  if (shouldIgnore(filename)) return;
  scheduleSync();
});
