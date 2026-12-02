import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

let cachedProbeSignature: string | null = null;
let cachedResolvedPython: string | null = null;

function canRunPython(candidate: string): boolean {
  try {
    execFileSync(candidate, ['--version'], {
      stdio: 'ignore',
      timeout: 2500,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve a working Python executable, returning `null` if Python is not installed
 * in the current runtime container (e.g. Node-only Cloud Run / Publish hosts).
 */
export function resolvePythonExecutable(): string | null {
  const configured = process.env.RCSA_PYTHON_EXECUTABLE?.trim();
  const envRoot = process.env.VIRTUAL_ENV?.trim();
  const pathEnv = process.env.PATH?.trim() || '';
  const signature = `${configured || ''}|${envRoot || ''}|${pathEnv}|${process.cwd()}`;

  if (cachedProbeSignature === signature) {
    return cachedResolvedPython;
  }

  if (configured && ['none', 'disabled', 'false'].includes(configured.toLowerCase())) {
    cachedProbeSignature = signature;
    cachedResolvedPython = null;
    return null;
  }

  const candidates: string[] = [];

  if (configured) {
    candidates.push(configured);
  }
  if (envRoot) {
    candidates.push(
      path.join(envRoot, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
    );
  }
  candidates.push(
    path.join(
      process.cwd(),
      '.venv',
      process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'
    )
  );

  if (process.platform === 'win32') {
    candidates.push('python', 'python3');
  } else {
    candidates.push(
      '/opt/venv/bin/python',
      '/usr/bin/python3',
      '/usr/local/bin/python3',
      '/usr/bin/python',
      'python3',
      'python'
    );
  }

  let found: string | null = null;
  for (const cand of candidates) {
    if (!cand) continue;
    const looksLikePath = cand.includes('/') || cand.includes('\\');
    if (looksLikePath && !fs.existsSync(cand)) {
      continue;
    }
    if (canRunPython(cand)) {
      found = cand;
      break;
    }
  }

  cachedProbeSignature = signature;
  cachedResolvedPython = found;
  return found;
}

/**
 * Detect ENOENT / missing executable errors raised by spawnSync / execFileSync.
 */
export function isPythonUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { code?: string; errno?: string; message?: string };
  if (anyErr.code === 'ENOENT' || anyErr.errno === 'ENOENT') return true;
  const msg = String(anyErr.message || '');
  return /\bENOENT\b/.test(msg) || /spawnSync\s+python/i.test(msg);
}

/**
 * Find the Python used by the active project virtual environment or system PATH.
 * Retained for backward compatibility with callers/tests.
 */
export function getPythonExecutable(): string {
  const resolved = resolvePythonExecutable();
  if (resolved) return resolved;

  const configured = process.env.RCSA_PYTHON_EXECUTABLE?.trim();
  if (configured) return configured;

  return process.platform === 'win32' ? 'python' : 'python3';
}
