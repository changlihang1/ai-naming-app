// ---------------------------------------------------------------------------
// 本地演示用的兜底存储：没配 Supabase 时把历史写进 data/history.json
// 只在可写的本机/容器环境下生效；Vercel 生产环境请配 Supabase 走真库
// ---------------------------------------------------------------------------
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MAX_ROWS = 200;

// Vercel 的运行目录只读，兜底文件落到系统的临时目录（同一实例内有效）
function filePath() {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), 'ai-naming-platform', 'history.json');
  }
  return path.join(process.cwd(), 'data', 'history.json');
}

function readAll() {
  try {
    const raw = fs.readFileSync(filePath(), 'utf8');
    const rows = JSON.parse(raw);
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export function appendLocal({ requirement, result, modelName }) {
  try {
    const rows = readAll();
    const row = {
      id: Date.now(),
      user_requirement: requirement,
      name_result: result,
      model_name: modelName,
      created_at: new Date().toISOString()
    };
    rows.unshift(row);
    fs.mkdirSync(path.dirname(filePath()), { recursive: true });
    fs.writeFileSync(filePath(), JSON.stringify(rows.slice(0, MAX_ROWS), null, 2), 'utf8');
    return { saved: true, store: 'local' };
  } catch (error) {
    return { saved: false, reason: '本地兜底存储不可写：' + (error?.message || String(error)) };
  }
}

export function listLocal(limit = 20) {
  return readAll().slice(0, limit);
}
