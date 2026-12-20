import test from "node:test";
import assert from "node:assert/strict";
import { fileSrcSet, fileVariant, isFileUrl } from "./files.js";

const url = "https://api.dqdgaming.com/api/files/0b7a3c1e-2f4d-4e5a-9b8c-1d2e3f4a5b6c";

test("uploaded images get size variants", () => {
  assert.ok(isFileUrl(url));
  assert.equal(fileVariant(url, "thumb"), `${url}/thumb`);
  assert.equal(fileSrcSet(url), `${url}/thumb 320w, ${url}/medium 800w, ${url} 1600w`);
});

test("other images are left alone", () => {
  for (const u of ["/images/cat/ps5.webp", "/avatars/fun-01.svg", `${url}/thumb`, null, undefined]) {
    assert.equal(fileVariant(u, "thumb"), u);
    assert.equal(fileSrcSet(u), undefined);
  }
});
