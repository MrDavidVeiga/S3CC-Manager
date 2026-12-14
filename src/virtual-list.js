// Pure virtual-list range math, shared by the Manager lists and unit
// tested with simulated scroll positions.

export const VIRTUAL_OVERSCAN = 10;

export function virtualRangeFor({ scrollTop = 0, viewportHeight = 0, itemCount = 0, stride = 1, overscan = VIRTUAL_OVERSCAN } = {}) {
  const safeStride = Math.max(1, stride || 1);
  const viewport = Math.max(viewportHeight || 0, 420);
  const top = Math.max(0, scrollTop || 0);
  const start = Math.max(0, Math.floor(top / safeStride) - overscan);
  const end = Math.min(
    Math.max(0, itemCount || 0),
    Math.ceil((top + viewport) / safeStride) + overscan
  );
  return { start, end: Math.max(start, end) };
}
