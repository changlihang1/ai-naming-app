import { createClient } from '@supabase/supabase-js';
import { listLocal } from '../lib/store.js';

function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export default async function handler(req, res) {
  const supabase = getSupabase();
  const limit = Math.min(Number(req.query?.limit) || 20, 50);

  if (!supabase) {
    const records = listLocal(limit);
    res.status(200).json({
      ok: true,
      records,
      note: records.length ? '本地演示存储（未配置 Supabase）' : '还没有记录，先在上面生成一个名字试试'
    });
    return;
  }

  const { data, error } = await supabase
    .from('name_history')
    .select('id, user_requirement, name_result, model_name, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    res.status(500).json({ ok: false, error: error.message, records: [] });
    return;
  }
  res.status(200).json({ ok: true, records: data || [] });
}
