import { clamp, landable } from './desktop-senses.mjs';
const angle = (v) => Math.atan2(Math.sin(v), Math.cos(v));
const grounded = (mode) => ['idle', 'sniff', 'crawl'].includes(mode);
const key = (p) => p && [p.kind, Math.round(p.x / 24), Math.round((p.surfaceY ?? p.y) / 12)].join(':');

// Mechanical actuator only: no place scoring, curiosity, rewards or exploration schedule.
export class Embodiment {
  constructor() {
    this.goal = null;
    this.mode = 'offline';
    this.since = 0;
    this.alignedSince = null;
    this.airborneUntil = 0;
    this.direction = 1;
    this.turnUntil = 0;
  }
  command(s, intent, motor, now) {
    const activation = (motor.left + motor.right + motor.central) / 3;
    const drive = Math.tanh(activation * 55);
    if (drive <= .005 || !intent.goal) return {
      vx: 0, vy: 0, heading: s.heading, drive: 0, land: grounded(this.mode),
      mode: 'offline', goal: null, reason: 'Очікування нейронного виходу', neuralActivation: activation
    };
    const b = s.movementBounds;
    const changed = key(intent.goal) !== key(this.goal);
    const wasGrounded = grounded(this.mode);
    const previousGoal = this.goal;
    this.goal = intent.goal;
    if (changed) this.alignedSince = null;
    const support = previousGoal && s.places.some(p => landable(p) && p.kind === previousGoal.kind &&
      Math.abs(p.y - previousGoal.surfaceY) < 9 && s.x >= (p.x1 ?? p.x - 28) - 8 && s.x <= (p.x2 ?? p.x + 28) + 8);
    const fleeing = intent.escape || (this.mode === 'flee' && now - this.since < 250);
    const enter = (mode) => {
      if (this.mode !== mode) { this.mode = mode; this.since = now; this.alignedSince = null; }
    };
    if (fleeing) enter('flee');
    else if (wasGrounded && (!support || changed)) {
      enter('takeoff');
      this.airborneUntil = now + 2200;
    } else if (['offline', 'flee'].includes(this.mode)) enter('fly');
    if (this.mode === 'takeoff' && now - this.since > 480) enter('fly');

    let target = this.goal;
    if (target?.kind === 'cursor') {
      const bearing = Math.atan2(s.y - target.y, s.x - target.x) + .35;
      target = {...target, x: target.x + Math.cos(bearing) * 250, y: target.y + Math.sin(bearing) * 250};
    }
    const dx = (target?.x ?? s.x) - s.x, dy = (target?.y ?? s.y) - s.y;
    const distance = Math.hypot(dx, dy);
    if (this.mode === 'fly' && target && landable(target) && distance < 100 && now >= this.airborneUntil)
      enter('approach');
    if (this.mode === 'approach') {
      const left = Math.max(b.left + 6, target.x1 ?? target.x - 28);
      const right = Math.min(b.right - 6, target.x2 ?? target.x + 28);
      const aligned = Math.abs(dy) <= 3.5 && s.x >= left + 5 && s.x <= right - 5 && distance < 18;
      if (aligned) {
        if (this.alignedSince === null) this.alignedSince = now;
        if (now - this.alignedSince >= 140) enter('idle');
      } else this.alignedSince = null;
      if (distance > 150 || !landable(target)) enter('fly');
    }
    if (grounded(this.mode) && now - this.since > 300)
      enter(intent.inspect ? 'sniff' : 'crawl');
    const preparation = this.mode === 'takeoff' && now - this.since < 180;
    const contact = (grounded(this.mode) || preparation) && !fleeing;
    let vx = 0, vy = 0, heading = s.heading;
    if (grounded(this.mode)) {
      const left = Math.max(b.left + 6, this.goal.x1 ?? this.goal.x - 28);
      const right = Math.min(b.right - 6, this.goal.x2 ?? this.goal.x + 28);
      if ((s.x >= right - 8 && this.direction > 0) || (s.x <= left + 8 && this.direction < 0)) {
        this.direction *= -1;
        this.turnUntil = now + 200;
      }
      vx = this.mode === 'crawl' && now >= this.turnUntil ? this.direction * (.35 + drive * .35) : 0;
      vy = clamp(dy * .08, -.7, .7);
      heading = this.direction > 0 ? 0 : Math.PI;
    } else if (!preparation) {
      if (this.mode === 'approach') {
        vx = clamp(dx * .065, -1.5, 1.5) * Math.pow(drive, .25);
        vy = clamp(dy * .065, -1.3, 1.3) * Math.pow(drive, .25);
        if (Math.hypot(vx, vy) > .15) heading = Math.atan2(vy, vx);
      } else if (this.mode === 'takeoff') {
        vx = Math.cos(heading) * 1.5 * drive; vy = -2.7 * drive;
      } else {
        let x = fleeing ? s.x - intent.alarmPoint.x : dx;
        let y = fleeing ? s.y - intent.alarmPoint.y : dy;
        const length = Math.max(1, Math.hypot(x, y));
        x /= length; y /= length;
        const repel = d => Math.pow(clamp(1 - d / 90), 2) * 2.2;
        x += repel(s.x - b.left) - repel(b.right - s.x);
        y += repel(s.y - b.top) - repel(b.bottom - s.y);
        const turn = angle(Math.atan2(y, x) - heading);
        heading += clamp(turn * .28 + Math.tanh((motor.right - motor.left) * 2) * .04, -.5, .5);
        const speed = (fleeing ? 7.5 : 5) * Math.pow(drive, .35);
        vx = Math.cos(heading) * speed; vy = Math.sin(heading) * speed;
      }
    }
    if (s.x <= b.left + 2 && vx < 0) vx = Math.abs(vx) * .6;
    if (s.x >= b.right - 2 && vx > 0) vx = -Math.abs(vx) * .6;
    if (s.y <= b.top + 2 && vy < 0) vy = Math.abs(vy) * .6;
    if (s.y >= b.bottom - 2 && vy > 0) vy = -Math.abs(vy) * .6;
    const labels = {
      fly: this.goal?.kind === 'cursor' ? 'Цікавість: кружляння біля курсора' : 'Політ до наступної опори',
      approach: 'Гальмування й точна посадка', takeoff: 'Зліт із поверхні',
      flee: 'Нейронна реакція уникнення', idle: 'Крила складені · огляд',
      sniff: 'Дослідження поверхні · умовний нюх', crawl: 'Крила складені · повзання вздовж опори'
    };
    return {vx, vy, heading, drive, land: contact, mode: this.mode, goal: this.goal,
      reason: labels[this.mode], neuralActivation: activation};
  }
}
