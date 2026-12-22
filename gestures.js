// Turns hand landmarks into gesture names, and gestures into select/control events.

const sub = (a, b) => [a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0)];
const len = (v) => Math.hypot(...v);
const cos = (a, b) => (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b) || 1);

// Joint indexes per finger: base, middle joint, tip.
const FINGERS = [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]];

/**
 * @param image landmarks in pixels ({x, y})
 * @param world the same landmarks in 3D metres, so fingers tilted at the camera still read right
 * @returns 'one' | 'two' | 'three' | 'palm' | 'fist' | 'thumb_up' | 'thumb_down' | null
 */
export function classify(image, world) {
  const state = FINGERS.map(([base, mid, tip]) => {
    const c = cos(sub(world[mid], world[base]), sub(world[tip], world[mid]));
    return c > 0.6 ? 1 : c < 0.25 ? 0 : -1; // -1: half bent, not sure
  });
  if (state.includes(-1)) return null;

  const palmLen = Math.hypot(image[9].x - image[0].x, image[9].y - image[0].y) || 1;
  const pattern = state.join('');

  if (pattern === '0000') {
    const dx = image[4].x - image[2].x;
    const dy = image[4].y - image[2].y;
    const vertical = -dy / (Math.hypot(dx, dy) || 1);
    const worldPalm = len(sub(world[9], world[0])) || 1;
    const thumbOut = len(sub(world[4], world[5])) / worldPalm > 0.55
      && cos(sub(world[3], world[2]), sub(world[4], world[3])) > 0.6;
    if (thumbOut) return vertical > 0.7 ? 'thumb_up' : vertical < -0.7 ? 'thumb_down' : null;
  }

  // A hand hanging down is resting, not giving an order.
  if ((image[0].y - image[9].y) / palmLen < 0.5) return null;
  return { '0000': 'fist', '1000': 'one', '1100': 'two', '1110': 'three', '1111': 'palm' }[pattern] || null;
}

const COUNT = { one: 1, two: 2, three: 3 };
const GAP_MS = 250;            // a gesture may vanish this long (or two slow frames) without starting over
const SAME_HAND_MS = 500;      // the hand that selected can't also control right away...
const SAME_HAND_FIST_MS = 1000; // ...least of all with a fist, which is how a hand looks while it is lowered

class Hold {
  constructor() { this.key = null; this.rival = null; }

  // Returns {progress, fire} for the gesture seen in this frame (or null).
  step(key, now, holdMs, repeatMs, frameMs) {
    const idle = { progress: 0, fire: false };
    if (this.key !== null && now - this.seen > Math.max(GAP_MS, frameMs * 2.5)) this.key = null;
    if (key === null) return idle;
    if (key !== this.key) {
      const again = this.rival === key;
      // One odd frame is usually a misread, so it takes two to replace the current gesture.
      if (this.key !== null && !again) { this.rival = key; this.rivalAt = now; return idle; }
      this.start = again && this.key !== null ? this.rivalAt : now;
      this.frames = again && this.key !== null ? 1 : 0;
      this.key = key;
      this.next = this.start + holdMs;
    }
    this.rival = null;
    this.seen = now;
    this.frames += 1;
    const fire = this.frames > 1 && now >= this.next - frameMs / 2; // to the nearest frame
    if (fire) this.next = repeatMs ? now + repeatMs : Infinity;
    return { progress: Math.min(1, (now - this.start) / holdMs), fire };
  }
}

export class GestureEngine {
  constructor({ devices, controls, holdMs, repeatMs, onSelect, onControl }) {
    Object.assign(this, { devices, controls, holdMs, repeatMs, onSelect, onControl });
    this.selected = null;
    this.selectHold = new Hold();
    this.controlHold = new Hold();
    this.lastSelect = { side: null, at: -Infinity };
    this.frameMs = 60;
  }

  /** hands: [{side, gesture}] — adds role and progress to each hand for drawing. */
  update(hands, now) {
    if (this.lastFrame !== undefined) this.frameMs += (Math.min(now - this.lastFrame, 1000) - this.frameMs) * 0.2;
    this.lastFrame = now;

    const picker = hands.find((h) => this.devices.some((d) => d.fingers === COUNT[h.gesture]));
    const device = picker && this.devices.find((d) => d.fingers === COUNT[picker.gesture]);
    const pick = this.selectHold.step(device ? device.id : null, now, this.holdMs, 0, this.frameMs);
    if (picker) {
      picker.role = 'select';
      picker.progress = pick.progress;
      this.lastSelect = { side: picker.side, at: now };
    }
    if (pick.fire && this.selected !== device.id) {
      this.selected = device.id;
      this.onSelect(device);
    }

    // Only when that hand has just left its pose; with both hands up, the other one is clearly the controller.
    const justSelected = (h) => !picker && h.side === this.lastSelect.side
      && now - this.lastSelect.at < (h.gesture === 'fist' ? SAME_HAND_FIST_MS : SAME_HAND_MS);
    const mover = this.selected && hands.find((h) => h !== picker && this.controls[h.gesture] && !justSelected(h));
    const control = mover ? this.controls[mover.gesture] : null;
    // The selected device is part of the key: picking another device starts a new hold.
    const act = this.controlHold.step(control ? `${this.selected}:${mover.gesture}` : null, now,
      (control && control.holdMs) || this.holdMs, control && control.repeat ? this.repeatMs : 0, this.frameMs);
    if (mover) { mover.role = 'control'; mover.progress = act.progress; }
    if (act.fire) this.onControl(this.devices.find((d) => d.id === this.selected), control);
  }
}
