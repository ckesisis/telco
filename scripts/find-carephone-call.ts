import { lookup } from "node:dns/promises";
import type { IncomingHttpHeaders } from "node:http";
import https from "node:https";
import { config } from "dotenv";

config({ quiet: true });

const endpoint = "https://api.carephone.gr/api/calls/find";
const timeoutMs = 15_000;
const apiKey = process.env.ALEX_PAPASTER_X_API_KEY;

if (!apiKey) {
  console.error("Missing ALEX_PAPASTER_X_API_KEY in .env");
  process.exit(1);
}

const body = {
  employee: process.env.FIND_EMPLOYEE ?? "Λία",
  date: process.env.FIND_DATE ?? "2026-11-26",
  time: process.env.FIND_TIME ?? "12:56:19",
  direction: process.env.FIND_DIRECTION ?? "out",
  phone: process.argv[2] ?? "+306976512868",
};

function redactKey(value: string) {
  if (value.length <= 8) return `set (${value.length} chars)`;
  return `${value.slice(0, 4)}…${value.slice(-4)} (${value.length} chars)`;
}

function serializeError(error: unknown): unknown {
  if (!(error instanceof Error)) return error;

  const extra = error as Error & {
    code?: string;
    cause?: unknown;
    address?: string;
    port?: number;
    syscall?: string;
  };

  return {
    name: extra.name,
    message: extra.message,
    code: extra.code,
    address: extra.address,
    port: extra.port,
    syscall: extra.syscall,
    cause: extra.cause ? serializeError(extra.cause) : undefined,
  };
}

function request(
  url: URL,
  payload: string,
  key: string,
): Promise<{
  statusCode?: number;
  statusMessage?: string;
  headers: IncomingHttpHeaders;
  rawBody: string;
  remoteAddress?: string;
  remotePort?: number;
}> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || 443,
        path: `${url.pathname}${url.search}`,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
          "X-Encrypted-API-Key": key,
        },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        const remoteAddress = res.socket?.remoteAddress;
        const remotePort = res.socket?.remotePort;
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            statusCode: res.statusCode,
            statusMessage: res.statusMessage,
            headers: res.headers,
            rawBody: Buffer.concat(chunks).toString("utf8"),
            remoteAddress,
            remotePort,
          });
        });
      },
    );

    req.on("timeout", () => {
      req.destroy(Object.assign(new Error(`No response within ${timeoutMs}ms`), { code: "ETIMEDOUT" }));
    });
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

async function main() {
  const url = new URL(endpoint);
  const startedAt = new Date();
  const payload = JSON.stringify(body);

  let dns: unknown;
  try {
    dns = await lookup(url.hostname, { all: true });
  } catch (error) {
    dns = serializeError(error);
  }

  console.log("--- request ---");
  console.log(
    JSON.stringify(
      {
        startedAt: startedAt.toISOString(),
        method: "POST",
        url: endpoint,
        dns,
        timeoutMs,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
          "X-Encrypted-API-Key": redactKey(apiKey!),
        },
        body,
        rawBody: payload,
      },
      null,
      2,
    ),
  );

  const started = performance.now();

  try {
    const response = await request(url, payload, apiKey!);
    const elapsedMs = Math.round(performance.now() - started);
    let parsed: unknown = response.rawBody;

    try {
      parsed = JSON.parse(response.rawBody);
    } catch {
      // Keep the raw body when the response is not JSON.
    }

    console.log("--- response ---");
    console.log(
      JSON.stringify(
        {
          elapsedMs,
          remoteAddress: response.remoteAddress,
          remotePort: response.remotePort,
          status: response.statusCode,
          statusText: response.statusMessage,
          headers: response.headers,
          rawBody: response.rawBody,
          body: parsed,
        },
        null,
        2,
      ),
    );

    if (!response.statusCode || response.statusCode >= 400) process.exit(1);
  } catch (error) {
    const elapsedMs = Math.round(performance.now() - started);
    console.log("--- response ---");
    console.log(
      JSON.stringify(
        {
          elapsedMs,
          received: false,
          error: serializeError(error),
        },
        null,
        2,
      ),
    );
    process.exit(1);
  }
}

main().catch((error: unknown) => {
  console.error(serializeError(error));
  process.exit(1);
});
