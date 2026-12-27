/**
 * モーダル管理モジュール (VoiceApp.modals)
 * - 色の意味づけ編集モーダル（JSON入出力・初期化対応）
 * - 保存済みセッション履歴モーダル（プライバシーモード連動）
 */
window.VoiceApp = window.VoiceApp || {};

window.VoiceApp.modals = (() => {
  'use strict';

  function openRulesModal(state) {
    const { escapeHtml } = window.VoiceApp.utils;
    const listEl = document.getElementById('rulesEditorList');
    listEl.innerHTML = state.rules.map((r, i) => `
      <div class="rule-editor-card" data-rule-index="${i}">
        <div class="rule-editor-head">
          <input type="color" data-field="color" value="${escapeHtml(r.color)}" aria-label="${escapeHtml(r.note)}の色">
          <strong>${escapeHtml(r.note)}（音階）</strong>
          <span style="font-size:11.5px; color:#646a66;">${escapeHtml(r.chakraName)}</span>
        </div>
        <div class="rule-editor-grid">
          <div class="rule-editor-field">
            <label>色の呼び名</label>
            <input type="text" data-field="name" value="${escapeHtml(r.name)}">
          </div>
          <div class="rule-editor-field">
            <label>短いテーマ名（棒グラフ表示）</label>
            <input type="text" data-field="shortLabel" value="${escapeHtml(r.shortLabel)}">
          </div>
          <div class="rule-editor-field full">
            <label>強みとして出ている時の解説</label>
            <textarea rows="2" data-field="strengthText">${escapeHtml(r.strengthText)}</textarea>
          </div>
          <div class="rule-editor-field full">
            <label>お休み中（下位3色）の解説</label>
            <textarea rows="2" data-field="restingText">${escapeHtml(r.restingText)}</textarea>
          </div>
          <div class="rule-editor-field full">
            <label>問いかけ質問（1行につき1つ）</label>
            <textarea rows="2" data-field="questions">${escapeHtml((r.questions || []).join('\n'))}</textarea>
          </div>
        </div>
      </div>
    `).join('');
    document.getElementById('rulesModal').classList.remove('hidden');
  }

  function collectRulesFromModal(currentRules) {
    const cards = document.querySelectorAll('#rulesEditorList .rule-editor-card');
    cards.forEach(card => {
      const idx = Number(card.dataset.ruleIndex);
      const r = currentRules[idx];
      if (!r) return;
      r.color = card.querySelector('[data-field="color"]').value;
      r.name = card.querySelector('[data-field="name"]').value.trim() || r.name;
      r.shortLabel = card.querySelector('[data-field="shortLabel"]').value.trim() || r.shortLabel;
      r.strengthText = card.querySelector('[data-field="strengthText"]').value.trim();
      r.restingText = card.querySelector('[data-field="restingText"]').value.trim();
      r.questions = card.querySelector('[data-field="questions"]').value
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean);
    });
    return currentRules;
  }

  function openHistoryModal(state) {
    const { escapeHtml } = window.VoiceApp.utils;
    const listEl = document.getElementById('historyList');
    if (!state.history.length) {
      listEl.innerHTML = '<div class="takes-empty">まだ保存されたセッション履歴はありません。</div>';
    } else {
      listEl.innerHTML = state.history.map(item => {
        const nameDisp = state.extras && state.extras.privacyMode ? '（お名前非表示）' : item.clientName;
        return `
          <div class="history-card">
            <div class="history-info">
              <div class="history-title">${escapeHtml(nameDisp)}｜${escapeHtml(item.sessionTheme)}</div>
              <div class="history-meta">${escapeHtml(item.sessionDate)}（保存：${escapeHtml(item.savedAt)} ／ 波形 ${item.takes.length}件）</div>
            </div>
            <div class="history-actions">
              <button class="btn btn-primary btn-xs" data-action="restore-history" data-id="${escapeHtml(item.id)}">開く</button>
              <button class="btn btn-outline btn-xs" data-action="delete-history" data-id="${escapeHtml(item.id)}">削除</button>
            </div>
          </div>
        `;
      }).join('');
    }
    document.getElementById('historyModal').classList.remove('hidden');
  }

  return {
    openRulesModal,
    collectRulesFromModal,
    openHistoryModal
  };
})();
