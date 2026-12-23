import { createClient } from '@supabase/supabase-js';
import { getModelConfig } from '../lib/models.js';
import { appendLocal } from '../lib/store.js';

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

// 模拟数据也跟输入走：同一个需求每次得到稳定的方案，不同需求结果不同
const CHAR_GLOSS = {
  知: '见识通达', 远: '志向高远', 清: '澄澈明净', 怀: '心怀宽广', 疏: '洒脱疏朗',
  景: '前程景明', 南: '温润和煦', 砚: '沉静好学', 书: '文墨书香', 云: '自在高远',
  松: '坚韧长青', 朗: '心境明朗', 熙: '和暖安宁', 芷: '芳洁自持', 舟: '行稳致远',
  锦: '美好丰盈', 曦: '晨光初照', 屿: '沉静坚定', 禾: '质朴生长', 澈: '通透纯净',
  予: '温厚有予', 简: '简洁自守', 夏: '明朗热烈', 叙: '条理从容', 澄: '心地澄明'
};
const MOCK_POOL = {
  guofeng: ['知', '远', '清', '怀', '疏', '景', '南', '砚', '书', '云', '松', '锦', '舟', '芷', '朗', '熙'],
  modern: ['朗', '屿', '禾', '澈', '曦', '清', '南', '简', '叙', '予', '澄', '夏', '景', '云', '知', '砚'],
  english: ['朗', '屿', '禾', '澈', '曦', '清', '予', '简', '夏', '景', '云', '锦', '南', '舟', '知', '叙'],
  auto: ['知', '远', '清', '朗', '南', '砚', '书', '云', '锦', '禾', '澈', '曦', '景', '予', '松', '熙']
};
const EN_NAMES = ['Aaron 亚伦', 'Ethan 伊森', 'Leo 利奥', 'Nathan 内森', 'Owen 欧文', 'Ryan 瑞安'];
const QUALITY = ['目光长远、行事有度', '温润有才、情意绵长', '沉着笃定、行稳致远', '清朗自持、不失锋芒'];

function hashStr(str) {
  let h = 2166136261;
  for (const ch of String(str)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function mockSurname(requirement, seed) {
  const hit = requirement.match(/姓\s*([\u4e00-\u9fa5]{1,2})/);
  if (hit) return hit[1];
  const fallback = ['李', '王', '张', '林', '陈', '周', '吴', '郑', '徐', '赵', '黄', '刘'];
  return fallback[seed % fallback.length];
}

async function callMock(onDelta, { requirement = '', style = 'auto' } = {}) {
  const seed = hashStr(requirement + '|' + style);
  const pool = MOCK_POOL[style] || MOCK_POOL.auto;
  const surname = mockSurname(requirement, seed);
  const quality = QUALITY[seed % QUALITY.length];
  const parts = [];
  for (let i = 0; i < 3; i += 1) {
    const a = pool[(seed + i * 5) % pool.length];
    let b = pool[(seed + i * 7 + 3) % pool.length];
    if (b === a) b = pool[(seed + i * 7 + 4) % pool.length];
    const en = style === 'english' ? `\n英文名：${EN_NAMES[(seed + i) % EN_NAMES.length]}` : '';
    parts.push(
      `第${['一', '二', '三'][i]}组：${surname}${a}${b}${en}\n` +
        `寓意：「${a}」取${CHAR_GLOSS[a] || '清正自持'}，「${b}」取${CHAR_GLOSS[b] || '温润有成'}，合为${quality}之意。\n`
    );
  }
  let fullText = '';
  for (const chunk of parts) {
    for (let i = 0; i < chunk.length; i += 6) {
      const piece = chunk.slice(i, i + 6);
      fullText += piece;
      onDelta(piece);
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
  }
  return fullText;
}

async function saveHistory({ requirement, result, modelName }) {
  const supabase = getSupabase();
  // 没配 Supabase 时退回本地文件存储，保证演示时历史列表不是空的
  if (!supabase) return appendLocal({ requirement, result, modelName });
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
      fullText = await callMock((delta) => send({ type: 'delta', text: delta }), {
        requirement,
        style
      });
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
