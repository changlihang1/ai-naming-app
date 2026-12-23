import { createClient } from '@supabase/supabase-js';
import { getModelConfig } from '../lib/models.js';

function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

const STYLE_HINT = {
  auto: '',
  guofeng: '名字风格偏向国风，可从诗词典故、经典意象中取字。',
  modern: '名字风格偏向现代简约，读音清爽、字形简洁。',
  english: '同时给出中文名与对应的英文名，英文名要求地道、好读好记。'
};

function buildMessages(requirement, style) {
  const styleHint = STYLE_HINT[style] || '';
  return [
    {
      role: 'system',
      content:
        '你是一位中文起名顾问。请严格按下面的格式输出，不要输出多余的开场白和总结：\n' +
        '第一组：名字（每个字单独注音）\n寓意：一到两句解释\n' +
        '第二组：……\n寓意：……\n' +
        '第三组：……\n寓意：……'
    },
    {
      role: 'user',
      content: `起名需求：${requirement}${styleHint ? '\n' + styleHint : ''}\n请给出 3 组名字方案。`
    }
  ];
}

async function callUpstream({ config, apiKey, messages, onDelta }) {
  const url = `${config.baseURL.replace(/\/+$/, '')}/chat/completions`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: config.model,
      messages,
      stream: true,
      temperature: 0.8
    })
  });

  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => '');
    throw new Error(`${config.label} 接口返回 ${response.status}：${detail.slice(0, 300)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() || '';

    for (const block of blocks) {
      for (const line of block.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload) continue;
        if (payload === '[DONE]') return fullText;
        try {
          const json = JSON.parse(payload);
          const delta = json.choices?.[0]?.delta?.content || '';
          if (delta) {
            fullText += delta;
            onDelta(delta);
          }
        } catch {
          // 心跳、注释行等非 JSON 分片直接跳过
        }
      }
    }
  }
  return fullText;
}

async function callMock(onDelta) {
  const fake = [
    '第一组：李知遥\n寓意：知遥取自"知向谁说，遥寄相思"，寓意心有所向、目光长远。\n',
    '第二组：李锦书\n寓意：锦书出自"云中谁寄锦书来"，寓意温润有才、情意绵长。\n',
    '第三组：李砚舟\n寓意：砚为文房之物，舟取行稳致远，寓意沉静好学、从容有度。\n'
  ];
  let fullText = '';
  for (const chunk of fake) {
    for (let i = 0; i < chunk.length; i += 6) {
      const piece = chunk.slice(i, i + 6);
      fullText += piece;
      onDelta(piece);
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
  }
  return fullText;
}

async function saveHistory({ requirement, result, modelName }) {
  const supabase = getSupabase();
  if (!supabase) return { saved: false, reason: '未配置 SUPABASE_URL 或密钥' };
  const { error } = await supabase.from('name_history').insert({
    user_requirement: requirement,
    name_result: result,
    model_name: modelName
  });
  if (error) return { saved: false, reason: error.message };
  return { saved: true };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: '只支持 POST 请求' });
    return;
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body || '{}');
    } catch {
      body = {};
    }
  }
  body = body || {};

  const requirement = String(body.requirement || '').trim();
  const style = String(body.style || 'auto');
  if (!requirement) {
    res.status(400).json({ ok: false, error: '请先填写起名需求' });
    return;
  }

  const { key, config } = getModelConfig(body.model);
  const apiKey = process.env[config.apiKeyEnv];
  const mockMode = process.env.MOCK_AI === '1';

  if (!apiKey && !mockMode) {
    res.status(500).json({
      ok: false,
      error: `未配置 ${config.apiKeyEnv}，请在 .env（本地）或 Vercel 环境变量（线上）里填写后再试`
    });
    return;
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });

  const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);
  send({ type: 'start', model: key, label: config.label, mock: mockMode });

  let fullText = '';
  let errorMessage = '';

  try {
    const messages = buildMessages(requirement, style);
    if (mockMode) {
      fullText = await callMock((delta) => send({ type: 'delta', text: delta }));
    } else {
      fullText = await callUpstream({
        config,
        apiKey,
        messages,
        onDelta: (delta) => send({ type: 'delta', text: delta })
      });
    }
  } catch (error) {
    errorMessage = error?.message || String(error);
    send({ type: 'error', message: errorMessage });
  }

  let history = { saved: false, reason: '生成失败未入库' };
  if (!errorMessage && fullText.trim()) {
    history = await saveHistory({ requirement, result: fullText, modelName: config.label });
  }

  send({
    type: 'done',
    model: key,
    length: fullText.length,
    saved: history.saved,
    saveError: history.saved ? '' : history.reason
  });
  res.end();
}
