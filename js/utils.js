/**
 * 共通ユーティリティモジュール (VoiceApp.utils)
 * - XSS防止エスケープ、日時フォーマット、カラー変換、ファイル出力、トースト通知、ストレージ管理
 */
window.VoiceApp = window.VoiceApp || {};

window.VoiceApp.utils = (() => {
  'use strict';

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function formatDateToday() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatSeconds(sec) {
    const s = Math.max(0, Math.round(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  function hexToRgba(hex, alpha) {
    const clean = (hex || '#999999').replace('#', '');
    const full = clean.length === 3
      ? clean.split('').map(ch => ch + ch).join('')
      : clean.padEnd(6, '0').slice(0, 6);
    const num = parseInt(full, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  let toastTimer = null;
  function showToast(msg, durationMs = 2600) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), durationMs);
  }

  function loadJsonStorage(key, fallbackValue) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallbackValue;
      return JSON.parse(raw);
    } catch (e) {
      console.warn(`Failed to load storage key "${key}":`, e);
      return fallbackValue;
    }
  }

  function saveJsonStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      console.warn(`Failed to save storage key "${key}":`, e);
      return false;
    }
  }

  function downloadBlob(filename, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function downloadJson(filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    downloadBlob(filename, blob);
  }

  function downloadCsv(filename, rows) {
    const csv = '\uFEFF' + rows.map(row =>
      row.map(cell => {
        const str = String(cell ?? '');
        if (/[",\n\r]/.test(str)) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      }).join(',')
    ).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    downloadBlob(filename, blob);
  }

  return {
    escapeHtml,
    deepClone,
    formatDateToday,
    formatSeconds,
    hexToRgba,
    showToast,
    loadJsonStorage,
    saveJsonStorage,
    downloadBlob,
    downloadJson,
    downloadCsv
  };
})();
