/* ============================================================
   创意看板 · Supabase 连接配置（公开密钥，可放在前端）
   ------------------------------------------------------------
   NEXT_PUBLIC_SUPABASE_URL              → url
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY  → key
   ------------------------------------------------------------
   publishable / anon 密钥本就设计给浏览器使用，不是 service_role 密钥，
   真正的数据边界由 Supabase 的 RLS 策略决定（见 supabase/schema.sql）。
   换项目或换表名时只改这个文件，其余代码不用动。
   ============================================================ */
window.CK_SUPABASE = {
  url: "https://ybwwdogsduxizahjggtr.supabase.co",
  key: "sb_publishable_czIriWrCy7zxy891OJLr5Q_nBUE8bXT",
  tasksTable: "ck_tasks",
  batchesTable: "ck_batches",
  stateTable: "ck_state",
  autoPull: true
};
