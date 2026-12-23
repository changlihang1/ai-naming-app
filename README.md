# AI 起名平台（Vercel + Supabase）

一个可以切换多个大模型的中文起名网页：输入起名需求，模型以流式方式给出 3 组名字和寓意解释，生成结果自动存进 Supabase，页面下方能看到历史记录。

## 功能

- 流式输出（SSE）：名字和寓意一个字一个字往外蹦，不用等全文生成完
- 多模型切换：豆包（火山方舟）、DeepSeek、通义千问、Kimi，另加拓展任务里的智谱 GLM，一个下拉框切换
- 名字风格：不限 / 国风 / 现代简约 / 中文名 + 英文名（拔高拓展）
- 一套调用代码适配所有模型：配置集中在 `lib/models.js` 的 `modelConfigMap`，加模型只加配置
- 起名历史入库：需求、结果、模型名写进 Supabase 的 `name_history` 表
- 密钥全部走环境变量，`.env` 已被 `.gitignore` 排除

## 目录结构

```
ai-naming-platform/
├── api/
│   ├── name.js         # 核心接口：流式调用模型 + 入库
│   ├── history.js      # 历史记录查询
│   └── models.js       # 模型清单（给下拉框用）
├── lib/
│   └── models.js       # modelConfigMap 模型配置表
├── supabase/
│   └── schema.sql      # 建表 SQL + RLS 策略
├── index.html          # 前端页面（原生 JS，无框架）
├── dev-server.js       # 本地开发服务器
├── .env.example        # 环境变量模板
├── .gitignore
└── package.json
```

## 本地运行

1. 安装依赖

```
npm install @supabase/supabase-js dotenv
```

2. 复制 `.env.example` 为 `.env`，填真实值

```
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_ANON_KEY=xxxx
DOUBAO_API_KEY=xxxx
```

3. 启动

```
npm run dev          # 打开 http://localhost:3000
```

装了 Vercel CLI 也可以 `npm run vercel-dev`。没有密钥想先看效果，用模拟模式：`MOCK_AI=1 npm run dev`（PowerShell 里写 `$env:MOCK_AI=1; npm run dev`），会用本地假数据跑通整条流式链路。

## Supabase 建表

打开 Supabase → SQL Editor → 粘贴 `supabase/schema.sql` 执行。调试期保留脚本里那条 `debug_allow_all` 策略即可读写；正式上线按脚本注释删掉它，改成服务端用 `SUPABASE_SERVICE_ROLE_KEY` 写入、浏览器只读。

## 模型平台对照

| 模型 | baseURL | 模型名 | 密钥环境变量 |
| --- | --- | --- | --- |
| 豆包（火山方舟） | https://ark.cn-beijing.volces.com/api/v3 | 推理接入点 ID（ep- 开头） | DOUBAO_API_KEY |
| DeepSeek | https://api.deepseek.com/v1 | deepseek-chat | DEEPSEEK_API_KEY |
| 通义千问 | https://dashscope.aliyuncs.com/compatible-mode/v1 | qwen-plus | DASHSCOPE_API_KEY |
| Kimi | https://api.moonshot.cn/v1 | moonshot-v1-8k | MOONSHOT_API_KEY |
| 智谱 GLM | https://open.bigmodel.cn/api/paas/v4 | glm-4-flash | GLM_API_KEY |

五家都是 OpenAI 兼容接口，所以后端只写一段 `fetch` 循环读配置，不用给每个模型写一套调用分支。智谱这一项就是拓展任务的做法：只在 `modelConfigMap` 里加一段配置，`api/name.js` 一行没改。

注意两点：

- 火山方舟的 OpenAI 兼容网关实际是 `/api/v3`，不是 `/v1`。平台若调整，改 `DOUBAO_BASE_URL` 即可，不用动代码。
- 方舟一般要先在控制台创建「推理接入点」，把 `ep-` 开头的接入点 ID 填到 `DOUBAO_MODEL`；直接用模型名能否调通，取决于账号开通情况。

## 部署到 Vercel

1. 确认 `.env` 在 `.gitignore` 里，推代码时不会被带上去
2. 推送 GitHub

```
git init
git add .
git commit -m "feat: AI 起名平台（多模型 + 流式输出 + 历史入库）"
git branch -M main
git remote add origin https://github.com/你的账号/ai-naming-platform.git
git push -u origin main
```

3. Vercel → Add New Project → 导入这个仓库
4. Project Settings → Environment Variables，把 `.env` 里的内容逐条填进去，Production / Preview / Development 全勾
5. Deploy，拿到 `https://xxx.vercel.app` 公网地址

## 常见问题

| 现象 | 排查方向 |
| --- | --- |
| 提示"未配置 XXX_API_KEY" | Vercel 环境变量少了对应密钥，或改完没重新部署 |
| 某个模型报 401 | 密钥贴错、带空格，或该密钥没开通对应模型 |
| 通义千问报 404 | 用了普通地址，必须走 compatible-mode/v1 |
| 有结果但历史记录空 | 建表 SQL 没执行成功，或 RLS 策略没放行，看接口返回的 saveError |
| 线上流式"一次性蹦出来" | 中间代理缓存；本项目已设 no-cache 与 X-Accel-Buffering: no |
