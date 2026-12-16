/* ============================================================
   创意看板 · 图表层（纯内联 SVG / HTML，无第三方依赖）
   line / donut / rank / hbars / shareRows / stackedHBars
   comboPerson（人员堆叠条 + 时长散点 + 阈值线）
   groupedBars / sankey / heatTable
   ============================================================ */
window.CK = window.CK || {};
(function (CK) {
  "use strict";
  const esc = CK.esc, esc2 = CK.esc;

  /* ---------------- 折线（完成趋势） ---------------- */
  function svgLine(el, labels, values, h) {
    h = h || 210;
    const W = Math.max(el.clientWidth || 560, 380), P = { t: 16, r: 12, b: 26, l: 34 };
    const iw = W - P.l - P.r, ih = h - P.t - P.b;
    const mx = Math.max.apply(null, values.concat([1]));
    const x = i => P.l + (labels.length <= 1 ? iw / 2 : (i / (labels.length - 1)) * iw);
    const y = v => P.t + ih - (v / mx) * ih;
    let path = "", area = "";
    values.forEach((v, i) => { path += (i ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1) + " "; });
    if (values.length) area = path + "L" + x(values.length - 1).toFixed(1) + "," + (P.t + ih) + " L" + x(0).toFixed(1) + "," + (P.t + ih) + " Z";
    let grid = "";
    const gl = 4;
    for (let i = 0; i <= gl; i++) {
      const gy = P.t + ih * i / gl;
      grid += '<line x1="' + P.l + '" y1="' + gy + '" x2="' + (W - P.r) + '" y2="' + gy + '" stroke="#e8eef5"/>';
      const val = Math.round(mx * (1 - i / gl));
      grid += '<text x="' + (P.l - 6) + '" y="' + (gy + 3) + '" text-anchor="end" font-size="9" fill="#94a3b8">' + val + "</text>";
    }
    const stride = Math.max(1, Math.ceil(labels.length / 7));
    let ticks = "";
    labels.forEach((lb, i) => {
      if (i % stride) return;
      ticks += '<text x="' + x(i).toFixed(1) + '" y="' + (h - 8) + '" text-anchor="middle" font-size="9" fill="#94a3b8">' + esc(lb) + "</text>";
    });
    let dots = "";
    values.forEach((v, i) => {
      dots += '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="7" fill="transparent" style="cursor:pointer" data-i="' + i + '"><title>' + esc(labels[i]) + " · " + v + " 条</title></circle>" +
        '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="3.2" fill="#0891b2" pointer-events="none"/>';
    });
    el.innerHTML = '<svg width="100%" height="' + h + '" viewBox="0 0 ' + W + " " + h + '">' + grid +
      '<path d="' + area + '" fill="rgba(8,145,178,.10)"/>' +
      '<path d="' + path + '" fill="none" stroke="#0891b2" stroke-width="2.4"/>' + dots + ticks + "</svg>";
  }

  /* ---------------- 环形图 ---------------- */
  function svgDonut(el, rows, h, opts) {
    opts = opts || {};
    h = h || 195;
    const W = el.clientWidth || 420, R = 62, cx = 108, cy = h / 2, sw = 26;
    const total = rows.reduce((a, b) => a + b.v, 0) || 1;
    let acc = 0, arcs = "";
    const C = 2 * Math.PI * R;
    rows.forEach((r, i) => {
      const frac = r.v / total, len = C * frac;
      const dash = len.toFixed(2) + " " + (C - len).toFixed(2);
      const rot = -90 + acc * 360;
      arcs += '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="none" stroke="' + r.c +
        '" stroke-width="' + sw + '" stroke-dasharray="' + dash + '" transform="rotate(' + rot + " " + cx + " " + cy + ')" style="cursor:pointer" data-i="' + i + '"><title>' +
        esc(r.k) + " · " + r.v + " 条 · " + (frac * 100).toFixed(1) + "%</title></circle>";
      acc += frac;
    });
    const showLegend = opts.legend !== false;
    const legend = rows.map(r => {
      const pct = (r.v / total * 100).toFixed(0);
      return '<div style="display:flex;align-items:center;gap:7px;margin:2px 0">' +
        '<i style="width:9px;height:9px;border-radius:2px;background:' + r.c + ';flex:0 0 auto"></i>' +
        '<span style="font-size:11.5px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' + esc(r.k) + '">' + esc(r.k) + "</span>" +
        '<b style="font-size:11.5px;color:#334155">' + r.v + "</b>" +
        '<span style="font-size:10.5px;color:#94a3b8;width:34px;text-align:right">' + pct + "%</span></div>";
    }).join("");
    el.innerHTML = '<div style="display:flex;align-items:center;gap:10px">' +
      '<svg width="' + (cx * 2 + 8) + '" height="' + h + '" viewBox="0 0 ' + (cx * 2 + 8) + " " + h + '" style="flex:0 0 auto">' + arcs +
      '<text x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" font-size="15" font-weight="700" fill="#334155">' + (opts.centerVal != null ? esc(opts.centerVal) : total) + "</text>" +
      '<text x="' + cx + '" y="' + (cy + 13) + '" text-anchor="middle" font-size="9.5" fill="#94a3b8">' + esc(opts.centerLabel || "总任务") + "</text></svg>" +
      (showLegend ? '<div style="flex:1;min-width:0;max-height:' + (h + 6) + 'px;overflow:auto">' + legend + "</div>" : "") + "</div>";
  }

  /* ---------------- 人员排行（分段横条） ---------------- */
  function svgRank(el, rows) {
    const mx = Math.max.apply(null, rows.map(r => r.total).concat([1]));
    el.innerHTML = rows.map(r => {
      const segs = [["已完成", r.done, "#16a34a"], ["进行中", r.doing, "#2563eb"], ["阻塞", r.block, "#dc2626"]]
        .filter(s => s[1] > 0).map(s =>
          '<i style="width:' + (s[1] / mx * 100).toFixed(1) + "%;background:" + s[2] + ';display:block;height:100%" title="' + s[0] + " " + s[1] + '"></i>').join("");
      return '<div style="margin-bottom:7px;cursor:pointer" data-owner="' + esc(r.k) + '">' +
        '<div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:2px">' +
        "<span>" + esc(r.k) + "</span>" +
        '<span style="color:#334155">' + r.total + " / " + r.rate + "%</span></div>" +
        '<div style="display:flex;height:13px;border-radius:3px;overflow:hidden;background:#f1f5f9">' + segs + "</div></div>";
    }).join("");
    CK.$$("[data-owner]", el).forEach(d => {
      d.onclick = () => {
        const o = d.dataset.owner;
        CK.selectOnly("person", "人员 · " + o, (CK.DATA || []).filter(r => r.owner === o));
      };
    });
  }

  /* ---------------- 横向条形（单一数值） ---------------- */
  function svgHBars(el, rows, colorFn) {
    const mx = Math.max.apply(null, rows.map(r => r.v).concat([1]));
    el.innerHTML = rows.map(r => {
      const c = typeof colorFn === "function" ? colorFn(r) : colorFn;
      return '<div style="display:flex;align-items:center;gap:7px;margin:3px 0;cursor:pointer" data-k="' + esc(r.k) + '">' +
        '<span style="width:88px;flex:0 0 88px;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' + esc(r.k) + '">' + esc(r.k) + "</span>" +
        '<span style="flex:1;height:12px;background:#f1f5f9;border-radius:3px;overflow:hidden">' +
        '<i style="display:block;width:' + (r.v / mx * 100).toFixed(1) + "%;height:100%;background:" + c + ';border-radius:3px"></i></span>' +
        '<b style="width:30px;text-align:right;font-size:11px;color:#0891b2">' + r.v + "</b></div>";
    }).join("");
  }

  /* ---------------- 占比：每个维度一行，不裁切 ---------------- */
  function svgShareRows(el, rows, total, onPick) {
    const mx = Math.max.apply(null, rows.map(r => r.v).concat([1]));
    el.innerHTML = rows.map(r => {
      const pct = (r.v / total * 100).toFixed(0);
      return '<div style="display:flex;align-items:center;gap:6px;margin:3px 0;cursor:pointer" data-k="' + esc(r.k) + '">' +
        '<span style="width:88px;flex:0 0 88px;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' + esc(r.k) + '">' + esc(r.k) + "</span>" +
        '<span style="flex:1;height:12px;background:#f1f5f9;border-radius:3px;overflow:hidden">' +
        '<i style="display:block;width:' + (r.v / mx * 100).toFixed(1) + "%;height:100%;background:" + r.c + ';border-radius:3px"></i></span>' +
        '<b style="width:28px;text-align:right;font-size:11px;color:#0891b2">' + r.v + "</b>" +
        '<span style="width:32px;text-align:right;font-size:10px;color:#94a3b8">' + pct + "%</span></div>";
    }).join("");
    CK.$$("[data-k]", el).forEach(d => {
      d.onclick = () => { const r = rows.find(x => x.k === d.dataset.k); if (r) onPick(r); };
    });
  }

  /* ---------------- 堆叠横条（按执行人：阻塞 / 进行中） ---------------- */
  function stackedHBars(el, rows, series, opts) {
    opts = opts || {};
    if (!rows.length) { el.innerHTML = '<div class="empty">无数据</div>'; return; }
    const mx = Math.max.apply(null, rows.map(r => series.reduce((a, s) => a + (r[s.key] || 0), 0)).concat([1]));
    const legend = series.map(s =>
      '<span><i style="background:' + s.color + '"></i>' + esc(s.name) + "</span>").join("");
    el.innerHTML = '<div class="rp-legend">' + legend + "</div>" +
      rows.map(r => {
        const tot = series.reduce((a, s) => a + (r[s.key] || 0), 0);
        const segs = series.map(s => {
          const v = r[s.key] || 0;
          if (!v) return "";
          return '<i style="width:' + (v / mx * 100).toFixed(1) + "%;background:" + s.color + ';display:block;height:100%" title="' + esc(s.name) + " " + v + '"></i>';
        }).join("");
        return '<div style="margin-bottom:7px">' +
          '<div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:2px">' +
          "<span>" + esc(r.k) + "</span>" +
          '<span style="color:#334155">' + series.map(s => esc(s.name) + " " + (r[s.key] || 0)).join(" · ") + " · 合计 " + tot + "</span></div>" +
          '<div style="display:flex;height:13px;border-radius:3px;overflow:hidden;background:#f1f5f9">' + segs + "</div></div>";
      }).join("");
  }

  /* ---------------- 人员：新品/老品堆叠横条 + 时长散点 + 阈值线 ---------------- */
  function comboPerson(el, rows, threshold) {
    if (!rows.length) { el.innerHTML = '<div class="empty">无数据</div>'; return; }
    const T = threshold || 7;
    const W = Math.max(el.clientWidth || 760, 580);
    const left = 96, right = 18, top = 58, bottom = 28;
    const plotW = W - left - right;
    const rowH = 40;
    const H = top + rows.length * rowH + bottom;
    const maxCount = Math.max.apply(null, rows.map(r => r.total).concat([1]));
    const durVals = [];
    rows.forEach(r => {
      if (r.newAvg != null) durVals.push(r.newAvg);
      if (r.oldAvg != null) durVals.push(r.oldAvg);
      if (r.avg != null) durVals.push(r.avg);
    });
    const durMax = Math.max.apply(null, durVals.concat([T * 1.5, 1])) * 1.12;
    const xC = v => left + (v / maxCount) * plotW;
    const xD = v => left + (v / durMax) * plotW;
    const bottomY = top + rows.length * rowH;
    let s = '<svg width="100%" height="' + H + '" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="人员产出与平均时长">';
    // 纵向网格（任务数刻度）
    const nTicks = 4;
    for (let i = 0; i <= nTicks; i++) {
      const gx = left + plotW * i / nTicks;
      s += '<line x1="' + gx.toFixed(1) + '" y1="' + (top - 6) + '" x2="' + gx.toFixed(1) + '" y2="' + bottomY + '" stroke="#eef2f7"/>';
      if (i > 0) {
        s += '<text x="' + gx.toFixed(1) + '" y="' + (bottomY + 15) + '" text-anchor="middle" font-size="9" fill="#94a3b8">' + Math.round(maxCount * i / nTicks) + "</text>";
      }
    }
    s += '<text x="' + left + '" y="' + (bottomY + 15) + '" text-anchor="middle" font-size="9" fill="#94a3b8">0</text>';
    s += '<text x="' + (left + plotW / 2) + '" y="' + (bottomY + 26) + '" text-anchor="middle" font-size="9.5" fill="#94a3b8">任务数（新品 + 老品堆叠）</text>';
    // 顶部时长刻度
    s += '<text x="' + left + '" y="12" font-size="10" fill="#7c3aed">平均时长(天) · 虚线 = 阈值 ' + T + " 天</text>";
    for (let i = 0; i <= 4; i++) {
      const v = durMax * i / 4, gx = xD(v);
      s += '<line x1="' + gx.toFixed(1) + '" y1="' + (top - 5) + '" x2="' + gx.toFixed(1) + '" y2="' + (top - 1) + '" stroke="#7c3aed"/>';
      s += '<text x="' + gx.toFixed(1) + '" y="' + (top - 9) + '" text-anchor="middle" font-size="9" fill="#7c3aed">' + v.toFixed(0) + "</text>";
    }
    // 阈值线
    const tx = xD(T);
    s += '<line x1="' + tx.toFixed(1) + '" y1="' + (top - 4) + '" x2="' + tx.toFixed(1) + '" y2="' + bottomY + '" stroke="#dc2626" stroke-width="1.5" stroke-dasharray="6 4"/>';
    // 行
    rows.forEach((r, i) => {
      const cy = top + i * rowH + rowH / 2;
      const nm = String(r.name);
      const short = nm.length > 7 ? nm.slice(0, 7) + "…" : nm;
      s += '<text x="' + (left - 8) + '" y="' + (cy + 4) + '" text-anchor="end" font-size="11" fill="#334155">' + esc(short) + "<title>" + esc(nm) + "</title></text>";
      const bw = rowH * 0.40;
      const wNew = (r.newN || 0) / maxCount * plotW;
      const wOld = (r.oldN || 0) / maxCount * plotW;
      if (wNew > 0) {
        s += '<rect x="' + left + '" y="' + (cy - bw / 2) + '" width="' + Math.max(wNew, 0.8) + '" height="' + bw + '" fill="#0891b2" rx="2"><title>' + esc(nm) + " · 新品 " + r.newN + " 条</title></rect>";
      }
      if (wOld > 0) {
        s += '<rect x="' + (left + wNew) + '" y="' + (cy - bw / 2) + '" width="' + Math.max(wOld, 0.8) + '" height="' + bw + '" fill="#d97706" rx="2"><title>' + esc(nm) + " · 老品 " + r.oldN + " 条</title></rect>";
      }
      if (r.newAvg != null) {
        const mx = xD(r.newAvg);
        s += '<circle cx="' + mx.toFixed(1) + '" cy="' + cy + '" r="5.4" fill="#0891b2" stroke="#ffffff" stroke-width="1.3"><title>' + esc(nm) + " · 新品平均时长 " + r.newAvg.toFixed(1) + " 天（" + r.newN + " 条）</title></circle>";
      }
      if (r.oldAvg != null) {
        const ox = xD(r.oldAvg), rr = 6.4;
        s += '<polygon points="' + ox.toFixed(1) + "," + (cy - rr) + " " + (ox + rr).toFixed(1) + "," + cy + " " + ox.toFixed(1) + "," + (cy + rr) + " " + (ox - rr).toFixed(1) + "," + cy + '" fill="#d97706" stroke="#ffffff" stroke-width="1.3"><title>' + esc(nm) + " · 老品平均时长 " + r.oldAvg.toFixed(1) + " 天（" + r.oldN + " 条）</title></polygon>";
      }
    });
    s += "</svg>";
    const legend = '<div class="rp-legend">' +
      '<span><i style="background:#0891b2"></i>新品（条）</span>' +
      '<span><i style="background:#d97706"></i>老品（条）</span>' +
      '<span><i class="round" style="background:#0891b2"></i>新品平均时长</span>' +
      '<span><i class="diamond" style="background:#d97706"></i>老品平均时长</span>' +
      '<span><i class="dash"></i>交付阈值 ' + T + " 天</span></div>";
    el.innerHTML = legend + '<div class="rp-chart">' + s + "</div>";
  }

  /* ---------------- 分组柱状图（品类 × 渠道） ---------------- */
  function groupedBars(el, cats, series) {
    if (!cats.length) { el.innerHTML = '<div class="empty">无数据</div>'; return; }
    const perCat = Math.max(64, series.length * 15);
    const W = Math.max(el.clientWidth || 760, cats.length * perCat + 90);
    const H = 330, l = 38, r = 12, t = 26, b = 76;
    const plotW = W - l - r, plotH = H - t - b;
    let maxV = 1;
    series.forEach(s => s.values.forEach(v => { if (v > maxV) maxV = v; }));
    const groupW = plotW / cats.length;
    const barW = Math.max(5, Math.min(20, (groupW * 0.78) / series.length));
    let s = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '">';
    for (let i = 0; i <= 4; i++) {
      const gy = t + plotH * i / 4;
      s += '<line x1="' + l + '" y1="' + gy + '" x2="' + (W - r) + '" y2="' + gy + '" stroke="#e8eef5"/>';
      s += '<text x="' + (l - 6) + '" y="' + (gy + 3) + '" text-anchor="end" font-size="9" fill="#94a3b8">' + Math.round(maxV * (1 - i / 4)) + "</text>";
    }
    cats.forEach((c, ci) => {
      const cx = l + groupW * (ci + 0.5);
      const start = cx - (series.length * barW) / 2;
      series.forEach((se, si) => {
        const v = se.values[ci] || 0;
        if (!v) return;
        const h = (v / maxV) * plotH;
        const x = start + si * barW;
        s += '<rect x="' + x.toFixed(1) + '" y="' + (t + plotH - h).toFixed(1) + '" width="' + (barW - 1.5).toFixed(1) + '" height="' + h.toFixed(1) + '" fill="' + se.color + '" rx="1.5"><title>' + esc(c) + " × " + esc(se.name) + " · " + v + " 条</title></rect>";
      });
      const label = c.length > 6 ? c.slice(0, 6) + "…" : c;
      s += '<text x="' + cx.toFixed(1) + '" y="' + (t + plotH + 12) + '" text-anchor="end" font-size="9.5" fill="#64748b" transform="rotate(-28 ' + cx.toFixed(1) + " " + (t + plotH + 12) + ')">' + esc(label) + "<title>" + esc(c) + "</title></text>";
    });
    s += "</svg>";
    const legend = '<div class="rp-legend">' + series.map(se =>
      '<span><i style="background:' + se.color + '"></i>' + esc(se.name) + "</span>").join("") + "</div>";
    el.innerHTML = legend + '<div class="rp-chart">' + s + "</div>";
  }

  /* ---------------- 桑基图（品类 → 渠道） ---------------- */
  function sankey(el, leftNodes, rightNodes, links) {
    if (!leftNodes.length || !rightNodes.length) { el.innerHTML = '<div class="empty">无数据</div>'; return; }
    const W = Math.max(el.clientWidth || 760, 680);
    const H = Math.max(380, Math.max(leftNodes.length, rightNodes.length) * 30 + 24);
    const padTop = 12, padBot = 12;
    const availH = H - padTop - padBot;
    const labelW = 104, nodeW = 13;
    const lx = labelW, rx = W - labelW - nodeW;
    const totalL = leftNodes.reduce((a, n) => a + n.total, 0) || 1;
    const totalR = rightNodes.reduce((a, n) => a + n.total, 0) || 1;
    const gapL = leftNodes.length > 1 ? Math.min(11, (availH * 0.22) / (leftNodes.length - 1)) : 0;
    const gapR = rightNodes.length > 1 ? Math.min(11, (availH * 0.22) / (rightNodes.length - 1)) : 0;
    const scaleL = (availH - gapL * (leftNodes.length - 1)) / totalL;
    const scaleR = (availH - gapR * (rightNodes.length - 1)) / totalR;
    function layout(nodes, scale, gap) {
      let y = padTop;
      return nodes.map(n => {
        const h = Math.max(3, n.total * scale);
        const o = { y: y, h: h };
        y += h + gap;
        return o;
      });
    }
    const lp = layout(leftNodes, scaleL, gapL);
    const rp = layout(rightNodes, scaleR, gapR);
    const lOff = leftNodes.map(() => 0), rOff = rightNodes.map(() => 0);
    const linkScale = Math.min(scaleL, scaleR);
    let paths = "";
    links.forEach(lk => {
      const a = leftNodes[lk.s], b = rightNodes[lk.t];
      const y0 = lp[lk.s].y + lOff[lk.s];
      const y1 = rp[lk.t].y + rOff[lk.t];
      const th = Math.max(1.1, lk.v * linkScale * 0.86);
      lOff[lk.s] += lk.v * scaleL;
      rOff[lk.t] += lk.v * scaleR;
      const x0 = lx + nodeW, x1 = rx;
      const mx = (x0 + x1) / 2;
      const yy0 = y0 + th / 2, yy1 = y1 + th / 2;
      paths += '<path d="M' + x0 + " " + yy0.toFixed(1) + " C" + mx.toFixed(1) + " " + yy0.toFixed(1) + "," + mx.toFixed(1) + " " + yy1.toFixed(1) + "," + x1 + " " + yy1.toFixed(1) +
        '" fill="none" stroke="rgba(8,145,178,0.26)" stroke-width="' + th.toFixed(1) + '"><title>' + esc(a.name) + " → " + esc(b.name) + " · " + lk.v + " 条</title></path>";
    });
    let nodesSvg = "";
    leftNodes.forEach((n, i) => {
      const p = lp[i];
      nodesSvg += '<rect x="' + lx + '" y="' + p.y.toFixed(1) + '" width="' + nodeW + '" height="' + p.h.toFixed(1) + '" fill="#0891b2" rx="2"><title>' + esc(n.name) + " · " + n.total + " 条</title></rect>" +
        '<text x="' + (lx - 6) + '" y="' + (p.y + p.h / 2 + 3.5).toFixed(1) + '" text-anchor="end" font-size="10" fill="#334155">' + esc(n.name) + "</text>";
    });
    rightNodes.forEach((n, i) => {
      const p = rp[i];
      nodesSvg += '<rect x="' + rx + '" y="' + p.y.toFixed(1) + '" width="' + nodeW + '" height="' + p.h.toFixed(1) + '" fill="#d97706" rx="2"><title>' + esc(n.name) + " · " + n.total + " 条</title></rect>" +
        '<text x="' + (rx + nodeW + 6) + '" y="' + (p.y + p.h / 2 + 3.5).toFixed(1) + '" text-anchor="start" font-size="10.5" fill="#334155">' + esc(n.name) + "（" + n.total + "）</text>";
    });
    el.innerHTML = '<div class="rp-legend"><span><i style="background:#0891b2"></i>品类（左）</span><span><i style="background:#d97706"></i>渠道（右）</span><span>线宽 = 任务条数</span></div>' +
      '<div class="rp-chart"><svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '">' + paths + nodesSvg + "</svg></div>";
  }

  /* ---------------- 热力矩阵 ---------------- */
  function heatTable(el, cats, chans, m) {
    if (!cats.length || !chans.length) { el.innerHTML = '<div class="empty">无数据</div>'; return; }
    let mx = 1;
    cats.forEach(c => chans.forEach(ch => { const v = (m[c] && m[c][ch]) || 0; if (v > mx) mx = v; }));
    const head = '<tr><th class="hrow">品类 \\ 渠道</th>' + chans.map(ch => "<th>" + esc(ch) + "</th>").join("") + "<th>合计</th></tr>";
    const body = cats.map(c => {
      const row = m[c] || {};
      let tot = 0;
      const tds = chans.map(ch => {
        const v = row[ch] || 0;
        tot += v;
        if (!v) return '<td style="color:#cbd5e1">·</td>';
        const a = 0.07 + 0.62 * (v / mx);
        const bg = "rgba(8,145,178," + a.toFixed(2) + ")";
        const fg = a > 0.42 ? "#ffffff" : "#334155";
        return '<td style="background:' + bg + ";color:" + fg + '" title="' + esc(c) + " × " + esc(ch) + " · " + v + ' 条">' + v + "</td>";
      }).join("");
      return '<tr><td class="hrow"><b>' + esc(c) + "</b></td>" + tds + "<td><b>" + tot + "</b></td></tr>";
    }).join("");
    el.innerHTML = '<div class="rp-table" style="max-height:none"><table class="heat"><thead>' + head + "</thead><tbody>" + body + "</tbody></table></div>";
  }

  CK.charts = {
    svgLine, svgDonut, svgRank, svgHBars, svgShareRows, stackedHBars,
    comboPerson, groupedBars, sankey, heatTable
  };
})(window.CK);
