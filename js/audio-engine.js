/**
 * 音声解析・録音エンジンモジュール (VoiceApp.audio)
 * - 純JS Radix-2 Cooley-Tukey FFT
 * - 12半音階（C〜B）× 4帯域エネルギー集計
 * - 録音品質メトリクス（SNR目安・音割れ率・発話率・音量安定度・総合品質ラベル）
 * - コーデック非依存の Web Audio API 直接 PCM 録音
 */
window.VoiceApp = window.VoiceApp || {};

window.VoiceApp.audio = (() => {
  'use strict';

  function normalizeVector(raw) {
    const total = raw.reduce((acc, v) => acc + v, 0);
    if (total <= 1e-12) return raw.map(() => 100 / 12);
    return raw.map(v => (v / total) * 100);
  }

  function applySensitivity(pctVec, mode) {
    if (mode === 'standard') return pctVec.slice();
    const power = mode === 'contrast' ? 1.55 : 0.7;
    const transformed = pctVec.map(v => Math.pow(Math.max(v, 0.01), power));
    return normalizeVector(transformed);
  }

  function createHannWindow(size) {
    const win = new Float32Array(size);
    const factor = (2 * Math.PI) / (size - 1);
    for (let i = 0; i < size; i++) {
      win[i] = 0.5 * (1 - Math.cos(factor * i));
    }
    return win;
  }

  function fftRadix2(re, im) {
    const n = re.length;
    let j = 0;
    for (let i = 0; i < n; i++) {
      if (i < j) {
        const tr = re[i]; re[i] = re[j]; re[j] = tr;
        const ti = im[i]; im[i] = im[j]; im[j] = ti;
      }
      let m = n >> 1;
      while (m >= 1 && j >= m) {
        j -= m;
        m >>= 1;
      }
      j += m;
    }

    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1;
      const angleStep = (-2 * Math.PI) / size;
      const wMulRe = Math.cos(angleStep);
      const wMulIm = Math.sin(angleStep);

      for (let start = 0; start < n; start += size) {
        let wr = 1;
        let wi = 0;
        for (let k = 0; k < half; k++) {
          const i1 = start + k;
          const i2 = i1 + half;
          const tr = wr * re[i2] - wi * im[i2];
          const ti = wr * im[i2] + wi * re[i2];
          re[i2] = re[i1] - tr;
          im[i2] = im[i1] - ti;
          re[i1] += tr;
          im[i1] += ti;

          const nextWr = wr * wMulRe - wi * wMulIm;
          wi = wr * wMulIm + wi * wMulRe;
          wr = nextWr;
        }
      }
    }
  }

  function computeQualityMetrics({ durationSec, usedFrames, totalFrames, frameRms, activeRmsList, clipRatio, maxRms }) {
    const speechRatio = totalFrames > 0 ? usedFrames / totalFrames : 0;

    // ノイズフロア推定（下位20%フレームのRMS平均）
    const sortedRms = frameRms.slice().sort((a, b) => a - b);
    const lowCount = Math.max(1, Math.floor(sortedRms.length * 0.2));
    const noiseFloor = sortedRms.slice(0, lowCount).reduce((s, v) => s + v, 0) / lowCount;

    const avgActiveRms = activeRmsList.length
      ? activeRmsList.reduce((s, v) => s + v, 0) / activeRmsList.length
      : 0;

    const snrDb = (avgActiveRms > 1e-6 && noiseFloor > 1e-6)
      ? Math.max(0, Math.min(60, 20 * Math.log10(avgActiveRms / noiseFloor)))
      : (avgActiveRms > 0.004 ? 40 : 0);

    // 音量安定度（変動係数の逆数的指標）
    let stabilityScore = 0;
    if (activeRmsList.length >= 2 && avgActiveRms > 1e-6) {
      const variance = activeRmsList.reduce((s, v) => s + (v - avgActiveRms) ** 2, 0) / activeRmsList.length;
      const cv = Math.sqrt(variance) / avgActiveRms;
      stabilityScore = Math.round(Math.max(0, Math.min(100, (1 - cv * 0.8) * 100)));
    } else if (activeRmsList.length === 1) {
      stabilityScore = 60;
    }

    const issues = [];
    if (usedFrames === 0 || maxRms <= 0.004) {
      issues.push('音声がほとんど入っていません（マイク距離・ミュート確認）');
    } else {
      if (durationSec < 4.0) issues.push('録音時間が短めです（5〜10秒推奨）');
      if (speechRatio < 0.28) issues.push('無音区間が多めです（声を出している時間が短い可能性）');
      if (clipRatio > 0.005) issues.push('音が大きすぎて音割れ気味です（マイクを少し離してください）');
      if (avgActiveRms < 0.015) issues.push('音量が小さめです（マイクに少し近づくと安定します）');
      if (snrDb > 0 && snrDb < 12) issues.push('背景雑音がやや多めです（静かな場所での再測定推奨）');
    }

    let score = 100;
    if (usedFrames === 0 || maxRms <= 0.004) score = 0;
    else {
      if (durationSec < 4.0) score -= 22;
      if (speechRatio < 0.28) score -= 16;
      if (clipRatio > 0.005) score -= 24;
      if (avgActiveRms < 0.015) score -= 14;
      if (snrDb > 0 && snrDb < 12) score -= 18;
      if (usedFrames < 5) score -= 15;
    }
    score = Math.max(0, Math.min(100, Math.round(score)));

    const grade = score >= 80 ? 'good' : (score >= 55 ? 'fair' : 'poor');
    const gradeLabel = grade === 'good' ? '良好（信頼度高）'
      : (grade === 'fair' ? '参考（やや注意あり）' : '再測定おすすめ');

    return {
      score,
      grade,
      gradeLabel,
      speechRatio: Math.round(speechRatio * 100),
      snrDb: Math.round(snrDb * 10) / 10,
      clipPercent: Math.round(clipRatio * 1000) / 10,
      stabilityScore,
      noiseFloor,
      issues
    };
  }

  function analyzePcmSamples(mono, sampleRate) {
    const length = mono.length;
    const fftSize = 8192;
    const hopSize = 2048;
    const windowFn = createHannWindow(fftSize);
    const re = new Float32Array(fftSize);
    const im = new Float32Array(fftSize);

    // 音割れ（クリッピング）検出
    let clippedSamples = 0;
    for (let i = 0; i < length; i++) {
      if (Math.abs(mono[i]) >= 0.985) clippedSamples++;
    }
    const clipRatio = length > 0 ? clippedSamples / length : 0;

    // フレームRMS計測
    const frameStarts = [];
    const frameRms = [];
    let maxRms = 0;

    if (length < fftSize) {
      frameStarts.push(0);
      let sumSq = 0;
      for (let i = 0; i < length; i++) sumSq += mono[i] * mono[i];
      const rms = Math.sqrt(sumSq / Math.max(length, 1));
      frameRms.push(rms);
      maxRms = rms;
    } else {
      for (let start = 0; start + fftSize <= length; start += hopSize) {
        let sumSq = 0;
        for (let i = 0; i < fftSize; i += 4) {
          const s = mono[start + i];
          sumSq += s * s;
        }
        const rms = Math.sqrt(sumSq / (fftSize / 4));
        frameStarts.push(start);
        frameRms.push(rms);
        if (rms > maxRms) maxRms = rms;
      }
    }

    const threshold = Math.max(maxRms * 0.14, 0.004);
    const bands = {
      all: new Array(12).fill(0),
      low: new Array(12).fill(0),
      mid: new Array(12).fill(0),
      high: new Array(12).fill(0)
    };
    const radialBins = new Array(120).fill(0);

    const minFreq = 65.0;
    const maxFreq = 2000.0;
    const minBin = Math.max(1, Math.floor((minFreq * fftSize) / sampleRate));
    const maxBin = Math.min(fftSize / 2 - 1, Math.ceil((maxFreq * fftSize) / sampleRate));

    let usedFrames = 0;
    const activeRmsList = [];

    for (let f = 0; f < frameStarts.length; f++) {
      if (maxRms <= 0.004 || frameRms[f] < threshold) continue;
      usedFrames++;
      activeRmsList.push(frameRms[f]);

      const start = frameStarts[f];
      for (let i = 0; i < fftSize; i++) {
        const sample = start + i < length ? mono[start + i] : 0;
        re[i] = sample * windowFn[i];
        im[i] = 0;
      }

      fftRadix2(re, im);

      for (let b = minBin; b <= maxBin; b++) {
        const freq = (b * sampleRate) / fftSize;
        if (freq < minFreq || freq > maxFreq) continue;

        const mag2 = re[b] * re[b] + im[b] * im[b];
        if (mag2 <= 0) continue;

        // 隣接半音への漏れを抑えつつエネルギー分布を反映
        const energy = Math.pow(mag2, 0.85);
        const midi = 69 + 12 * Math.log2(freq / 440);
        const pitchClassFloat = ((midi % 12) + 12) % 12;
        const idx = Math.round(pitchClassFloat) % 12;
        const radialIdx = Math.floor(pitchClassFloat * 10) % 120;

        bands.all[idx] += energy;
        radialBins[radialIdx] += energy;

        if (freq < 255) bands.low[idx] += energy;
        else if (freq < 510) bands.mid[idx] += energy;
        else bands.high[idx] += energy;
      }
    }

    const durationSec = length / sampleRate;
    const quality = computeQualityMetrics({
      durationSec,
      usedFrames,
      totalFrames: frameStarts.length,
      frameRms,
      activeRmsList,
      clipRatio,
      maxRms
    });

    if (usedFrames === 0 && maxRms <= 0.004) {
      return {
        durationSec,
        usedFrames: 0,
        totalFrames: frameStarts.length,
        avgRms: maxRms,
        sampleRate,
        quality,
        bands: {
          all: new Array(12).fill(100 / 12),
          low: new Array(12).fill(100 / 12),
          mid: new Array(12).fill(100 / 12),
          high: new Array(12).fill(100 / 12)
        },
        radial: new Array(120).fill(0.5),
        warning: '音声がほとんど検出されませんでした。もう少しマイクに近づいて話してみてください。'
      };
    }

    const maxRadial = Math.max(...radialBins, 1e-9);
    const avgRms = activeRmsList.reduce((s, v) => s + v, 0) / Math.max(usedFrames, 1);

    return {
      durationSec,
      usedFrames,
      totalFrames: frameStarts.length,
      avgRms,
      sampleRate,
      quality,
      bands: {
        all: normalizeVector(bands.all),
        low: normalizeVector(bands.low),
        mid: normalizeVector(bands.mid),
        high: normalizeVector(bands.high)
      },
      radial: radialBins.map(v => v / maxRadial),
      warning: usedFrames < 3 ? '発話区間が短めでした。もう少し長め（5〜10秒）に話すとより安定します。' : null
    };
  }

  function analyzeAudioBuffer(audioBuffer) {
    const sampleRate = audioBuffer.sampleRate;
    const length = audioBuffer.length;
    const channels = audioBuffer.numberOfChannels;
    const mono = new Float32Array(length);
    for (let ch = 0; ch < channels; ch++) {
      const data = audioBuffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        mono[i] += data[i] / channels;
      }
    }
    return analyzePcmSamples(mono, sampleRate);
  }

  function decodeAudioDataSafe(ctx, arrayBuffer) {
    return new Promise((resolve, reject) => {
      try {
        const res = ctx.decodeAudioData(
          arrayBuffer.slice(0),
          decoded => resolve(decoded),
          err => reject(err)
        );
        if (res && typeof res.then === 'function') {
          res.then(resolve).catch(reject);
        }
      } catch (err) {
        reject(err);
      }
    });
  }

  async function getMicrophoneStream() {
    const preferred = {
      audio: {
        echoCancellation: true,
        noiseSuppression: false,
        autoGainControl: false
      }
    };
    try {
      return await navigator.mediaDevices.getUserMedia(preferred);
    } catch (e) {
      return await navigator.mediaDevices.getUserMedia({ audio: true });
    }
  }

  function makeRadialFrom12(vec12, peakBias = 1.0) {
    const maxVal = Math.max(...vec12, 1);
    const out = [];
    for (let i = 0; i < 12; i++) {
      const base = (vec12[i] / maxVal) * peakBias;
      for (let k = 0; k < 10; k++) {
        const wave = 0.72 + 0.28 * Math.sin((k / 10) * Math.PI);
        const jitter = 0.88 + 0.2 * Math.abs(Math.sin((i * 13 + k * 7) * 0.63));
        out.push(Math.min(1, Math.max(0.03, base * wave * jitter)));
      }
    }
    return out;
  }

  return {
    normalizeVector,
    applySensitivity,
    fftRadix2,
    analyzePcmSamples,
    analyzeAudioBuffer,
    decodeAudioDataSafe,
    getMicrophoneStream,
    makeRadialFrom12
  };
})();
