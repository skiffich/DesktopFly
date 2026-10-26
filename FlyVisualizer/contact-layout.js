// Nearest skeleton-node projection; measured contact positions are kept unchanged.
export function arborIndex(vertices) {
  if (vertices.length % 4) throw Error('Invalid arbor vertices');
  const unique = new Map();
  for (let i = 0; i < vertices.length; i += 4) {
    const point = Array.from(vertices.subarray(i, i + 4));
    if (!point.every(Number.isFinite)) throw Error('Invalid arbor coordinate');
    unique.set(point.slice(0, 3).join(','), point);
  }
  function tree(points, depth = 0) {
    if (!points.length) return null;
    const axis = depth % 3;
    points.sort((a, b) => a[axis] - b[axis]);
    const middle = points.length >> 1;
    return {
      point: points[middle],
      axis,
      left: tree(points.slice(0, middle), depth + 1),
      right: tree(points.slice(middle + 1), depth + 1)
    };
  }
  const root = tree([...unique.values()]);
  return (position) => {
    if (!Array.isArray(position) || position.length !== 3 || !position.every(Number.isFinite))
      throw Error('Invalid contact coordinate');
    let best = Infinity,
      distance = 0;
    function visit(node) {
      if (!node) return;
      const d = position.reduce((sum, v, i) => sum + (v - node.point[i]) ** 2, 0);
      if (d < best) {
        best = d;
        distance = node.point[3];
      }
      const delta = position[node.axis] - node.point[node.axis],
        near = delta < 0 ? node.left : node.right,
        far = delta < 0 ? node.right : node.left;
      visit(near);
      if (delta * delta < best) visit(far);
    }
    visit(root);
    return distance;
  };
}
