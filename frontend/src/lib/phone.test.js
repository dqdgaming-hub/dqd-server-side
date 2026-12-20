import assert from "node:assert/strict";
import { test } from "node:test";
import { isMobileDevice, looksLikeEmail, mobileNumber, prettyPhone, waLink } from "./phone.js";

test("Indian mobiles in any common format", () => {
  for (const v of ["98765 43210", "+91 98765 43210", "+91-98765-43210", "919876543210", "098765 43210", "0091 98765 43210"]) {
    assert.equal(mobileNumber(v), "919876543210", v);
  }
});

test("numbers from other countries need a + and a country code", () => {
  assert.equal(mobileNumber("+44 7911 123456"), "447911123456");
  assert.equal(mobileNumber("+1 (415) 555-2671"), "14155552671");
});

test("rejects numbers that can't be an Indian mobile", () => {
  for (const v of ["", "12345", "5876543210", "98765 4321", "abc", "+91 12345 67890", "+12"]) {
    assert.equal(mobileNumber(v), "", v);
  }
});

test("pretty phone and wa.me links", () => {
  assert.equal(prettyPhone("919876543210"), "+91 98765 43210");
  assert.equal(prettyPhone("447911123456"), "+447911123456");
  assert.equal(waLink("+91 98765 43210", "Hi & bye"), "https://wa.me/919876543210?text=Hi%20%26%20bye");
});

test("email shape", () => {
  assert.ok(looksLikeEmail("a@b.co"));
  assert.ok(!looksLikeEmail("a@b"));
  assert.ok(!looksLikeEmail("a b@c.com"));
});

test("device detection", () => {
  assert.ok(isMobileDevice({ userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36" }));
  assert.ok(isMobileDevice({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" }));
  assert.ok(isMobileDevice({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 5 })); // iPad
  assert.ok(!isMobileDevice({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130" }));
  assert.ok(!isMobileDevice({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 0 }));
});
