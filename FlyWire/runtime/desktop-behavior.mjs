export const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
const angle = (value) => Math.atan2(Math.sin(value), Math.cos(value));
const SURFACE = new Set(['bin', 'shelter', 'surface', 'window', 'visual-line']);
const GROUNDED = new Set(['idle', 'sniff', 'crawl']);
const span = (p) => (p.x2 ?? p.x + 28) - (p.x1 ?? p.x - 28);
const landable = (p) =>
  SURFACE.has(p.kind) && span(p) >= 36 && (p.kind !== 'visual-line' || (p.strength ?? 0) >= 0.45);

// Engineered behavior adapter: explicit flight/contact hysteresis and neural motor gate.
export class Embodiment {
  constructor() {
    this.goal = null;
    this.mode = 'fly';
    this.since = 0;
    this.nextGoal = 0;
    this.visits = new Map();
    this.direction = 1;
    this.frightUntil = 0;
    this.frightCause = 'cursor';
    this.events = [];
    this.lastEvent = '';
    this.airborneUntil = 0;
    this.alignedSince = null;
    this.missingSince = null;
    this.visitSince = 0;
    this.turnUntil = 0;
  }
  event(kind, now) {
    if (kind === this.lastEvent) return;
    this.lastEvent = kind;
    this.events.push({ kind, time: now });
    if (this.events.length > 12) this.events.shift();
  }
  choose(s, now, salience) {
    const b = s.movementBounds,
      margin = 8;
    const candidates = s.places
      .filter(landable)
      .filter((p) => p.y - 16 >= b.top && p.y - 16 <= b.bottom)
      .map((p) => ({
        ...p,
        x: clamp(p.x, b.left + margin, b.right - margin),
        y: p.y - 16,
        surfaceY: p.y
      }));
    if (!candidates.length)
      for (let i = 0; i < 4; i++)
        candidates.push({
          x: b.left + (b.right - b.left) * (0.25 + (i % 2) * 0.5),
          y: b.top + (b.bottom - b.top) * (0.25 + Math.floor(i / 2) * 0.5),
          kind: 'waypoint'
        });
    let best,
      score = -Infinity;
    for (const p of candidates) {
      const key = `${Math.round(p.x / 36)},${Math.round(p.y / 20)},${p.kind}`,
        visits = this.visits.get(key) || 0,
        d = Math.hypot(p.x - s.x, p.y - s.y),
        danger = clamp(1 - Math.hypot(p.x - s.cursorX, p.y - s.cursorY) / 220, 0, 1),
        recent = now < this.airborneUntil && d < 150 ? 4 : 0,
        value =
          2 / (1 + visits) +
          Math.tanh(salience(p) * 0.3) * 0.7 +
          (p.kind === 'bin' ? (p.full===true?1:.15) : p.kind === 'visual-line' ? 0.3 : 0) +
          Math.min(d / 600, 0.8) -
          danger * 4 +
          (p.strength || 0) * 0.3 -
          recent;
      if (value > score) {
        best = { ...p, key };
        score = value;
      }
    }
    this.goal = best;
    this.nextGoal =
      now + Math.max(10000, (Math.hypot(best.x - s.x, best.y - s.y) / 70) * 1000 + 4000);
    this.since = now;
    this.mode = 'fly';
    this.alignedSince = null;
    this.missingSince = null;
  }
  takeoff(s, now) {
    this.airborneUntil = now + 2200;
    this.choose(s, now, () => 0);
    this.mode = 'takeoff';
    this.since = now;
    this.event('takeoff', now);
  }
  perceive(s, now, salience = () => 0) {
    if (this.goal?.kind === 'bin' && !s.places.some(p =>
      p.kind === 'bin' && Math.hypot(p.x - this.goal.x, p.y - this.goal.surfaceY) < 80)) {
      this.airborneUntil = now + 1400;
      this.choose(s, now, salience);
      this.event('takeoff', now);
    }
    if (GROUNDED.has(this.mode) && this.goal) {
      const support = s.places.find(
        (p) =>
          landable(p) &&
          p.kind === this.goal.kind &&
          Math.abs(p.y - this.goal.surfaceY) < 9 &&
          s.x >= (p.x1 ?? p.x - 28) - 8 &&
          s.x <= (p.x2 ?? p.x + 28) + 8
      );
      if (support) {
        this.missingSince = null;
        this.goal.x1 = support.x1;
        this.goal.x2 = support.x2;
        this.goal.surfaceY = support.y;
        this.goal.y = support.y - 16;
      } else {
        if (this.missingSince === null) this.missingSince = now;
        if (now - this.missingSince > 350) {
          this.airborneUntil = now + 1400;
          this.choose(s, now, salience);
          this.event('takeoff', now);
        }
      }
    }
    if (!this.goal || (now >= this.nextGoal && ['fly', 'approach'].includes(this.mode)))
      this.choose(s, now, salience);
    const b = s.movementBounds,
      cursorDistance = Math.hypot(s.x - s.cursorX, s.y - s.cursorY),
      cursorThreat = clamp(1 - cursorDistance / (170 + Math.min(90, s.cursorSpeed * 0.05)), 0, 1);
    let motion = 0,
      motionX = 0,
      motionY = 0,
      total = 0;
    s.motion.forEach((v, i) => {
      const x = s.bounds.left + (((i % 16) + 0.5) / 16) * (s.bounds.right - s.bounds.left),
        y = s.bounds.top + ((Math.floor(i / 16) + 0.5) / 9) * (s.bounds.bottom - s.bounds.top),
        near = 1 / (1 + Math.hypot(x - s.x, y - s.y) / 250),
        weight = v * near;
      motion = Math.max(motion, weight);
      motionX += x * weight;
      motionY += y * weight;
      total += weight;
    });
    const motionThreat = clamp((motion - 0.055) * 4, 0, 1),
      wallDistances = [s.x - b.left, b.right - s.x, s.y - b.top, b.bottom - s.y],
      wallThreat = clamp(1 - Math.min(...wallDistances) / 100, 0, 1);
    if (cursorThreat > 0.12 || motionThreat > (GROUNDED.has(this.mode) ? 0.3 : 0.2)) {
      this.frightUntil = now + 800 + motionThreat * 900;
      this.mode = 'flee';
      this.since = now;
      this.airborneUntil = now + 1800;
      this.alignedSince = null;
      this.frightCause = motionThreat > cursorThreat ? 'motion' : 'cursor';
      this.event(this.frightCause, now);
    }
    const fleeing = now < this.frightUntil;
    if (!fleeing && this.mode === 'flee') {
      this.choose(s, now, salience);
      this.event('explore', now);
    }
    const cursorBearing = angle(Math.atan2(s.cursorY - s.y, s.cursorX - s.x) - s.heading);
    const cursorVisible = Math.abs(cursorBearing) < 1.8 && cursorDistance < 650 &&
      s.cursorX >= s.bounds.left && s.cursorX <= s.bounds.right &&
      s.cursorY >= s.bounds.top && s.cursorY <= s.bounds.bottom;
    // Cursor odor and reward are engineered signals, not measured fly physiology.
    const cursorOdor = Math.exp(-cursorDistance / 320);
    const curiosity = fleeing ? 0 : clamp((cursorVisible ? .7 : 0) + cursorOdor * .5, 0, 1);
    const reward = curiosity * clamp((cursorDistance - 170) / 100, 0, 1);
    const investigate = curiosity > .14 && now % 18000 < 6000;
    if (!fleeing && this.mode === 'fly' && investigate) {
      const bearing = Math.atan2(s.y - s.cursorY, s.x - s.cursorX) + .35;
      this.goal = {
        kind: 'cursor',
        x: clamp(s.cursorX + Math.cos(bearing) * 250, b.left + 8, b.right - 8),
        y: clamp(s.cursorY + Math.sin(bearing) * 250, b.top + 8, b.bottom - 8)
      };
      this.nextGoal = now + 1200;
    } else if (!fleeing && this.goal.kind === 'cursor' && !investigate) {
      this.choose(s, now, salience);
    }
    let binOdor = 0;
    for (const place of s.places)
      if (place.kind === 'bin') binOdor = Math.max(binOdor,
        (place.full === true ? 1 : .2) * Math.exp(-Math.hypot(place.x - s.x, place.y - s.y) / 400));
    let vx = this.goal.x - s.x,
      vy = this.goal.y - s.y,
      distance = Math.hypot(vx, vy);
    if (
      !fleeing &&
      this.mode === 'fly' &&
      distance < 100 &&
      landable(this.goal) &&
      now >= this.airborneUntil
    ) {
      this.mode = 'approach';
      this.since = now;
    }
    if (this.mode === 'approach' && distance > 150) {
      this.mode = 'fly';
      this.alignedSince = null;
    }
    if (fleeing) {
      vx = ((s.x - s.cursorX) / Math.max(1, cursorDistance)) * cursorThreat;
      vy = ((s.y - s.cursorY) / Math.max(1, cursorDistance)) * cursorThreat;
      if (total > 0) {
        const mx = motionX / total,
          my = motionY / total,
          d = Math.max(1, Math.hypot(s.x - mx, s.y - my));
        vx += ((s.x - mx) / d) * motionThreat;
        vy += ((s.y - my) / d) * motionThreat;
      }
    } else {
      vx /= Math.max(1, distance);
      vy /= Math.max(1, distance);
    }
    const repel = (d) => Math.pow(clamp(1 - d / 90, 0, 1), 2),
      repulsion = this.mode === 'approach' ? 0.12 : 2.2;
    vx += (repel(wallDistances[0]) - repel(wallDistances[1])) * repulsion;
    vy += (repel(wallDistances[2]) - repel(wallDistances[3])) * repulsion;
    if (wallThreat > 0.7 && !fleeing) this.event('wall', now);
    if (Math.hypot(vx, vy) < 0.001) {
      vx = Math.cos(s.heading + Math.PI / 2);
      vy = Math.sin(s.heading + Math.PI / 2);
    }
    return {
      cursorDistance,
      cursorVisible,
      cursorOdor,
      binOdor,
      curiosity,
      reward,
      cursorThreat,
      motionThreat,
      wallThreat,
      threat: Math.max(cursorThreat, motionThreat),
      fleeing,
      distance,
      desiredTurn: angle(Math.atan2(vy, vx) - s.heading),
      retinaMean: s.retina.reduce((a, b) => a + b, 0) / 144,
      mode: this.mode
    };
  }
  command(s, p, motor, now) {
    const activation = (motor.left + motor.right + motor.central) / 3,
      drive = Math.tanh(activation * 55),
      gate = drive > 0.005,
      b = s.movementBounds;
    if (!p.fleeing && this.mode === 'approach') {
      const left = Math.max(b.left + 6, this.goal.x1 ?? this.goal.x - 28),
        right = Math.min(b.right - 6, this.goal.x2 ?? this.goal.x + 28),
        aligned =
          Math.abs(this.goal.y - s.y) <= 3.5 &&
          s.x >= left + 5 &&
          s.x <= right - 5 &&
          p.distance < 18;
      if (aligned && gate) {
        if (this.alignedSince === null) this.alignedSince = now;
        if (now - this.alignedSince >= 140) {
          this.mode = 'idle';
          this.since = this.visitSince = now;
          this.direction = Math.cos(s.heading) >= 0 ? 1 : -1;
          this.visits.set(this.goal.key, (this.visits.get(this.goal.key) || 0) + 1);
          this.event('land', now);
        }
      } else this.alignedSince = null;
    }
    if (!p.fleeing) {
      const elapsed = now - this.since;
      if (this.mode === 'idle' && elapsed > 750) {
        this.mode = 'sniff';
        this.since = now;
        this.event('sniff', now);
      } else if (this.mode === 'sniff' && elapsed > 1900) {
        if (span(this.goal) < 42 || now - this.visitSince > 11000) this.takeoff(s, now);
        else {
          this.mode = 'crawl';
          this.since = now;
          this.event('crawl', now);
        }
      } else if (this.mode === 'crawl' && elapsed > 3600) {
        this.mode = 'sniff';
        this.since = now;
        this.event('sniff', now);
      } else if (this.mode === 'takeoff' && elapsed > 480) {
        this.mode = 'fly';
        this.since = now;
      }
    }
    let vx = 0,
      vy = 0,
      heading = s.heading;
    const preparation = this.mode === 'takeoff' && now - this.since < 180,
      contact = (GROUNDED.has(this.mode) || preparation) && !p.fleeing;
    if (GROUNDED.has(this.mode) && !p.fleeing && gate) {
      const left = Math.max(b.left + 6, this.goal.x1 ?? this.goal.x - 28),
        right = Math.min(b.right - 6, this.goal.x2 ?? this.goal.x + 28);
      if (s.x >= right - 8 && this.direction > 0) {
        this.direction = -1;
        this.turnUntil = now + 200;
      }
      if (s.x <= left + 8 && this.direction < 0) {
        this.direction = 1;
        this.turnUntil = now + 200;
      }
      vx =
        this.mode === 'crawl' && now >= this.turnUntil ? this.direction * (0.35 + drive * 0.35) : 0;
      vy = clamp((this.goal.y - s.y) * 0.08, -0.7, 0.7);
      heading = this.direction > 0 ? 0 : Math.PI;
    } else if (gate && !preparation) {
      if (this.mode === 'approach' && !p.fleeing) {
        vx = clamp((this.goal.x - s.x) * 0.065, -1.5, 1.5) * Math.pow(drive, 0.25);
        vy = clamp((this.goal.y - s.y) * 0.065, -1.3, 1.3) * Math.pow(drive, 0.25);
        if (Math.hypot(vx, vy) > 0.15) heading = Math.atan2(vy, vx);
      } else if (this.mode === 'takeoff') {
        vx = Math.cos(heading) * 1.5 * drive;
        vy = -2.7 * drive;
      } else {
        heading += clamp(
          p.desiredTurn * 0.28 + Math.tanh((motor.right - motor.left) * 2) * 0.04,
          -0.5,
          0.5
        );
        const speed = (p.fleeing ? 7.5 : 5) * Math.pow(drive, 0.35);
        vx = Math.cos(heading) * speed;
        vy = Math.sin(heading) * speed;
      }
    }
    if (!p.fleeing && this.mode === 'fly' && p.distance < 24 && !landable(this.goal))
      this.nextGoal = 0;
    if (s.x <= b.left + 2 && vx < 0) vx = Math.abs(vx) * 0.6;
    if (s.x >= b.right - 2 && vx > 0) vx = -Math.abs(vx) * 0.6;
    if (s.y <= b.top + 2 && vy < 0) vy = Math.abs(vy) * 0.6;
    if (s.y >= b.bottom - 2 && vy > 0) vy = -Math.abs(vy) * 0.6;
    if (!gate) {
      vx = 0;
      vy = 0;
    }
    const labels = {
      fly: p.wallThreat > 0.6 ? 'Обхід краю екрана' : this.goal.kind === 'cursor' ? 'Цікавість: кружляння біля курсора' : 'Політ до наступної опори',
      approach: 'Гальмування й точна посадка',
      takeoff: preparation ? 'Підготовка до зльоту' : 'Зліт із поверхні',
      flee: this.frightCause === 'motion' ? 'Переляк: зміна зображення' : 'Уникнення курсора',
      idle: 'Крила складені · огляд',
      sniff: 'Дослідження поверхні · умовний нюх',
      crawl: 'Крила складені · повзання вздовж опори'
    };
    return {
      vx,
      vy,
      heading,
      drive,
      land: contact,
      mode: this.mode,
      goal: this.goal,
      reason: labels[this.mode] || 'Очікування',
      neuralActivation: activation
    };
  }
}
