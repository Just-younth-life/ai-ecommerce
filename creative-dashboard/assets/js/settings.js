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
    box.innerHTML = `
      <div class="panel-title"><i></i>交付时效阈值<span class="csub">报表页风险色标与散点阈值线共用</span></div>
      <div class="rd-opts">
        <label>阈值（天，1~90）<input id="st-th" type="number" min="1" max="90" value="${CK.S.report.threshold}" style="width:90px"></label>
        <span class="rd-note">达标绿、1.5 倍内黄、超出红；修改后自动记住并同步报表页。</span>
      </div>
      <div class="panel-title"><i></i>数据源与本地修改<span class="csub">所有修改只保存在当前浏览器</span></div>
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
      <div class="rd-note">静态站点无后端：不能改管理员密码、不能把本地修改同步给其他访客、不能调用大模型。
        需要多人协同与真实入库，请使用本机工作台并重新运行 <code>python build_site.py</code> 生成新快照。</div>`;

    const th = $("#st-th", box);
    if (th) th.onchange = () => {
      let v = CK.clamp(parseInt(th.value, 10) || 7, 1, 90);
      CK.S.report.threshold = v; th.value = v; CK.saveSettings();
      CK.toast("交付时效阈值已设为 " + v + " 天");
      if (CK.S.page === "report") CK.report.render();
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
