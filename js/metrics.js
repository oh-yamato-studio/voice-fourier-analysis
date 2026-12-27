/**
 * 指標・統計・安定度計算モジュール (VoiceApp.metrics)
 * - 上位3色/下位3色、バランス度、3領域比率
 * - 複数テイクの平均・標準偏差（ブレ幅／再現性チェック）
 * - 2テイク間の差分計算
 */
window.VoiceApp = window.VoiceApp || {};

window.VoiceApp.metrics = (() => {
  'use strict';

  function getVectorForTake(take, bandId, sensitivity) {
    const audio = window.VoiceApp.audio;
    const base = (take.analysis && take.analysis.bands && take.analysis.bands[bandId])
      || take.analysis.bands.all;
    return audio.applySensitivity(base, sensitivity);
  }

  function computeMetrics(vec, rules) {
    const avg = 100 / 12;
    const entries = rules.map((rule, i) => ({
      rule,
      index: i,
      value: vec[i] ?? 0
    }));

    const sortedDesc = entries.slice().sort((a, b) => b.value - a.value);
    const top3 = sortedDesc.slice(0, 3);
    const low3 = sortedDesc.slice(-3).reverse();

    const topIds = new Set(top3.map(e => e.rule.id));
    const lowIds = new Set(low3.map(e => e.rule.id));

    let entropy = 0;
    for (const v of vec) {
      const p = Math.max(v / 100, 1e-9);
      entropy -= p * Math.log(p);
    }
    const balanceScore = Math.round((entropy / Math.log(12)) * 100);

    let balanceLabel = '均等め';
    if (balanceScore < 82) balanceLabel = '特定の色に集中';
    else if (balanceScore < 91) balanceLabel = 'メリハリあり';
    else balanceLabel = 'バランス広がり型';

    const spread = sortedDesc[0].value - sortedDesc[sortedDesc.length - 1].value;

    const bodySum = vec[0] + vec[1] + vec[2] + vec[3];
    const heartSum = vec[4] + vec[5] + vec[6] + vec[7];
    const mindSum = vec[8] + vec[9] + vec[10] + vec[11];

    return {
      avg,
      entries,
      top3,
      low3,
      topIds,
      lowIds,
      balanceScore,
      balanceLabel,
      spread,
      zones: { bodySum, heartSum, mindSum }
    };
  }

  function computeDiff(leftVec, rightVec, rules) {
    return rules.map((rule, i) => ({
      rule,
      index: i,
      left: leftVec[i] ?? 0,
      right: rightVec[i] ?? 0,
      delta: (rightVec[i] ?? 0) - (leftVec[i] ?? 0)
    }));
  }

  /**
   * 複数テイクの12色平均・最小・最大・標準偏差（ブレ幅）を計算
   */
  function computeStability(takes, bandId, sensitivity, rules) {
    if (!takes || takes.length < 2) return null;
    const vecs = takes.map(t => getVectorForTake(t, bandId, sensitivity));
    const stats = rules.map((rule, i) => {
      const vals = vecs.map(v => v[i] ?? 0);
      const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
      const variance = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length;
      const std = Math.sqrt(variance);
      return {
        rule,
        index: i,
        mean,
        std,
        min: Math.min(...vals),
        max: Math.max(...vals)
      };
    });

    const avgStd = stats.reduce((s, st) => s + st.std, 0) / stats.length;
    let level = '安定（再現性◎）';
    let grade = 'good';
    if (avgStd >= 2.6) {
      level = '変動大（状態差やマイク距離差が大きい可能性）';
      grade = 'poor';
    } else if (avgStd >= 1.3) {
      level = '中程度の変化あり（テーマ差が表れている傾向）';
      grade = 'fair';
    }

    const mostStable = stats.slice().sort((a, b) => a.std - b.std).slice(0, 2);
    const mostVariable = stats.slice().sort((a, b) => b.std - a.std).slice(0, 2);

    return {
      count: takes.length,
      avgStd,
      level,
      grade,
      stats,
      mostStable,
      mostVariable
    };
  }

  return {
    getVectorForTake,
    computeMetrics,
    computeDiff,
    computeStability
  };
})();
