window.__ModuleLoader__.load({ id: "liangwengu", factory: (require) => { var module = { exports: {} }; var exports = module.exports; Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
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

// src/client.tsx
var client_exports = {};
__export(client_exports, {
  BalanceIndicator: () => BalanceIndicator,
  TimeSlotIndicator: () => TimeSlotIndicator,
  apply: () => apply3,
  halvesSettings: () => halvesSettings,
  inject: () => inject,
  updateHalvesSettings: () => updateHalvesSettings
});
module.exports = __toCommonJS(client_exports);

// packages/balance/src/client.tsx
var import_react3 = require("react");

// packages/core/src/pricing.ts
function tierLabel(tier) {
  return tier === "peak" ? "\u9AD8\u5CF0\u65F6\u6BB5" : "\u7A7A\u95F2\u65F6\u6BB5";
}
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

// packages/core/src/settings.ts
var current = {
  showTimeslot: true,
  showBalance: true
};
function halvesSettings() {
  return current;
}
function updateHalvesSettings(patch) {
  if (typeof patch.showTimeslot === "boolean") current.showTimeslot = patch.showTimeslot;
  if (typeof patch.showBalance === "boolean") current.showBalance = patch.showBalance;
}

// packages/core/src/snapshot.ts
var DECIMAL = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;
var ZERO = { sign: 0, int: "", frac: "" };
function parseDecimal(text) {
  const match = DECIMAL.exec(text.trim());
  if (match === null) return null;
  const [, signText, intText = "", fracText = "", expText = "0"] = match;
  if (intText === "" && fracText === "") return null;
  const exponent = Number(expText);
  if (!Number.isInteger(exponent) || Math.abs(exponent) > 20) return null;
  const digits = `${intText}${fracText}`;
  const pointAt = intText.length + exponent;
  let int;
  let frac;
  if (pointAt <= 0) {
    int = "";
    frac = `${"0".repeat(-pointAt)}${digits}`;
  } else if (pointAt >= digits.length) {
    int = `${digits}${"0".repeat(pointAt - digits.length)}`;
    frac = "";
  } else {
    int = digits.slice(0, pointAt);
    frac = digits.slice(pointAt);
  }
  int = int.replace(/^0+/, "");
  frac = frac.replace(/0+$/, "");
  if (int === "" && frac === "") return ZERO;
  return { sign: signText === "-" ? -1 : 1, int, frac };
}
function scaledMagnitude(decimal, scale) {
  return BigInt(`${decimal.int}${decimal.frac.padEnd(scale, "0")}` || "0");
}
function scaledValue(decimal, scale) {
  const magnitude = scaledMagnitude(decimal, scale);
  return decimal.sign < 0 ? -magnitude : magnitude;
}
function render(sign, magnitude, scale) {
  if (magnitude === 0n) return "0";
  const digits = magnitude.toString().padStart(scale + 1, "0");
  const int = scale === 0 ? digits : digits.slice(0, -scale);
  const frac = scale === 0 ? "" : digits.slice(-scale).replace(/0+$/, "");
  return `${sign < 0 ? "-" : ""}${int}${frac === "" ? "" : `.${frac}`}`;
}
function addDecimalStrings(a, b) {
  const left = parseDecimal(a);
  const right = parseDecimal(b);
  if (left === null) throw new TypeError(`not a decimal: ${a}`);
  if (right === null) throw new TypeError(`not a decimal: ${b}`);
  const scale = Math.max(left.frac.length, right.frac.length);
  const sum = scaledValue(left, scale) + scaledValue(right, scale);
  const sign = sum < 0n ? -1 : sum > 0n ? 1 : 0;
  return render(sign, sum < 0n ? -sum : sum, scale);
}
function compareDecimalStrings(a, b) {
  const left = parseDecimal(a);
  const right = parseDecimal(b);
  if (left === null) throw new TypeError(`not a decimal: ${a}`);
  if (right === null) throw new TypeError(`not a decimal: ${b}`);
  const scale = Math.max(left.frac.length, right.frac.length);
  const aValue = scaledValue(left, scale);
  const bValue = scaledValue(right, scale);
  return aValue === bValue ? 0 : aValue < bValue ? -1 : 1;
}
function mergeWallets(wallets) {
  const totals = /* @__PURE__ */ new Map();
  for (const wallet of wallets) {
    const previous = totals.get(wallet.currency);
    totals.set(
      wallet.currency,
      previous === void 0 ? addDecimalStrings(wallet.balance, "0") : addDecimalStrings(previous, wallet.balance)
    );
  }
  return [...totals].map(([currency, total]) => ({ currency, total }));
}
function fromAccountDetail(detail, fetchedAt) {
  if (!Array.isArray(detail.bonusWallets)) {
    throw new TypeError("account balance payload is missing bonusWallets");
  }
  return {
    source: "account",
    // The service answered "ready"; zero totals are still a successful read.
    isAvailable: true,
    entries: mergeWallets([...detail.value, ...detail.bonusWallets]),
    fetchedAt
  };
}
function isBalanceLow(snapshot, threshold) {
  if (!snapshot.isAvailable) return true;
  const limit = String(threshold);
  return snapshot.entries.some((entry) => {
    try {
      return compareDecimalStrings(entry.total, limit) < 0;
    } catch {
      return false;
    }
  });
}

// packages/balance/src/client/account.ts
var ACCOUNT_CODES = {
  /** `ok: true` with `value: null` — not signed in. */
  signedOut: "signed-out",
  /** Any other failure from the account path, including `ok: false`. */
  failed: "account-failed",
  /** The namespace is absent; produced by the assembly layer, not here. */
  remote: "remote-unavailable"
};
function failure(code, message) {
  return message === void 0 ? { code } : { code, message };
}
function describe(error) {
  return error instanceof Error ? error.message : String(error);
}
function accountClientMetadata(locale, version) {
  if (typeof version !== "string" || version.trim().length === 0) {
    throw new Error("this client build carries no DSH_CLIENT_VERSION");
  }
  return {
    version,
    locale,
    timezoneOffsetSeconds: -(/* @__PURE__ */ new Date()).getTimezoneOffset() * 60
  };
}
function probeAccountRemote(remote) {
  try {
    if (remote === null || typeof remote !== "object") return false;
    const namespace = remote.account;
    const service = namespace === void 0 || namespace === null ? remote : namespace;
    if (service === null || typeof service !== "object") return false;
    return typeof service.getBalance === "function";
  } catch {
    return false;
  }
}
function createAccountTransport(deps) {
  const clock = deps.now ?? (() => Date.now());
  return {
    source: "account",
    async fetch(now) {
      const at = typeof now === "number" ? now : clock();
      let result;
      try {
        result = await deps.remote.getBalance(deps.metadata());
      } catch (error) {
        throw failure(ACCOUNT_CODES.failed, describe(error));
      }
      if (result === null || typeof result !== "object") {
        throw failure(ACCOUNT_CODES.failed, "malformed account envelope");
      }
      if (result.ok === false) {
        const error = result.error;
        const code = typeof error?.code === "string" && error.code.length > 0 ? error.code : "account request failed";
        const detail = typeof error?.message === "string" && error.message.length > 0 ? `${code}: ${error.message}` : code;
        throw failure(ACCOUNT_CODES.failed, detail);
      }
      if (result.ok !== true) throw failure(ACCOUNT_CODES.failed, "malformed account envelope");
      const value = result.value;
      if (value === null) throw failure(ACCOUNT_CODES.signedOut, "not signed in");
      if (typeof value !== "object") throw failure(ACCOUNT_CODES.failed, "malformed account payload");
      if (value.status === "failed") throw failure(ACCOUNT_CODES.failed, "account balance unavailable");
      if (value.status !== "ready") throw failure(ACCOUNT_CODES.failed, "malformed account payload");
      try {
        return fromAccountDetail(value, at);
      } catch (error) {
        throw failure("malformed", describe(error));
      }
    }
  };
}

// packages/balance/src/client/mode.ts
function resolveMode(cfg, account) {
  if (cfg === "apikey") return { source: "apikey", reason: "explicit" };
  if (cfg === "account") {
    return account.available ? { source: "account", reason: "explicit" } : { source: "account", reason: "account-unavailable" };
  }
  if (!account.available) return { source: "apikey", reason: "account-unavailable" };
  if (account.signedOut) return { source: "apikey", reason: "account-signed-out" };
  if (account.failedCooldown) return { source: "apikey", reason: "account-failed" };
  return { source: "account", reason: "explicit" };
}

// packages/core/src/format.ts
var SYMBOLS = Object.freeze({ CNY: "\uFFE5", USD: "$" });
var DECIMAL2 = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;
function parse(text) {
  const match = DECIMAL2.exec(text.trim());
  if (match === null) return null;
  const [, signText, intText = "", fracText = "", expText = "0"] = match;
  if (intText === "" && fracText === "") return null;
  const exponent = Number(expText);
  if (!Number.isInteger(exponent) || Math.abs(exponent) > 20) return null;
  const digits = `${intText}${fracText}`;
  const pointAt = intText.length + exponent;
  let int;
  let frac;
  if (pointAt <= 0) {
    int = "";
    frac = `${"0".repeat(-pointAt)}${digits}`;
  } else if (pointAt >= digits.length) {
    int = `${digits}${"0".repeat(pointAt - digits.length)}`;
    frac = "";
  } else {
    int = digits.slice(0, pointAt);
    frac = digits.slice(pointAt);
  }
  int = int.replace(/^0+/, "");
  frac = frac.replace(/0+$/, "");
  if (int === "" && frac === "") return { sign: 0, int: "", frac: "" };
  return { sign: signText === "-" ? -1 : 1, int, frac };
}
function group(digits) {
  return digits.replace(/\B(?=(\d{3})+$)/g, ",");
}
function formatWalletAmount(total, currency) {
  const parsed = parse(total);
  if (parsed === null) return total;
  const symbol = SYMBOLS[currency];
  const negative = parsed.sign === -1;
  const cents = BigInt(parsed.int || "0") * 100n + BigInt(parsed.frac.padEnd(2, "0").slice(0, 2) || "0");
  const zeroValue = parsed.sign === 0;
  const unsigned = (amount2) => symbol === void 0 ? `${currency} ${amount2}` : `${symbol}${amount2}`;
  if (cents === 0n && !zeroValue) {
    return negative ? `-${unsigned("0.00")}` : "<0.01";
  }
  const amount = `${group((cents / 100n).toString())}.${(cents % 100n).toString().padStart(2, "0")}`;
  return negative ? `-${unsigned(amount)}` : unsigned(amount);
}

// packages/balance/src/client/view.ts
var MAX_BACKOFF_TIER = 3;
var JITTER_RATIO = 0.1;
function nextPollDelayMs(failureCount, intervalMs) {
  if (failureCount < 1) return intervalMs;
  const tier = Math.min(failureCount, MAX_BACKOFF_TIER);
  return Math.max((tier + 1) * intervalMs, tier * 1e4);
}
function jitteredDelayMs(delayMs, random = Math.random) {
  const spread = Math.round(delayMs * JITTER_RATIO);
  if (spread === 0) return delayMs;
  return delayMs - spread + Math.round(random() * spread * 2);
}
function failureText(code) {
  switch (code) {
    case "unauthorized":
      return "\u5BC6\u94A5\u65E0\u6548";
    case "no-key":
      return "\u672A\u914D\u7F6E\u5BC6\u94A5";
    case "signed-out":
      return "\u672A\u767B\u5F55";
    default:
      return "\u67E5\u8BE2\u5931\u8D25";
  }
}
function badgeBalanceText(state) {
  if (state.loading) return "\u67E5\u8BE2\u4E2D\u2026";
  const entries = state.entries;
  if (entries === void 0) {
    if (state.failureCount > 0 && state.lastError !== void 0) return failureText(state.lastError.code);
    return "\u2014";
  }
  if (state.isAvailable === false) return "\u4F59\u989D\u4E0D\u53EF\u7528";
  if (entries.length === 0) return "\u65E0\u4F59\u989D\u8BB0\u5F55";
  return entries.map((entry) => formatWalletAmount(entry.total, entry.currency)).join(" \xB7 ");
}
function balanceTone(state) {
  const entries = state.entries;
  if (entries === void 0 || entries.length === 0) return "none";
  const snapshot = {
    source: state.source ?? "apikey",
    isAvailable: state.isAvailable ?? true,
    entries,
    fetchedAt: state.fetchedAt ?? 0
  };
  if (isBalanceLow(snapshot, state.lowBalanceThreshold)) return "low";
  if (state.failureCount > 0) return "stale";
  return "ok";
}
function sourceBadgeText(state) {
  if (state.source === "account") return "\u8D26\u53F7";
  if (state.source === "apikey") return "API key";
  return "\u672A\u542F\u7528";
}

// packages/balance/src/client/store.ts
var DEFAULT_CONFIG = {
  mode: "auto",
  intervalMs: 5e3,
  accountIntervalMs: 6e4,
  accountRetryMs: 6e5,
  lowBalanceThreshold: 10
};
var ACCOUNT_COOLDOWN_MS = 6e4;
var FRESH_WINDOW_MS = 5e3;
var REPLAY_DELAY_MS = 100;
var KNOWN_CODES = /* @__PURE__ */ new Set([
  "no-key",
  "unauthorized",
  "network",
  "api",
  "invalid-response",
  "disabled",
  "host-missing",
  "transport",
  "malformed",
  "signed-out",
  "account-failed",
  "remote-unavailable"
]);
var FOREIGN_FAILURE = Object.freeze({ code: "api", message: "\u67E5\u8BE2\u5931\u8D25" });
function clamp(value, fallback, min, max) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}
function foldRouteConfig(base, probed) {
  const mode = probed.mode === "account" || probed.mode === "apikey" || probed.mode === "auto" ? probed.mode : base.mode;
  return {
    mode,
    intervalMs: clamp(probed.pollIntervalMs, base.intervalMs, 1e3, 36e5),
    accountIntervalMs: clamp(probed.accountPollIntervalMs, base.accountIntervalMs, 15e3, 36e5),
    accountRetryMs: clamp(probed.accountRetryMs, base.accountRetryMs, 6e4, 36e5),
    lowBalanceThreshold: clamp(probed.lowBalanceThreshold, base.lowBalanceThreshold, 0, Number.MAX_SAFE_INTEGER)
  };
}
function applyHalves(probed) {
  updateHalvesSettings({ showTimeslot: probed.showTimeslot, showBalance: probed.showBalance });
}
function isFailure(error) {
  if (typeof error !== "object" || error === null) return false;
  const code = error.code;
  return typeof code === "string" && KNOWN_CODES.has(code);
}
function createBalanceStore(opts) {
  const now = opts.now ?? (() => Date.now());
  const random = opts.random ?? Math.random;
  const accountAvailable = opts.account !== null;
  let config = { ...DEFAULT_CONFIG, ...opts.config };
  const intervalFor = (source) => source === "account" ? config.accountIntervalMs : config.intervalMs;
  let state = {
    source: null,
    mode: config.mode,
    reason: resolveMode(config.mode, { available: accountAvailable, signedOut: false, failedCooldown: false }).reason,
    entries: void 0,
    isAvailable: void 0,
    fetchedAt: void 0,
    loading: false,
    failureCount: 0,
    lastError: void 0,
    signedOut: false,
    accountAvailable,
    accountCheckedAt: void 0,
    intervalMs: config.intervalMs,
    lowBalanceThreshold: config.lowBalanceThreshold,
    configReady: false
  };
  let refs = 0;
  let running = false;
  let inFlight = false;
  let timer;
  let configReady = false;
  let accountFailureStreak = 0;
  let cooldownUntil;
  let replayAfterFlight = false;
  let retryAt;
  const listeners = /* @__PURE__ */ new Set();
  const publish = (next) => {
    state = next;
    for (const listener of listeners) listener();
  };
  const emit = (patch, effective, reason) => {
    publish({
      ...state,
      ...patch,
      mode: config.mode,
      reason: reason ?? state.reason,
      intervalMs: intervalFor(effective),
      lowBalanceThreshold: config.lowBalanceThreshold,
      configReady
    });
  };
  const clearTimer = () => {
    if (timer !== void 0) {
      clearTimeout(timer);
      timer = void 0;
    }
  };
  const coolingDown = (at) => cooldownUntil !== void 0 && Math.abs(cooldownUntil - at) > 0 && at < cooldownUntil;
  const signOutPending = (at) => state.signedOut && state.accountCheckedAt !== void 0 && Math.abs(at - state.accountCheckedAt) < config.accountRetryMs;
  const succeed = (snapshot, reason, at) => {
    if (snapshot.source === "account") {
      accountFailureStreak = 0;
      cooldownUntil = void 0;
    }
    emit({
      source: snapshot.source,
      entries: snapshot.entries,
      isAvailable: snapshot.isAvailable,
      fetchedAt: snapshot.fetchedAt ?? at,
      loading: false,
      failureCount: 0,
      lastError: void 0,
      // A successful account read is the only proof that the sign-out is over.
      signedOut: snapshot.source === "account" ? false : state.signedOut,
      accountCheckedAt: snapshot.source === "account" ? at : state.accountCheckedAt
    }, snapshot.source, reason);
  };
  const fail = (failure3, effective, reason, at) => {
    let signedOut = state.signedOut;
    if (effective === "account" && failure3.code === ACCOUNT_CODES.signedOut) {
      signedOut = true;
      accountFailureStreak = 0;
    } else if (effective === "account" && failure3.code === ACCOUNT_CODES.failed) {
      accountFailureStreak += 1;
      if (accountFailureStreak >= 2) cooldownUntil = at + ACCOUNT_COOLDOWN_MS;
    }
    emit({
      loading: false,
      failureCount: state.failureCount + 1,
      lastError: failure3,
      signedOut
    }, effective, reason);
  };
  const visit = async (freshCheck) => {
    if (inFlight) {
      replayAfterFlight = true;
      return;
    }
    inFlight = true;
    retryAt = void 0;
    emit({ loading: true }, state.source);
    let decision = resolveMode(config.mode, {
      available: accountAvailable,
      signedOut: signOutPending(now()),
      failedCooldown: coolingDown(now())
    });
    try {
      let probed = null;
      try {
        probed = await opts.apikey.probeConfig();
      } catch {
        probed = null;
      }
      if (probed !== null) {
        config = foldRouteConfig(config, probed);
        applyHalves(probed);
        configReady = true;
      }
      const at = now();
      if (cooldownUntil !== void 0 && at >= cooldownUntil) {
        cooldownUntil = void 0;
        accountFailureStreak = 0;
      }
      const pendingSignOut = signOutPending(at);
      decision = resolveMode(config.mode, {
        available: accountAvailable,
        signedOut: pendingSignOut,
        failedCooldown: coolingDown(at)
      });
      const effective = decision.source;
      const reason = decision.reason;
      if (effective === "account" && (pendingSignOut || coolingDown(at))) {
        const until = pendingSignOut ? (state.accountCheckedAt ?? at) + config.accountRetryMs : cooldownUntil ?? at;
        retryAt = Math.min(config.accountRetryMs, Math.max(0, until - at));
        emit({ loading: false }, state.source, reason);
        return;
      }
      if (freshCheck && state.fetchedAt !== void 0 && Math.abs(at - state.fetchedAt) < FRESH_WINDOW_MS) {
        emit({ loading: false }, effective, reason);
        return;
      }
      const transport = effective === "account" ? opts.account : opts.apikey;
      if (transport === null) {
        fail(
          { code: ACCOUNT_CODES.remote, message: "\u5BBF\u4E3B\u672A\u63D0\u4F9B\u8D26\u53F7\u670D\u52A1" },
          effective,
          reason,
          at
        );
        return;
      }
      if (effective === "account") {
        state = { ...state, accountCheckedAt: at };
      }
      const snapshot = await transport.fetch(at);
      succeed(snapshot, reason, at);
    } catch (error) {
      fail(
        isFailure(error) ? error : FOREIGN_FAILURE,
        decision.source,
        decision.reason,
        now()
      );
    } finally {
      inFlight = false;
      if (replayAfterFlight) {
        replayAfterFlight = false;
        if (running) retryAt = Math.min(retryAt ?? REPLAY_DELAY_MS, REPLAY_DELAY_MS);
      }
    }
  };
  const arm = () => {
    clearTimer();
    if (!running) return;
    if (typeof document !== "undefined" && document.hidden) return;
    const base = retryAt ?? nextPollDelayMs(state.failureCount, state.intervalMs);
    retryAt = void 0;
    timer = setTimeout(() => {
      void visit(false).then(arm);
    }, jitteredDelayMs(base, random));
  };
  const onVisibility = () => {
    if (typeof document === "undefined") return;
    if (document.hidden) {
      clearTimer();
      return;
    }
    if (!running) return;
    void visit(false).then(arm);
  };
  const start = () => {
    running = true;
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);
    void visit(true).then(arm);
  };
  const stop = () => {
    running = false;
    clearTimer();
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
  };
  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    acquire: () => {
      refs += 1;
      if (refs === 1) start();
      let released = false;
      return () => {
        if (released) return;
        released = true;
        refs -= 1;
        if (refs === 0) stop();
      };
    }
  };
}

// packages/balance/src/client/dsh-version.ts
var DSH_CLIENT_VERSION = "0.2.2-rc.5";

// packages/balance/src/client/wire.ts
var BALANCE_PATH = "/api/liangwengu-balance.balance";
var HOST_MISSING = "host-missing";
var TRANSPORT = "transport";
var MALFORMED = "malformed";
var DECIMAL3 = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;
var MIN_INTERVAL_MS = 1e3;
var MAX_INTERVAL_MS = 36e5;
var MIN_ACCOUNT_INTERVAL_MS = 15e3;
var MIN_ACCOUNT_RETRY_MS = 6e4;
function failure2(code, message) {
  return message === void 0 ? { code } : { code, message };
}
var HOST_MISSING_MESSAGE = "HTTP 404 \u2014 \u672A\u627E\u5230\u5BBF\u4E3B\u8DEF\u7531\uFF0C\u91CD\u542F dsh web \u540E\u751F\u6548";
function fromPostRejection(error) {
  const status = error?.status;
  if (status === 404) return failure2(HOST_MISSING, HOST_MISSING_MESSAGE);
  if (typeof status === "number") return failure2(TRANSPORT, `HTTP ${status}`);
  return failure2(TRANSPORT, String(error));
}
async function send(deps, body) {
  let raw;
  try {
    raw = await deps.post(BALANCE_PATH, body);
  } catch (error) {
    throw fromPostRejection(error);
  }
  if (raw === null || typeof raw !== "object" || typeof raw.ok !== "boolean") {
    throw failure2(TRANSPORT, "malformed route response");
  }
  return raw;
}
function numberWithin(value, minimum, maximum) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(maximum, Math.max(minimum, value));
}
function readConfig(raw) {
  if (raw === null || typeof raw !== "object") return null;
  const config = raw;
  const mode = config.mode;
  if (mode !== "auto" && mode !== "account" && mode !== "apikey") return null;
  const pollIntervalMs = numberWithin(config.pollIntervalMs, MIN_INTERVAL_MS, MAX_INTERVAL_MS);
  const accountPollIntervalMs = numberWithin(
    config.accountPollIntervalMs,
    MIN_ACCOUNT_INTERVAL_MS,
    MAX_INTERVAL_MS
  );
  const accountRetryMs = numberWithin(config.accountRetryMs, MIN_ACCOUNT_RETRY_MS, MAX_INTERVAL_MS);
  const threshold = config.lowBalanceThreshold;
  if (pollIntervalMs === null || accountPollIntervalMs === null || accountRetryMs === null) return null;
  if (typeof threshold !== "number" || !Number.isFinite(threshold) || threshold < 0) return null;
  return {
    mode,
    pollIntervalMs,
    accountPollIntervalMs,
    accountRetryMs,
    lowBalanceThreshold: threshold
  };
}
function snapshotOf(raw, now) {
  if (raw === null || typeof raw !== "object") throw failure2(MALFORMED, "route response carries no value");
  const value = raw;
  if (!Array.isArray(value.entries)) throw failure2(MALFORMED, "route response entries are malformed");
  if (typeof value.isAvailable !== "boolean") throw failure2(MALFORMED, "route response isAvailable is malformed");
  const entries = [];
  for (const candidate of value.entries) {
    const entry = candidate;
    if (entry === null || typeof entry !== "object") throw failure2(MALFORMED, "route response entries are malformed");
    if (typeof entry.currency !== "string" || typeof entry.total !== "string" || !DECIMAL3.test(entry.total)) {
      throw failure2(MALFORMED, "route response entries are malformed");
    }
    entries.push({ currency: entry.currency, total: entry.total });
  }
  return { source: "apikey", isAvailable: value.isAvailable, entries, fetchedAt: now };
}
function createApikeyTransport(deps) {
  return {
    source: "apikey",
    async fetch(now) {
      const envelope = await send(deps, {});
      if (!envelope.ok) {
        const error = envelope.error;
        if (error === void 0 || typeof error.code !== "string" || error.code.length === 0) {
          throw failure2(TRANSPORT, "route response carries no failure code");
        }
        throw failure2(error.code, error.message);
      }
      return snapshotOf(envelope.value, now);
    },
    async probeConfig() {
      try {
        const envelope = await send(deps, { probe: true });
        if (!envelope.ok) return null;
        return readConfig(envelope.config);
      } catch {
        return null;
      }
    }
  };
}

// packages/core/src/CompositeSection.tsx
var import_react = require("react");
var import_jsx_runtime = require("react/jsx-runtime");
var CompositeSection = (0, import_react.memo)(function CompositeSection2({
  usage,
  activeEntry,
  revision,
  tier,
  sessionModelId
}) {
  const rate2 = rateAt(revision, tier);
  const billed = usage !== void 0 && totalTokens(usage) > 0;
  const hit = usage === void 0 ? null : cacheHitRate(usage);
  const composite = billed ? compositePerYiTokens(usage, rate2) : null;
  const cost = billed ? costYuan(usage, rate2) : null;
  const sessionPriced = lookupPricing(sessionModelId) !== void 0;
  const legacyTargetId = sessionModelId === null ? void 0 : LEGACY_MODEL_ALIASES[sessionModelId];
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dsh-lwgu-head", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dsh-lwgu-title", children: "\u672C\u4F1A\u8BDD\u7EFC\u5408\u5355\u4EF7" }) }),
    usage === void 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dsh-lwgu-note", children: "\u5F53\u524D\u4F1A\u8BDD\u6682\u65E0 token \u7528\u91CF\u6570\u636E\u3002" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-lwgu-kv", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "\u7F13\u5B58\u547D\u4E2D\u7387" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: hit === null ? "\u2014" : `${formatHitRate(hit)}%` })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-lwgu-kv", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "\u7F13\u5B58\u8BFB\u53D6" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: formatCompactTokens(usage.cacheReadTokens) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-lwgu-kv", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "\u672A\u547D\u4E2D\u8F93\u5165" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: formatCompactTokens(usage.uncachedInputTokens) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-lwgu-kv", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "\u8F93\u51FA" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: formatCompactTokens(usage.outputTokens) })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-lwgu-composite", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dsh-lwgu-composite-value", children: composite === null ? "\u2014" : formatMoney(composite) }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dsh-lwgu-composite-unit", children: "\u5143 / \u4EBF tokens" })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-lwgu-note", children: [
      "\u6309 ",
      activeEntry.label,
      " \xB7 ",
      tierLabel(tier),
      "\u5355\u4EF7\u4F30\u7B97",
      cost !== null && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
        " \xB7 \u6309\u5F53\u524D\u5355\u4EF7\u6298\u7B97 \u2248 \xA5",
        formatMoney(cost)
      ] })
    ] }),
    revision.effectiveFrom > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dsh-lwgu-note", children: "\u6574\u6BB5\u4F1A\u8BDD\u7528\u91CF\u7EDF\u4E00\u6309\u8C03\u4EF7\u540E\u5355\u4EF7\u6298\u7B97\uFF0C\u8C03\u4EF7\u524D\u7684\u5386\u53F2\u7528\u91CF\u672A\u5206\u6BB5\u8FD8\u539F\u3002" }),
    legacyTargetId !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-lwgu-note", children: [
      "\u5F53\u524D\u6A21\u578B ",
      sessionModelId,
      " \u662F\u65E7\u6A21\u578B\u540D\uFF0C\u5B98\u65B9\u4ECD\u6309 ",
      lookupPricing(legacyTargetId)?.label ?? legacyTargetId,
      " \u8BA1\u4EF7\u3002"
    ] }),
    sessionModelId !== null && !sessionPriced && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-lwgu-note", children: [
      "\u5F53\u524D\u6A21\u578B ",
      sessionModelId,
      " \u4E0D\u5728\u5B98\u65B9\u4EF7\u76EE\u8868\u4E2D\uFF0C\u5DF2\u6309 ",
      activeEntry.label,
      " \u5355\u4EF7\u4F30\u7B97\u3002"
    ] }),
    sessionModelId === null && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-lwgu-note", children: [
      "\u672C\u4F1A\u8BDD\u5C1A\u672A\u9009\u62E9\u6A21\u578B\uFF0C\u5DF2\u6309 ",
      activeEntry.label,
      " \u5355\u4EF7\u4F30\u7B97\u3002"
    ] })
  ] });
});

// packages/core/src/PanelShell.tsx
var import_react2 = require("react");
var import_jsx_runtime2 = require("react/jsx-runtime");
function PanelShell({ open, label, anchorRef, onClose, children }) {
  const [pos, setPos] = (0, import_react2.useState)(null);
  const panelRef = (0, import_react2.useRef)(null);
  const restoreFocusRef = (0, import_react2.useRef)(null);
  (0, import_react2.useLayoutEffect)(() => {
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
  (0, import_react2.useLayoutEffect)(() => {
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
  (0, import_react2.useLayoutEffect)(() => {
    if (open && pos !== null) panelRef.current?.focus();
  }, [open, pos]);
  (0, import_react2.useEffect)(() => {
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
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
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

// packages/balance/src/client.tsx
var import_jsx_runtime3 = require("react/jsx-runtime");
var BUILD_STAMP = "d1723925";
function serviceOf(services, name) {
  if (typeof services.get !== "function") return void 0;
  try {
    return services.get(name);
  } catch {
    return void 0;
  }
}
async function post(path, body) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {})
  });
  if (!response.ok) {
    throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
  }
  return await response.json();
}
var store = createBalanceStore({ apikey: createApikeyTransport({ post }), account: null });
function BalanceIndicator({ useProjection }) {
  const [open, setOpen] = (0, import_react3.useState)(false);
  const anchorRef = (0, import_react3.useRef)(null);
  const [balanceState, setBalanceState] = (0, import_react3.useState)(() => store.getSnapshot());
  (0, import_react3.useEffect)(() => {
    const active = store;
    setBalanceState(active.getSnapshot());
    const unsubscribe = active.subscribe(() => {
      setBalanceState(active.getSnapshot());
    });
    const release = active.acquire();
    return () => {
      unsubscribe();
      release();
    };
  }, []);
  const now = /* @__PURE__ */ new Date();
  const tier = tierOf(now);
  const usage = useProjection("tokenUsage");
  const modelSelection = useProjection("modelSelection");
  const sessionModelId = modelSelection?.next?.model ?? modelSelection?.lastUsed?.model ?? null;
  const sessionPricedId = canonicalModelId(sessionModelId);
  const activeModelId = sessionPricedId ?? FALLBACK_MODEL_ID;
  const activeEntry = OFFICIAL_MODELS.find((entry) => entry.id === activeModelId) ?? OFFICIAL_MODELS[0];
  const revision = activeRevision(activeEntry.pricing, now.getTime());
  const close = (0, import_react3.useCallback)(() => {
    setOpen(false);
  }, []);
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { ref: anchorRef, className: "dsh-liangwengu-anchor", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("style", { children: STYLE }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
      "button",
      {
        type: "button",
        className: "dsh-liangwengu",
        "aria-haspopup": "dialog",
        "aria-expanded": open,
        "aria-label": `\u4F59\u989D ${badgeBalanceText(balanceState)} \xB7 ${sourceBadgeText(balanceState)}\uFF0C\u67E5\u770B\u672C\u4F1A\u8BDD\u7EFC\u5408\u5355\u4EF7`,
        onClick: () => {
          setOpen((current2) => !current2);
        },
        children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "dsh-lwgu-balance", "data-tone": balanceTone(balanceState), children: [
          "\u4F59\u989D ",
          badgeBalanceText(balanceState),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "dsh-lwgu-sep", children: [
            " \xB7 ",
            sourceBadgeText(balanceState)
          ] })
        ] })
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
      PanelShell,
      {
        open,
        label: "\u672C\u4F1A\u8BDD\u7EFC\u5408\u5355\u4EF7",
        anchorRef,
        onClose: close,
        children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          CompositeSection,
          {
            usage,
            activeEntry,
            revision,
            tier,
            sessionModelId
          }
        )
      }
    )
  ] });
}
function apply(ctx) {
  const services = ctx;
  const namespace = serviceOf(services, "remote.account");
  const locale = serviceOf(services, "locale");
  const account = probeAccountRemote(namespace) && namespace !== void 0 ? createAccountTransport({
    remote: namespace,
    // Allowed to throw: the transport wraps it into `account-failed`.
    metadata: () => accountClientMetadata(
      locale.getSnapshot().active,
      DSH_CLIENT_VERSION
    )
  }) : null;
  store = createBalanceStore({ apikey: createApikeyTransport({ post }), account });
  ctx.slots.inject("conversation.session.header.utilities", () => ctx.slots.register({
    name: "conversation.session.header.utilities",
    id: "\u6881\u6587\u8C37\xB7\u4F59\u989D",
    order: -2
  }, (props) => halvesSettings().showBalance ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(BalanceIndicator, { ...props }) : null));
}

// packages/timeslot/src/client.tsx
var import_react5 = require("react");

// packages/core/src/PricingTable.tsx
var import_react4 = require("react");
var import_jsx_runtime4 = require("react/jsx-runtime");
var PricingTable = (0, import_react4.memo)(function PricingTable2({
  revision,
  tier,
  activeModelId,
  onPick
}) {
  const at = revision.effectiveFrom;
  const rows = (0, import_react4.useMemo)(() => OFFICIAL_MODELS.map((entry) => ({
    id: entry.id,
    name: entry.label,
    rate: rateAt(activeRevision(entry.pricing, at), tier)
  })), [at, tier]);
  const upcoming = (0, import_react4.useMemo)(() => {
    const groups = /* @__PURE__ */ new Map();
    for (const entry of OFFICIAL_MODELS) {
      const next = nextRevision(entry.pricing, at);
      if (next === null) continue;
      groups.set(next, [...groups.get(next) ?? [], entry.label]);
    }
    return [...groups];
  }, [at]);
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "dsh-lwgu-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "dsh-lwgu-title", children: "DeepSeek \u5B98\u65B9\u5B9A\u4EF7" }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "dsh-lwgu-tier", children: tierLabel(tier) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "dsh-lwgu-sub", children: [
      "\u5143 / \u767E\u4E07 tokens \xB7 ",
      revision.effectiveFrom === 0 ? `\u4EF7\u76EE\u8868\u66F4\u65B0\u4E8E ${PRICING_UPDATED_AT}` : `${formatBeijingDateTime(revision.effectiveFrom)} \u8D77\u751F\u6548`
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "dsh-lwgu-rule" }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "dsh-lwgu-grid", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "dsh-lwgu-grid-head", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: "\u6A21\u578B" }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: "\u7F13\u5B58\u547D\u4E2D" }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: "\u672A\u547D\u4E2D" }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: "\u8F93\u51FA" })
      ] }),
      rows.map((row) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
        "button",
        {
          type: "button",
          className: "dsh-lwgu-grid-row",
          "aria-pressed": row.id === activeModelId,
          onClick: () => {
            onPick(row.id);
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: row.name }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: formatRate(row.rate.cacheHit) }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: formatRate(row.rate.cacheMiss) }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: formatRate(row.rate.output) })
          ]
        },
        row.id
      ))
    ] }),
    upcoming.map(([next, names]) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "dsh-lwgu-note", children: [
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

// packages/timeslot/src/client.tsx
var import_jsx_runtime5 = require("react/jsx-runtime");
function TimeSlotIndicator({ useProjection, sessionId }) {
  const [now, setNow] = (0, import_react5.useState)(() => /* @__PURE__ */ new Date());
  const [open, setOpen] = (0, import_react5.useState)(false);
  const [pickedModelId, setPickedModelId] = (0, import_react5.useState)(null);
  const anchorRef = (0, import_react5.useRef)(null);
  (0, import_react5.useEffect)(() => {
    setPickedModelId(null);
  }, [sessionId]);
  (0, import_react5.useEffect)(() => {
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
  const countdownId = (0, import_react5.useId)();
  const modelSelection = useProjection("modelSelection");
  const sessionModelId = modelSelection?.next?.model ?? modelSelection?.lastUsed?.model ?? null;
  const sessionPricedId = canonicalModelId(sessionModelId);
  const activeModelId = pickedModelId ?? sessionPricedId ?? FALLBACK_MODEL_ID;
  const activeEntry = OFFICIAL_MODELS.find((entry) => entry.id === activeModelId) ?? OFFICIAL_MODELS[0];
  const revision = activeRevision(activeEntry.pricing, now.getTime());
  const onPickModel = (0, import_react5.useCallback)((modelId) => {
    setPickedModelId(modelId);
  }, []);
  const close = (0, import_react5.useCallback)(() => {
    setOpen(false);
  }, []);
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { ref: anchorRef, className: "dsh-liangwengu-anchor", children: [
    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("style", { children: STYLE }),
    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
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
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "dsh-lwgu-dot", "data-peak": peak ? "true" : "false" }),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { children: label }),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "dsh-lwgu-sep", "aria-hidden": "true", children: "\xB7" }),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "dsh-lwgu-countdown", id: countdownId, children: [
            "\u5269\u4F59 ",
            countdown
          ] })
        ]
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "dsh-lwgu-sr", "aria-live": "polite", children: label }),
    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
      PanelShell,
      {
        open,
        label: "DeepSeek \u5B98\u65B9\u5B9A\u4EF7",
        anchorRef,
        onClose: close,
        children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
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
function apply2(ctx) {
  ctx.slots.inject("conversation.session.header.utilities", () => ctx.slots.register({
    name: "conversation.session.header.utilities",
    id: "\u6881\u6587\u8C37\xB7\u5CF0\u8C37\u65F6\u6BB5",
    order: -1
    // Gated here rather than inside the capsule: the switch lives in the plugin's
    // config, so flipping it must mount/unmount the whole component instead of
    // leaving its effects (the per-second tick) running behind an empty render.
  }, (props) => halvesSettings().showTimeslot ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(TimeSlotIndicator, { ...props }) : null));
}

// src/client.tsx
var inject = ["slots"];
var mountedContexts = /* @__PURE__ */ new WeakSet();
function apply3(ctx) {
  if (mountedContexts.has(ctx)) return;
  mountedContexts.add(ctx);
  console.info(`[liangwengu] client ${BUILD_STAMP}`);
  const halves = [
    ["timeslot", apply2],
    ["balance", apply]
  ];
  for (const [name, register] of halves) {
    try {
      register(ctx);
    } catch (error) {
      console.error(`liangwengu: the ${name} half could not register its capsule`, error);
    }
  }
}
return module.exports; } });
