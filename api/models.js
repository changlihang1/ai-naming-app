import { listModels } from '../lib/models.js';

export default async function handler(req, res) {
  res.status(200).json({ ok: true, models: listModels() });
}
