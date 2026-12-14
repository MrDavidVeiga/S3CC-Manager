import assert from "node:assert/strict";
import test from "node:test";
import { virtualRangeFor } from "./virtual-list.js";

test("load-order range advances with scroll position instead of resetting", () => {
  const stride = 54;
  const itemCount = 1562;
  assert.deepEqual(
    virtualRangeFor({ scrollTop: 0, viewportHeight: 540, itemCount, stride }),
    { start: 0, end: 20 }
  );
  assert.deepEqual(
    virtualRangeFor({ scrollTop: stride * 100, viewportHeight: 540, itemCount, stride }),
    { start: 90, end: 120 }
  );
  const bottom = virtualRangeFor({
    scrollTop: stride * itemCount,
    viewportHeight: 540,
    itemCount,
    stride,
  });
  assert.equal(bottom.end, itemCount);
  assert.ok(bottom.start < itemCount);
});
