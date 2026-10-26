export function boundsOf(points) {
  if (!points.length || points.length % 3) throw Error('Invalid point cloud');
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i++) {
    if (!Number.isFinite(points[i])) throw Error('Invalid coordinate');
    const a = i % 3;
    min[a] = Math.min(min[a], points[i]);
    max[a] = Math.max(max[a], points[i]);
  }
  const center = min.map((v, i) => (v + max[i]) / 2),
    radius = Math.max(...max.map((v, i) => v - min[i])) / 2;
  return { center, radius: Math.max(radius, 1) };
}
export function multiplyQuaternion(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
  ];
}
export function normalizeQuaternion(q) {
  const n = Math.hypot(...q);
  if (!n || !Number.isFinite(n)) throw Error('Invalid rotation');
  return q.map((v) => v / n);
}
export function initialRotation() {
  return multiplyQuaternion(
    [Math.sin(-0.15), 0, 0, Math.cos(-0.15)],
    [0, Math.sin(0.075), 0, Math.cos(0.075)]
  );
}
export function rotationMatrix(q) {
  const [x, y, z, w] = q;
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y + z * w),
    2 * (x * z - y * w),
    2 * (x * y - z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z + x * w),
    2 * (x * z + y * w),
    2 * (y * z - x * w),
    1 - 2 * (x * x + y * y)
  ];
}
export function trackball(x, y) {
  const length = x * x + y * y,
    z = length <= 0.5 ? Math.sqrt(1 - length) : 0.5 / Math.sqrt(length),
    norm = Math.hypot(x, y, z);
  return [x / norm, y / norm, z / norm];
}
export function trackballRotation(a, b) {
  const cross = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    dot = a.reduce((sum, v, i) => sum + v * b[i], 0);
  if (dot < -0.999999) {
    const axis = Math.abs(a[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
    return normalizeQuaternion([
      a[1] * axis[2] - a[2] * axis[1],
      a[2] * axis[0] - a[0] * axis[2],
      a[0] * axis[1] - a[1] * axis[0],
      0
    ]);
  }
  return normalizeQuaternion([...cross, 1 + dot]);
}
export function planeVector(x, y, view, aspect) {
  const matrix = rotationMatrix(view.rotation);
  const horizontal = (x * view.scale * view.camera * aspect) / 2;
  const vertical = (y * view.scale * view.camera) / 2;
  return [0, 1, 2].map((axis) => matrix[axis * 3] * horizontal + matrix[axis * 3 + 1] * vertical);
}

export function projectPoint(point, view, aspect) {
  const [px, py, pz] = point.map((value, axis) => (value - view.center[axis]) / view.scale);
  const matrix = rotationMatrix(view.rotation);
  const x = matrix[0] * px + matrix[3] * py + matrix[6] * pz;
  const y = matrix[1] * px + matrix[4] * py + matrix[7] * pz;
  const depth = view.camera - (matrix[2] * px + matrix[5] * py + matrix[8] * pz);
  if (depth <= 0.01) return null;
  return { x: (x * 2) / aspect / depth, y: (-y * 2) / depth + 0.18, depth };
}
