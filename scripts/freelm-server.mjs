import {
  FreeLLM,
  Kilo,
  OVHcloud,
  VERSION,
  createServer,
  modelSpec,
  providersFromEnv,
} from "file:///C:/ai-server/freelm/node_modules/freelm/dist/index.js";

const HOST = "127.0.0.1";
const PORT = 4000;
const API_KEY = process.env.FREELM_SERVER_KEY;
if (!API_KEY) {
  console.error("[FATAL] FREELM_SERVER_KEY is not set.");
  process.exit(1);
}

const log = (line) => {
  const ts = new Date().toISOString();
  process.stderr.write(`[${ts}] ${line}\n`);
};

// 1. Load any official free API-key providers configured in .env (zero paid routes)
let keyedProviders = [];
try {
  keyedProviders = providersFromEnv({ keyless: false });
} catch {
  // Expected when no API keys are configured yet
  keyedProviders = [];
}

// 2. Curated Kilo Gateway (keyless) — excludes ~z-ai/glm-latest:free (401 PAID_MODEL_AUTH_REQUIRED)
const kiloModels = [
  modelSpec("nvidia/nemotron-3.5-super-vl:free", ["chat", "large", "tools", "reasoning", "vision"], 1000000),
  modelSpec("z-ai/glm-5.3:free", ["chat", "tools", "reasoning"], 1048576),
  modelSpec("nvidia/nemotron-3.5-lightning:free", ["chat", "fast", "tools", "reasoning"], 1000000),
  modelSpec("upstage/solar-mini-4-5-free", ["chat", "small", "fast", "tools", "reasoning"], 524288),
  modelSpec("recursive/flint-v1.1:free", ["chat", "tools", "reasoning"], 262144),
  modelSpec("kilo-auto/free", ["chat", "tools", "reasoning"], 256000),
  modelSpec("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free", ["chat", "small", "fast", "tools", "reasoning", "vision"], 256000),
  modelSpec("nvidia/nemotron-3-ultra-550b-a55b:free", ["chat", "large", "tools", "reasoning"], 1000000),
];
const kiloProvider = new Kilo(null, {
  priority: 50,
  discover: false,
  freeOnly: true,
  models: kiloModels,
});

// 3. Curated OVHcloud (keyless anonymous) — 6 models empirically verified for OpenAI tool_calls
const ovhModels = [
  modelSpec("Mistral-Small-3.2-24B-Instruct-2506", ["chat", "fast", "tools"], 131072),
  modelSpec("DeepSeek-V4.1-Flash-1017", ["chat", "tools", "reasoning"], 1048576),
  modelSpec("Qwen3.8-27B", ["chat", "tools", "reasoning"], 262144),
  modelSpec("gpt-oss-120b", ["chat", "large", "tools", "reasoning"], 131072),
  modelSpec("gpt-oss-20b", ["chat", "small", "fast", "tools", "reasoning"], 131072),
  modelSpec("Qwen3.6-27B", ["chat", "tools", "reasoning"], 262144),
];
const ovhProvider = new OVHcloud({
  priority: 60,
  discover: false,
  models: ovhModels,
});

const providers = [...keyedProviders, kiloProvider, ovhProvider];
const keylessNames = new Set(["kilo", "ovh"]);
const recoveryTimers = new Map();

function scheduleKeylessRecovery(providerName, keyObj) {
  const timerKey = `${providerName}:${keyObj.masked()}`;
  if (recoveryTimers.has(timerKey)) return;
  log(`[KEYLESS_GUARD] ${providerName} marked disabled (${keyObj.lastError || "unknown"}); scheduling single recovery in 120s`);
  const t = setTimeout(() => {
    recoveryTimers.delete(timerKey);
    if (keyObj.disabled) {
      keyObj.disabled = false;
      keyObj.disabledSinceWall = 0;
      keyObj.lastError = "recovered_after_cooldown";
      log(`[KEYLESS_RECOVERY] Re-enabled ${providerName} (${keyObj.masked()}) after 120s cooldown`);
    }
  }, 120_000);
  t.unref();
  recoveryTimers.set(timerKey, t);
}

const llm = new FreeLLM(providers, {
  strategy: "smart",
  hedge: 8,
  wait: true,
  maxWait: 55,
  maxAttempts: 16,
  timeout: 150,
  persist: false,
  onEvent: (ev) => {
    const p = ev.provider || "-";
    const m = ev.model || "-";
    if (ev.kind === "attempt" || ev.kind === "hedge") {
      log(`[EVENT:${ev.kind}] provider=${p} model=${m} attempt=${ev.attempt}`);
    } else if (ev.kind === "wait") {
      log(`[EVENT:wait] delayMs=${Math.round(ev.latencyMs || 0)} attempt=${ev.attempt}`);
    } else if (ev.kind === "success") {
      log(`[EVENT:success] provider=${p} model=${m} latencyMs=${Math.round(ev.latencyMs || 0)} attempt=${ev.attempt}`);
    } else if (ev.kind === "error") {
      const msg = String(ev.error || "").replace(/\s+/g, " ").slice(0, 180);
      log(`[EVENT:error] provider=${p} model=${m} status=${ev.status ?? "-"} attempt=${ev.attempt} msg="${msg}"`);
      const provObj = providers.find((x) => x.name === p);
      if (provObj) {
        for (const k of provObj.keys) {
          if (k.disabled) {
            if (keylessNames.has(p)) {
              scheduleKeylessRecovery(p, k);
            } else {
              log(`[AUTH_PERMANENT] Keyed provider=${p} key=${k.masked()} disabled (${k.lastError}); manual key check required`);
            }
          }
        }
      }
    }
  },
});

const server = createServer(llm, {
  apiKey: API_KEY,
  log,
});

await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(PORT, HOST, resolve);
});

const names = providers.map((p) => `${p.name}(${p.models.length})`).join(", ");
log(`FreeLM Resilient Wrapper (freelm ${VERSION}) listening on http://${HOST}:${PORT}/v1`);
log(`Providers: ${names} | strategy=smart | hedge=8s | wait=true (maxWait=55s) | persist=false`);
