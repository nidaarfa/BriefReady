import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_SCRIPT_PATH = path.resolve(__dirname, '../ml/predict.py');
const DEFAULT_MODELS_DIR = path.resolve(__dirname, '../ml/models');
const PREDICT_TIMEOUT_MS = 15_000;
const MAX_OUTPUT_BYTES = 1024 * 1024;
const MAX_ANALYSIS_STATEMENTS = 25;

function makeHttpError(statusCode, userMessage) {
  const err = new Error(userMessage);
  err.statusCode = statusCode;
  err.userMessage = userMessage;
  return err;
}

export function getDefaultModelsDir() {
  const configured = (process.env.ML_MODELS_DIR || '').trim();
  return configured ? path.resolve(configured) : DEFAULT_MODELS_DIR;
}

export function areMlModelsPresent(modelsDir = getDefaultModelsDir()) {
  const stage1Path = path.join(modelsDir, 'stage1_fr_nfr_pipeline.joblib');
  const stage2Path = path.join(modelsDir, 'stage2_nfr_subtype_pipeline.joblib');
  return fs.existsSync(stage1Path) && fs.existsSync(stage2Path);
}

function getPythonCommand(override) {
  if (override) return override;
  const envPython = (process.env.PYTHON_EXECUTABLE || '').trim();
  if (envPython) return envPython;
  return process.platform === 'win32' ? 'python' : 'python3';
}

/**
 * Execute the Python ML prediction script safely using spawn (no shell interpolation)
 * and a minimal sanitized environment that never exposes backend API keys.
 */
function runPythonPredictor(texts, options = {}) {
  const scriptPath = options.scriptPath || DEFAULT_SCRIPT_PATH;
  const modelsDir = options.modelsDir || getDefaultModelsDir();
  const pythonCmd = getPythonCommand(options.pythonExecutable);
  const timeoutMs = options.timeoutMs || PREDICT_TIMEOUT_MS;

  if (!fs.existsSync(scriptPath)) {
    return Promise.reject(
      makeHttpError(503, 'The ML classification script is not available on the server.')
    );
  }

  if (!areMlModelsPresent(modelsDir)) {
    return Promise.reject(
      makeHttpError(503, 'Trained ML model files are missing on the server.')
    );
  }

  // Clone environment for Python runtime while stripping all API keys, tokens, and DB secrets
  const safeEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/KEY|SECRET|TOKEN|PASSWORD|SUPABASE|GEMINI/i.test(key)) continue;
    safeEnv[key] = value;
  }
  safeEnv.ML_MODELS_DIR = modelsDir;
  safeEnv.PYTHONIOENCODING = 'utf-8';

  return new Promise((resolve, reject) => {
    let settled = false;
    let stdout = '';
    let stderr = '';
    let outputBytes = 0;

    const child = spawn(pythonCmd, [scriptPath], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: safeEnv,
      windowsHide: true,
    });

    const finishError = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    };

    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      finishError(
        makeHttpError(504, 'Requirement classification timed out. Please try again in a moment.')
      );
    }, timeoutMs);

    child.on('error', () => {
      finishError(
        makeHttpError(503, 'Python ML runtime is unavailable on the server.')
      );
    });

    child.stdout.on('data', (chunk) => {
      outputBytes += chunk.length;
      if (outputBytes > MAX_OUTPUT_BYTES) {
        child.kill('SIGTERM');
        finishError(makeHttpError(502, 'ML predictor returned an oversized response.'));
        return;
      }
      stdout += chunk.toString('utf8');
    });

    child.stderr.on('data', (chunk) => {
      if (stderr.length < 4096) {
        stderr += chunk.toString('utf8');
      }
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);

      let parsed = null;
      try {
        parsed = stdout.trim() ? JSON.parse(stdout.trim()) : null;
      } catch {
        parsed = null;
      }

      if (!parsed || !parsed.success) {
        const statusCode =
          parsed?.errorCode === 'MODEL_NOT_FOUND' || parsed?.errorCode === 'MODEL_LOAD_ERROR'
            ? 503
            : parsed?.errorCode === 'INVALID_INPUT'
            ? 400
            : code === 0
            ? 502
            : 503;
        return reject(
          makeHttpError(
            statusCode,
            parsed?.error || 'Could not classify the requirement text right now.'
          )
        );
      }

      return resolve(parsed);
    });

    child.stdin.on('error', () => {
      // Handled via child close/error events
    });
    child.stdin.end(JSON.stringify({ texts }));
  });
}

/**
 * Classify a single requirement text for POST /api/ml/classify.
 */
export async function classifyRequirementText(text, options = {}) {
  const result = await runPythonPredictor([text], options);
  const prediction = result.predictions?.[0];

  if (!prediction) {
    throw makeHttpError(502, 'ML predictor did not return a classification result.');
  }

  const isNonFunctional = prediction.requirementType === 'Non-Functional Requirement';

  return {
    requirementText: prediction.text,
    requirementType: prediction.requirementType,
    nfrSubtype: isNonFunctional ? prediction.nfrSubtype : null,
    stage1: {
      label: prediction.requirementType,
      model: result.modelInfo.stage1.algorithm,
    },
    stage2: isNonFunctional
      ? {
          applied: true,
          label: prediction.nfrSubtype,
          model: result.modelInfo.stage2.algorithm,
        }
      : {
          applied: false,
          label: null,
          reason: 'Stage 2 only runs when Stage 1 predicts Non-Functional Requirement.',
        },
    modelInfo: result.modelInfo,
  };
}

/**
 * Split a raw project request into distinct requirement statements for additive ML tagging.
 */
export function splitProjectRequestIntoStatements(projectRequest = '') {
  const rawLines = String(projectRequest || '')
    .replace(/\r\n/g, '\n')
    .split('\n');

  const candidates = [];
  const seen = new Set();

  for (const line of rawLines) {
    const strippedLine = line.replace(/^\s*([-*•]|\d+[.)])\s+/, '').trim();
    if (!strippedLine) continue;

    // Skip section markers added by document/URL ingestion
    if (/^---\s*(Extracted from|Reference Website)/i.test(strippedLine)) {
      continue;
    }

    const sentences = strippedLine
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 8);

    for (const sentence of sentences) {
      const key = sentence.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        candidates.push(sentence);
      }
      if (candidates.length >= MAX_ANALYSIS_STATEMENTS) {
        return candidates;
      }
    }
  }

  if (candidates.length === 0 && String(projectRequest).trim().length >= 5) {
    candidates.push(String(projectRequest).trim().slice(0, 1000));
  }

  return candidates;
}

/**
 * Additive ML classification helper for POST /api/analyse.
 * Never throws — if Python or model files are unavailable, Gemini analysis continues normally.
 */
export async function classifyProjectAnalysisSafely(projectRequest, options = {}) {
  try {
    const statements = splitProjectRequestIntoStatements(projectRequest);
    if (statements.length === 0) {
      return {
        available: false,
        note: 'No requirement statements were extracted for ML classification.',
        summary: null,
        statements: [],
      };
    }

    const result = await runPythonPredictor(statements, options);
    const predictions = result.predictions || [];

    let functionalCount = 0;
    let nonFunctionalCount = 0;
    const nfrSubtypeCounts = {};

    for (const item of predictions) {
      if (item.requirementType === 'Functional Requirement') {
        functionalCount += 1;
      } else if (item.requirementType === 'Non-Functional Requirement') {
        nonFunctionalCount += 1;
        if (item.nfrSubtype) {
          nfrSubtypeCounts[item.nfrSubtype] = (nfrSubtypeCounts[item.nfrSubtype] || 0) + 1;
        }
      }
    }

    return {
      available: true,
      note: 'Two-stage ML requirement classification (separate from evidence verification and clarity/ambiguity analysis).',
      modelInfo: result.modelInfo,
      summary: {
        totalStatements: predictions.length,
        functionalCount,
        nonFunctionalCount,
        nfrSubtypeCounts,
      },
      statements: predictions,
    };
  } catch (err) {
    console.warn(`[BriefReady ML] Skipped ML classification: ${err?.message || 'unavailable'}`);
    return {
      available: false,
      note: 'ML classification was unavailable; Gemini requirement analysis and verification completed normally.',
      error: err?.userMessage || 'ML classification unavailable.',
      summary: null,
      statements: [],
    };
  }
}
