/* ============================================================
   创意看板 · AI 自动归类维度（本地规则 / 学习词典）
   对齐 Streamlit views/classify.py 的「待归类项 / 本地批量归类 / 人工确认学习」；
   大模型归类需密钥与后端，公开 Pages 版不提供（在页面里如实说明）。
   ============================================================ */
(function (CK) {
  "use strict";
  const $ = CK.$, $$ = CK.$$, esc = CK.esc;
  const C = CK.classify = {};
  const DIMS = [["brand", "品类"], ["channel", "渠道"], ["task_type", "任务类型"], ["category", "岗位"]];
  let tab = "pending";

  function suggest(r) {
    const pv = CK.parseProduct(r.product, r.brand);
    const out = { brand: pv.brand, channel: pv.channel, task_type: pv.task_type, category: pv.category };
    (CK.learnRules() || []).forEach(x => {
      if (String(r.product || "").indexOf(x.keyword) >= 0 && x.dim in out) out[x.dim] = x.value;
    });
    return out;
  }
  function diffs() {
    const out = [];
    (CK.DATA || []).forEach(r => {
      const s = suggest(r);
      DIMS.forEach(([k, n]) => {
        const old = String(r[k] == null ? "" : r[k]);
        const neu = String(s[k] == null ? "" : s[k]);
        if (neu && neu !== "其他" && neu !== old) out.push({ id: r.id, product: r.product, dim: k, dimName: n, old: old || "（空）", neu: neu });
      });
    });
    return out;
  }
  function pending() {
    return (CK.DATA || []).filter(r =>
      String(r.task_type || "") === "其他" || String(r.brand || "") === "其他" ||
      String(r.brand_label || "") === CK.blank("brand"));
  }

  function render() {
    const box = $("#cl-body");
    if (!box) return;
    $$("#cl-tabs .rd-tab").forEach(t => t.classList.toggle("on", t.dataset.t === tab));
    if (tab === "pending") {
      const p = pending();
      box.innerHTML = `<div class="rd-note">从「项目需求」文本自动提取品类 / 渠道 / 任务类型 / 岗位，解决大量归为「其他」的问题。</div>
        <div class="rd-metric"><div class="lb">待归类 / 归为其他</div><div class="vl">${p.length}</div></div>
        ${p.length ? `<div class="tblbox"><table><thead><tr><th>ID</th><th>项目需求</th><th>品类</th><th>渠道</th><th>任务类型</th><th>岗位</th></tr></thead>
          <tbody>${p.slice(0, 200).map(r => `<tr><td>${esc(r.id)}</td><td class="tcell">${esc(r.product)}</td>
            <td>${esc(r.brand_label || r.brand || "")}</td><td>${esc(r.channel_label || "")}</td>
            <td>${esc(r.task_type || "")}</td><td>${esc(r.category || "")}</td></tr>`).join("")}</tbody></table></div>
          <div class="hint">仅展示前 200 条 · 推荐先到「本地批量归类」一键识别，再用学习词典修正少量误判。</div>`
        : '<div class="rd-ok">没有需要归类的任务</div>'}`;
    } else if (tab === "local") {
      const d = diffs();
      box.innerHTML = `<div class="rd-note"><b>本地规则批量归类（离线可用）</b>：基于与工作台同源的增强词典，
        无需联网；只覆盖识别为具体值的字段，不会把已有正确值清空。</div>
        <div class="rd-metric"><div class="lb">本次将修正字段数</div><div class="vl">${d.length}</div></div>
        ${d.length ? `<div class="tblbox"><table><thead><tr><th>ID</th><th>项目需求</th><th>维度</th><th>原值</th><th>新值</th></tr></thead>
          <tbody>${d.slice(0, 300).map(x => `<tr><td>${esc(x.id)}</td><td class="tcell">${esc(String(x.product || "").slice(0, 28))}</td>
            <td>${esc(x.dimName)}</td><td>${esc(x.old)}</td><td><b>${esc(x.neu)}</b></td></tr>`).join("")}</tbody></table></div>
          <div class="rd-actions"><button class="btn primary" id="cl-apply">确认应用本地归类</button></div>`
        : '<div class="rd-ok">当前数据已全部归类，无需修正</div>'}
        <div class="rd-divider"></div>
        <div class="rd-note"><b>大模型归类</b>：网页版是纯静态站点（无后端、无密钥），不提供大模型调用；
          如需大模型归类请回到本机工作台的「AI 自动归类」页，密钥只在本机使用。</div>`;
      const a = $("#cl-apply", box);
      if (a) a.onclick = () => {
        d.forEach(x => CK.setEdit(x.id, x.dim, x.neu));
        CK.toast("已修正 " + d.length + " 个字段");
        CK.renderAll();
      };
    } else {
      const rules = CK.learnRules() || [];
      box.innerHTML = `<div class="rd-note"><b>人工确认 → 沉淀学习词典</b>：把某个关键词映射到正确维度值，
        之后所有包含该词的任务都会自动这样归类，越用越准（只保存在当前浏览器）。</div>
        ${rules.length ? `<div class="tblbox"><table><thead><tr><th>关键词</th><th>维度</th><th>归类值</th><th>操作</th></tr></thead>
          <tbody>${rules.map(x => `<tr><td>${esc(x.keyword)}</td><td>${esc(x.dim)}</td><td>${esc(x.value)}</td>
            <td><button class="btn" data-kw="${esc(x.keyword)}" data-dim="${esc(x.dim)}">删除</button></td></tr>`).join("")}</tbody></table></div>`
        : '<div class="hint">学习词典为空</div>'}
        <div class="panel-title"><i></i>新增一条学习规则</div>
        <div class="rd-opts">
          <label>关键词 <input id="cl-kw" placeholder="出现在项目需求里的词"></label>
          <label>维度 <select id="cl-dim">${DIMS.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join("")}</select></label>
          <label>归类值 <input id="cl-val" placeholder="如：川珍 / 京东 / 内袋设计"></label>
          <button class="btn primary" id="cl-add">保存规则</button>
        </div>`;
      $$("[data-kw]", box).forEach(b => {
        b.onclick = () => { CK.deleteLearn(b.dataset.kw, b.dataset.dim); CK.toast("已删除规则"); C.render(); };
      });
      const add = $("#cl-add", box);
      if (add) add.onclick = () => {
        const kw = $("#cl-kw", box).value, dim = $("#cl-dim", box).value, val = $("#cl-val", box).value;
        if (CK.addLearn(kw, dim, val)) { CK.toast("已学习：" + kw + " → " + val); C.render(); }
        else CK.toast("关键词和归类值都不能为空");
      };
    }
  }

  C.init = function () {
    $$("#cl-tabs .rd-tab").forEach(t => { t.onclick = () => { tab = t.dataset.t; C.render(); }; });
  };
  C.resetTab = function () { tab = "pending"; };
  C.render = render;
})(window.CK);
