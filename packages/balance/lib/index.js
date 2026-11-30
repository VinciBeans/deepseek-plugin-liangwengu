// packages/core/src/snapshot.ts
var DECIMAL = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;
function fromApiKeyBalance(raw, fetchedAt) {
  return {
    source: "apikey",
    // Straight from the provider: `is_available` is their claim, not our arithmetic.
    isAvailable: raw.isAvailable,
    entries: raw.entries.map((entry) => {
      if (!DECIMAL.test(entry.totalBalance)) {
        throw new TypeError(`not a decimal: ${entry.totalBalance}`);
      }
      return { currency: entry.currency, total: entry.totalBalance };
    }),
    fetchedAt
  };
}

// packages/balance/src/host/balance-api.ts
var PUBLIC_BASE_URL = "https://api.deepseek.com";
var BalanceError = class extends Error {
  code;
  constructor(code, message) {
    super(message);
    this.name = "BalanceError";
    this.code = code;
  }
};
var DEFAULT_TIMEOUT_MS = 1e4;
async function fetchBalance(baseUrl, apiKey, timeoutMs = DEFAULT_TIMEOUT_MS, doFetch = fetch) {
  if (apiKey.length === 0) throw new BalanceError("no-key", "no API key");
  const target = `${baseUrl.replace(/\/+$/, "")}/user/balance`;
  let response;
  try {
    response = await doFetch(target, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json"
      },
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (error) {
    throw new BalanceError("network", `request to ${target} failed: ${String(error)}`);
  }
  if (response.status === 401 || response.status === 403) {
    throw new BalanceError("unauthorized", `DeepSeek rejected the API key (HTTP ${response.status})`);
  }
  if (!response.ok) {
    throw new BalanceError("api", `DeepSeek balance endpoint answered HTTP ${response.status}`);
  }
  let raw;
  try {
    raw = await response.json();
  } catch {
    throw new BalanceError("invalid-response", "balance endpoint did not answer JSON");
  }
  return parseBalanceResponse(raw);
}
function parseBalanceResponse(raw) {
  if (typeof raw !== "object" || raw === null) {
    throw new BalanceError("invalid-response", "balance response is not an object");
  }
  const record = raw;
  if (typeof record.is_available !== "boolean" || !Array.isArray(record.balance_infos)) {
    throw new BalanceError("invalid-response", "balance response lacks is_available or balance_infos");
  }
  const entries = record.balance_infos.map((value) => {
    if (typeof value !== "object" || value === null) {
      throw new BalanceError("invalid-response", "balance_infos entry is not an object");
    }
    const item = value;
    const { currency, total_balance: totalBalance } = item;
    if (typeof currency !== "string" || currency.length === 0 || typeof totalBalance !== "string") {
      throw new BalanceError("invalid-response", "balance_infos entry has a non-string currency or total_balance");
    }
    return { currency, totalBalance };
  });
  return { isAvailable: record.is_available, entries };
}

// packages/balance/src/index.ts
var inject = ["connection"];
var DEFAULT_MODE = "auto";
var DEFAULT_INTERVAL_MS = 5e3;
var MIN_INTERVAL_MS = 1e3;
var MAX_INTERVAL_MS = 36e5;
var DEFAULT_ACCOUNT_INTERVAL_MS = 6e4;
var MIN_ACCOUNT_INTERVAL_MS = 15e3;
var DEFAULT_ACCOUNT_RETRY_MS = 6e5;
var MIN_ACCOUNT_RETRY_MS = 6e4;
var DEFAULT_LOW_BALANCE_THRESHOLD = 10;
var DEFAULT_API_KEY_ENV = "DEEPSEEK_API_KEY";
var DEFAULT_TIMEOUT_MS2 = 1e4;
var BUILD_STAMP = "6623c791";
var BALANCE_PATH = "/api/liangwengu-balance.balance";
var COALESCE_MS = 1500;
var DISABLED_MESSAGE = 'balance queries are disabled while mode is "account"; the browser half reads the account path directly';
function pickNumber(value, fallback, minimum, maximum = Number.POSITIVE_INFINITY) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(maximum, Math.max(minimum, value));
}
function resolveConfig(raw) {
  const input = typeof raw === "object" && raw !== null ? raw : {};
  const mode = input.mode;
  const apiKeyEnv = input.apiKeyEnv;
  const baseUrl = input.baseUrl;
  return {
    mode: mode === "auto" || mode === "account" || mode === "apikey" ? mode : DEFAULT_MODE,
    intervalMs: pickNumber(input.intervalMs, DEFAULT_INTERVAL_MS, MIN_INTERVAL_MS, MAX_INTERVAL_MS),
    accountIntervalMs: pickNumber(
      input.accountIntervalMs,
      DEFAULT_ACCOUNT_INTERVAL_MS,
      MIN_ACCOUNT_INTERVAL_MS,
      MAX_INTERVAL_MS
    ),
    accountRetryMs: pickNumber(input.accountRetryMs, DEFAULT_ACCOUNT_RETRY_MS, MIN_ACCOUNT_RETRY_MS, MAX_INTERVAL_MS),
    // A threshold has no upper bound, and a negative one is meaningless rather
    // than clampable: fall back to the default instead of silently warning at 0.
    lowBalanceThreshold: typeof input.lowBalanceThreshold === "number" && Number.isFinite(input.lowBalanceThreshold) && input.lowBalanceThreshold >= 0 ? input.lowBalanceThreshold : DEFAULT_LOW_BALANCE_THRESHOLD,
    apiKeyEnv: typeof apiKeyEnv === "string" && apiKeyEnv.length > 0 ? apiKeyEnv : DEFAULT_API_KEY_ENV,
    baseUrl: typeof baseUrl === "string" && baseUrl.length > 0 ? baseUrl : PUBLIC_BASE_URL,
    // Anything but an explicit `false` keeps a half visible: a config written by
    // an older version must not silently hide the capsule its owner still wants.
    showTimeslot: input.showTimeslot !== false,
    showBalance: input.showBalance !== false
  };
}
function launchEnvironment() {
  const proc = globalThis.process;
  return proc?.env ?? {};
}
async function resolveApiKey(ctx, ref) {
  const credentials = ctx.get("credentials");
  if (credentials !== void 0) {
    const hit = await credentials.resolve(ref);
    if (hit?.value !== void 0 && hit.value.length > 0) return hit.value;
  }
  const ambient = launchEnvironment()[ref];
  if (ambient !== void 0 && ambient.length > 0) return ambient;
  throw new BalanceError(
    "no-key",
    `no API key for "${ref}"; store it through the credentials service (the web Models page writes it), or export ${ref} in the launching environment`
  );
}
async function querySnapshot(ctx, config) {
  const apiKey = await resolveApiKey(ctx, config.apiKeyEnv);
  try {
    const balance = await fetchBalance(config.baseUrl, apiKey, DEFAULT_TIMEOUT_MS2);
    return fromApiKeyBalance(balance, Date.now());
  } catch (error) {
    if (error instanceof BalanceError) throw error;
    throw new BalanceError("network", String(error));
  }
}
function asFailure(error) {
  if (error instanceof BalanceError) return { code: error.code, message: error.message };
  return { code: "api", message: String(error) };
}
async function isProbeRequest(request) {
  try {
    const body = await request.json();
    return typeof body === "object" && body !== null && body.probe === true;
  } catch {
    return false;
  }
}
function answer(body) {
  return Response.json(body, { headers: { "cache-control": "no-store" } });
}
async function apply(ctx, config = {}) {
  const resolved = resolveConfig(config);
  const routeConfig = toRouteConfig(resolved);
  let recent;
  let reported;
  const noteOutcome = (code) => {
    try {
      if (code === void 0) {
        if (reported !== void 0) {
          ctx.logger?.info(`liangwengu: balance queries recovered (was ${reported})`);
          reported = void 0;
        }
        return;
      }
      if (code === reported) return;
      reported = code;
      ctx.logger?.warn(`liangwengu: balance query failed (${code})`);
    } catch {
    }
  };
  const queryRecent = () => {
    const now = Date.now();
    if (recent !== void 0 && now - recent.at < COALESCE_MS) return recent.snapshot;
    const snapshot = querySnapshot(ctx, resolved);
    snapshot.then(() => {
      noteOutcome(void 0);
    }, (error) => {
      noteOutcome(asFailure(error).code);
    });
    recent = { at: now, snapshot };
    return snapshot;
  };
  try {
    const connection = ctx.connection;
    if (connection === void 0) {
      ctx.logger?.error("liangwengu: connection service unavailable; balance channel disabled");
      return;
    }
    connection.fetch.register({
      path: BALANCE_PATH,
      methods: ["POST"],
      requestBody: "buffered",
      fetch: async (request) => {
        if (await isProbeRequest(request)) {
          return answer({ ok: true, build: BUILD_STAMP, config: routeConfig });
        }
        if (resolved.mode === "account") {
          return answer({
            ok: false,
            build: BUILD_STAMP,
            config: routeConfig,
            error: { code: "disabled", message: DISABLED_MESSAGE }
          });
        }
        try {
          const snapshot = await queryRecent();
          return answer({ ok: true, build: BUILD_STAMP, config: routeConfig, value: snapshot });
        } catch (error) {
          return answer({ ok: false, build: BUILD_STAMP, config: routeConfig, error: asFailure(error) });
        }
      }
    });
  } catch (error) {
    ctx.logger?.error("liangwengu: balance route registration failed", error);
  }
}
function toRouteConfig(config) {
  return {
    mode: config.mode,
    pollIntervalMs: config.intervalMs,
    accountPollIntervalMs: config.accountIntervalMs,
    accountRetryMs: config.accountRetryMs,
    lowBalanceThreshold: config.lowBalanceThreshold,
    showTimeslot: config.showTimeslot,
    showBalance: config.showBalance
  };
}
export {
  BALANCE_PATH,
  BUILD_STAMP,
  PUBLIC_BASE_URL,
  apply,
  inject,
  resolveConfig
};
