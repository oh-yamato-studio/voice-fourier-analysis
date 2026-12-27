/**
 * 可視化・グラフ描画モジュール (VoiceApp.visualizers)
 * - 7チャクラ連動 SVG マップ
 * - 12色パステル横棒グラフ
 * - 淡色12色ラジアル波形（参考円グラフ）
 * - 差分チャート HTML 生成
 * - レポート PNG 画像生成（Canvas 描画・外部依存ゼロ）
 */
window.VoiceApp = window.VoiceApp || {};

window.VoiceApp.visualizers = (() => {
  'use strict';

  function buildChakraSvg(vec, rules, highlightedNoteId) {
    const { escapeHtml, hexToRgba } = window.VoiceApp.utils;
    const ruleById = Object.fromEntries(rules.map((r, idx) => [r.id, { rule: r, val: vec[idx] }]));
    const maxVal = Math.max(...vec, 1);

    // 美しい瞑想坐姿の人体比率に合わせた7チャクラ配置（viewBox: 0 0 300 286）
    const chakraLayout = [
      { id: 7, label: '第7 意図',   y: 34,  side: 'right', notes: ['B'] },
      { id: 6, label: '第6 洞察',   y: 66,  side: 'left',  notes: ['As'] },
      { id: 5, label: '第5 表現',   y: 102, side: 'right', notes: ['Gs', 'A'] },
      { id: 4, label: '第4 調和',   y: 140, side: 'left',  notes: ['Fs', 'G'] },
      { id: 3, label: '第3 主体',   y: 174, side: 'right', notes: ['E', 'F'] },
      { id: 2, label: '第2 感性',   y: 206, side: 'left',  notes: ['D', 'Ds'] },
      { id: 1, label: '第1 土台',   y: 238, side: 'right', notes: ['C', 'Cs'] }
    ];

    const cx = 150;
    let auraRings = '';
    let nodesSvg = '';

    for (const g of chakraLayout) {
      const members = g.notes.map(id => ruleById[id]).filter(Boolean);
      const avgVal = members.reduce((s, m) => s + m.val, 0) / Math.max(members.length, 1);
      const ratio = Math.min(1, avgVal / maxVal);
      const primaryColor = members[0] ? members[0].rule.color : '#b8c4c0';
      const noteIdsAttr = g.notes.join(',');

      const haloR = 13 + ratio * 15;
      const coreR = 6.5 + ratio * 5.5;
      const auraAlpha = (0.20 + ratio * 0.44).toFixed(2);
      const isHighlighted = g.notes.includes(highlightedNoteId);

      // 背景にやさしく広がる光の層
      auraRings += `<circle cx="${cx}" cy="${g.y}" r="${(haloR * 1.45).toFixed(1)}" fill="${escapeHtml(hexToRgba(primaryColor, (0.09 + ratio * 0.16).toFixed(2)))}" />`;

      // 左右の引き出し線と明瞭なテキスト（Windows 11 でもくっきり読める 11.5px / 太字）
      const isLeft = g.side === 'left';
      const lineX1 = isLeft ? cx - coreR - 4 : cx + coreR + 4;
      const lineX2 = isLeft ? 74 : 226;
      const textX = isLeft ? 69 : 231;
      const anchor = isLeft ? 'end' : 'start';
      const isStrong = avgVal >= 10.5;
      const isRest = avgVal <= 5.8;
      const stateBadge = isStrong ? ' 強' : (isRest ? ' 休' : '');
      const stateColor = isStrong ? '#2b6647' : (isRest ? '#9c4349' : '#58605b');

      nodesSvg += `
        <g class="chakra-node ${isHighlighted ? 'highlighted' : ''}" data-notes="${escapeHtml(noteIdsAttr)}">
          <title>${escapeHtml(g.label)}：平均 ${avgVal.toFixed(1)}%</title>
          <line x1="${lineX1}" y1="${g.y}" x2="${lineX2}" y2="${g.y}"
                stroke="${escapeHtml(isHighlighted ? '#2f3330' : hexToRgba(primaryColor, 0.9))}"
                stroke-width="${isHighlighted ? '2' : '1.6'}" stroke-linecap="round" />
          <circle cx="${lineX2}" cy="${g.y}" r="2.8" fill="${escapeHtml(primaryColor)}" />
          <circle cx="${cx}" cy="${g.y}" r="${haloR.toFixed(1)}" fill="${escapeHtml(hexToRgba(primaryColor, auraAlpha))}" />
          <circle cx="${cx}" cy="${g.y}" r="${coreR.toFixed(1)}" fill="${escapeHtml(primaryColor)}" stroke="#ffffff" stroke-width="2" />
          <circle cx="${cx}" cy="${g.y}" r="2.4" fill="rgba(255,255,255,0.85)" />
          <text x="${textX}" y="${g.y - 3}" text-anchor="${anchor}" font-size="11.5" font-weight="700" fill="#2f3330">${escapeHtml(g.label)}</text>
          <text x="${textX}" y="${g.y + 11}" text-anchor="${anchor}" font-size="11" font-weight="700" fill="${stateColor}">${avgVal.toFixed(1)}%${stateBadge}</text>
        </g>
      `;
    }

    // 全体のエネルギー傾向を表す背後の薄い黄金比オーラ円（3つ並列時に色が混ざらないようユニークID化）
    const topIdx = vec.length ? vec.indexOf(Math.max(...vec)) : 0;
    const top1Color = (rules[topIdx] && rules[topIdx].color) ? rules[topIdx].color : '#86C1E6';
    const uid = `aura_${Math.random().toString(36).slice(2, 9)}`;
    const silId = `sil_${Math.random().toString(36).slice(2, 9)}`;

    return `
      <svg class="chakra-svg" viewBox="0 0 300 286" role="img" aria-label="瞑想シルエットと7チャクラ連動マップ" shape-rendering="geometricPrecision">
        <defs>
          <radialGradient id="${uid}" cx="50%" cy="48%" r="48%">
            <stop offset="0%" stop-color="${escapeHtml(hexToRgba(top1Color, 0.24))}" />
            <stop offset="62%" stop-color="rgba(149, 207, 175, 0.08)" />
            <stop offset="100%" stop-color="rgba(255, 255, 255, 0)" />
          </radialGradient>
          <linearGradient id="${silId}" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#dfe4e1" />
            <stop offset="50%" stop-color="#d2d9d5" />
            <stop offset="100%" stop-color="#c8d0cb" />
          </linearGradient>
        </defs>

        <!-- 背景の黄金比ハーモニーリング -->
        <circle cx="${cx}" cy="142" r="118" fill="url(#${uid})" />
        <circle cx="${cx}" cy="142" r="96" fill="none" stroke="rgba(110,120,114,0.14)" stroke-width="1" stroke-dasharray="3 5" />
        <circle cx="${cx}" cy="142" r="59" fill="none" stroke="rgba(110,120,114,0.14)" stroke-width="1" />

        <!-- 各チャクラの柔らかい光 -->
        ${auraRings}

        <!-- 自然で美しい瞑想・坐姿（蓮華坐）のシルエット -->
        <g fill="url(#${silId})" stroke="#8e9b95" stroke-width="1.35" stroke-linejoin="round" stroke-linecap="round">
          <!-- 頭部（やさしい輪郭・首へのつながり） -->
          <path d="M150,42
                   C166,42 174,54 174,70
                   C174,83 166,93 159,97
                   L159,108
                   L141,108
                   L141,97
                   C134,93 126,83 126,70
                   C126,54 134,42 150,42 Z" />
          <!-- 上半身・なで肩・腕・組んだ脚（蓮華坐） -->
          <path d="M141,107
                   C129,110 112,115 104,126
                   C96,138 92,163 87,188
                   C85,198 83,206 77,212
                   C72,216 74,225 83,225
                   C93,225 99,218 103,205
                   L116,154
                   C119,174 122,193 116,208
                   C103,214 87,223 82,235
                   C78,246 86,256 104,258
                   C119,260 135,256 150,256
                   C165,256 181,260 196,258
                   C214,256 222,246 218,235
                   C213,223 197,214 184,208
                   C178,193 181,174 184,154
                   L197,205
                   C201,218 207,225 217,225
                   C226,225 228,216 223,212
                   C217,206 215,198 213,188
                   C208,163 204,138 196,126
                   C188,115 171,110 159,107
                   C154,111 146,111 141,107 Z" />
          <!-- ひざ上の手・足元の自然な重なりライン -->
          <path d="M118,218 C130,229 144,235 150,237 C156,235 170,229 182,218" fill="none" stroke="#9aa6a0" stroke-width="1.2" opacity="0.7" />
        </g>

        <!-- 背骨に沿った光のエネルギーライン -->
        <line x1="${cx}" y1="30" x2="${cx}" y2="246" stroke="rgba(255,255,255,0.78)" stroke-width="2" stroke-linecap="round" />

        <!-- 7チャクラのコア・光・左右ラベル -->
        ${nodesSvg}
      </svg>
    `;
  }

  function buildHeroSummaryHtml(slotDef, metricsObj, practical) {
    const { escapeHtml } = window.VoiceApp.utils;
    const t1 = metricsObj.top3[0];
    const t2 = metricsObj.top3[1];
    const l1 = metricsObj.low3[0];

    let headline = '';
    let subline = '';
    if (slotDef.id === 'stress') {
      headline = `今は「${escapeHtml(l1.rule.shortLabel)}」など3色がお休み中`;
      subline = practical
        ? `特に ${escapeHtml(metricsObj.low3.map(e => e.rule.shortLabel).join('・'))} が静かになっています。負担を減らすヒントを一緒に探してみましょう。`
        : `エネルギーが偏りやすい場面です。${escapeHtml(metricsObj.low3.map(e => e.rule.shortLabel).join('・'))} に少し風を通すとしたら何ができそうですか？`;
    } else if (slotDef.id === 'after') {
      headline = `「${escapeHtml(t1.rule.shortLabel)} × ${escapeHtml(t2.rule.shortLabel)}」へ整う響き`;
      subline = `全体の広がりスコアは ${metricsObj.balanceScore}/100（${escapeHtml(metricsObj.balanceLabel)}）。前の波形と比べると変化が見えやすくなります。`;
    } else {
      headline = `「${escapeHtml(t1.rule.shortLabel)} × ${escapeHtml(t2.rule.shortLabel)}」が生きる今の声`;
      subline = `全体の広がりは ${metricsObj.balanceScore}/100（${escapeHtml(metricsObj.balanceLabel)}）。まずは今しっかり働いている強みを受け取ってみましょう。`;
    }

    const gradient = `linear-gradient(135deg, ${t1.rule.softBg || '#f5faf7'} 0%, ${t2.rule.softBg || '#f1f7fc'} 100%)`;
    const dotBg = `linear-gradient(135deg, ${t1.rule.color} 0%, ${t2.rule.color} 100%)`;

    return `
      <div class="hero-summary" style="background:${escapeHtml(gradient)}; border-color:${escapeHtml(t1.rule.color)};">
        <div class="hero-orb" style="background:${escapeHtml(dotBg)};" aria-hidden="true"></div>
        <div class="hero-copy">
          <div class="hero-headline">${headline}</div>
          <div class="hero-subline">${subline}</div>
        </div>
      </div>
    `;
  }

  function buildBarsHtml(vec, metricsObj, rules, highlightedNoteId) {
    const { escapeHtml } = window.VoiceApp.utils;
    const maxVal = Math.max(...vec, 16);
    const avgLeftPct = Math.min(95, (metricsObj.avg / maxVal) * 100);
    // 上＝第7チャクラ（B）〜下＝第1チャクラ（C）
    const displayOrder = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];

    const rows = displayOrder.map((idx, rowPos) => {
      const rule = rules[idx];
      const val = vec[idx];
      const widthPct = Math.max(2, (val / maxVal) * 100);
      const isTop = metricsObj.topIds.has(rule.id);
      const isLow = metricsObj.lowIds.has(rule.id);
      const isHl = highlightedNoteId === rule.id;
      // 下（第1チャクラ）から上（第7チャクラ）へとすっと灯るスタガー遅延（フィボナッチ約21ms刻み）
      const delayMs = (11 - rowPos) * 21;

      return `
        <div class="bar-row ${isTop ? 'is-top' : ''} ${isLow ? 'is-low' : ''} ${isHl ? 'highlighted' : ''}"
             data-note-id="${escapeHtml(rule.id)}" style="--bar-delay:${delayMs}ms;">
          <div class="bar-label-col">
            <span class="color-dot" style="background:${escapeHtml(rule.color)}"></span>
            <div class="bar-label-text">
              <span class="bar-name">${escapeHtml(rule.shortLabel)}</span>
              <span class="bar-note">${escapeHtml(rule.note)}・${escapeHtml(rule.name)}</span>
            </div>
          </div>
          <div class="bar-track">
            <div class="bar-avg-line" style="left:${avgLeftPct.toFixed(1)}%" title="平均基準 8.3%"></div>
            <div class="bar-fill bar-animate" style="--target-w:${widthPct.toFixed(1)}%; width:${widthPct.toFixed(1)}%; background:${escapeHtml(rule.color)}"></div>
          </div>
          <div class="bar-value">
            ${isTop ? '<span class="rank-tag top">強</span>' : ''}
            ${isLow ? '<span class="rank-tag low">休</span>' : ''}
            <span>${val.toFixed(1)}%</span>
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="bars-wrap">
        ${rows}
        <div class="bar-legend">
          <span>縦線＝平均基準（8.3%）</span>
          <span>「強」＝優位な3色 ／ 「休」＝お休み中の3色</span>
        </div>
      </div>
    `;
  }

  function drawRadialCanvas(canvas, take, vec, rules) {
    if (!canvas) return;
    const { hexToRgba } = window.VoiceApp.utils;
    const { makeRadialFrom12 } = window.VoiceApp.audio;
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    const cx = size / 2;
    const cy = size / 2;
    const baseR = size * 0.28;
    const maxSpike = size * 0.17;

    ctx.clearRect(0, 0, size, size);

    [0.62, 0.82, 1.0, 1.24, 1.48].forEach((mult, idx) => {
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * mult, 0, Math.PI * 2);
      ctx.strokeStyle = idx === 2 ? 'rgba(100,106,102,0.28)' : 'rgba(100,106,102,0.12)';
      ctx.lineWidth = idx === 2 ? 1.5 : 1;
      ctx.stroke();
    });

    const sectorAngle = (Math.PI * 2) / 12;
    for (let i = 0; i < 12; i++) {
      const angle = -Math.PI / 2 + i * sectorAngle;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(angle) * (baseR + maxSpike + 14), cy + Math.sin(angle) * (baseR + maxSpike + 14));
      ctx.strokeStyle = i % 4 === 0 ? 'rgba(100,106,102,0.3)' : 'rgba(100,106,102,0.1)';
      ctx.lineWidth = i % 4 === 0 ? 1.4 : 0.8;
      ctx.setLineDash(i % 4 === 0 ? [] : [4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const maxVec = Math.max(...vec, 1);
    const radial = (take.analysis && Array.isArray(take.analysis.radial) && take.analysis.radial.length === 120)
      ? take.analysis.radial
      : makeRadialFrom12(vec, 0.9);

    for (let i = 0; i < 12; i++) {
      const rule = rules[i];
      const startA = -Math.PI / 2 + i * sectorAngle;
      const endA = startA + sectorAngle;
      const fillRatio = vec[i] / maxVec;
      const outerR = baseR + fillRatio * maxSpike * 0.9;

      ctx.beginPath();
      ctx.arc(cx, cy, outerR, startA + 0.02, endA - 0.02);
      ctx.arc(cx, cy, baseR, endA - 0.02, startA + 0.02, true);
      ctx.closePath();
      ctx.fillStyle = hexToRgba(rule.color, 0.55);
      ctx.fill();

      for (let k = 0; k < 10; k++) {
        const subA = startA + ((k + 0.5) / 10) * sectorAngle;
        const amp = radial[i * 10 + k] * 0.55 + fillRatio * 0.45;
        const rEnd = baseR + Math.max(0.06, amp) * maxSpike;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(subA) * baseR, cy + Math.sin(subA) * baseR);
        ctx.lineTo(cx + Math.cos(subA) * rEnd, cy + Math.sin(subA) * rEnd);
        ctx.strokeStyle = rule.color;
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      const midA = startA + sectorAngle / 2;
      const lx = cx + Math.cos(midA) * (baseR + maxSpike + 22);
      const ly = cy + Math.sin(midA) * (baseR + maxSpike + 22);
      ctx.fillStyle = '#535955';
      ctx.font = '700 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(rule.note, lx, ly);
    }

    ctx.fillStyle = '#4d534f';
    ctx.font = '700 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('12色バランス', cx, cy - 8);
    ctx.font = '400 11px sans-serif';
    ctx.fillStyle = '#7c827e';
    ctx.fillText('（淡色参考ビュー）', cx, cy + 10);
  }

  function buildDiffHtml(diffs) {
    const { escapeHtml } = window.VoiceApp.utils;
    const maxAbs = Math.max(...diffs.map(d => Math.abs(d.delta)), 3);

    return diffs.map(d => {
      const pct = Math.min(50, (Math.abs(d.delta) / maxAbs) * 48);
      const isPlus = d.delta >= 0.2;
      const isMinus = d.delta <= -0.2;
      const leftPos = d.delta >= 0 ? 50 : 50 - pct;
      const sign = d.delta > 0 ? '+' : '';
      const cls = isPlus ? 'plus' : (isMinus ? 'minus' : 'flat');

      return `
        <div class="diff-row">
          <div class="bar-label-col">
            <span class="color-dot" style="background:${escapeHtml(d.rule.color)}"></span>
            <span class="bar-name">${escapeHtml(d.rule.shortLabel)}</span>
          </div>
          <div class="diff-track">
            <div class="diff-center-line"></div>
            <div class="diff-bar" style="left:${leftPos.toFixed(1)}%; width:${pct.toFixed(1)}%; background:${escapeHtml(d.rule.color)}"></div>
          </div>
          <div class="diff-val ${cls}">${sign}${d.delta.toFixed(1)}%</div>
        </div>
      `;
    }).join('');
  }

  function drawIdleLiveWave() {
    const canvas = document.getElementById('liveWaveCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    ctx.clearRect(0, 0, w, h);

    // 黄金比（1 : 1.618）の静かなガイド波紋
    const baseR = h * 0.19;
    [
      { r: baseR * 2.618, color: 'rgba(134, 193, 230, 0.16)' },
      { r: baseR * 1.618, color: 'rgba(149, 207, 175, 0.22)' },
      { r: baseR,         color: 'rgba(229, 152, 155, 0.26)' }
    ].forEach(ring => {
      ctx.beginPath();
      ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });

    ctx.strokeStyle = 'rgba(100, 106, 102, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(w, cy);
    ctx.stroke();

    // 中央の淡色アクセント点
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#86C1E6';
    ctx.fill();
  }

  /**
   * 録音中のフィボナッチ呼吸波紋 ＋ パステル波形リボン描画
   */
  function drawActiveLiveWave(canvas, timeData, freqData, rules) {
    if (!canvas) return;
    const { hexToRgba } = window.VoiceApp.utils;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    ctx.clearRect(0, 0, w, h);

    // 音量RMSと優勢周波数の概算
    let sumSq = 0;
    for (let i = 0; i < timeData.length; i++) {
      const v = (timeData[i] - 128) / 128;
      sumSq += v * v;
    }
    const rms = Math.min(1, Math.sqrt(sumSq / timeData.length) * 3.8);

    let peakIdx = 0;
    let peakVal = 0;
    if (freqData) {
      const limit = Math.min(freqData.length, 96);
      for (let i = 2; i < limit; i++) {
        if (freqData[i] > peakVal) {
          peakVal = freqData[i];
          peakIdx = i;
        }
      }
    }
    const activeRule = (rules && rules.length === 12) ? rules[peakIdx % 12] : { color: '#86C1E6' };
    const secondaryRule = (rules && rules.length === 12) ? rules[(peakIdx + 4) % 12] : { color: '#95CFAF' };

    // 黄金比（1 : 1.618 : 2.618）の呼吸オーラリング
    const r0 = h * (0.16 + rms * 0.24);
    const phi = 1.618;
    [
      { r: r0 * phi * phi, a: 0.14 + rms * 0.12, c: secondaryRule.color },
      { r: r0 * phi,       a: 0.22 + rms * 0.18, c: activeRule.color },
      { r: r0,             a: 0.34 + rms * 0.26, c: activeRule.color }
    ].forEach(ring => {
      ctx.beginPath();
      ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(ring.c, ring.a * 0.45);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(ring.c, Math.min(0.85, ring.a + 0.2));
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });

    // 滑らかなグラデーション波形リボン
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#E5989B');
    grad.addColorStop(0.35, '#F2D28B');
    grad.addColorStop(0.65, '#95CFAF');
    grad.addColorStop(1, '#86C1E6');

    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const slice = w / timeData.length;
    let x = 0;
    for (let i = 0; i < timeData.length; i++) {
      const v = timeData[i] / 128.0;
      const y = (v * h) / 2;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      x += slice;
    }
    ctx.stroke();
  }

  /**
   * 持ち帰り共有用のサマリーPNG画像をCanvasで生成して保存
   */
  function exportSummaryPng({ clientName, sessionTheme, sessionDate, slots, takes, rules, bandId, sensitivity, privacyMode }) {
    const { getVectorForTake, computeMetrics } = window.VoiceApp.metrics;
    const { downloadBlob } = window.VoiceApp.utils;

    const activeDefs = window.SLOT_DEFINITIONS.filter(def => takes.some(t => t.id === slots[def.id]));
    if (!activeDefs.length) return false;

    const cols = activeDefs.length;
    const width = Math.max(960, cols * 420 + 80);
    const height = 700;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // 背景
    ctx.fillStyle = '#f7f6f2';
    ctx.fillRect(0, 0, width, height);

    // ヘッダーカード
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(32, 24, width - 64, 92);
    ctx.strokeStyle = '#e5e2d9';
    ctx.strokeRect(32, 24, width - 64, 92);

    const displayName = privacyMode ? '（お名前非表示）' : (clientName || '無記名');
    ctx.fillStyle = '#2f3330';
    ctx.font = '700 26px "Yu Gothic UI", "Meiryo", sans-serif';
    ctx.fillText('声エネルギー・リフレクション レポート', 56, 64);
    ctx.fillStyle = '#646a66';
    ctx.font = '400 16px "Yu Gothic UI", "Meiryo", sans-serif';
    ctx.fillText(`対象：${displayName}　｜　テーマ：${sessionTheme || '未記入'}　｜　日付：${sessionDate}`, 56, 94);

    // 各スロットカード
    const gap = 20;
    const cardW = (width - 64 - gap * (cols - 1)) / cols;
    const cardY = 136;
    const cardH = 500;

    activeDefs.forEach((def, ci) => {
      const take = takes.find(t => t.id === slots[def.id]);
      const vec = getVectorForTake(take, bandId, sensitivity);
      const m = computeMetrics(vec, rules);
      const maxVal = Math.max(...vec, 16);
      const x = 32 + ci * (cardW + gap);

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, cardY, cardW, cardH);
      ctx.strokeStyle = '#e5e2d9';
      ctx.strokeRect(x, cardY, cardW, cardH);

      ctx.fillStyle = def.accent;
      ctx.fillRect(x, cardY, cardW, 6);

      ctx.fillStyle = '#2f3330';
      ctx.font = '700 18px "Yu Gothic UI", "Meiryo", sans-serif';
      ctx.fillText(`${def.badge} ${def.title}`, x + 18, cardY + 34);

      ctx.fillStyle = '#646a66';
      ctx.font = '400 13px "Yu Gothic UI", "Meiryo", sans-serif';
      ctx.fillText(`バランス：${m.balanceScore}/100（${m.balanceLabel}）`, x + 18, cardY + 56);

      const displayOrder = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
      const barStartY = cardY + 78;
      const rowH = 26;
      const labelW = 98;
      const trackW = cardW - labelW - 78;

      displayOrder.forEach((idx, ri) => {
        const rule = rules[idx];
        const val = vec[idx];
        const ry = barStartY + ri * rowH;

        ctx.fillStyle = '#4d534f';
        ctx.font = '600 12px "Yu Gothic UI", "Meiryo", sans-serif';
        ctx.fillText(rule.shortLabel, x + 16, ry + 13);

        ctx.fillStyle = '#f1efe9';
        ctx.fillRect(x + labelW, ry + 2, trackW, 14);

        const fillW = Math.max(4, (val / maxVal) * trackW);
        ctx.fillStyle = rule.color;
        ctx.fillRect(x + labelW, ry + 2, fillW, 14);

        ctx.fillStyle = '#2f3330';
        ctx.font = '700 12px "Yu Gothic UI", "Meiryo", sans-serif';
        ctx.fillText(`${val.toFixed(1)}%`, x + labelW + trackW + 8, ry + 13);
      });

      const footY = barStartY + 12 * rowH + 22;
      ctx.fillStyle = '#2f6c4c';
      ctx.font = '700 13px "Yu Gothic UI", "Meiryo", sans-serif';
      ctx.fillText(`強み：${m.top3.map(e => e.rule.shortLabel).join('・')}`, x + 18, footY);

      ctx.fillStyle = '#8f4248';
      ctx.fillText(`お休み中：${m.low3.map(e => e.rule.shortLabel).join('・')}`, x + 18, footY + 24);
    });

    ctx.fillStyle = '#8a908c';
    ctx.font = '400 12px "Yu Gothic UI", "Meiryo", sans-serif';
    ctx.fillText('※ 自己理解・対話の目安として可視化したレポートです（医療・診断・未来予測を行うものではありません）', 36, height - 24);

    canvas.toBlob((blob) => {
      if (blob) downloadBlob(`voice-energy-report-${sessionDate}.png`, blob);
    }, 'image/png');
    return true;
  }

  return {
    buildHeroSummaryHtml,
    buildChakraSvg,
    buildBarsHtml,
    drawRadialCanvas,
    buildDiffHtml,
    drawIdleLiveWave,
    drawActiveLiveWave,
    exportSummaryPng
  };
})();
