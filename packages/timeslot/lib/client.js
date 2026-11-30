window.__ModuleLoader__.load({ id: "@liangwengu/timeslot", factory: (require) => { var module = { exports: {} }; var exports = module.exports; Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// packages/timeslot/src/client.tsx
var client_exports = {};
__export(client_exports, {
  BUILD_STAMP: () => BUILD_STAMP,
  FALLBACK_MODEL_ID: () => FALLBACK_MODEL_ID,
  HOLIDAY_SOURCE_URL: () => HOLIDAY_SOURCE_URL,
  HOLIDAY_SPANS: () => HOLIDAY_SPANS,
  LEGACY_MODEL_ALIASES: () => LEGACY_MODEL_ALIASES,
  OFFICIAL_MODELS: () => OFFICIAL_MODELS,
  PRICING_SOURCE_URL: () => PRICING_SOURCE_URL,
  PRICING_UPDATED_AT: () => PRICING_UPDATED_AT,
  PricingTable: () => PricingTable,
  TimeSlotIndicator: () => TimeSlotIndicator,
  activeRevision: () => activeRevision,
  apply: () => apply,
  cacheHitRate: () => cacheHitRate,
  canonicalModelId: () => canonicalModelId,
  compositePerYiTokens: () => compositePerYiTokens,
  costYuan: () => costYuan,
  formatBeijingDateTime: () => formatBeijingDateTime,
  formatCompactTokens: () => formatCompactTokens,
  formatCountdown: () => formatCountdown,
  formatHitRate: () => formatHitRate,
  formatMoney: () => formatMoney,
  formatRate: () => formatRate,
  getBeijingSeconds: () => getBeijingSeconds,
  getBeijingWeekday: () => getBeijingWeekday,
  getSlotLabel: () => getSlotLabel,
  getSlotRemaining: () => getSlotRemaining,
  inject: () => inject,
  isStatutoryHoliday: () => isStatutoryHoliday,
  lookupPricing: () => lookupPricing,
  nextRevision: () => nextRevision,
  rateAt: () => rateAt,
  tierLabel: () => tierLabel,
  totalTokens: () => totalTokens
});
module.exports = __toCommonJS(client_exports);
var import_react3 = require("react");

// packages/core/src/pricing.ts
function tierLabel(tier) {
  return tier === "peak" ? "\u9AD8\u5CF0\u65F6\u6BB5" : "\u7A7A\u95F2\u65F6\u6BB5";
}
var PRICING_SOURCE_URL = "https://api-docs.deepseek.com/zh-cn/quick_start/pricing";
var FALLBACK_MODEL_ID = "deepseek-flash";
var PRICING_UPDATED_AT = "2026-11-13";
var LEGACY_MODEL_ALIASES = Object.freeze({
  "deepseek-v4-flash": "deepseek-flash",
  "deepseek-v4-flash-vision-exp": "deepseek-flash"
});
function rate(cacheHit, cacheMiss, output) {
  return Object.freeze({ cacheHit, cacheMiss, output });
}
var FLASH_RATES = Object.freeze({
  effectiveFrom: 0,
  offPeak: rate(0.02, 1, 4),
  peak: rate(0.04, 2, 8)
});
var PRO_RATES = Object.freeze({
  effectiveFrom: 0,
  offPeak: rate(0.15, 4.5, 13.5),
  peak: rate(0.3, 9, 27)
});
var OFFICIAL_MODELS = [
  {
    id: "deepseek-flash",
    label: "V4.1-Flash",
    pricing: { revisions: [FLASH_RATES] }
  },
  {
    id: "deepseek-v4-pro",
    label: "V4-Pro",
    pricing: { revisions: [PRO_RATES] }
  }
];
function canonicalModelId(modelId) {
  if (modelId === null || modelId === void 0) return void 0;
  const id = LEGACY_MODEL_ALIASES[modelId] ?? modelId;
  return OFFICIAL_MODELS.some((entry) => entry.id === id) ? id : void 0;
}
function lookupPricing(modelId) {
  const id = canonicalModelId(modelId);
  return id === void 0 ? void 0 : OFFICIAL_MODELS.find((entry) => entry.id === id);
}
function activeRevision(pricing, atMs) {
  let active = pricing.revisions[0];
  for (const revision of pricing.revisions) {
    if (revision.effectiveFrom > atMs) break;
    active = revision;
  }
  return active;
}
function nextRevision(pricing, atMs) {
  return pricing.revisions.find((revision) => revision.effectiveFrom > atMs) ?? null;
}
function rateAt(revision, tier) {
  return revision[tier];
}
var BEIJING_OFFSET_MS = 8 * 3600 * 1e3;
function formatBeijingDateTime(epochMs) {
  const shifted = new Date(epochMs + BEIJING_OFFSET_MS);
  const pad = (value) => String(value).padStart(2, "0");
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())} ${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`;
}
function billedInputTokens(buckets) {
  return buckets.uncachedInputTokens + buckets.cacheReadTokens + buckets.cacheWriteTokens;
}
function totalTokens(buckets) {
  return billedInputTokens(buckets) + buckets.outputTokens;
}
function cacheHitRate(buckets) {
  const prompt = billedInputTokens(buckets);
  return prompt === 0 ? null : buckets.cacheReadTokens / prompt;
}
function costYuan(buckets, rate2) {
  const cost = (buckets.uncachedInputTokens * rate2.cacheMiss + buckets.cacheReadTokens * rate2.cacheHit + buckets.cacheWriteTokens * rate2.cacheMiss + buckets.outputTokens * rate2.output) / 1e6;
  return cost;
}
function compositePerYiTokens(buckets, rate2) {
  const total = totalTokens(buckets);
  if (total === 0) return 0;
  return costYuan(buckets, rate2) / total * 1e8;
}
function formatRate(value) {
  if (!Number.isFinite(value)) return "\u2014";
  if (value === 0) return "0";
  return value < 1 ? value.toFixed(2) : String(Math.round(value * 10) / 10);
}
function formatMoney(value) {
  if (!Number.isFinite(value)) return "\u2014";
  return value.toFixed(2);
}
function formatCompactTokens(value) {
  if (!Number.isFinite(value)) return "\u2014";
  if (value < 1e3) return String(value);
  const scaled = (candidate) => candidate >= 100 ? String(Math.round(candidate)) : String(Math.round(candidate * 10) / 10);
  if (value < 1e6) return `${scaled(value / 1e3)}K`;
  return `${scaled(value / 1e6)}M`;
}
function formatHitRate(rate2) {
  if (rate2 >= 1) return "100";
  const tenths = Math.min(999, Math.round(rate2 * 1e3));
  return (tenths / 10).toFixed(1);
}

// packages/core/src/holidays.ts
var DAY_MS = 864e5;
var HOLIDAY_SOURCE_URL = "https://www.gov.cn/gongbao/2026/issue_13106/202611/content_7086651.html";
var HOLIDAY_SPANS = [
  ["2026-01-01", "2026-01-03"],
  // 元旦
  ["2026-02-15", "2026-02-23"],
  // 春节
  ["2026-04-04", "2026-04-06"],
  // 清明节
  ["2026-05-01", "2026-05-05"],
  // 劳动节
  ["2026-06-19", "2026-06-21"],
  // 端午节
  ["2026-09-25", "2026-09-27"],
  // 中秋节
  ["2026-10-01", "2026-10-07"],
  // 国庆节
  ["2027-01-01", "2027-01-03"],
  // 元旦
  ["2027-02-05", "2027-02-13"],
  // 春节
  ["2027-04-03", "2027-04-05"],
  // 清明节
  ["2027-05-01", "2027-05-05"],
  // 劳动节
  ["2027-06-09", "2027-06-09"],
  // 端午节（单日，落在周三）
  ["2027-09-15", "2027-09-15"],
  // 中秋节（单日，落在周三）
  ["2027-10-01", "2027-10-07"]
  // 国庆节
];
function beijingDateKey(date) {
  return new Date(date.getTime() + BEIJING_OFFSET_MS).toISOString().slice(0, 10);
}
function expandSpan([from, to]) {
  const days = [];
  const end = Date.parse(`${to}T00:00:00Z`);
  for (let ms = Date.parse(`${from}T00:00:00Z`); ms <= end; ms += DAY_MS) {
    days.push(new Date(ms).toISOString().slice(0, 10));
  }
  return days;
}
var HOLIDAY_DAYS = new Set(HOLIDAY_SPANS.flatMap(expandSpan));
function isStatutoryHoliday(date) {
  return HOLIDAY_DAYS.has(beijingDateKey(date));
}

// packages/core/src/time-slot.ts
var DAY_MS2 = 864e5;
var PEAK_SLOTS = [
  [9 * 60, 12 * 60],
  [14 * 60, 18 * 60]
];
function getBeijingDayIndex(date) {
  return Math.floor((date.getTime() + BEIJING_OFFSET_MS) / DAY_MS2);
}
function getBeijingWeekday(date) {
  return (getBeijingDayIndex(date) + 4) % 7;
}
function getBeijingSeconds(date) {
  const ms = date.getTime() + BEIJING_OFFSET_MS;
  return Math.floor(ms % DAY_MS2 / 1e3);
}
function getBeijingMinutes(date) {
  return Math.floor(getBeijingSeconds(date) / 60);
}
function isPeakDay(date) {
  const weekday = getBeijingWeekday(date);
  if (weekday === 0 || weekday === 6) return false;
  return !isStatutoryHoliday(date);
}
function isPeakMoment(date) {
  if (!isPeakDay(date)) return false;
  const minutes = getBeijingMinutes(date);
  return PEAK_SLOTS.some(([start, end]) => minutes >= start && minutes < end);
}
function getSlotLabel(date) {
  return isPeakMoment(date) ? "\u5F53\u524D\u65F6\u6BB5\uFF1A\u6881\u6587\u5CF0" : "\u5F53\u524D\u65F6\u6BB5\uFF1A\u6881\u6587\u8C37";
}
function tierOf(date) {
  return isPeakMoment(date) ? "peak" : "offPeak";
}
var MAX_PEAK_SCAN_DAYS = 32;
function getNextPeakStartMs(date) {
  const ms = date.getTime();
  const dayIndex = getBeijingDayIndex(date);
  const dayStartMs = dayIndex * DAY_MS2 - BEIJING_OFFSET_MS;
  for (let offset = 0; offset < MAX_PEAK_SCAN_DAYS; offset += 1) {
    const startOfDayMs = dayStartMs + offset * DAY_MS2;
    if (!isPeakDay(new Date(startOfDayMs))) continue;
    for (const [start] of PEAK_SLOTS) {
      const candidate = startOfDayMs + start * 60 * 1e3;
      if (candidate > ms) return candidate;
    }
  }
  return ms;
}
function getSlotRemaining(date) {
  if (isPeakMoment(date)) {
    const seconds = getBeijingSeconds(date);
    const end = seconds < 12 * 3600 ? 12 * 3600 : 18 * 3600;
    return end - seconds;
  }
  return Math.ceil((getNextPeakStartMs(date) - date.getTime()) / 1e3);
}
function formatCountdown(totalSeconds) {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(clamped / 86400);
  const hours = Math.floor(clamped % 86400 / 3600);
  const minutes = Math.floor(clamped % 3600 / 60);
  const seconds = clamped % 60;
  const pad = (value) => String(value).padStart(2, "0");
  const time = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return days > 0 ? `${days}\u5929 ${time}` : time;
}

// packages/core/src/PanelShell.tsx
var import_react = require("react");
var import_jsx_runtime = require("react/jsx-runtime");
function PanelShell({ open, label, anchorRef, onClose, children }) {
  const [pos, setPos] = (0, import_react.useState)(null);
  const panelRef = (0, import_react.useRef)(null);
  const restoreFocusRef = (0, import_react.useRef)(null);
  (0, import_react.useLayoutEffect)(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const place = () => {
      const anchor = anchorRef.current;
      const panel = panelRef.current;
      if (anchor === null || !anchor.isConnected) {
        onClose();
        return;
      }
      if (panel === null) return;
      const rect = anchor.getBoundingClientRect();
      const margin = 12;
      const gap = 8;
      const left = Math.min(
        Math.max(margin, rect.right - panel.offsetWidth),
        window.innerWidth - panel.offsetWidth - margin
      );
      let top = rect.bottom + gap;
      if (top + panel.offsetHeight > window.innerHeight - margin) {
        top = Math.max(margin, rect.top - gap - panel.offsetHeight);
      }
      setPos({ left, top });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, anchorRef, onClose]);
  (0, import_react.useLayoutEffect)(() => {
    if (open) {
      if (restoreFocusRef.current === null) {
        const active = document.activeElement;
        restoreFocusRef.current = active instanceof HTMLElement ? active : null;
      }
      return;
    }
    const target = restoreFocusRef.current;
    restoreFocusRef.current = null;
    if (target !== null && document.contains(target)) target.focus();
  }, [open]);
  (0, import_react.useLayoutEffect)(() => {
    if (open && pos !== null) panelRef.current?.focus();
  }, [open, pos]);
  (0, import_react.useEffect)(() => {
    if (!open) return;
    const onPointerDown = (event) => {
      const target = event.target;
      if (target === null) return;
      if (anchorRef.current?.contains(target) === true) return;
      if (panelRef.current?.contains(target) === true) return;
      onClose();
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, anchorRef, onClose]);
  if (!open) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
    "div",
    {
      ref: panelRef,
      className: "dsh-lwgu-panel",
      role: "dialog",
      "aria-label": label,
      tabIndex: -1,
      style: {
        left: pos?.left ?? 0,
        top: pos?.top ?? 0,
        visibility: pos === null ? "hidden" : "visible"
      },
      children
    }
  );
}

// packages/core/src/settings.ts
var current = {
  showTimeslot: true,
  showBalance: true
};
function halvesSettings() {
  return current;
}

// packages/core/src/PricingTable.tsx
var import_react2 = require("react");
var import_jsx_runtime2 = require("react/jsx-runtime");
var PricingTable = (0, import_react2.memo)(function PricingTable2({
  revision,
  tier,
  activeModelId,
  onPick
}) {
  const at = revision.effectiveFrom;
  const rows = (0, import_react2.useMemo)(() => OFFICIAL_MODELS.map((entry) => ({
    id: entry.id,
    name: entry.label,
    rate: rateAt(activeRevision(entry.pricing, at), tier)
  })), [at, tier]);
  const upcoming = (0, import_react2.useMemo)(() => {
    const groups = /* @__PURE__ */ new Map();
    for (const entry of OFFICIAL_MODELS) {
      const next = nextRevision(entry.pricing, at);
      if (next === null) continue;
      groups.set(next, [...groups.get(next) ?? [], entry.label]);
    }
    return [...groups];
  }, [at]);
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dsh-lwgu-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dsh-lwgu-title", children: "DeepSeek \u5B98\u65B9\u5B9A\u4EF7" }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dsh-lwgu-tier", children: tierLabel(tier) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dsh-lwgu-sub", children: [
      "\u5143 / \u767E\u4E07 tokens \xB7 ",
      revision.effectiveFrom === 0 ? `\u4EF7\u76EE\u8868\u66F4\u65B0\u4E8E ${PRICING_UPDATED_AT}` : `${formatBeijingDateTime(revision.effectiveFrom)} \u8D77\u751F\u6548`
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "dsh-lwgu-rule" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dsh-lwgu-grid", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dsh-lwgu-grid-head", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: "\u6A21\u578B" }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: "\u7F13\u5B58\u547D\u4E2D" }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: "\u672A\u547D\u4E2D" }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: "\u8F93\u51FA" })
      ] }),
      rows.map((row) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
        "button",
        {
          type: "button",
          className: "dsh-lwgu-grid-row",
          "aria-pressed": row.id === activeModelId,
          onClick: () => {
            onPick(row.id);
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: row.name }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: formatRate(row.rate.cacheHit) }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: formatRate(row.rate.cacheMiss) }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: formatRate(row.rate.output) })
          ]
        },
        row.id
      ))
    ] }),
    upcoming.map(([next, names]) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dsh-lwgu-note", children: [
      formatBeijingDateTime(next.effectiveFrom),
      " \u8D77 ",
      names.join(" / "),
      " \u8C03\u4EF7\uFF1A \u547D\u4E2D ",
      formatRate(next[tier].cacheHit),
      " / \u672A\u547D\u4E2D ",
      formatRate(next[tier].cacheMiss),
      "/ \u8F93\u51FA ",
      formatRate(next[tier].output),
      "\uFF08",
      tierLabel(tier),
      "\uFF09"
    ] }, names[0]))
  ] });
});

// packages/core/src/styles.ts
var STYLE = `
  .dsh-liangwengu-anchor { display: inline-flex; flex: none; position: relative; }
  .dsh-liangwengu, .dsh-lwgu-panel {
    --lwgu-label-size: 12px;
    --lwgu-label-line: 15px;
    --lwgu-bg: var(--dsw-alias-bg-layer-1, #ffffff);
    --lwgu-panel-bg: var(--dsw-alias-bg-layer-2, #ffffff);
    --lwgu-border: var(--dsw-alias-border-l1, rgba(0,0,0,0.12));
    --lwgu-text: var(--dsw-alias-label-primary, #222);
    --lwgu-sub: var(--dsw-alias-label-secondary, #8a8f99);
    --lwgu-dim: var(--dsw-alias-label-caption, #9ca3af);
    --lwgu-rule: var(--dsw-alias-border-l2, rgba(0,0,0,0.1));
    --lwgu-hover: var(--dsw-alias-interactive-bg-hover-solid, #f1f3f5);
    --lwgu-active-bg: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,0.06));
    --lwgu-accent: var(--dsw-alias-link, #4176e6);
    --lwgu-shadow: 0 1px 4px rgba(0,0,0,0.06);
    --lwgu-panel-shadow: 0 8px 28px rgba(0,0,0,0.16);
    --lwgu-peak: var(--dsw-alias-state-success-primary, #22c55e);
    --lwgu-off: var(--dsw-alias-label-caption, #9ca3af);
    --lwgu-warn: var(--dsw-alias-state-warn-primary, #e8a33d);
    --lwgu-alert: var(--dsw-alias-state-error-primary, #d54941);
  }
  body[data-ds-dark-theme] .dsh-liangwengu,
  body[data-ds-dark-theme] .dsh-lwgu-panel {
    --lwgu-bg: #17181c;
    --lwgu-panel-bg: #1c1d22;
    --lwgu-border: rgba(255,255,255,0.14);
    --lwgu-text: #e8e8ea;
    --lwgu-sub: #9aa0aa;
    --lwgu-dim: #71717a;
    --lwgu-rule: rgba(255,255,255,0.12);
    --lwgu-hover: #23242a;
    --lwgu-active-bg: rgba(255,255,255,0.08);
    --lwgu-accent: #6f9bff;
    --lwgu-shadow: 0 1px 6px rgba(0,0,0,0.5);
    --lwgu-panel-shadow: 0 10px 32px rgba(0,0,0,0.6);
    --lwgu-peak: #4ade80;
    --lwgu-off: #71717a;
    --lwgu-warn: #e0a83c;
    --lwgu-alert: #f2726f;
  }
  /* One line: the badge is a status chip in the header's utilities row, so it
     stays a single row of facts instead of growing a second line. */
  .dsh-liangwengu {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 6px;
    margin: 0;
    padding: 4px 10px;
    border-radius: 14px;
    background: var(--lwgu-bg);
    border: 1px solid var(--lwgu-border);
    box-shadow: var(--lwgu-shadow);
    color: var(--lwgu-text);
    font-family: inherit;
    font-size: var(--lwgu-label-size);
    line-height: var(--lwgu-label-line);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition: background 120ms ease, border-color 120ms ease;
  }
  .dsh-liangwengu:hover { background: var(--lwgu-hover); border-color: var(--lwgu-rule); }
  .dsh-liangwengu:focus-visible { outline: 2px solid var(--lwgu-accent); outline-offset: 1px; }
  .dsh-lwgu-dot {
    width: 7px; height: 7px; border-radius: 50%; flex: none;
    background: var(--lwgu-off);
  }
  .dsh-lwgu-dot[data-peak="true"] { background: var(--lwgu-peak); }
  .dsh-lwgu-sep { color: var(--lwgu-dim); font-weight: 400; }
  .dsh-lwgu-countdown {
    font-size: 10px;
    line-height: 12px;
    color: var(--lwgu-sub);
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }
  /* The account fact after the separator, set at the slot label's own size, so
     the balance reads as part of the same sentence; the countdown between them
     stays a size down as the secondary figure. */
  .dsh-lwgu-balance {
    font-size: var(--lwgu-label-size);
    line-height: var(--lwgu-label-line);
    color: var(--lwgu-sub);
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }
  .dsh-lwgu-balance[data-tone="low"] { color: var(--lwgu-alert); font-weight: 600; }
  .dsh-lwgu-balance[data-tone="stale"] { color: var(--lwgu-warn); }
  .dsh-lwgu-balance[data-tone="none"] { color: var(--lwgu-dim); }
  .dsh-lwgu-sr {
    position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0;
    overflow: hidden; clip-path: inset(50%); white-space: nowrap;
  }
  .dsh-lwgu-panel {
    position: fixed; z-index: 2147483000; box-sizing: border-box; width: 300px;
    /* D-4: on a short viewport the panel scrolls its own body instead of having
       its last row clipped off-screen by the placement clamp. */
    max-height: calc(100vh - 24px); overflow: auto;
    padding: 12px 14px 14px; border-radius: 12px;
    background: var(--lwgu-panel-bg);
    border: 1px solid var(--lwgu-border);
    box-shadow: var(--lwgu-panel-shadow);
    color: var(--lwgu-text);
    font-size: 12px; line-height: 16px;
  }
  .dsh-lwgu-panel:focus { outline: none; }
  .dsh-lwgu-panel:focus-visible { outline: 2px solid var(--lwgu-accent); outline-offset: 2px; }
  .dsh-lwgu-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
  .dsh-lwgu-title { font-size: 12px; font-weight: 600; }
  .dsh-lwgu-tier { color: var(--lwgu-sub); font-size: 11px; }
  .dsh-lwgu-sub { margin-top: 2px; color: var(--lwgu-dim); font-size: 10px; line-height: 14px; }
  .dsh-lwgu-rule { height: 1px; margin: 10px 0; background: var(--lwgu-rule); }
  .dsh-lwgu-grid { display: grid; gap: 2px; }
  .dsh-lwgu-grid-head, .dsh-lwgu-grid-row {
    display: grid; grid-template-columns: minmax(0,1fr) 52px 52px 44px;
    align-items: center; gap: 4px;
  }
  .dsh-lwgu-grid-head { padding: 0 6px 4px; color: var(--lwgu-dim); font-size: 10px; font-weight: 400; }
  .dsh-lwgu-grid-head span:not(:first-child), .dsh-lwgu-grid-row span:not(:first-child) {
    text-align: right; font-variant-numeric: tabular-nums;
  }
  .dsh-lwgu-grid-row {
    margin: 0; padding: 5px 6px; border: none; border-radius: 7px;
    background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;
  }
  .dsh-lwgu-grid-row:hover { background: var(--lwgu-active-bg); }
  .dsh-lwgu-grid-row[aria-pressed="true"] { background: var(--lwgu-active-bg); font-weight: 600; }
  .dsh-lwgu-kv { display: flex; justify-content: space-between; gap: 12px; }
  .dsh-lwgu-kv span:last-child { font-variant-numeric: tabular-nums; }
  .dsh-lwgu-bal { margin-top: 4px; }
  .dsh-lwgu-bal-amount { font-weight: 600; }
  .dsh-lwgu-bal-amount[data-tone="low"] { color: var(--lwgu-alert); }
  .dsh-lwgu-refresh {
    margin: 0; padding: 0 2px; border: none; background: none;
    color: var(--lwgu-accent); font: inherit; font-size: 11px;
    border-radius: 4px; cursor: pointer;
  }
  .dsh-lwgu-refresh:hover:not(:disabled) { text-decoration: underline; }
  .dsh-lwgu-refresh:focus-visible { outline: 2px solid var(--lwgu-accent); outline-offset: 1px; }
  .dsh-lwgu-refresh:disabled { color: var(--lwgu-dim); cursor: default; }
  .dsh-lwgu-composite { display: flex; align-items: baseline; gap: 6px; margin-top: 8px; }
  .dsh-lwgu-composite-value {
    color: var(--lwgu-accent);
    font-size: 22px; line-height: 26px; font-weight: 600; font-variant-numeric: tabular-nums;
  }
  .dsh-lwgu-composite-unit { color: var(--lwgu-sub); font-size: 11px; }
  .dsh-lwgu-note { margin-top: 6px; color: var(--lwgu-dim); font-size: 10px; line-height: 14px; }
  .dsh-lwgu-note[data-tone="warn"] { color: var(--lwgu-warn); }
  @media (prefers-reduced-motion: reduce) {
    .dsh-liangwengu { transition: none; }
  }
`;

// packages/timeslot/src/client.tsx
var import_jsx_runtime3 = require("react/jsx-runtime");
function TimeSlotIndicator({ useProjection, sessionId }) {
  const [now, setNow] = (0, import_react3.useState)(() => /* @__PURE__ */ new Date());
  const [open, setOpen] = (0, import_react3.useState)(false);
  const [pickedModelId, setPickedModelId] = (0, import_react3.useState)(null);
  const anchorRef = (0, import_react3.useRef)(null);
  (0, import_react3.useEffect)(() => {
    setPickedModelId(null);
  }, [sessionId]);
  (0, import_react3.useEffect)(() => {
    let timer;
    const scheduleNextTick = () => {
      const delay = Math.max(50, 1e3 - (/* @__PURE__ */ new Date()).getMilliseconds());
      timer = window.setTimeout(() => {
        setNow(/* @__PURE__ */ new Date());
        scheduleNextTick();
      }, delay);
    };
    scheduleNextTick();
    return () => window.clearTimeout(timer);
  }, []);
  const label = getSlotLabel(now);
  const countdown = formatCountdown(getSlotRemaining(now));
  const tier = tierOf(now);
  const peak = tier === "peak";
  const countdownId = (0, import_react3.useId)();
  const modelSelection = useProjection("modelSelection");
  const sessionModelId = modelSelection?.next?.model ?? modelSelection?.lastUsed?.model ?? null;
  const sessionPricedId = canonicalModelId(sessionModelId);
  const activeModelId = pickedModelId ?? sessionPricedId ?? FALLBACK_MODEL_ID;
  const activeEntry = OFFICIAL_MODELS.find((entry) => entry.id === activeModelId) ?? OFFICIAL_MODELS[0];
  const revision = activeRevision(activeEntry.pricing, now.getTime());
  const onPickModel = (0, import_react3.useCallback)((modelId) => {
    setPickedModelId(modelId);
  }, []);
  const close = (0, import_react3.useCallback)(() => {
    setOpen(false);
  }, []);
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { ref: anchorRef, className: "dsh-liangwengu-anchor", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("style", { children: STYLE }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
      "button",
      {
        type: "button",
        className: "dsh-liangwengu",
        "aria-haspopup": "dialog",
        "aria-expanded": open,
        "aria-label": `${label}\uFF0C\u67E5\u770B\u5B9A\u4EF7`,
        "aria-describedby": countdownId,
        onClick: () => {
          setOpen((current2) => !current2);
        },
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "dsh-lwgu-dot", "data-peak": peak ? "true" : "false" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: label }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "dsh-lwgu-sep", "aria-hidden": "true", children: "\xB7" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "dsh-lwgu-countdown", id: countdownId, children: [
            "\u5269\u4F59 ",
            countdown
          ] })
        ]
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "dsh-lwgu-sr", "aria-live": "polite", children: label }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
      PanelShell,
      {
        open,
        label: "DeepSeek \u5B98\u65B9\u5B9A\u4EF7",
        anchorRef,
        onClose: close,
        children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          PricingTable,
          {
            revision,
            tier,
            activeModelId,
            onPick: onPickModel
          }
        )
      }
    )
  ] });
}
var BUILD_STAMP = "4366c18a";
var inject = ["slots"];
function apply(ctx) {
  ctx.slots.inject("conversation.session.header.utilities", () => ctx.slots.register({
    name: "conversation.session.header.utilities",
    id: "\u6881\u6587\u8C37\xB7\u5CF0\u8C37\u65F6\u6BB5",
    order: -1
    // Gated here rather than inside the capsule: the switch lives in the plugin's
    // config, so flipping it must mount/unmount the whole component instead of
    // leaving its effects (the per-second tick) running behind an empty render.
  }, (props) => halvesSettings().showTimeslot ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TimeSlotIndicator, { ...props }) : null));
}
return module.exports; } });
