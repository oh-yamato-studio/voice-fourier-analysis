/**
 * 別スイッチ型の拡張機能モジュール (VoiceApp.extras)
 *
 * 市場調査で確認した「強い需要」と「嫌われる点（不満点）」への解決策を、
 * 依頼者向け基本機能とは独立した ON/OFF スイッチとして提供します。
 */
window.VoiceApp = window.VoiceApp || {};

window.VoiceApp.extras = (() => {
  'use strict';

  const EXTRA_STORAGE_KEY = 'voice_energy_extra_switches_v1';

  const FEATURE_DEFS = [
    {
      id: 'qualityGuard',
      label: '録音品質・信頼度チェック',
      desc: '雑音・音割れ・音量不足・短時間を自動検出し、ブレへの不信感を防ぎます',
      defaultOn: true
    },
    {
      id: 'stabilityCheck',
      label: '複数テイク安定度（平均・ブレ幅）',
      desc: '複数回録った波形の平均とバラつきを表示し、再現性を確かめます',
      defaultOn: false
    },
    {
      id: 'selfCheck',
      label: '本人の体感チェック（実感比較）',
      desc: '「結果が誰にでも当てはまる」感を減らし、本人の実感との一致/ギャップを見ます',
      defaultOn: false
    },
    {
      id: 'sessionGuide',
      label: 'セッション進行ガイド',
      desc: '担当者によって解釈の質がブレないよう、対話ステップと声かけ例を表示します',
      defaultOn: false
    },
    {
      id: 'privacyMode',
      label: 'お名前を隠す（画面共有モード）',
      desc: 'Zoom共有やスクショ時にクライアント名・メモ個人情報を伏せ字にします',
      defaultOn: false
    },
    {
      id: 'historyTrend',
      label: '過去の経時変化トレンド',
      desc: '同じクライアント（または全履歴）の変化を一覧比較できます',
      defaultOn: false
    },
    {
      id: 'exportTools',
      label: '持ち帰り出力（PNG / CSV）',
      desc: 'LINE共有しやすいPNG画像保存や、管理用CSV書き出しボタンを表示します',
      defaultOn: false
    },
    {
      id: 'practicalTone',
      label: '実用・心理寄りトーン表示',
      desc: 'チャクラ名よりも心理・コミュニケーション言葉を強調して表示します',
      defaultOn: false
    }
  ];

  const SELF_FEEL_OPTIONS = [
    { id: 'calm', label: '落ち着いている' },
    { id: 'tired', label: '少し疲れ気味' },
    { id: 'tense', label: '緊張・力みがある' },
    { id: 'clear', label: '頭がすっきり' },
    { id: 'busy', label: '考えが多い' },
    { id: 'motivated', label: '前向き・動きたい' },
    { id: 'holdingBack', label: '言いたいことを我慢' },
    { id: 'connected', label: '安心・穏やか' }
  ];

  function loadSwitchDefaults() {
    const defaults = {};
    FEATURE_DEFS.forEach(f => { defaults[f.id] = f.defaultOn; });
    const saved = window.VoiceApp.utils.loadJsonStorage(EXTRA_STORAGE_KEY, null);
    if (!saved || typeof saved !== 'object') return defaults;
    return { ...defaults, ...saved };
  }

  function saveSwitches(switches) {
    window.VoiceApp.utils.saveJsonStorage(EXTRA_STORAGE_KEY, switches);
  }

  /**
   * 録音品質バッジ HTML（各スロットカード内に埋め込み可能）
   */
  function buildQualityBadgeHtml(take) {
    const { escapeHtml } = window.VoiceApp.utils;
    const q = take && take.analysis && take.analysis.quality;
    if (!q) {
      return `
        <div class="quality-strip fair">
          <span class="quality-pill">サンプル波形</span>
          <span class="quality-metrics">実録音すると雑音・音割れ・音量安定度を自動評価します</span>
        </div>
      `;
    }
    const issuesHtml = (q.issues && q.issues.length)
      ? `<div class="quality-issues">注意：${escapeHtml(q.issues.join(' ／ '))}</div>`
      : '';

    return `
      <div class="quality-strip ${escapeHtml(q.grade)}">
        <div class="quality-top">
          <span class="quality-pill">録音品質 ${q.score}/100（${escapeHtml(q.gradeLabel)}）</span>
          <span class="quality-metrics">発話率 ${q.speechRatio}% ／ S/N目安 ${q.snrDb}dB ／ 音割れ ${q.clipPercent}% ／ 安定度 ${q.stabilityScore}</span>
        </div>
        ${issuesHtml}
      </div>
    `;
  }

  /**
   * 拡張機能スイッチバー HTML
   */
  function buildSwitchPanelHtml(switches) {
    const { escapeHtml } = window.VoiceApp.utils;
    const activeCount = FEATURE_DEFS.filter(f => switches[f.id]).length;

    const items = FEATURE_DEFS.map(f => `
      <label class="extra-switch-item ${switches[f.id] ? 'is-on' : ''}" title="${escapeHtml(f.desc)}">
        <input type="checkbox" data-extra-toggle="${escapeHtml(f.id)}" ${switches[f.id] ? 'checked' : ''}>
        <span class="extra-switch-text">
          <strong>${escapeHtml(f.label)}</strong>
          <small>${escapeHtml(f.desc)}</small>
        </span>
      </label>
    `).join('');

    return `
      <details class="extra-panel-details" ${activeCount > 1 ? 'open' : ''}>
        <summary class="extra-panel-summary">
          <span>拡張機能スイッチ（市場の需要・不満対策ツール）</span>
          <span class="pill-count" id="extraActiveCount">${activeCount} / ${FEATURE_DEFS.length} ON</span>
          <span class="extra-badge-note">依頼者向け基本画面とは別枠で切替</span>
        </summary>
        <div class="extra-switch-grid">
          ${items}
        </div>
      </details>
    `;
  }

  function syncSwitchPanelState(switches) {
    const activeCount = FEATURE_DEFS.filter(f => switches[f.id]).length;
    const countEl = document.getElementById('extraActiveCount');
    if (countEl) countEl.textContent = `${activeCount} / ${FEATURE_DEFS.length} ON`;
    document.querySelectorAll('#extraSwitchBar input[data-extra-toggle]').forEach(inp => {
      const id = inp.dataset.extraToggle;
      const isOn = Boolean(switches[id]);
      inp.checked = isOn;
      const label = inp.closest('.extra-switch-item');
      if (label) label.classList.toggle('is-on', isOn);
    });
  }

  /**
   * 拡張セクション群（安定度・体感チェック・進行ガイド・経時トレンド・書き出し）
   */
  function buildExtraSectionsHtml(state) {
    const { escapeHtml } = window.VoiceApp.utils;
    const { computeStability } = window.VoiceApp.metrics;
    const sw = state.extras;
    const parts = [];

    // 1. 持ち帰り出力クイックバー
    if (sw.exportTools) {
      parts.push(`
        <section class="card extra-card no-print">
          <div class="section-head-row">
            <div>
              <h2 class="section-title">拡張：持ち帰り・共有クイック出力</h2>
              <p class="section-desc">クライアントへLINE等で送りやすい画像（PNG）や、比較管理用のCSVファイルをワンクリック出力します。</p>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" class="btn btn-primary" data-extra-action="export-png">レポートPNG画像保存</button>
              <button type="button" class="btn btn-outline" data-extra-action="export-csv">12色データCSV書出</button>
            </div>
          </div>
        </section>
      `);
    }

    // 2. セッション進行ガイド（担当者依存のバラつき対策）
    if (sw.sessionGuide) {
      parts.push(`
        <section class="card extra-card guide-card no-print">
          <h2 class="section-title">拡張：セッション進行ガイド（担当者サポート）</h2>
          <p class="section-desc">誰が進めても「断定せず、安心して気づきを引き出せる」ための4ステップです。</p>
          <div class="guide-steps">
            <div class="guide-step">
              <span class="guide-num">Step 1</span>
              <strong>前提を共有する</strong>
              <p>「点数や診断ではなく、今の声の傾向を見て一緒に考えるツールです」と伝えて緊張をほどきます。</p>
            </div>
            <div class="guide-step">
              <span class="guide-num">Step 2</span>
              <strong>① いつもの私（肯定）</strong>
              <p>優位な3色を「今うまく使えている持ち味」として紹介し、心当たりがあるか尋ねます。</p>
            </div>
            <div class="guide-step">
              <span class="guide-num">Step 3</span>
              <strong>② ストレス時（問いかけ）</strong>
              <p>お休み中の3色を「足りない」と言わず、「なぜ今は出にくそうか？ 少し動くなら何ができそうか？」を聞きます。</p>
            </div>
            <div class="guide-step">
              <span class="guide-num">Step 4</span>
              <strong>③ 変化確認＆小さな一歩</strong>
              <p>対話後の変化を見て、本人の言葉で「次に試したい小さなこと」をメモに残します。</p>
            </div>
          </div>
        </section>
      `);
    }

    // 3. 本人の体感チェック（バーナム効果対策）
    if (sw.selfCheck) {
      const chips = SELF_FEEL_OPTIONS.map(opt => {
        const active = (state.selfFeels || []).includes(opt.id);
        return `<button type="button" class="feel-chip ${active ? 'active' : ''}" data-extra-feel="${escapeHtml(opt.id)}">${escapeHtml(opt.label)}</button>`;
      }).join('');

      const feelNote = (state.selfFeels && state.selfFeels.length)
        ? `選択中の体感：<strong>${state.selfFeels.map(id => escapeHtml((SELF_FEEL_OPTIONS.find(o => o.id === id) || {}).label)).join('・')}</strong>　—　グラフの「強み／お休み中」と<strong>一致している点・意外な点</strong>を話題にすると納得感が高まります。`
        : '今の本人の感覚に当てはまる言葉を選ぶと、「声の傾向」と「実感」のズレや一致を確認できます。';

      parts.push(`
        <section class="card extra-card">
          <h2 class="section-title">拡張：本人の体感チェック（声の結果と実感の照らし合わせ）</h2>
          <p class="section-desc">声だけに頼らず、ご本人の今の実感を並べることで「誰にでも当てはまりそう」を防ぎます。</p>
          <div class="feel-chips">${chips}</div>
          <div class="extra-note-box">${feelNote}</div>
        </section>
      `);
    }

    // 4. 複数テイク安定度（平均・ブレ幅）
    if (sw.stabilityCheck) {
      const stab = computeStability(state.takes, state.band, state.sensitivity, state.rules);
      if (!stab) {
        parts.push(`
          <section class="card extra-card">
            <h2 class="section-title">拡張：複数テイク安定度（平均・ブレ幅）</h2>
            <p class="section-desc">2件以上の波形がリストにあると、色ごとの平均値とバラつき（再現性）を自動計算して表示します。</p>
          </section>
        `);
      } else {
        const maxVal = Math.max(...stab.stats.map(s => s.max), 16);
        const rows = stab.stats.slice().reverse().map(st => {
          const leftPct = (st.min / maxVal) * 100;
          const rangeW = Math.max(1.5, ((st.max - st.min) / maxVal) * 100);
          const meanPct = (st.mean / maxVal) * 100;
          return `
            <div class="stab-row">
              <div class="bar-label-col">
                <span class="color-dot" style="background:${escapeHtml(st.rule.color)}"></span>
                <span class="bar-name">${escapeHtml(st.rule.shortLabel)}</span>
              </div>
              <div class="stab-track">
                <div class="stab-range" style="left:${leftPct.toFixed(1)}%; width:${rangeW.toFixed(1)}%; background:${escapeHtml(st.rule.color)}"></div>
                <div class="stab-mean-dot" style="left:${meanPct.toFixed(1)}%" title="平均 ${st.mean.toFixed(1)}%"></div>
              </div>
              <div class="stab-val">平均 ${st.mean.toFixed(1)}% <span class="muted">(±${st.std.toFixed(1)})</span></div>
            </div>
          `;
        }).join('');

        parts.push(`
          <section class="card extra-card">
            <div class="section-head-row">
              <div>
                <h2 class="section-title">拡張：複数テイク安定度（全 ${stab.count} 件の平均・ブレ幅）</h2>
                <p class="section-desc">横帯は最小〜最大の幅、丸は平均値です。「声のブレ」なのか「本物の変化」なのかを見極めやすくなります。</p>
              </div>
              <span class="quality-pill ${escapeHtml(stab.grade)}">平均ブレ幅 ±${stab.avgStd.toFixed(1)}%：${escapeHtml(stab.level)}</span>
            </div>
            <div class="stab-list">${rows}</div>
            <div class="extra-note-box">
              最も安定：<strong>${stab.mostStable.map(s => escapeHtml(s.rule.shortLabel)).join('・')}</strong>　／　
              変化が大きかった色：<strong>${stab.mostVariable.map(s => escapeHtml(s.rule.shortLabel)).join('・')}</strong>
            </div>
          </section>
        `);
      }
    }

    // 5. 過去の経時変化トレンド
    if (sw.historyTrend) {
      const currentName = (document.getElementById('clientName')?.value || '').trim();
      const matched = currentName
        ? state.history.filter(h => h.clientName === currentName)
        : state.history;
      const targetList = matched.slice(0, 6);

      if (!targetList.length) {
        parts.push(`
          <section class="card extra-card">
            <h2 class="section-title">拡張：過去の経時変化トレンド</h2>
            <p class="section-desc">「このセッションを履歴に保存」で蓄積すると、同じ方（または直近）の推移をここで比較できます。</p>
          </section>
        `);
      } else {
        const rows = targetList.map(h => {
          const refId = h.slots.normal || h.slots.after || h.slots.stress;
          const refTake = (h.takes || []).find(t => t.id === refId);
          if (!refTake) return '';
          const vec = window.VoiceApp.metrics.getVectorForTake(refTake, state.band, state.sensitivity);
          const m = window.VoiceApp.metrics.computeMetrics(vec, state.rules);
          const nameDisp = sw.privacyMode ? '（非表示）' : h.clientName;
          return `
            <div class="trend-row">
              <div class="trend-meta">
                <strong>${escapeHtml(h.sessionDate)}</strong>
                <span>${escapeHtml(nameDisp)} ／ ${escapeHtml(h.sessionTheme)}</span>
              </div>
              <div class="trend-score">バランス ${m.balanceScore}/100</div>
              <div class="trend-tags">
                <span class="rank-tag top">強：${m.top3.slice(0, 2).map(e => escapeHtml(e.rule.shortLabel)).join('・')}</span>
                <span class="rank-tag low">休：${m.low3.slice(0, 2).map(e => escapeHtml(e.rule.shortLabel)).join('・')}</span>
              </div>
            </div>
          `;
        }).join('');

        parts.push(`
          <section class="card extra-card">
            <h2 class="section-title">拡張：過去の経時変化トレンド（${currentName ? `対象：${sw.privacyMode ? '（非表示）' : escapeHtml(currentName)}` : '直近履歴'}）</h2>
            <p class="section-desc">過去の記録と並べて、継続的な変化や傾向を確認できます。</p>
            <div class="trend-list">${rows}</div>
          </section>
        `);
      }
    }

    return parts.join('');
  }

  /**
   * CSVエクスポート用データ生成
   */
  function exportCurrentCsv(state) {
    const { getVectorForTake } = window.VoiceApp.metrics;
    const { downloadCsv, formatDateToday } = window.VoiceApp.utils;
    const clientName = state.extras.privacyMode
      ? '匿名'
      : (document.getElementById('clientName').value.trim() || '無記名');
    const sessionDate = document.getElementById('sessionDate').value || formatDateToday();
    const header = ['日付', '対象者', '枠', 'テイク名', '帯域', '録音品質', ...state.rules.map(r => `${r.note}_${r.shortLabel}(%)`)];
    const rows = [header];

    window.SLOT_DEFINITIONS.forEach(def => {
      const take = state.takes.find(t => t.id === state.slots[def.id]);
      if (!take) return;
      const vec = getVectorForTake(take, state.band, state.sensitivity);
      const qScore = take.analysis && take.analysis.quality ? take.analysis.quality.score : '';
      rows.push([
        sessionDate,
        clientName,
        `${def.badge}${def.title}`,
        take.label,
        state.band,
        qScore,
        ...vec.map(v => v.toFixed(2))
      ]);
    });

    if (rows.length <= 1) return false;
    downloadCsv(`voice-energy-${sessionDate}.csv`, rows);
    return true;
  }

  return {
    FEATURE_DEFS,
    loadSwitchDefaults,
    saveSwitches,
    buildQualityBadgeHtml,
    buildSwitchPanelHtml,
    syncSwitchPanelState,
    buildExtraSectionsHtml,
    exportCurrentCsv
  };
})();
