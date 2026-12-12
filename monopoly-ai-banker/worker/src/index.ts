/**
 * Monopoly AI Banker image-scan proxy.
 *
 * Holds the real Gemini API key server-side (a Worker secret) so it never
 * ships inside the app's client bundle -- the app is a webpage wrapped in a
 * WebView, so a client-held key would be readable by anyone who opens it.
 *
 * The RATE_LIMITER binding is a burst-abuse guard (20 requests/60s per IP),
 * not a daily cap -- Cloudflare's native rate limiter only supports 10s/60s
 * windows. The actual daily cost ceiling is that GEMINI_API_KEY lives on a
 * Google Cloud project with no billing account linked, so once Gemini's own
 * free-tier quota is exhausted calls just fail (relayed below as a 502)
 * instead of charging anything.
 */

export interface Env {
  RATE_LIMITER: { limit: (options: { key: string }) => Promise<{ success: boolean }> };
  GEMINI_API_KEY: string;
}

// Gemini's flash models occasionally return a transient 503 "high demand"
// error. Rather than retrying the same overloaded model, fall through an
// ordered list of models spanning different generations/tiers -- each is a
// separate capacity pool, so one being busy doesn't mean the others are.
// All confirmed working against this API key via a live test call before
// being added here. gemini-2.5-flash and gemini-2.5-flash-lite are
// confirmed dead (404 "no longer available to new users").
const GEMINI_MODELS = [
  "gemini-3.6-flash",
  "gemini-flash-lite-latest",
  "gemini-3.8-flash",
  "gemini-3.5-flash",
];

const RETRYABLE_STATUS = new Set([503, 429]);
const FULL_CHAIN_RETRY_DELAY_MS = 2000;

const PROMPT = `Analyze this photo of Monopoly game assets. Identify:
1. The denominations of the Monopoly money shown and how many of each (e.g., $1, $5, $10, $20, $50, $100, $500).
2. Any property title deed cards visible (e.g., Boardwalk, Park Place, Reading Railroad).

Return the data as a clean JSON object. Only include clearly visible items. If nothing is visible, return empty arrays.`;

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    detectedMoney: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          denomination: { type: "NUMBER" },
          count: { type: "NUMBER" },
        },
        required: ["denomination", "count"],
      },
    },
    detectedProperties: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    totalValue: { type: "NUMBER" },
  },
  required: ["detectedMoney", "detectedProperties", "totalValue"],
};

const FLIP_PROMPT = `Analyze this photo of one player's face-up cards from a press-your-luck number card game.
Identify:
1. Number cards (values 0 through 12). List each number card you see, including repeats.
2. Plus-modifier cards (+2, +4, +6, +8, +10). List the value of each one.
3. Whether a "x2" (times two) card is visible.
Ignore action cards such as Freeze, Flip Three and Second Chance.
Set "duplicate" to true if the same number appears on two or more number cards.
Return clean JSON. Only include clearly visible cards. If nothing is visible, return empty arrays.`;

const FLIP_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    numbers: { type: "ARRAY", items: { type: "NUMBER" } },
    modifiers: { type: "ARRAY", items: { type: "NUMBER" } },
    hasX2: { type: "BOOLEAN" },
    duplicate: { type: "BOOLEAN" },
  },
  required: ["numbers", "modifiers", "hasX2", "duplicate"],
};

const CARDS_PROMPT = `Analyze this photo of one blackjack hand made of standard playing cards.
List the rank of every face-up playing card you can clearly see, one entry per card, including repeats.
Use only these ranks: A, 2, 3, 4, 5, 6, 7, 8, 9, 10, J, Q, K. Suits do not matter.
Ignore face-down cards, jokers, chips and anything that is not a playing card.
Return clean JSON. If no cards are visible, return an empty array.`;

const CARDS_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    cards: {
      type: "ARRAY",
      items: {
        type: "STRING",
        enum: ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"],
      },
    },
  },
  required: ["cards"],
};

interface ScanKind {
  prompt: string;
  schema: unknown;
}

const SCAN_KINDS: Record<string, ScanKind> = {
  "/analyze": { prompt: PROMPT, schema: RESPONSE_SCHEMA },
  "/analyze-flip": { prompt: FLIP_PROMPT, schema: FLIP_RESPONSE_SCHEMA },
  "/analyze-cards": { prompt: CARDS_PROMPT, schema: CARDS_RESPONSE_SCHEMA },
};

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "https://franceschiindustries.com",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
};

interface AttemptResult {
  ok: boolean;
  status: number;
  text: string;
}

// Reading bills/cards needs no reasoning, and thinking is the slow, highly
// variable part of a call. Ask each model for its lowest documented level
// (gemini-3.8-flash doesn't allow "minimal"). If a model rejects the setting
// (400), callModel retries it once without thinkingConfig.
const THINKING_LEVEL: Record<string, string> = {
  "gemini-3.6-flash": "minimal",
  "gemini-3.8-flash": "low",
};
const DEFAULT_THINKING_LEVEL = "low";

// A model that hasn't answered in this long is treated like a busy (503)
// one: give up on it and try the next model instead of waiting.
const ATTEMPT_TIMEOUT_MS = 10000;
const TIMEOUT_STATUS = 504;

async function requestModel(
  model: string, image: string, apiKey: string, kind: ScanKind, thinkingLevel: string | null,
): Promise<AttemptResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const generationConfig: Record<string, unknown> = {
    responseMimeType: "application/json",
    responseSchema: kind.schema,
  };
  if (thinkingLevel) generationConfig.thinkingConfig = { thinkingLevel };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);
  try {
    const upstream = await fetch(`${url}?key=${apiKey}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { inlineData: { mimeType: "image/jpeg", data: image } },
              { text: kind.prompt },
            ],
          },
        ],
        generationConfig,
      }),
    });
    const text = await upstream.text();
    return { ok: upstream.ok, status: upstream.status, text };
  } catch (e) {
    if (controller.signal.aborted) {
      return { ok: false, status: TIMEOUT_STATUS, text: `timed out after ${ATTEMPT_TIMEOUT_MS}ms` };
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function callModel(model: string, image: string, apiKey: string, kind: ScanKind): Promise<AttemptResult> {
  const level = THINKING_LEVEL[model] ?? DEFAULT_THINKING_LEVEL;
  const started = Date.now();
  let result = await requestModel(model, image, apiKey, kind, level);
  if (result.status === 400 && /thinking/i.test(result.text)) {
    console.error(`Gemini ${model} rejected thinkingLevel=${level}; retrying without it`);
    result = await requestModel(model, image, apiKey, kind, null);
  }
  console.log(`Gemini ${model} -> ${result.status} in ${Date.now() - started}ms`);
  return result;
}

/** Tries each model in order, moving on from capacity-related failures (503/429) and timeouts. */
async function callWithFallback(image: string, apiKey: string, kind: ScanKind): Promise<AttemptResult> {
  let lastResult: AttemptResult | null = null;
  for (const model of GEMINI_MODELS) {
    const result = await callModel(model, image, apiKey, kind);
    if (result.ok) return result;
    console.error(`Gemini ${model} error ${result.status}: ${result.text.slice(0, 500)}`);
    lastResult = result;
    if (!RETRYABLE_STATUS.has(result.status) && result.status !== TIMEOUT_STATUS) {
      return result; // Not a capacity issue -- retrying elsewhere won't help.
    }
  }
  return lastResult!;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (url.pathname === "/") {
      return json({ status: "ok" });
    }

    const kind = SCAN_KINDS[url.pathname];
    if (!kind) {
      return json({ error: "not found" }, 404);
    }

    if (request.method !== "POST") {
      return json({ error: "method not allowed" }, 405);
    }

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const { success } = await env.RATE_LIMITER.limit({ key: ip });
    if (!success) {
      return json({ error: "Too many requests. Please slow down and try again in a minute." }, 429);
    }

    let image: string;
    try {
      const payload = await request.json<{ image?: string }>();
      image = payload.image || "";
    } catch {
      return json({ error: "invalid request body" }, 400);
    }

    if (!image) {
      return json({ error: "missing image" }, 400);
    }

    console.log(`${url.pathname} request: base64 length=${image.length}`);

    const scanStarted = Date.now();
    let result = await callWithFallback(image, env.GEMINI_API_KEY, kind);

    // A second full pass only helps when the first failed fast (brief 503
    // blips); after slow timeouts it would just double the wait.
    if (!result.ok && RETRYABLE_STATUS.has(result.status) && Date.now() - scanStarted < 8000) {
      // Every model in the chain was busy -- worth one full pass again
      // after a short wait, since these blips are usually brief.
      await new Promise((resolve) => setTimeout(resolve, FULL_CHAIN_RETRY_DELAY_MS));
      result = await callWithFallback(image, env.GEMINI_API_KEY, kind);
    }

    if (!result.ok) {
      return json({ error: "upstream error", detail: result.text }, 502);
    }

    const parsed = JSON.parse(result.text) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const resultText = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!resultText) {
      return json({ error: "no response from AI" }, 502);
    }

    return new Response(resultText, {
      headers: { "content-type": "application/json", ...CORS_HEADERS },
    });
  },
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...CORS_HEADERS },
  });
}
