#!/usr/bin/env node

import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const DEFAULT_ENDPOINT = 'https://mcp.gmv.dev';
const DEFAULT_TIMEOUT_MS = 15_000;
const MIN_TIMEOUT_MS = 1_000;
const MAX_TIMEOUT_MS = 120_000;
const MAX_ERROR_BODY_CHARS = 512;

function readPackageVersion() {
  try {
    const raw = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    const parsed = JSON.parse(raw);
    return typeof parsed.version === 'string' ? parsed.version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

const VERSION = readPackageVersion();

function printHelp() {
  const text = `gmv-mcp v${VERSION} — Zero-dependency stdio <-> Streamable HTTP MCP bridge for GMV

Usage:
  gmv-mcp              Start stdio JSON-RPC bridge (reads stdin, writes stdout)
  gmv-mcp --health     Verify remote MCP endpoint reachability and exit
  gmv-mcp --version    Print CLI version and exit
  gmv-mcp --help       Show this help message and exit

Environment variables:
  GMV_MCP_URL          Remote Streamable HTTP MCP endpoint (HTTPS required)
                       Default: ${DEFAULT_ENDPOINT}
  GMV_MCP_TIMEOUT_MS   Per-request timeout in milliseconds (${MIN_TIMEOUT_MS}-${MAX_TIMEOUT_MS})
                       Default: ${DEFAULT_TIMEOUT_MS}

Examples:
  node bin/gmv-mcp.mjs --health
  printf '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}\\n' | node bin/gmv-mcp.mjs

Docs: https://gmv.dev/mcp
Repo: https://github.com/gmvdotdev/mcp
`;
  process.stdout.write(text);
}

function resolveEndpointUrl(raw = process.env.GMV_MCP_URL || DEFAULT_ENDPOINT) {
  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new Error(`Invalid GMV_MCP_URL: "${raw}"`);
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(
      `GMV_MCP_URL must use https:// for transport security (received "${parsed.protocol}")`
    );
  }

  if (parsed.username || parsed.password) {
    throw new Error('GMV_MCP_URL must not contain embedded credentials');
  }

  return parsed;
}

function resolveTimeoutMs(raw = process.env.GMV_MCP_TIMEOUT_MS) {
  if (raw === undefined || raw === '') {
    return DEFAULT_TIMEOUT_MS;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value < MIN_TIMEOUT_MS || value > MAX_TIMEOUT_MS) {
    throw new Error(
      `GMV_MCP_TIMEOUT_MS must be between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS} ms (received "${raw}")`
    );
  }
  return Math.trunc(value);
}

function writeJsonLine(value) {
  try {
    process.stdout.write(`${JSON.stringify(value)}\n`);
  } catch (err) {
    if (err && err.code === 'EPIPE') {
      process.exit(0);
    }
    throw err;
  }
}

function makeJsonRpcError(id, code, message, data) {
  const error = { code, message };
  if (data !== undefined) {
    error.data = data;
  }
  return {
    jsonrpc: '2.0',
    id: id === undefined ? null : id,
    error,
  };
}

function isNotificationPayload(payload) {
  if (Array.isArray(payload)) {
    return payload.length > 0 && payload.every((item) => item && typeof item === 'object' && item.id === undefined);
  }
  return Boolean(payload && typeof payload === 'object' && payload.id === undefined);
}

function extractRequestId(payload) {
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    return payload.id;
  }
  return null;
}

function sanitizeSnippet(text) {
  return text.replace(/\s+/g, ' ').trim().slice(0, MAX_ERROR_BODY_CHARS);
}

async function emitSseMessages(bodyStream, onMessage) {
  const reader = bodyStream.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let dataLines = [];

  const flushEvent = () => {
    if (dataLines.length === 0) {
      return;
    }
    const raw = dataLines.join('\n').trim();
    dataLines = [];
    if (!raw || raw === '[DONE]') {
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      process.stderr.write(`[gmv-mcp] Ignoring non-JSON SSE event: ${sanitizeSnippet(raw)}\n`);
      return;
    }
    onMessage(parsed);
  };

  const processLine = (line) => {
    const clean = line.endsWith('\r') ? line.slice(0, -1) : line;
    if (clean === '') {
      flushEvent();
      return;
    }
    if (clean.startsWith(':')) {
      return;
    }
    const colonIdx = clean.indexOf(':');
    const field = colonIdx === -1 ? clean : clean.slice(0, colonIdx);
    let value = colonIdx === -1 ? '' : clean.slice(colonIdx + 1);
    if (value.startsWith(' ')) {
      value = value.slice(1);
    }
    if (field === 'data') {
      dataLines.push(value);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      let newlineIdx = buffer.indexOf('\n');
      while (newlineIdx !== -1) {
        processLine(buffer.slice(0, newlineIdx));
        buffer = buffer.slice(newlineIdx + 1);
        newlineIdx = buffer.indexOf('\n');
      }
    }
    buffer += decoder.decode();
    if (buffer.length > 0) {
      processLine(buffer);
    }
    flushEvent();
  } finally {
    reader.releaseLock();
  }
}

async function runHealthCheck(endpointUrl, timeoutMs) {
  const healthUrl = new URL('/health', endpointUrl);
  const startedAt = Date.now();

  try {
    const res = await fetch(healthUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': `gmv-mcp/${VERSION}`,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    const elapsedMs = Date.now() - startedAt;
    const text = await res.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = sanitizeSnippet(text);
    }

    const ok = res.ok && (body === null || typeof body !== 'object' || body.ok !== false);
    writeJsonLine({
      ok,
      endpoint: endpointUrl.href,
      healthUrl: healthUrl.href,
      status: res.status,
      elapsedMs,
      upstream: body,
    });
    process.exit(ok ? 0 : 1);
  } catch (err) {
    const elapsedMs = Date.now() - startedAt;
    const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    writeJsonLine({
      ok: false,
      endpoint: endpointUrl.href,
      healthUrl: healthUrl.href,
      elapsedMs,
      error: isTimeout
        ? `Request timed out after ${timeoutMs}ms`
        : err instanceof Error
          ? err.message
          : String(err),
    });
    process.exit(1);
  }
}

function startBridge(endpointUrl, timeoutMs) {
  let sessionId = null;
  let protocolVersion = null;
  let queue = Promise.resolve();

  const handleParsedMessage = (parsed, isNotification, requestId) => {
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      parsed.result &&
      typeof parsed.result === 'object' &&
      typeof parsed.result.protocolVersion === 'string'
    ) {
      protocolVersion = parsed.result.protocolVersion;
    }
    if (!isNotification || (parsed && typeof parsed === 'object' && parsed.method)) {
      writeJsonLine(parsed);
    } else if (requestId !== undefined && requestId !== null) {
      writeJsonLine(parsed);
    }
  };

  const forwardLine = async (rawLine) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      return;
    }

    let payload;
    try {
      payload = JSON.parse(trimmed);
    } catch {
      writeJsonLine(makeJsonRpcError(null, -32700, 'Parse error: invalid JSON payload'));
      return;
    }

    const isNotification = isNotificationPayload(payload);
    const requestId = extractRequestId(payload);

    if (
      payload &&
      typeof payload === 'object' &&
      !Array.isArray(payload) &&
      payload.method === 'initialize' &&
      payload.params &&
      typeof payload.params.protocolVersion === 'string'
    ) {
      protocolVersion = payload.params.protocolVersion;
    }

    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'User-Agent': `gmv-mcp/${VERSION}`,
    };
    if (sessionId) {
      headers['Mcp-Session-Id'] = sessionId;
    }
    if (protocolVersion) {
      headers['Mcp-Protocol-Version'] = protocolVersion;
    }

    let res;
    try {
      res = await fetch(endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
      const message = isTimeout
        ? `Upstream request timed out after ${timeoutMs}ms`
        : `Upstream connection error: ${err instanceof Error ? err.message : String(err)}`;
      if (isNotification) {
        process.stderr.write(`[gmv-mcp] ${message}\n`);
      } else {
        writeJsonLine(makeJsonRpcError(requestId, isTimeout ? -32001 : -32000, message));
      }
      return;
    }

    const nextSessionId = res.headers.get('mcp-session-id');
    if (nextSessionId) {
      sessionId = nextSessionId;
    }

    if (res.status === 202 || res.status === 204) {
      try {
        await res.body?.cancel();
      } catch {
        // Ignore cancellation errors on empty notification acknowledgements.
      }
      return;
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();

    if (!res.ok) {
      let bodyText = '';
      try {
        bodyText = await res.text();
      } catch {
        bodyText = '';
      }

      if (isNotification) {
        process.stderr.write(
          `[gmv-mcp] Notification rejected with HTTP ${res.status}: ${sanitizeSnippet(bodyText)}\n`
        );
        return;
      }

      try {
        const parsedErr = JSON.parse(bodyText);
        if (parsedErr && typeof parsedErr === 'object' && parsedErr.error) {
          if (parsedErr.id === undefined || parsedErr.id === null) {
            parsedErr.id = requestId;
          }
          writeJsonLine(parsedErr);
          return;
        }
      } catch {
        // Fall through to synthesized JSON-RPC error.
      }

      const snippet = sanitizeSnippet(bodyText);
      const detail = snippet ? `HTTP ${res.status}: ${snippet}` : `HTTP ${res.status} ${res.statusText}`;
      writeJsonLine(makeJsonRpcError(requestId, -32000, `Upstream error (${detail})`));
      return;
    }

    if (contentType.includes('text/event-stream') && res.body) {
      let emitted = 0;
      try {
        await emitSseMessages(res.body, (msg) => {
          emitted += 1;
          handleParsedMessage(msg, isNotification, requestId);
        });
      } catch (err) {
        const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
        const message = isTimeout
          ? `Upstream stream timed out after ${timeoutMs}ms`
          : `Failed reading SSE stream: ${err instanceof Error ? err.message : String(err)}`;
        if (isNotification) {
          process.stderr.write(`[gmv-mcp] ${message}\n`);
        } else if (emitted === 0) {
          writeJsonLine(makeJsonRpcError(requestId, isTimeout ? -32001 : -32000, message));
        }
      }
      if (!isNotification && emitted === 0) {
        writeJsonLine(makeJsonRpcError(requestId, -32000, 'Upstream SSE response contained no JSON-RPC message'));
      }
      return;
    }

    let bodyText = '';
    try {
      bodyText = await res.text();
    } catch (err) {
      if (!isNotification) {
        writeJsonLine(
          makeJsonRpcError(
            requestId,
            -32000,
            `Failed reading upstream response: ${err instanceof Error ? err.message : String(err)}`
          )
        );
      }
      return;
    }

    const cleanBody = bodyText.trim();
    if (!cleanBody) {
      if (!isNotification) {
        writeJsonLine(makeJsonRpcError(requestId, -32000, 'Upstream returned an empty response'));
      }
      return;
    }

    try {
      const parsed = JSON.parse(cleanBody);
      handleParsedMessage(parsed, isNotification, requestId);
    } catch {
      if (isNotification) {
        process.stderr.write(`[gmv-mcp] Ignoring non-JSON upstream body: ${sanitizeSnippet(cleanBody)}\n`);
      } else {
        writeJsonLine(
          makeJsonRpcError(
            requestId,
            -32000,
            `Upstream returned non-JSON body: ${sanitizeSnippet(cleanBody)}`
          )
        );
      }
    }
  };

  process.stdout.on('error', (err) => {
    if (err && err.code === 'EPIPE') {
      process.exit(0);
    }
  });

  const rl = createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
    terminal: false,
  });

  rl.on('line', (line) => {
    queue = queue.then(() => forwardLine(line)).catch((err) => {
      process.stderr.write(`[gmv-mcp] Unexpected bridge error: ${err instanceof Error ? err.message : String(err)}\n`);
    });
  });

  rl.on('close', () => {
    queue.finally(() => {
      process.exit(0);
    });
  });

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      rl.close();
    });
  }
}

async function main() {
  const args = process.argv.slice(2);

  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    printHelp();
    return;
  }

  if (args.length === 1 && (args[0] === '-v' || args[0] === '--version')) {
    process.stdout.write(`gmv-mcp v${VERSION}\n`);
    return;
  }

  const isHealth = args.length === 1 && args[0] === '--health';
  if (args.length > 0 && !isHealth) {
    process.stderr.write(`Unknown argument(s): ${args.join(' ')}\nRun "gmv-mcp --help" for usage.\n`);
    process.exit(2);
  }

  let endpointUrl;
  let timeoutMs;
  try {
    endpointUrl = resolveEndpointUrl();
    timeoutMs = resolveTimeoutMs();
  } catch (err) {
    process.stderr.write(`[gmv-mcp] ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }

  if (isHealth) {
    await runHealthCheck(endpointUrl, timeoutMs);
    return;
  }

  startBridge(endpointUrl, timeoutMs);
}

main().catch((err) => {
  process.stderr.write(`[gmv-mcp] Fatal error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
