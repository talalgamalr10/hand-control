// After changing any file, raise the ?v= number here and in index.html, or phones keep the old copy for a while.
import { TOPIC, BROKER, DEVICES, CONTROLS, HOLD_MS, REPEAT_MS } from './config.js?v=2';
import { classify, GestureEngine } from './gestures.js?v=2';
import { BoardLink } from './link.js?v=2';
import { HandDetector } from './detector.js?v=2';

const VERSION = 2;

const $ = (id) => document.getElementById(id);
const video = $('video');
const canvas = $('overlay');
const ctx = canvas.getContext('2d');
const FINGER_EMOJI = { 1: '☝️', 2: '✌️', 3: '3️⃣' };

// ---------- devices on screen ----------
const levels = Object.fromEntries(DEVICES.map((d) => [d.id, 0]));
const ART = {
  lamp: (d) => Array.from({ length: d.max }, () =>
    '<svg viewBox="0 0 40 64"><path class="bulb" d="M20 4a16 16 0 0 0-9 29c2 2 3 4 3 7h12c0-3 1-5 3-7A16 16 0 0 0 20 4zM14 46h12M16 53h8"/></svg>').join(''),
  fan: () => '<svg viewBox="0 0 64 64"><g class="blades"><circle cx="32" cy="32" r="5"/>'
    + [0, 120, 240].map((a) => `<path transform="rotate(${a} 32 32)" d="M30 26C22 18 24 4 34 3c9 0 10 13 1 23z"/>`).join('') + '</g></svg>',
};

for (const d of DEVICES) {
  const card = document.createElement('div');
  card.className = 'device';
  card.id = `device-${d.id}`;
  card.innerHTML = `<button type="button" class="pick"><b>${d.name}</b><small></small></button>
    <div class="art">${(ART[d.icon] || (() => ''))(d)}</div>
    <div class="keys"><button type="button" data-act="up" aria-label="زوّد ${d.name}">+</button><button type="button" data-act="down" aria-label="قلل ${d.name}">−</button><button type="button" data-act="toggle" aria-label="شغّل أو اطفي ${d.name}"></button></div>`;
  card.querySelector('.pick').onclick = () => { engine.selected = d.id; select(d); };
  card.querySelector('.keys').onclick = (e) => {
    const act = e.target.dataset.act;
    if (act) command(d, act === 'toggle' ? (levels[d.id] ? 'off' : 'on') : act);
  };
  $('devices').append(card);
}

function drawDevice(d) {
  const card = $(`device-${d.id}`);
  const level = levels[d.id];
  card.querySelector('small').textContent = level === 0 ? 'مطفية' : `${level} من ${d.max}`;
  card.querySelector('[data-act=toggle]').textContent = level ? 'اطفي' : 'شغّل';
  card.querySelectorAll('.bulb').forEach((b, i) => b.classList.toggle('lit', i < level));
  const blades = card.querySelector('.blades');
  if (blades) {
    blades.classList.toggle('spin', level > 0);
    blades.style.setProperty('--turn', `${1.6 / (level || 1)}s`);
  }
}

// ---------- messages ----------
let flashTimer;
function flash(text) {
  $('flash').textContent = text;
  $('flash').classList.add('show');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => $('flash').classList.remove('show'), 1100);
}
const pickHint = DEVICES.map((d) => `${FINGER_EMOJI[d.fingers]} ${d.name}`).join('   ');
const controlHint = Object.values(CONTROLS).map((c) => `${c.emoji} ${c.label}`).join('   ');
$('hint').textContent = pickHint;

$('guide').innerHTML = `
  <li><h2>الإيد الأولى تختار</h2><ul>${DEVICES.map((d) => `<li><span>${FINGER_EMOJI[d.fingers]}</span>${d.name}</li>`).join('')}</ul></li>
  <li><h2>الإيد التانية تتحكم</h2><ul>${Object.values(CONTROLS).map((c) => `<li><span>${c.emoji}</span>${c.label}</li>`).join('')}</ul></li>`;

// ---------- actions ----------
function select(d) {
  for (const x of DEVICES) $(`device-${x.id}`).classList.toggle('selected', x === d);
  $('hint').textContent = controlHint;
  flash(d.name);
}

const NEXT = { on: (_v, max) => max, off: () => 0, up: (v, max) => Math.min(v + 1, max), down: (v) => Math.max(v - 1, 0) };
function command(d, action) {
  if (!link.send(d.id, action)) { flash('البوردة مش متصلة'); return; }
  levels[d.id] = NEXT[action](levels[d.id], d.max); // the board's own report corrects this right after
  drawDevice(d);
  flash(levels[d.id] === 0 ? `${d.name} اطفت` : `${d.name} ${levels[d.id]} من ${d.max}`);
}

const engine = new GestureEngine({
  devices: DEVICES, controls: CONTROLS, holdMs: HOLD_MS, repeatMs: REPEAT_MS,
  onSelect: select, onControl: (d, c) => command(d, c.action),
});
DEVICES.forEach(drawDevice);

const link = new BoardLink({
  url: BROKER, topic: TOPIC,
  onStatus: (s) => {
    $('status').dataset.state = s;
    $('status').textContent = { 'no-net': 'مفيش نت', 'no-board': 'البوردة مش متصلة', ready: 'البوردة متصلة' }[s];
  },
  onState: (state) => {
    for (const d of DEVICES) if (Number.isFinite(state[d.id])) { levels[d.id] = state[d.id]; drawDevice(d); }
  },
});

// ---------- speed panel: tap the status to see where time goes ----------
const ms = (v) => (v === Infinity ? 'مفيش رد' : `\u2066${Math.round(v)} ms\u2069`);
function drawSpeed() {
  link.ping();
  const { replies } = link;
  $('speed').textContent = [
    `قراءة الإيد: ${detector?.ms ? `${ms(detector.ms)} (${detector.engine})` : '…'}`,
    `كل صورة: ${ms(engine.frameMs)}`,
    `رد البوردة: ${replies.length ? `${ms(replies.at(-1))}، والأبطأ ${ms(Math.max(...replies))}` : '…'}`,
    `نسخة ${VERSION}`,
  ].join('\n');
}
let speedTimer;
$('status').onclick = () => {
  const open = $('speed').hidden;
  $('speed').hidden = !open;
  $('status').setAttribute('aria-expanded', open);
  clearInterval(speedTimer);
  if (open) { drawSpeed(); speedTimer = setInterval(drawSpeed, 1000); }
};

// ---------- loading the hand model ----------
async function download(files) {
  const got = files.map(() => 0);
  return Promise.all(files.map(async ({ url, size }, i) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    const chunks = [];
    const reader = res.body.getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) {
      chunks.push(r.value);
      got[i] += r.value.length;
      const total = files.reduce((s, f) => s + f.size, 0);
      $('go').style.setProperty('--loaded', Math.min(1, got.reduce((a, b) => a + b) / total));
    }
    return new Blob(chunks, { type: url.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream' });
  }));
}

let detector;
async function load() {
  const [wasm, model] = await download([
    { url: 'vendor/vision_wasm_internal.wasm', size: 13793926 },
    { url: 'vendor/hand_landmarker.task', size: 7819105 },
  ]);
  const made = new HandDetector({ wasm, model: new Uint8Array(await model.arrayBuffer()) });
  await made.load();
  detector = made;
}

// ---------- camera ----------
let facing = 'user';
async function openCamera() {
  video.srcObject?.getTracks().forEach((t) => t.stop());
  video.srcObject = await navigator.mediaDevices.getUserMedia({
    audio: false, video: { facingMode: facing, width: { ideal: 960 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
  });
  await video.play();
  $('stage').classList.toggle('mirror', facing === 'user');
}
const CAMERA_ERRORS = {
  NotAllowedError: 'لازم تسمح للموقع يستخدم الكاميرا من إعدادات المتصفح، وبعدين جرّب تاني.',
  NotFoundError: 'مفيش كاميرا على الجهاز ده.',
  NotReadableError: 'الكاميرا مفتوحة في برنامج تاني. اقفله وجرّب تاني.',
};
async function tryCamera() {
  $('error').textContent = '';
  if (!navigator.mediaDevices?.getUserMedia) {
    $('error').textContent = 'افتح اللينك من Chrome أو Safari.';
    return false;
  }
  try { await openCamera(); return true; } catch (e) {
    $('error').textContent = CAMERA_ERRORS[e.name] || 'الكاميرا مافتحتش. جرّب تاني.';
    return false;
  }
}

const keepAwake = () => navigator.wakeLock?.request('screen').catch(() => {});

let running = false;
$('go').onclick = async () => {
  if (!detector) { location.reload(); return; } // only reachable after a failed load
  $('go').disabled = true;
  const ok = await tryCamera();
  $('go').disabled = false;
  if (!ok) return;
  $('start').hidden = true;
  keepAwake();
  if (!running) { running = true; requestAnimationFrame(tick); }
};
$('flip').onclick = async () => {
  facing = facing === 'user' ? 'environment' : 'user';
  if (!await tryCamera()) $('start').hidden = false;
};
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && running) { keepAwake(); video.play().catch(() => {}); }
});

// ---------- main loop ----------
const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];
let lastFrame = -1;

function tick(now) {
  requestAnimationFrame(tick);
  if (video.readyState < 2 || video.currentTime === lastFrame) return;
  lastFrame = video.currentTime;

  const w = video.videoWidth;
  const h = video.videoHeight;
  const found = detector.detect(video);
  const hands = found.landmarks.map((points, i) => {
    const px = points.map((p) => ({ x: p.x * w, y: p.y * h }));
    return { side: found.handednesses[i][0].categoryName, px, gesture: classify(px, found.worldLandmarks[i]) };
  });
  engine.update(hands, now);
  draw(hands, w, h);
}

function draw(hands, w, h) {
  const dpr = Math.min(devicePixelRatio, 2);
  const cw = Math.round(canvas.clientWidth * dpr);
  const ch = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  ctx.clearRect(0, 0, cw, ch);
  const s = Math.max(cw / w, ch / h); // same maths as object-fit: cover
  const at = (p) => [(p.x - w / 2) * s + cw / 2, (p.y - h / 2) * s + ch / 2];
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const hand of hands) {
    const color = { select: '#ffc928', control: '#5b9dff' }[hand.role] || '#ffffffb0';
    ctx.strokeStyle = color;
    ctx.lineWidth = 4 * dpr;
    for (const bone of BONES) {
      ctx.beginPath();
      bone.forEach((j, i) => ctx[i ? 'lineTo' : 'moveTo'](...at(hand.px[j])));
      ctx.stroke();
    }
    if (hand.role) {
      ctx.lineWidth = 9 * dpr;
      ctx.beginPath();
      ctx.arc(...at(hand.px[9]), 46 * dpr, -Math.PI / 2, -Math.PI / 2 + hand.progress * 2 * Math.PI);
      ctx.stroke();
    }
  }
}

load().then(() => {
  $('go-label').textContent = 'افتح الكاميرا';
}).catch((e) => {
  console.error(e);
  $('error').textContent = 'التحميل ماكملش. اتأكد من النت.';
  $('go-label').textContent = 'جرّب تاني';
}).finally(() => { $('go').disabled = false; });
