/* ============================================================
   创意看板 · 系统设置（数据源 / 阈值 / 恢复 / 维度词典）
   对齐 Streamlit app.py 的 pg_settings；网页版本地修改不写回仓库。
   ============================================================ */
(function (CK) {
  "use strict";
  const $ = CK.$, $$ = CK.$$, esc = CK.esc;
  const T = CK.settings = {};

  T.render = function () {
    const box = $("#st-body");
    if (!box) return;
    const ds = CK.dataSource(), D = CK.DICT || {};
    const SB = CK.SB || { enabled: false, status: { level: "off", msg: "未配置", rows: 0 }, cfg: {} };
    const lv = SB.status.level;
    const stateTxt = lv === "ok" ? "云端已连接" : lv === "missing_table" ? "云端表未创建" :
      lv === "denied" ? "权限被拒绝" : lv === "network" ? "网络不通" : (lv === "off" ? "未配置" : "云端异常");
    const stateCls = lv === "ok" ? "ok" : "warn";
    box.innerHTML = `
      <div class="panel-title"><i></i>Supabase 云端数据<span class="csub">导入表格后写入云端表，跨设备共享</span></div>
      <div class="cb-card">
        <div class="cb-row">
          <span class="cb-state ${stateCls}">${esc(stateTxt)}</span>
          <code>${esc(SB.cfg.url || "未配置")}</code>
          <code>${esc(SB.cfg.tasksTable || "ck_tasks")} / ${esc(SB.cfg.batchesTable || "ck_batches")} / ${esc(SB.cfg.stateTable || "ck_state")}</code>
          <span>云端 <b>${SB.status.rows || 0}</b> 条</span>
        </div>
        <div class="rd-actions">
          <button class="btn" id="st-cloud-test">测试连接</button>
          <button class="btn" id="st-cloud-pull">从云端重新载入</button>
          <button class="btn" id="st-cloud-push">把本地数据推送到云端</button>
          <button class="btn" id="st-cloud-sql">复制建表 SQL</button>
        </div>
        <div class="cb-note">${esc(SB.status.msg || "")}<br>
          导入 Excel / CSV 成功后，明细写入 <code>public.ck_tasks</code>、批次写入 <code>public.ck_batches</code>；
          任务状态修改、明细修正、学习规则、<b>交付时效阈值等共享设置</b>写入 <code>public.ck_state</code>，其他设备刷新后读取。
          首次使用需在 Supabase 控制台 SQL Editor 执行 <code>supabase/schema.sql</code>（页面顶部提示条可一键复制）。</div>
      </div>
      <div class="panel-title"><i></i>交付时效阈值<span class="csub">全站共享设置 · 存云端 ck_state（key = settings）</span></div>
      <div class="rd-opts">
        <label>阈值（天，1~90）<input id="st-th" type="number" min="1" max="90" value="${CK.S.report.threshold}" style="width:90px"></label>
        <span class="rd-note">达标绿、1.5 倍内黄、超出红；${lv === "ok"
          ? "修改后写入云端 <code>ck_state.settings</code>，其他设备刷新页面即同步。"
          : "当前云端未连接，修改只保存在本机浏览器，连上云端后自动补推。"}</span>
        <button class="btn" id="st-settings-sync" style="margin-left:8px">立即同步到云端</button>
      </div>
      <div class="panel-title"><i></i>数据源与本地修改<span class="csub">数据与修改已同步云端；视图偏好仅存当前浏览器</span></div>
      <div class="rd-metrics">
        <div class="rd-metric"><div class="lb">内置快照</div><div class="vl">${ds.builtin}</div></div>
        <div class="rd-metric"><div class="lb">本地导入</div><div class="vl">${ds.imported}</div></div>
        <div class="rd-metric"><div class="lb">明细修正</div><div class="vl">${ds.edits}</div></div>
        <div class="rd-metric"><div class="lb">状态修改</div><div class="vl">${ds.localChanges}</div></div>
        <div class="rd-metric"><div class="lb">当前生效</div><div class="vl">${ds.active}</div></div>
      </div>
      <div class="rd-opts">
        <label>导入方式 <select id="st-mode">
          <option value="append" ${ds.mode === "append" ? "selected" : ""}>追加到现有数据</option>
          <option value="replace" ${ds.mode === "replace" ? "selected" : ""}>替换现有数据</option></select></label>
      </div>
      <div class="rd-actions">
        <button class="btn" id="st-reset-edits">清空明细修正</button>
        <button class="btn" id="st-reset-status">重置状态修改</button>
        <button class="btn primary" id="st-reset-all">清空全部数据</button>
      </div>
      <div class="rd-note">「清空全部数据」会清空本地导入、明细修正、任务状态修改与学习词典（内置 840 条快照已移除，清空后需重新导入）。</div>
      <div class="panel-title"><i></i>维度词典说明<span class="csub">与 engine.py 同源，导入与归类共用</span></div>
      <div class="rd-dict">
        <div><b>品牌 / 品类（${(D.brands || []).length}）</b>：${esc((D.brands || []).join(" · "))}</div>
        <div><b>渠道（${Object.keys(D.channels || {}).length}）</b>：${esc(Object.keys(D.channels || {}).join(" · "))}</div>
        <div><b>任务类型规则</b>：${esc((D.taskTypeRules || []).map(x => x[1]).join(" · "))}</div>
        <div><b>岗位规则</b>：${esc((D.categoryRules || []).map(x => x[1]).join(" · "))}</div>
        <div><b>列名别名</b>：${esc(Object.keys(D.columnAliases || {}).join(" · "))}</div>
      </div>
      <div class="rd-note">未识别的品牌会归为「其他」，在看板里显示为「未标注品类」；可在「原始明细 / 导入」的
        数据明细页直接修正，或到「AI 自动归类」批量归类。</div>
      <div class="panel-title"><i></i>关于网页版</div>
      <div class="rd-note">GitHub Pages 是静态站，数据层已改为直连 Supabase（publishable key + RLS），无需自建后端；
        不能改管理员密码、不能调用大模型。云端表由 RLS 对匿名访客开放读写，若需收紧权限请改用
        Edge Function 或 Supabase Auth；本地 <code>http://localhost:3000</code> 的 Node 服务仍可作为离线备用。</div>`;

    const c1 = $("#st-cloud-test", box), c2 = $("#st-cloud-pull", box),
          c3 = $("#st-cloud-push", box), c4 = $("#st-cloud-sql", box);
    if (c1) c1.onclick = () => {
      if (!CK.SB || !CK.SB.enabled) return CK.toast("Supabase 未配置");
      CK.SB.probe().then(r => {
        CK.toast(r.ok ? "云端连接正常 · " + r.count + " 条" : ("连接失败：" + (r.error || r.code)));
        T.render();
      });
    };
    if (c2) c2.onclick = () => {
      if (!CK.SB || !CK.SB.enabled) return CK.toast("Supabase 未配置");
      CK.SB.boot().then(r => {
        CK.toast(r.ok ? "已从云端载入 " + r.rows + " 条" : ("载入失败：" + (r.error || r.code)));
        T.render();
      });
    };
    if (c3) c3.onclick = () => {
      if (!CK.SB || !CK.SB.enabled) return CK.toast("Supabase 未配置");
      CK.SB.pushLocal().then(r => {
        CK.toast("已把 " + r.added + " 条本地数据推送到云端");
        T.render();
      }).catch(e => CK.toast("推送失败：" + (e.message || e)));
    };
    if (c4) c4.onclick = () => {
      const t = CK.SB ? CK.SB.SCHEMA_SQL : "";
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(() => CK.toast("建表 SQL 已复制"))
          .catch(() => CK.download("supabase_schema.sql", t, "text/plain;charset=utf-8"));
      } else CK.download("supabase_schema.sql", t, "text/plain;charset=utf-8");
    };

    const th = $("#st-th", box);
    if (th) th.onchange = () => {
      let v = CK.clamp(parseInt(th.value, 10) || 7, 1, 90);
      v = CK.setThreshold ? CK.setThreshold(v) : v;
      CK.S.report.threshold = v; th.value = v;
      const sb = CK.SB && CK.SB.enabled;
      CK.toast("交付时效阈值已设为 " + v + " 天" + (sb ? "（正在同步云端，其他设备刷新后生效）" : ""));
      if (CK.S.page === "report") CK.report.render();
      T.render();
    };
    const tsth = $("#st-settings-sync", box);
    if (tsth) tsth.onclick = () => {
      if (!CK.SB || !CK.SB.enabled) return CK.toast("Supabase 未配置");
      CK.SB.pushState({ settings: CK.sharedSettings() }).then(() => {
        CK.toast("设置已写入云端 ck_state.settings");
        T.render();
      }).catch(e => CK.toast("同步失败：" + (e.message || e)));
    };
    const md = $("#st-mode", box);
    if (md) md.onchange = () => { CK.setDataMode(md.value); CK.toast("导入方式已切换"); CK.renderAll(); };
    const e1 = $("#st-reset-edits", box), e2 = $("#st-reset-status", box), e3 = $("#st-reset-all", box);
    if (e1) e1.onclick = () => { CK.resetEdits(); CK.toast("已清空明细修正"); CK.renderAll(); };
    if (e2) e2.onclick = () => { CK.resetOverrides(); CK.toast("已重置状态修改"); CK.renderAll(); };
    if (e3) e3.onclick = () => { CK.resetDataset(); CK.toast("已清空全部数据"); CK.initFilters(); CK.renderAll(); };
  };
  T.init = function () {};
})(window.CK);
