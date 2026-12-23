import { createClient } from '@supabase/supabase-js';

function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export default async function handler(req, res) {
  const supabase = getSupabase();
  if (!supabase) {
    res.status(200).json({ ok: true, records: [], note: '未配置 Supabase，历史记录不可用' });
    return;
  }

  const limit = Math.min(Number(req.query?.limit) || 20, 50);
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
