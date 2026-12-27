/**
 * アプリケーション統合オーケストレーター (VoiceApp)
 * 各機能は js/ 配下の独立モジュールに分離し、ここは状態管理・イベント連携・画面描画に専念します。
 */
(() => {
  'use strict';

  const STORAGE_KEYS = {
    rules: 'voice_energy_color_rules_v1',
    history: 'voice_energy_session_history_v1'
  };

  const { utils, audio, metrics, visualizers, extras, modals } = window.VoiceApp;

  function loadRules() {
    const saved = utils.loadJsonStorage(STORAGE_KEYS.rules, null);
    if (Array.isArray(saved) && saved.length === 12) return saved;
    return utils.deepClone(window.DEFAULT_COLOR_DEFINITIONS);
  }

  function loadHistory() {
    const saved = utils.loadJsonStorage(STORAGE_KEYS.history, []);
    return Array.isArray(saved) ? saved : [];
  }

  const state = {
    rules: loadRules(),
    takes: [],
    slots: { normal: null, stress: null, after: null },
    targetSlot: 'normal',
    layoutMode: 'single',
    chartStyle: 'bar',
    activeSlot: 'normal',
    compareLeft: 'normal',
    compareRight: 'stress',
    sensitivity: 'standard',
    band: 'all',
    extras: extras.loadSwitchDefaults(),
    selfFeels: [],
    recording: {
      active: false,
      stream: null,
      audioCtx: null,
      source: null,
      analyser: null,
      processor: null,
      muteGain: null,
      pcmChunks: [],
      sampleRate: 48000,
      rafId: null,
      timerId: null,
      startedAt: 0,
      maxSeconds: 10
    },
    highlightedNoteId: null,
    history: loadHistory(),
    takeSeq: 1
  };

  /* -------------------- 録音UI＆ライフサイクル -------------------- */
  function setRecordingUi(active) {
    document.getElementById('btnRecord').classList.toggle('hidden', active);
    document.getElementById('btnRecordFree').classList.toggle('hidden', active);
    document.getElementById('btnStopRecord').classList.toggle('hidden', !active);
  }

  function startLiveWaveDraw() {
    const canvas = document.getElementById('liveWaveCanvas');
    if (!canvas || !state.recording.analyser) return;
    const analyser = state.recording.analyser;
    const timeData = new Uint8Array(analyser.fftSize);
    const freqData = new Uint8Array(analyser.frequencyBinCount);

    const draw = () => {
      if (!state.recording.active) return;
      state.recording.rafId = requestAnimationFrame(draw);
      analyser.getByteTimeDomainData(timeData);
      analyser.getByteFrequencyData(freqData);
      visualizers.drawActiveLiveWave(canvas, timeData, freqData, state.rules);
    };
    draw();
  }

  function cleanupRecordingStream() {
    state.recording.active = false;
    clearInterval(state.recording.timerId);
    cancelAnimationFrame(state.recording.rafId);
    if (state.recording.processor) {
      try { state.recording.processor.disconnect(); } catch (e) {}
      state.recording.processor.onaudioprocess = null;
    }
    if (state.recording.source) {
      try { state.recording.source.disconnect(); } catch (e) {}
    }
    if (state.recording.muteGain) {
      try { state.recording.muteGain.disconnect(); } catch (e) {}
    }
    if (state.recording.stream) {
      state.recording.stream.getTracks().forEach(t => t.stop());
    }
    if (state.recording.audioCtx) {
      state.recording.audioCtx.close().catch(() => {});
    }
    state.recording.stream = null;
    state.recording.audioCtx = null;
    state.recording.source = null;
    state.recording.analyser = null;
    state.recording.processor = null;
    state.recording.muteGain = null;
    state.recording.pcmChunks = [];
    setRecordingUi(false);
    visualizers.drawIdleLiveWave();
  }

  async function startRecording(maxSeconds = 10) {
    if (state.recording.active) return;

    if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      document.getElementById('studioStatus').textContent = 'マイク録音は start_app.bat（localhost）または https:// で開く必要があります。「音声ファイル読込」「サンプルを試す」はそのまま使えます。';
      utils.showToast('start_app.bat から開くとマイク録音が使えます');
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      utils.showToast('このブラウザ環境ではマイク録音が利用できません。');
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      utils.showToast('このブラウザは Web Audio API に対応していません。');
      return;
    }

    let audioCtx = null;
    try {
      audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

      const stream = await audio.getMicrophoneStream();
      if (audioCtx.state === 'suspended') await audioCtx.resume();

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;

      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      const muteGain = audioCtx.createGain();
      muteGain.gain.value = 0;

      const pcmChunks = [];
      const sampleRate = audioCtx.sampleRate;

      processor.onaudioprocess = (ev) => {
        if (!state.recording.active) return;
        const input = ev.inputBuffer.getChannelData(0);
        const copy = new Float32Array(input.length);
        copy.set(input);
        pcmChunks.push(copy);
      };

      source.connect(analyser);
      analyser.connect(processor);
      processor.connect(muteGain);
      muteGain.connect(audioCtx.destination);

      state.recording = {
        active: true,
        stream,
        audioCtx,
        source,
        analyser,
        processor,
        muteGain,
        pcmChunks,
        sampleRate,
        rafId: null,
        timerId: null,
        startedAt: Date.now(),
        maxSeconds
      };

      setRecordingUi(true);
      startLiveWaveDraw();
      document.getElementById('studioStatus').textContent = maxSeconds > 0
        ? `録音中… リラックスして ${maxSeconds} 秒ほど話すか「あー」と声を出してください`
        : '録音中… 話し終えたら「録音停止」を押してください';

      const timerEl = document.getElementById('recordTimer');
      const updateTimer = () => {
        const elapsed = (Date.now() - state.recording.startedAt) / 1000;
        timerEl.textContent = maxSeconds > 0
          ? `${utils.formatSeconds(elapsed)} / ${utils.formatSeconds(maxSeconds)}`
          : `${utils.formatSeconds(elapsed)} / 自由`;
        if (maxSeconds > 0 && elapsed >= maxSeconds) stopRecording();
      };
      updateTimer();
      state.recording.timerId = setInterval(updateTimer, 200);
    } catch (err) {
      console.error(err);
      if (audioCtx) audioCtx.close().catch(() => {});
      cleanupRecordingStream();
      document.getElementById('studioStatus').textContent = 'マイクへのアクセスが許可されませんでした。ブラウザの設定または「音声ファイル読込」「サンプルを試す」をご利用ください。';
      utils.showToast('マイクが利用できませんでした');
    }
  }

  function stopRecording() {
    if (!state.recording.active) return;
    state.recording.active = false;
    clearInterval(state.recording.timerId);
    cancelAnimationFrame(state.recording.rafId);

    const chunks = state.recording.pcmChunks || [];
    const sampleRate = state.recording.sampleRate || 48000;
    const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
    cleanupRecordingStream();

    if (!totalLength) {
      document.getElementById('studioStatus').textContent = '録音データが空でした。マイク設定を確認してもう一度お試しください。';
      return;
    }

    document.getElementById('studioStatus').textContent = '音声をフーリエ解析しています…';
    const mono = new Float32Array(totalLength);
    let offset = 0;
    for (const chunk of chunks) {
      mono.set(chunk, offset);
      offset += chunk.length;
    }

    setTimeout(() => {
      try {
        const analysis = audio.analyzePcmSamples(mono, sampleRate);
        addTake({ label: `録音テイク ${state.takeSeq}`, source: 'mic', analysis });
        const qInfo = analysis.quality ? ` ／ 録音品質 ${analysis.quality.score}/100` : '';
        document.getElementById('studioStatus').textContent = analysis.warning
          ? `解析完了（注意：${analysis.warning}）`
          : `解析完了：有効発話フレーム ${analysis.usedFrames}/${analysis.totalFrames} 件（${analysis.durationSec.toFixed(1)}秒${qInfo}）`;
        utils.showToast('録音を解析しました！');
        // 人間工学的ガイド：解析完了後すぐ結果が視野に入る位置へ穏やかに誘導
        const resEl = document.getElementById('resultsContainer');
        if (resEl && resEl.scrollIntoView) {
          resEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      } catch (err) {
        console.error(err);
        document.getElementById('studioStatus').textContent = '音声の解析に失敗しました。もう一度お試しください。';
        utils.showToast('音声の解析に失敗しました');
      }
    }, 20);
  }

  async function handleAudioFile(file) {
    if (!file) return;
    document.getElementById('studioStatus').textContent = `「${file.name}」を解析中…`;
    let ctx = null;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      ctx = new AudioCtx();
      const arrayBuf = await file.arrayBuffer();
      const audioBuffer = await audio.decodeAudioDataSafe(ctx, arrayBuf);
      const analysis = audio.analyzeAudioBuffer(audioBuffer);
      addTake({
        label: file.name.replace(/\.[^/.]+$/, '').slice(0, 22),
        source: 'file',
        analysis
      });
      document.getElementById('studioStatus').textContent = analysis.warning
        ? `解析完了（注意：${analysis.warning}）`
        : `「${file.name}」の解析完了（${analysis.durationSec.toFixed(1)}秒 ／ 品質 ${analysis.quality.score}/100）`;
      utils.showToast('音声ファイルを解析しました！');
    } catch (err) {
      console.error(err);
      document.getElementById('studioStatus').textContent = '音声ファイルを読み込めませんでした。WAV/MP3/M4Aなどをお試しください。';
      utils.showToast('ファイル読込に失敗しました');
    } finally {
      if (ctx) ctx.close().catch(() => {});
    }
  }

  /* -------------------- テイク＆サンプルデータ -------------------- */
  function addTake({ label, source, analysis, assignSlot }) {
    const id = `take_${Date.now()}_${state.takeSeq++}`;
    const take = {
      id,
      label,
      source,
      createdAt: new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }),
      analysis
    };
    state.takes.unshift(take);

    const slotToAssign = assignSlot !== undefined ? assignSlot : state.targetSlot;
    if (slotToAssign && slotToAssign !== 'none' && Object.prototype.hasOwnProperty.call(state.slots, slotToAssign)) {
      state.slots[slotToAssign] = id;
      state.activeSlot = slotToAssign;
    }
    renderAll();
    return take;
  }

  function loadDemoData() {
    const norm = audio.normalizeVector;
    const rad = audio.makeRadialFrom12;

    const normalAll = norm([9.6, 7.2, 8.8, 7.6, 8.5, 9.2, 11.4, 9.8, 7.4, 6.8, 10.6, 6.5]);
    const normalLow = norm([12.5, 9.5, 9.8, 7.4, 7.2, 8.0, 10.1, 8.2, 6.5, 6.1, 8.8, 5.9]);
    const normalMid = norm([8.6, 7.1, 8.9, 8.2, 9.6, 9.8, 12.1, 10.4, 7.2, 6.6, 10.0, 5.8]);
    const normalHigh = norm([7.2, 5.8, 7.8, 7.0, 8.3, 9.6, 11.5, 10.9, 8.4, 7.8, 12.6, 8.1]);

    const stressAll = norm([15.2, 11.6, 6.9, 6.3, 4.9, 5.8, 4.1, 5.2, 3.6, 12.4, 15.8, 8.2]);
    const stressLow = norm([18.4, 13.5, 7.2, 5.4, 4.1, 4.9, 3.8, 4.8, 3.1, 12.0, 15.1, 7.7]);
    const stressMid = norm([14.2, 10.8, 7.0, 6.8, 5.3, 6.1, 4.4, 5.5, 3.7, 13.1, 14.9, 8.2]);
    const stressHigh = norm([12.1, 9.8, 6.1, 6.5, 5.1, 6.4, 4.0, 5.3, 4.1, 12.2, 18.6, 9.8]);

    const afterAll = norm([9.2, 7.6, 9.0, 8.3, 8.9, 9.0, 9.8, 9.4, 8.6, 7.7, 9.1, 7.4]);
    const afterLow = norm([11.0, 8.8, 9.2, 8.1, 8.4, 8.6, 9.2, 8.9, 7.9, 7.1, 7.8, 7.0]);
    const afterMid = norm([8.8, 7.5, 9.1, 8.5, 9.3, 9.2, 10.1, 9.6, 8.9, 7.8, 9.1, 7.1]);
    const afterHigh = norm([7.5, 6.5, 8.4, 8.0, 8.7, 9.1, 10.2, 9.8, 9.1, 8.2, 10.7, 8.2]);

    state.takes = [];
    addTake({
      label: 'サンプル：いつもの私',
      source: 'demo',
      assignSlot: 'normal',
      analysis: {
        durationSec: 10.0, usedFrames: 186, totalFrames: 210, avgRms: 0.082, sampleRate: 48000,
        quality: { score: 94, grade: 'good', gradeLabel: '良好（サンプル）', speechRatio: 89, snrDb: 26.4, clipPercent: 0, stabilityScore: 86, issues: [] },
        bands: { all: normalAll, low: normalLow, mid: normalMid, high: normalHigh },
        radial: rad(normalAll, 0.92)
      }
    });
    addTake({
      label: 'サンプル：ストレス時（「あー」）',
      source: 'demo',
      assignSlot: 'stress',
      analysis: {
        durationSec: 8.5, usedFrames: 158, totalFrames: 175, avgRms: 0.068, sampleRate: 48000,
        quality: { score: 88, grade: 'good', gradeLabel: '良好（サンプル）', speechRatio: 90, snrDb: 22.8, clipPercent: 0, stabilityScore: 79, issues: [] },
        bands: { all: stressAll, low: stressLow, mid: stressMid, high: stressHigh },
        radial: rad(stressAll, 0.98)
      }
    });
    addTake({
      label: 'サンプル：対話後・変化後',
      source: 'demo',
      assignSlot: 'after',
      analysis: {
        durationSec: 10.0, usedFrames: 192, totalFrames: 210, avgRms: 0.086, sampleRate: 48000,
        quality: { score: 96, grade: 'good', gradeLabel: '良好（サンプル）', speechRatio: 91, snrDb: 28.1, clipPercent: 0, stabilityScore: 88, issues: [] },
        bands: { all: afterAll, low: afterLow, mid: afterMid, high: afterHigh },
        radial: rad(afterAll, 0.88)
      }
    });

    state.layoutMode = 'compare3';
    syncSegmentedActive('#layoutModeGroup', 'layout', 'compare3');
    document.getElementById('studioStatus').textContent = '3つのサンプル波形を読み込みました（①いつもの私／②ストレス時／③対話後）。拡張スイッチも自由にお試しください。';
    renderAll();
    utils.showToast('3つのサンプル波形を読み込みました');
  }

  /* -------------------- 画面描画 -------------------- */
  function syncSegmentedActive(groupSelector, dataKey, value) {
    const group = document.querySelector(groupSelector);
    if (!group) return;
    group.querySelectorAll('.seg-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset[dataKey] === value);
    });
  }

  function renderPrivacyState() {
    const hide = Boolean(state.extras.privacyMode);
    document.body.classList.toggle('privacy-masked', hide);
    const nameInput = document.getElementById('clientName');
    const memoArea = document.getElementById('sessionMemo');
    if (nameInput) nameInput.classList.toggle('masked-input', hide);
    if (memoArea) memoArea.classList.toggle('masked-input', hide);
  }

  let switchBarInitialized = false;
  function renderExtraSwitchBar() {
    const bar = document.getElementById('extraSwitchBar');
    if (!bar) return;
    if (!switchBarInitialized) {
      bar.innerHTML = extras.buildSwitchPanelHtml(state.extras);
      switchBarInitialized = true;
    } else {
      extras.syncSwitchPanelState(state.extras);
    }
  }

  function renderExtraSections() {
    const el = document.getElementById('extraSections');
    if (!el) return;
    el.innerHTML = extras.buildExtraSectionsHtml(state);
  }

  function renderTakesList() {
    const { escapeHtml } = utils;
    const listEl = document.getElementById('takesList');
    document.getElementById('takesCount').textContent = String(state.takes.length);

    if (!state.takes.length) {
      listEl.innerHTML = '<div class="takes-empty">まだ波形がありません。録音するか、右上の「サンプルを試す」を押してみてください。</div>';
      return;
    }

    listEl.innerHTML = state.takes.map(take => {
      const vec = metrics.getVectorForTake(take, state.band, state.sensitivity);
      const maxVal = Math.max(...vec, 1);
      const assignedSlots = Object.entries(state.slots)
        .filter(([, tid]) => tid === take.id)
        .map(([sid]) => sid);

      const miniBars = vec.map((v, i) => {
        const h = Math.max(10, Math.round((v / maxVal) * 100));
        return `<span style="height:${h}%; background:${escapeHtml(state.rules[i].color)}" title="${escapeHtml(state.rules[i].shortLabel)}: ${v.toFixed(1)}%"></span>`;
      }).join('');

      const qBadge = state.extras.qualityGuard && take.analysis.quality
        ? `<span class="mini-q-badge ${escapeHtml(take.analysis.quality.grade)}">品質 ${take.analysis.quality.score}</span>`
        : '';

      const badges = assignedSlots.map(sid => {
        const def = window.SLOT_DEFINITIONS.find(d => d.id === sid);
        return `<span class="slot-chip ${sid}">${def.badge}にセット中</span>`;
      }).join('');

      return `
        <div class="take-card ${assignedSlots.length ? 'assigned' : ''}" data-take-id="${escapeHtml(take.id)}">
          <div class="take-card-top">
            <div>
              <div class="take-name">${escapeHtml(take.label)}</div>
              <div class="take-meta">${escapeHtml(take.createdAt)} ／ ${take.analysis.durationSec.toFixed(1)}秒 ${qBadge}</div>
            </div>
            <button class="take-del-btn" data-action="delete-take" data-id="${escapeHtml(take.id)}" title="削除">×</button>
          </div>
          <div class="take-mini-bars">${miniBars}</div>
          ${badges ? `<div style="display:flex;gap:4px;flex-wrap:wrap;">${badges}</div>` : ''}
          <div class="take-actions">
            <button class="btn btn-soft btn-xs" data-action="assign" data-slot="normal" data-id="${escapeHtml(take.id)}">①にセット</button>
            <button class="btn btn-soft btn-xs" data-action="assign" data-slot="stress" data-id="${escapeHtml(take.id)}">②にセット</button>
            <button class="btn btn-soft btn-xs" data-action="assign" data-slot="after" data-id="${escapeHtml(take.id)}">③にセット</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderSlotPanel(slotDef) {
    const { escapeHtml } = utils;
    const takeId = state.slots[slotDef.id];
    const take = state.takes.find(t => t.id === takeId);
    const isStress = slotDef.id === 'stress';
    const practical = Boolean(state.extras.practicalTone);

    if (!take) {
      return `
        <article class="result-panel" style="--slot-accent:${escapeHtml(slotDef.accent)}; --slot-soft:${escapeHtml(slotDef.softBg)};">
          <header class="result-panel-header">
            <div class="slot-heading">
              <div class="slot-badge">${escapeHtml(slotDef.badge)}</div>
              <div>
                <h2 class="slot-title">${escapeHtml(slotDef.title)}</h2>
                <p class="slot-sub">${escapeHtml(slotDef.subtitle)}</p>
              </div>
            </div>
            <span class="slot-take-pill">未選択</span>
          </header>
          <div class="empty-slot-box">
            <p>${escapeHtml(slotDef.prompt)}</p>
            <div style="display:flex; gap:8px; flex-wrap:wrap; justify-content:center;" class="no-print">
              <button class="btn btn-primary btn-xs" data-action="quick-record" data-slot="${escapeHtml(slotDef.id)}">この枠に10秒録音</button>
              ${!state.takes.length ? '<button class="btn btn-soft btn-xs" data-action="demo-load">サンプルを試す</button>' : ''}
            </div>
          </div>
        </article>
      `;
    }

    const vec = metrics.getVectorForTake(take, state.band, state.sensitivity);
    const m = metrics.computeMetrics(vec, state.rules);

    const visualHtml = state.chartStyle === 'radial'
      ? `
        <div class="radial-wrap">
          <canvas class="radial-canvas" width="380" height="380" data-radial-slot="${escapeHtml(slotDef.id)}"></canvas>
          <p class="radial-caption">旧ソフトに慣れた方向けの淡色12色ラジアル波形（参考ビュー）。棒グラフと切り替えて見比べられます。</p>
        </div>
      `
      : `
        <div class="visual-grid ${practical ? 'practical-mode' : ''}">
          ${practical ? '' : `
            <div class="chakra-card">
              ${visualizers.buildChakraSvg(vec, state.rules, state.highlightedNoteId)}
              <div class="chakra-caption">チャクラ目安マップ（丸やラベルをクリックで下のバーと連動）</div>
            </div>
          `}
          ${visualizers.buildBarsHtml(vec, m, state.rules, state.highlightedNoteId)}
        </div>
      `;

    const buildCardSub = (rule) => practical
      ? `キーワード：${escapeHtml((rule.keywords || []).join('・'))}`
      : escapeHtml(rule.chakraName);

    const strengthItems = m.top3.map(e => `
      <div class="color-item">
        <div class="color-item-head">
          <span class="color-item-name">
            <span class="color-dot" style="background:${escapeHtml(e.rule.color)}"></span>
            ${escapeHtml(e.rule.shortLabel)}（${escapeHtml(e.rule.name)}）
          </span>
          <span class="color-item-pct">${e.value.toFixed(1)}%</span>
        </div>
        <div class="color-item-chakra">${buildCardSub(e.rule)}</div>
        <p class="color-item-text">${escapeHtml(e.rule.strengthText)}</p>
      </div>
    `).join('');

    const restingItems = m.low3.map((e, rankIdx) => {
      const q = (e.rule.questions && e.rule.questions[0]) || 'このエネルギーを少し動かすとしたら、何ができそうですか？';
      const extraQ = isStress && e.rule.questions && e.rule.questions[1]
        ? `<div style="margin-top:3px;">・${escapeHtml(e.rule.questions[1])}</div>`
        : '';
      return `
        <div class="color-item">
          <div class="color-item-head">
            <span class="color-item-name">
              <span class="color-dot" style="background:${escapeHtml(e.rule.color)}"></span>
              ${rankIdx + 1}. ${escapeHtml(e.rule.shortLabel)}（${escapeHtml(e.rule.name)}）
            </span>
            <span class="color-item-pct">${e.value.toFixed(1)}%</span>
          </div>
          <div class="color-item-chakra">${buildCardSub(e.rule)}</div>
          <p class="color-item-text">${escapeHtml(e.rule.restingText)}</p>
          <div class="question-box" style="--q-color:${escapeHtml(e.rule.color)}">
            <strong>${practical ? '振り返りの問いかけ例' : '一緒に考える問いかけ例'}</strong>
            <div>・${escapeHtml(q)}</div>
            ${extraQ}
          </div>
        </div>
      `;
    }).join('');

    const bandObj = window.BAND_DEFINITIONS.find(b => b.id === state.band);
    const qualityHtml = state.extras.qualityGuard ? extras.buildQualityBadgeHtml(take) : '';
    const heroHtml = visualizers.buildHeroSummaryHtml(slotDef, m, practical);

    return `
      <article class="result-panel panel-enter" style="--slot-accent:${escapeHtml(slotDef.accent)}; --slot-soft:${escapeHtml(slotDef.softBg)};">
        <header class="result-panel-header">
          <div class="slot-heading">
            <div class="slot-badge">${escapeHtml(slotDef.badge)}</div>
            <div>
              <h2 class="slot-title">${escapeHtml(slotDef.title)}</h2>
              <p class="slot-sub">${escapeHtml(slotDef.subtitle)}</p>
            </div>
          </div>
          <span class="slot-take-pill">${escapeHtml(take.label)} ／ ${escapeHtml(bandObj.shortLabel)}</span>
        </header>

        ${heroHtml}
        ${qualityHtml}
        ${visualHtml}

        <div class="metrics-strip">
          <div class="metric-chip">
            <div class="metric-label">全体の広がり（バランス）</div>
            <div class="metric-val">${m.balanceScore} / 100（${escapeHtml(m.balanceLabel)}）</div>
          </div>
          <div class="metric-chip">
            <div class="metric-label">最大−最小の差</div>
            <div class="metric-val">${m.spread.toFixed(1)} ポイント</div>
          </div>
          <div class="metric-chip">
            <div class="metric-label">3エリア比率（土台／心／思考）</div>
            <div class="metric-val">${Math.round(m.zones.bodySum)}% / ${Math.round(m.zones.heartSum)}% / ${Math.round(m.zones.mindSum)}%</div>
          </div>
        </div>

        <div class="insights-grid">
          <div class="insight-box strength-box">
            <h3 class="insight-title">${practical ? '優位な3つの傾向（現在の強み）' : '今よく働いている3色（強み・持ち味）'}</h3>
            <p class="insight-subnote">現状を肯定的に受け取り、活かせる要素を確認します。</p>
            <div class="color-item-list">${strengthItems}</div>
          </div>

          <div class="insight-box resting-box ${isStress ? 'emphasized' : ''}">
            <h3 class="insight-title">${isStress ? 'ストレス時にお休み中の3色（重点・対話）' : '今はお休み中の3色（伸びしろ）'}</h3>
            <p class="insight-subnote">「足りない」のではなく、「なぜ今は出ていないか・どう動かしたいか」を一緒に考えます。</p>
            <div class="color-item-list">${restingItems}</div>
          </div>
        </div>
      </article>
    `;
  }

  function renderResults() {
    const container = document.getElementById('resultsContainer');
    container.className = `results-area layout-${state.layoutMode}`;

    const slotMap = Object.fromEntries(window.SLOT_DEFINITIONS.map(s => [s.id, s]));
    const visibleSlots = state.layoutMode === 'single'
      ? [slotMap[state.activeSlot]]
      : (state.layoutMode === 'compare2'
        ? [slotMap[state.compareLeft], slotMap[state.compareRight]]
        : window.SLOT_DEFINITIONS.slice());

    container.innerHTML = visibleSlots.map(renderSlotPanel).join('');

    if (state.chartStyle === 'radial') {
      visibleSlots.forEach(s => {
        const canvas = container.querySelector(`canvas[data-radial-slot="${s.id}"]`);
        const take = state.takes.find(t => t.id === state.slots[s.id]);
        if (canvas && take) {
          visualizers.drawRadialCanvas(canvas, take, metrics.getVectorForTake(take, state.band, state.sensitivity), state.rules);
        }
      });
    }

    container.querySelectorAll('.bar-row').forEach(row => {
      row.addEventListener('click', () => {
        const id = row.dataset.noteId;
        state.highlightedNoteId = state.highlightedNoteId === id ? null : id;
        renderResults();
      });
    });
    container.querySelectorAll('.chakra-node').forEach(node => {
      node.addEventListener('click', () => {
        const target = (node.dataset.notes || '').split(',').filter(Boolean)[0];
        state.highlightedNoteId = state.highlightedNoteId === target ? null : target;
        renderResults();
      });
    });
    container.querySelectorAll('[data-action="quick-record"]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.targetSlot = btn.dataset.slot;
        syncSegmentedActive('#targetSlotGroup', 'slot', state.targetSlot);
        startRecording(10);
      });
    });
    container.querySelectorAll('[data-action="demo-load"]').forEach(btn => {
      btn.addEventListener('click', loadDemoData);
    });
  }

  function renderDiffSection() {
    const { escapeHtml } = utils;
    const section = document.getElementById('diffSection');
    const chartEl = document.getElementById('diffChart');
    const summaryEl = document.getElementById('diffSummary');
    const subEl = document.getElementById('diffSubtitle');

    if (state.layoutMode === 'single') {
      section.classList.add('hidden');
      return;
    }

    let leftId = state.compareLeft;
    let rightId = state.compareRight;
    if (state.layoutMode === 'compare3') {
      if (state.slots.stress && state.slots.after) {
        leftId = 'stress'; rightId = 'after';
      } else {
        leftId = 'normal'; rightId = 'stress';
      }
    }

    const leftTake = state.takes.find(t => t.id === state.slots[leftId]);
    const rightTake = state.takes.find(t => t.id === state.slots[rightId]);
    if (!leftTake || !rightTake) {
      section.classList.add('hidden');
      return;
    }

    const leftDef = window.SLOT_DEFINITIONS.find(s => s.id === leftId);
    const rightDef = window.SLOT_DEFINITIONS.find(s => s.id === rightId);
    const diffs = metrics.computeDiff(
      metrics.getVectorForTake(leftTake, state.band, state.sensitivity),
      metrics.getVectorForTake(rightTake, state.band, state.sensitivity),
      state.rules
    );

    subEl.textContent = `${leftDef.badge} ${leftDef.title} から ${rightDef.badge} ${rightDef.title} への変化量（右＝増加、左＝落ち着き）`;
    chartEl.innerHTML = visualizers.buildDiffHtml(diffs);

    const upTop = diffs.slice().sort((a, b) => b.delta - a.delta).slice(0, 2);
    const downTop = diffs.slice().sort((a, b) => a.delta - b.delta).slice(0, 2);
    const upText = upTop.map(d => `<strong>${escapeHtml(d.rule.shortLabel)}</strong>（+${d.delta.toFixed(1)}%）`).join('・');
    const downText = downTop.map(d => `<strong>${escapeHtml(d.rule.shortLabel)}</strong>（${d.delta.toFixed(1)}%）`).join('・');

    summaryEl.innerHTML = `
      <div>変化の自動まとめ：${leftDef.badge}と比べて ${rightDef.badge} では、${upText} が高まり、${downText} が静かになっています。</div>
      <div style="margin-top:4px; color:#646a66;">対話のヒント：「この変化をどう感じますか？ 動きやすくなった色・あえて休ませている色について、どんな心当たりがありますか？」</div>
    `;
    section.classList.remove('hidden');
  }

  function renderToolbarState() {
    document.getElementById('singleSlotSelector').classList.toggle('hidden', state.layoutMode !== 'single');
    document.getElementById('compare2Selector').classList.toggle('hidden', state.layoutMode !== 'compare2');
    document.getElementById('historyCount').textContent = String(state.history.length);
  }

  function renderAll() {
    renderPrivacyState();
    renderToolbarState();
    renderExtraSwitchBar();
    renderTakesList();
    renderResults();
    renderDiffSection();
    renderExtraSections();
  }

  /* -------------------- 履歴保存 -------------------- */
  function saveCurrentSession() {
    if (!state.takes.length) {
      utils.showToast('先に録音またはサンプルを読み込んでください');
      return;
    }
    const entry = {
      id: `sess_${Date.now()}`,
      savedAt: new Date().toLocaleString('ja-JP'),
      clientName: document.getElementById('clientName').value.trim() || '無記名',
      sessionTheme: document.getElementById('sessionTheme').value.trim() || 'テーマ未記入',
      sessionDate: document.getElementById('sessionDate').value || utils.formatDateToday(),
      sessionMemo: document.getElementById('sessionMemo').value,
      selfFeels: state.selfFeels.slice(),
      takes: utils.deepClone(state.takes),
      slots: utils.deepClone(state.slots)
    };
    state.history.unshift(entry);
    utils.saveJsonStorage(STORAGE_KEYS.history, state.history);
    renderToolbarState();
    renderExtraSections();
    utils.showToast('セッションを履歴に保存しました');
  }

  /* -------------------- イベント登録 -------------------- */
  function bindEvents() {
    document.getElementById('sessionDate').value = utils.formatDateToday();
    visualizers.drawIdleLiveWave();

    document.getElementById('btnDemoLoad').addEventListener('click', loadDemoData);
    document.getElementById('btnOpenRules').addEventListener('click', () => modals.openRulesModal(state));
    document.getElementById('btnOpenHistory').addEventListener('click', () => modals.openHistoryModal(state));
    document.getElementById('btnPrint').addEventListener('click', () => window.print());
    document.getElementById('btnSaveSession').addEventListener('click', saveCurrentSession);

    document.getElementById('btnRecord').addEventListener('click', () => startRecording(10));
    document.getElementById('btnRecordFree').addEventListener('click', () => startRecording(0));
    document.getElementById('btnStopRecord').addEventListener('click', stopRecording);
    document.getElementById('audioFileInput').addEventListener('change', (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (file) handleAudioFile(file);
      ev.target.value = '';
    });

    document.querySelectorAll('#targetSlotGroup .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.targetSlot = btn.dataset.slot;
        syncSegmentedActive('#targetSlotGroup', 'slot', state.targetSlot);
      });
    });

    document.getElementById('sensitivitySelect').addEventListener('change', (ev) => {
      state.sensitivity = ev.target.value;
      renderAll();
    });
    document.getElementById('bandSelect').addEventListener('change', (ev) => {
      state.band = ev.target.value;
      renderAll();
    });

    document.querySelectorAll('#layoutModeGroup .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.layoutMode = btn.dataset.layout;
        syncSegmentedActive('#layoutModeGroup', 'layout', state.layoutMode);
        renderAll();
      });
    });

    document.querySelectorAll('#chartStyleGroup .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.chartStyle = btn.dataset.style;
        syncSegmentedActive('#chartStyleGroup', 'style', state.chartStyle);
        renderResults();
      });
    });

    document.querySelectorAll('#activeSlotGroup .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeSlot = btn.dataset.active;
        syncSegmentedActive('#activeSlotGroup', 'active', state.activeSlot);
        renderResults();
      });
    });

    document.getElementById('compareLeftSelect').addEventListener('change', (ev) => {
      state.compareLeft = ev.target.value;
      renderAll();
    });
    document.getElementById('compareRightSelect').addEventListener('change', (ev) => {
      state.compareRight = ev.target.value;
      renderAll();
    });

    document.getElementById('clientName').addEventListener('input', () => {
      if (state.extras.historyTrend) renderExtraSections();
    });

    // 拡張機能スイッチの委譲イベント
    document.getElementById('extraSwitchBar').addEventListener('change', (ev) => {
      const input = ev.target.closest('input[data-extra-toggle]');
      if (!input) return;
      const key = input.dataset.extraToggle;
      state.extras[key] = input.checked;
      extras.saveSwitches(state.extras);
      renderAll();
    });

    // 拡張セクションの委譲イベント
    document.getElementById('extraSections').addEventListener('click', (ev) => {
      const feelBtn = ev.target.closest('button[data-extra-feel]');
      if (feelBtn) {
        const id = feelBtn.dataset.extraFeel;
        if (state.selfFeels.includes(id)) state.selfFeels = state.selfFeels.filter(x => x !== id);
        else state.selfFeels.push(id);
        renderExtraSections();
        return;
      }

      const actionBtn = ev.target.closest('button[data-extra-action]');
      if (!actionBtn) return;
      if (actionBtn.dataset.extraAction === 'export-png') {
        const ok = visualizers.exportSummaryPng({
          clientName: document.getElementById('clientName').value.trim(),
          sessionTheme: document.getElementById('sessionTheme').value.trim(),
          sessionDate: document.getElementById('sessionDate').value || utils.formatDateToday(),
          slots: state.slots,
          takes: state.takes,
          rules: state.rules,
          bandId: state.band,
          sensitivity: state.sensitivity,
          privacyMode: Boolean(state.extras.privacyMode)
        });
        utils.showToast(ok ? 'レポートPNG画像を保存しました' : '先に波形をセットしてください');
      } else if (actionBtn.dataset.extraAction === 'export-csv') {
        const ok = extras.exportCurrentCsv(state);
        utils.showToast(ok ? 'CSVファイルを書き出しました' : '先に波形をセットしてください');
      }
    });

    // テイク一覧の委譲イベント
    document.getElementById('takesList').addEventListener('click', (ev) => {
      const btn = ev.target.closest('button');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      if (action === 'assign') {
        const slot = btn.dataset.slot;
        state.slots[slot] = id;
        state.activeSlot = slot;
        syncSegmentedActive('#activeSlotGroup', 'active', slot);
        renderAll();
        const def = window.SLOT_DEFINITIONS.find(d => d.id === slot);
        utils.showToast(`${def.badge} ${def.title} にセットしました`);
      } else if (action === 'delete-take') {
        state.takes = state.takes.filter(t => t.id !== id);
        Object.keys(state.slots).forEach(k => {
          if (state.slots[k] === id) state.slots[k] = null;
        });
        renderAll();
      }
    });

    // モーダル閉じる
    document.querySelectorAll('[data-close]').forEach(el => {
      el.addEventListener('click', () => {
        document.getElementById(el.dataset.close).classList.add('hidden');
      });
    });

    // ルール編集操作
    document.getElementById('btnSaveRules').addEventListener('click', () => {
      modals.collectRulesFromModal(state.rules);
      utils.saveJsonStorage(STORAGE_KEYS.rules, state.rules);
      document.getElementById('rulesModal').classList.add('hidden');
      renderAll();
      utils.showToast('色の意味づけを保存しました');
    });
    document.getElementById('btnResetRules').addEventListener('click', () => {
      if (!confirm('12色の意味づけと問いかけを初期設定に戻しますか？')) return;
      state.rules = utils.deepClone(window.DEFAULT_COLOR_DEFINITIONS);
      utils.saveJsonStorage(STORAGE_KEYS.rules, state.rules);
      modals.openRulesModal(state);
      renderAll();
      utils.showToast('初期設定に戻しました');
    });
    document.getElementById('btnExportRules').addEventListener('click', () => {
      utils.downloadJson('voice-energy-color-rules.json', state.rules);
    });
    document.getElementById('importRulesInput').addEventListener('change', async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (!Array.isArray(parsed) || parsed.length !== 12) throw new Error('Invalid format');
        state.rules = parsed;
        utils.saveJsonStorage(STORAGE_KEYS.rules, state.rules);
        modals.openRulesModal(state);
        renderAll();
        utils.showToast('設定を読み込みました');
      } catch (e) {
        utils.showToast('JSONの形式が正しくありません（12色分の配列が必要です）');
      }
      ev.target.value = '';
    });

    // 履歴操作
    document.getElementById('historyList').addEventListener('click', (ev) => {
      const btn = ev.target.closest('button');
      if (!btn) return;
      const id = btn.dataset.id;
      if (btn.dataset.action === 'restore-history') {
        const found = state.history.find(h => h.id === id);
        if (!found) return;
        state.takes = utils.deepClone(found.takes);
        state.slots = utils.deepClone(found.slots);
        state.selfFeels = Array.isArray(found.selfFeels) ? found.selfFeels.slice() : [];
        document.getElementById('clientName').value = found.clientName === '無記名' ? '' : found.clientName;
        document.getElementById('sessionTheme').value = found.sessionTheme === 'テーマ未記入' ? '' : found.sessionTheme;
        document.getElementById('sessionDate').value = found.sessionDate || utils.formatDateToday();
        document.getElementById('sessionMemo').value = found.sessionMemo || '';
        document.getElementById('historyModal').classList.add('hidden');
        renderAll();
        utils.showToast('保存済みセッションを開きました');
      } else if (btn.dataset.action === 'delete-history') {
        state.history = state.history.filter(h => h.id !== id);
        utils.saveJsonStorage(STORAGE_KEYS.history, state.history);
        modals.openHistoryModal(state);
        renderToolbarState();
        renderExtraSections();
      }
    });
    document.getElementById('btnExportHistory').addEventListener('click', () => {
      utils.downloadJson('voice-energy-history.json', state.history);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    renderAll();
  });
})();
