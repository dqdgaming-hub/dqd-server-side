// The Content-Security-Policy in netlify.toml must keep matching the site, or pages break in production only.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const root = new URL("../../", import.meta.url);
const toml = readFileSync(new URL("netlify.toml", root), "utf8");
const html = readFileSync(new URL("index.html", root), "utf8");
const csp = (toml.match(/Content-Security-Policy = "([^"]+)"/) || [])[1] || "";
const directive = (name) => (csp.split(";").map((d) => d.trim()).find((d) => d.startsWith(name + " ")) || "").split(/\s+/).slice(1);

test("netlify.toml sets a CSP", () => {
  assert.ok(csp.includes("default-src 'self'"));
  assert.ok(directive("frame-ancestors").includes("'none'"));
  assert.ok(!directive("script-src").includes("'unsafe-inline'"), "inline scripts are allowed by hash only");
  assert.ok(!directive("script-src").includes("'unsafe-eval'"));
});

test("every inline <script> in index.html is allowed by its hash", () => {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length > 0);
  for (const body of scripts) {
    const hash = `'sha256-${createHash("sha256").update(body).digest("base64")}'`;
    assert.ok(directive("script-src").includes(hash), `index.html inline script changed: put ${hash} in script-src (netlify.toml)`);
  }
});

test("the API in VITE_API_URL is allowed for fetch and the live WebSocket", () => {
  const api = new URL(toml.match(/VITE_API_URL = "([^"]+)"/)[1]);
  const connect = directive("connect-src");
  assert.ok(connect.includes(api.origin), `connect-src needs ${api.origin}`);
  assert.ok(connect.includes(`wss://${api.host}`), `connect-src needs wss://${api.host}`);
});

test("Google sign-in, fonts and maps are allowed", () => {
  assert.ok(directive("script-src").includes("https://accounts.google.com/gsi/client"));
  assert.ok(directive("frame-src").includes("https://accounts.google.com/gsi/"));
  assert.ok(directive("style-src").includes("https://fonts.googleapis.com"));
  assert.ok(directive("font-src").includes("https://fonts.gstatic.com"));
  assert.ok(directive("frame-src").includes("https://maps.google.com"));
});
