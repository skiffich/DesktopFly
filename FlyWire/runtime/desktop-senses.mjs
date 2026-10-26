import { retinalCell } from './retina.mjs';
export const clamp = (v, low = 0, high = 1) => Math.max(low, Math.min(high, v));
export const landable = (p) => ['bin', 'shelter', 'surface', 'window', 'visual-line'].includes(p.kind) &&
  (p.x2 ?? p.x + 28) - (p.x1 ?? p.x - 28) >= 36 &&
  (p.kind !== 'visual-line' || (p.strength ?? 0) >= .45);

// Match a measured support despite small changes in its detected endpoints.
export function sameSurface(a, b) {
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.x1 == null || b.x1 == null) return Math.hypot(a.x-b.x, a.y-b.y) < 36;
  const overlap = Math.min(a.x2,b.x2) - Math.max(a.x1,b.x1);
  return Math.abs((a.surfaceY ?? a.y) - (b.surfaceY ?? b.y)) <= 6 &&
    overlap >= Math.min(a.x2-a.x1,b.x2-b.x1) * .5;
}

// Measurements only. No goals, preferences, novelty scores or behavior timers.
export function sampleDesktop(s) {
  const b = s.movementBounds;
  const cursorDistance = Math.hypot(s.cursorX - s.x, s.cursorY - s.y);
  const cursorCell = retinalCell(s, {x: s.cursorX, y: s.cursorY});
  const cursorVisible = cursorCell >= 0 && cursorDistance < 650 &&
    s.cursorX >= s.bounds.left && s.cursorX <= s.bounds.right &&
    s.cursorY >= s.bounds.top && s.cursorY <= s.bounds.bottom;
  const cursorThreat = clamp(1 - cursorDistance / (170 + Math.min(90, s.cursorSpeed * .05)));
  let motion = 0, motionX = 0, motionY = 0, weight = 0, binOdor = 0;
  s.motion.forEach((value, i) => {
    const x = s.bounds.left + (i % 16 + .5) / 16 * (s.bounds.right - s.bounds.left);
    const y = s.bounds.top + (Math.floor(i / 16) + .5) / 9 * (s.bounds.bottom - s.bounds.top);
    const near = value / (1 + Math.hypot(x - s.x, y - s.y) / 250);
    motion = Math.max(motion, near);
    motionX += x * near; motionY += y * near; weight += near;
  });
  for (const p of s.places)
    if (p.kind === 'bin') binOdor = Math.max(binOdor,
      (p.full === true ? 1 : .2) * Math.exp(-Math.hypot(p.x - s.x, p.y - s.y) / 400));
  const contact = s.places.some(p => landable(p) && Math.abs(p.y - s.y - 16) < 4 &&
    s.x >= (p.x1 ?? p.x - 28) && s.x <= (p.x2 ?? p.x + 28));
  const motionThreat = clamp((motion - .055) * 4);
  const edges = [
    {x:b.left,y:s.y}, {x:b.right,y:s.y}, {x:s.x,y:b.top}, {x:s.x,y:b.bottom}
  ];
  const nearest = edges.reduce((a, p) => Math.hypot(p.x-s.x,p.y-s.y) < Math.hypot(a.x-s.x,a.y-s.y) ? p : a);
  const wallThreat = clamp(1 - Math.hypot(nearest.x-s.x,nearest.y-s.y) / 100);
  const threat = Math.max(cursorThreat, motionThreat);
  return {
    cursorDistance, cursorVisible, cursorCell: cursorVisible ? cursorCell : -1,
    cursorThreat, motionThreat, binOdor, contact,
    cursorOdor: Math.exp(-cursorDistance / 320),
    wallThreat, threat,
    alarmPoint: wallThreat * .5 > threat ? nearest : motionThreat > cursorThreat && weight > 0
      ? {x: motionX / weight, y: motionY / weight} : {x: s.cursorX, y: s.cursorY}
  };
}
