// 模型配置表：所有模型共用一套 OpenAI 兼容调用代码。
// 以后新增模型，只需要在这个对象里加一项配置，api/name.js 的调用逻辑一行都不用改。
// 注意：这里只写“密钥在哪个环境变量里”，不写密钥本身，密钥永远放在 .env / Vercel 环境变量中。

export const modelConfigMap = {
  doubao: {
    label: '豆包（火山方舟）',
    baseURL: process.env.DOUBAO_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v3',
    model: process.env.DOUBAO_MODEL || 'doubao-seed-1-6-250615',
    apiKeyEnv: 'DOUBAO_API_KEY'
  },
  deepseek: {
    label: 'DeepSeek',
    baseURL: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    apiKeyEnv: 'DEEPSEEK_API_KEY'
  },
  qwen: {
    label: '通义千问（DashScope 兼容模式）',
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    apiKeyEnv: 'DASHSCOPE_API_KEY'
  },
  kimi: {
    label: 'Kimi（月之暗面）',
    baseURL: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k',
    apiKeyEnv: 'MOONSHOT_API_KEY'
  },
  // 拓展任务：第五个模型只加这一段配置，api/name.js 的调用代码一行没改
  glm: {
    label: '智谱 GLM',
    baseURL: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4-flash',
    apiKeyEnv: 'GLM_API_KEY'
  }
};

export const DEFAULT_MODEL = 'doubao';

// 取配置：传了不存在的模型名就回落到默认模型，避免前端传错直接报错
export function getModelConfig(modelKey) {
  const key = modelConfigMap[modelKey] ? modelKey : DEFAULT_MODEL;
  return { key, config: modelConfigMap[key] };
}

// 给前端下拉框用的模型列表，只暴露安全信息（不含密钥）
export function listModels() {
  return Object.entries(modelConfigMap).map(([key, config]) => ({
    key,
    label: config.label,
    model: config.model,
    ready: Boolean(process.env[config.apiKeyEnv])
  }));
}
