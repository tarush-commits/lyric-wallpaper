'use strict';
/* The picture is a function of the song position: render(ms) can be called with any
   time, so seeking, pausing and late starts all land on the right frame. */

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const css = (name, value) => document.documentElement.style.setProperty(name, value);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const rgb = c => `rgb(${c.join(' ')})`;
const outExpo = t => t >= 1 ? 1 : 1 - Math.pow(2, -9 * clamp(t));
const inOut = t => { t = clamp(t); return t * t * t * (t * (6 * t - 15) + 10); };

// Desktop icons sit on the left, so words go on the right unless asked otherwise.
const SIDE = params.get('side') === 'left' ? 'left' : 'right';
const IN = 260, OUT = 170, CAMERA = 950;

let W = innerWidth, H = innerHeight;
let song = null, shots = [], shown = null, view = null;
let clock = { pos: 0, at: Date.now(), playing: false };
let offset = 0, duet = false, artist = true, sharp = true, everyPixel = false, scrubbing = null, sought = 0;
let mouse = [0, 0], drift = [0, 0], frozen = null, covered = false;

/* ---------- lyrics to shots ---------- */

const plain = s => s.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();

function weight(word) {
  const groups = word.toLowerCase().match(/[aeiouy]+|[^\x00-\x7f]/g);
  return 0.6 + (groups ? groups.length : 1);
}

function timeWords(line) {
  if (line.words && line.words.length) return line.words;
  const parts = line.text.split(/\s+/).filter(Boolean);
  const total = parts.reduce((n, p) => n + weight(p), 0);
  const span = Math.min((line.end - line.t) * 0.86, total * 235);
  let t = line.t;
  return parts.map(text => { const w = { t, text }; t += span * weight(text) / total; return w; });
}

function direct(lyrics, duration) {
  const lines = lyrics.filter(l => l.text.trim());
  lines.forEach((l, i) => {
    const next = lines[i + 1] ? lines[i + 1].t : duration;
    l.end = Math.min(l.end || Infinity, next, l.t + 9000);
    l.words = timeWords(l);
  });
  cast(lines);
  const seen = {};
  lines.forEach(l => { const k = plain(l.text); seen[k] = (seen[k] || 0) + 1; });
  const hook = lines.map(l => seen[plain(l.text)] > 1 && plain(l.text).length > 2);
  // one odd line inside a chorus or verse belongs with its neighbours
  for (let i = 1; i < hook.length - 1; i++) if (hook[i - 1] === hook[i + 1]) hook[i] = hook[i - 1];

  const out = [];
  let verses = 0;
  lines.forEach((l, i) => {
    const prev = out[out.length - 1];
    const gap = prev ? l.t - prev.end : Infinity;
    if (!prev || gap > 5200 || hook[i] !== prev.hook || (!hook[i] && prev.lines.length >= 8)) {
      if (prev) prev.end = Math.min(prev.end + 900, l.t);
      out.push({ t: l.t, end: l.end, hook: hook[i], lines: [l] });
    } else { prev.lines.push(l); prev.end = l.end; }
  });
  for (const s of out) {
    const pace = (s.end - s.t) / s.lines.length;
    if (s.hook) s.scene = 'poster';
    else { s.scene = verses % 2 === 0 && pace > 2600 || s.lines.length < 3 ? 'whisper' : 'conversation'; verses++; }
    if (duet && s.scene === 'whisper') s.scene = 'conversation';
    s.lines.forEach((l, i) => {
      const echo = /^\(.*\)$/.test(l.text);
      // lyric files rarely say who sings, so a duet gives each voice its own verse and shares the chorus
      l.me = l.voice ? l.voice === 2 : duet ? (s.hook ? i % 2 === 1 : (verses - 1) % 2 === 1) !== echo : echo || i % 3 === 2;
    });
    // every other line of a chorus comes loose at the end, instead of fading
    if (s.scene === 'poster') s.beats = s.lines.flatMap((l, i) => {
      const beats = posterBeats(l);
      beats.forEach(b => { b.two = duet && l.me; });
      beats.at(-1).drops = i % 2 === 1 || l.words.some(w => w.act === 'fall' || w.act === 'break');
      return beats;
    });
  }
  return out;
}

// A poster holds a few words at a time, so long lines are split where the breath is.
function posterBeats(line) {
  const n = Math.ceil(line.words.length / 5);
  const size = Math.ceil(line.words.length / n);
  const beats = [];
  for (let i = 0; i < line.words.length; i += size) beats.push({ words: line.words.slice(i, i + size) });
  beats.forEach((b, i) => { b.t = b.words[0].t; b.end = beats[i + 1] ? beats[i + 1].words[0].t : line.end; });
  return beats;
}

function pickFace(meta, lyrics, duration) {
  const chars = lyrics.reduce((n, l) => n + l.text.length, 0);
  const pace = chars / Math.max(duration / 1000, 1);
  if (pace > 13) return 'heavy';
  return meta.palette.dark ? 'sharp' : pace > 8.5 ? 'heavy' : 'soft';
}

/* ---------- layout ---------- */

const ruler = document.createElement('canvas').getContext('2d');
const mirror = x => SIDE === 'right' ? x : 1 - x;

// The largest part of the screen without desktop icons. Everything meant to be read stays inside it.
let icons = [], desk = [0, 0, 1, 1];
let S = { l: 0, t: 0, r: W, b: H };

function clearing() {
  const nx = 96, ny = 54, taken = new Uint8Array(nx * ny);
  const [dl, dt, dr, db] = desk;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++)
    if (x + 1 <= dl * nx || x >= dr * nx || y + 1 <= dt * ny || y >= db * ny) taken[y * nx + x] = 1;
  for (const [l, t, r, b] of icons)
    for (let y = Math.max(0, Math.floor(t * ny)); y < Math.min(ny, b * ny); y++)
      for (let x = Math.max(0, Math.floor(l * nx)); x < Math.min(nx, r * nx); x++) taken[y * nx + x] = 1;
  const high = new Array(nx).fill(0);
  let best = [0, 0, 0, nx, ny];
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) high[x] = taken[y * nx + x] ? 0 : high[x] + 1;
    for (let x = 0; x < nx; x++) for (let low = ny, k = x; k < nx && high[k]; k++) {
      low = Math.min(low, high[k]);
      const area = Math.min(k - x + 1, low * 2.4) * low;   // a thin strip is no use for words
      if (area > best[0]) best = [area, x, y - low + 1, k + 1, y + 1];
    }
  }
  const [, l, t, r, b] = best;
  // a desktop packed with icons has no clearing left, so then the words go where they always went
  const room = (r - l) / nx > 0.36 && (b - t) / ny > 0.42;
  S = room ? { l: l / nx * W, t: t / ny * H, r: r / nx * W, b: b / ny * H } : { l: 0, t: 0, r: W, b: H };
  const u = Math.min(W / 100, (S.r - S.l) / 80, (S.b - S.t) / 32);
  css('--u', u + 'px');
  $('dock').style.top = S.b - 5.6 * u + 'px';
  css('--cx', (S.l + S.r) / 2 + 'px');
  css('--cy', Math.min(Math.max(0.47 * H, S.t + 15.4 * u), S.b - 16 * u) + 'px');
}
// Distances below are measured from the subject's side of the screen.
const from = () => SIDE === 'right' ? S.l : W - S.r;
const until = () => { const v = SIDE === 'right' ? S.r : W - S.l; return v > 0.97 * W ? 0.95 * W : v - 0.008 * W; };

// Lyrics scenes bring the artist out of the card and onto the stage.
const onStage = scene => scene === 'divine' || scene === 'poster' || scene === 'conversation';

// Where the camera puts the subject, as a shift of the whole picture.
function cameraFor(scene) {
  const [a, b] = song.meta.box, mid = (a + b) / 2;
  if (!onStage(scene)) return 0;
  // it may stand partly under the icons, but leaves the clearing to the words
  const want = Math.min(scene === 'conversation' ? 0.31 : 0.33, Math.max(from() / W + (b - a) * 0.22, 0.26));
  return mirror(from() > 0.03 * W ? want : scene === 'conversation' ? 0.31 : 0.33) - mid;
}

const PEEK = 0.075;   // how far the record looks out from behind a print

// Free space beside the subject between two heights, both in px.
function edge(shift, top, bottom) {
  // with the artist away the words have the whole clearing
  if (!artist) return Math.max(0.1 * W, from() + 0.008 * W);
  const o = song.meta.outline, n = o.length;
  let far = null;
  for (let i = Math.max(0, Math.floor(top / H * n)); i < Math.min(n, Math.ceil(bottom / H * n)); i++) {
    if (!o[i]) continue;
    const x = SIDE === 'right' ? o[i][1] + shift : 1 - (o[i][0] + shift);
    far = far === null ? x : Math.max(far, x);
  }
  if (song.meta.kind === 'print' && far !== null) far += PEEK;
  return Math.max((far === null ? 0.1 : far) * W, 0.1 * W, from() + 0.008 * W);
}

function measure(text, face) {
  const el = document.createElement('div');
  el.className = 'row ' + face;
  el.style.cssText = 'font-size:200px;visibility:hidden';
  el.textContent = text;
  $('behind').append(el);
  const w = el.offsetWidth / 200;
  el.remove();
  return w;
}

function splits(words, n) {
  if (n === 1) return [[words]];
  const all = [];
  for (let i = 1; i <= words.length - n + 1; i++)
    for (const rest of splits(words.slice(i), n - 1)) all.push([words.slice(0, i), ...rest]);
  return all;
}

const FONT = { heavy: '800 200px Archivo', sharp: 'italic 560 200px Bodoni', soft: '640 200px Bricolage' };

// Height of the letters themselves, above and below the baseline, in em.
function ink(text, face) {
  ruler.font = FONT[face] + ', "Nirmala UI", "Yu Gothic UI", "Malgun Gothic", sans-serif';
  const m = ruler.measureText(face === 'heavy' ? text.toUpperCase() : text);
  return { up: m.actualBoundingBoxAscent / 200, down: Math.max(0, m.actualBoundingBoxDescent / 200),
    // how far slanted letters lean out past the side that faces the artist
    out: Math.max(0, SIDE === 'right' ? m.actualBoundingBoxLeft : m.actualBoundingBoxRight - m.width) / 200,
    // where a line-height of 1 puts the baseline
    base: 0.5 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 400 };
}

// How far the words stay from the artist: enough that breathing and following the pointer never close the gap.
const AIR = 0.03;

function fitPoster(words, face, maxRows = 3, split = null, prize = null) {
  const shift = cameraFor('poster'), top = Math.max(0.15 * H, S.t + 0.05 * H), bottom = Math.min(0.84 * H, S.b - 0.05 * H), end = until();
  let best = null;
  for (let n = 1; n <= Math.min(split ? 9 : maxRows, words.length); n++) for (const rows of splits(words, n)) {
    if (split && split.reduce((a, b) => a + b, 0) === words.length && rows.map(r => r.length).join() !== split.join()) continue;
    const texts = rows.map(r => r.map(w => w.text).join(' '));
    const wide = texts.map(t => measure(t, face)), inks = texts.map(t => ink(t, face));
    const tall = inks.map(k => k.up + k.down);
    const start = (i, y, h) => edge(shift, y - 0.02 * H, y + h + 0.02 * H) + (song.meta.kind === 'scene' ? 0 : AIR * W) + inks[i].out * sizes[i];
    let sizes = rows.map(() => H * 0.2), tops = [], lefts = [];
    for (let pass = 0; pass < 9; pass++) {
      const gap = 0.022 * H;
      let sum = sizes.reduce((a, s, i) => a + s * tall[i], 0) + gap * (n - 1);
      if (sum > bottom - top) { const k = (bottom - top) / sum; sizes = sizes.map(s => s * k); sum = bottom - top; }
      let y = top + (bottom - top - sum) * 0.42;
      rows.forEach((_, i) => {
        const h = sizes[i] * tall[i];
        tops[i] = y; lefts[i] = start(i, y, h);
        const want = Math.min((end - lefts[i]) / wide[i], n > 1 ? H * 0.4 : H * 0.46);
        sizes[i] = pass ? (sizes[i] + want) / 2 : want;
        y += h + gap;
      });
    }
    // sizes settled last, so stack once more with the final heights
    const air = 0.026 * H, room = bottom - top - air * (n - 1);
    const k = Math.min(1, room / sizes.reduce((a, v, i) => a + v * tall[i], 0));
    sizes = sizes.map(v => v * k);
    let y = top + (room - sizes.reduce((a, v, i) => a + v * tall[i], 0)) * 0.42;
    sizes.forEach((v, i) => {
      tops[i] = y;
      // rows that moved meet another part of the outline
      lefts[i] = start(i, y, v * tall[i]);
      sizes[i] = Math.min(v, (end - lefts[i]) / wide[i]);
      y += v * tall[i] + air;
    });
    const area = rows.reduce((a, _, i) => a + wide[i] * sizes[i] * sizes[i], 0);
    const uneven = Math.max(...sizes) / Math.min(...sizes);
    // a word that matters earns a row of its own
    const score = area / (1 + Math.max(0, uneven - 2.4)) * (prize && prize.size && rows.some(r => r.every(w => prize.has(w))) ? 1.7 : 1);
    if (!best || score > best.score) best = { score, rows, sizes: [...sizes], tops: [...tops], lefts: [...lefts], wide, inks };
  }
  return best;
}

/* ---------- building and drawing ---------- */

function posterRows(fit, face) {
  return fit.rows.flatMap((row, i) => {
    const el = document.createElement('div');
    el.className = 'row ' + face + (fit.two ? ' two' : '');
    const x = SIDE === 'right' ? fit.lefts[i] : W - fit.lefts[i] - fit.wide[i] * fit.sizes[i];
    el.style.fontSize = fit.sizes[i] + 'px';
    el.style.transform = `translate(${x}px,${fit.tops[i] - (fit.inks[i].base - fit.inks[i].up) * fit.sizes[i]}px)`;
    const spans = row.map((w, j) => {
      const s = document.createElement('span');
      s.className = 'w'; s.textContent = w.text;
      if (j) el.append(' ');
      el.append(s);
      return { el: s, t: w.t, act: w.act, size: fit.sizes[i] };
    });
    $('behind').append(el);
    magnet.adopt(el, spans);
    return spans;
  });
}

function wordSpans(el, words) {
  return words.map((w, i) => {
    const s = document.createElement('span');
    s.className = 'w'; s.textContent = w.text;
    if (i) el.append(' ');
    el.append(s);
    return { el: s, t: w.t, act: w.act, size: parseFloat(getComputedStyle(el).fontSize) };
  });
}

function drawWord(w, ms, end, rise = 0.16) {
  if (w.gone) { w.el.style.opacity = 0; return false; }
  const a = outExpo((ms - w.t + 60) / IN), z = clamp((ms - end + OUT) / OUT), css = w.el.style;
  const p = w.act && ms > w.t + 200 ? pose(w.act, ms - w.t - 200, w.size, w.wide ||= w.el.offsetWidth) : null;
  css.opacity = a * (1 - z) * (p && p.opacity !== undefined ? p.opacity : 1);
  css.transform = p && p.transform || (a < 1 ? `translateY(${(1 - a) * w.size * rise}px)` : 'none');
  css.transformOrigin = p && p.origin || '';
  const blur = (a < 0.98 ? (1 - a) * Math.min(14, w.size * 0.06) : 0) + (p && p.blur || 0);
  css.filter = blur > 0.05 ? `blur(${blur}px)` : 'none';
  css.clipPath = p && p.clip || 'none';
  if (w.act === 'break') {
    w.el.classList.toggle('crack', !!p);
    if (p) { w.el.dataset.text = w.el.textContent; css.setProperty('--c', p.crack); }
  }
  // the last breath of a word coming in is too small to need every frame
  return (a > 0 && a < 0.97) || (z > 0 && z < 1) || !!(p && p.busy);
}

// Things only come loose while the song runs, not when somebody jumps around in it.
const flowing = () => frozen || (clock.playing && !scrubbing && Date.now() - sought > 700);

const scenes = {
  poster(shot) {
    let beat = null, spans = [];
    const loosen = () => { if (beat && beat.drops && flowing()) {
      // the last words let go, about a dozen letters; more would bury the next line
      const loose = [];
      for (const w of spans.filter(w => !w.gone).reverse()) if (!loose.length || loose.join('').length + w.el.textContent.length <= 12) loose.push(w.el.textContent) && (w.loose = true); else break;
      debris.letters(spans.filter(w => w.loose).map(w => w.el));
    } };
    const draw = ms => {
      const now = shot.beats.findLast(b => ms >= b.t - 60) || shot.beats[0];
      if (now !== beat) {
        if (beat && now.t >= beat.t) loosen();
        beat = now;
        $('behind').replaceChildren();
        beat.fit ||= fitPoster(beat.words, song.face);
        beat.fit.two = beat.two;
        spans = posterRows(beat.fit, song.face);
      }
      return spans.map(w => drawWord(w, ms, beat.drops && flowing() ? Infinity : beat.end, 0.12)).some(Boolean);
    };
    draw.leave = loosen;
    draw.poke = el => { const w = spans.find(s => s.el === el); if (w && !w.gone) { debris.letters([el]); w.gone = true; } };
    return draw;
  },

  conversation(shot) {
    const shift = cameraFor('conversation');
    const free = edge(shift, 0.3 * H, 0.86 * H), alone = Math.min(until() - free, 0.6 * W);
    const start = artist ? clamp(free + 0.03 * W, 0.3 * W, until() - 0.3 * W) : (free + until() - alone) / 2;
    const width = artist ? until() - start : alone, floor = Math.min(0.83 * H, S.b - 0.05 * H), gap = 0.016 * H;
    css('--col', width * 0.86 + 'px');
    const items = shot.lines.map((l, i) => {
      const el = document.createElement('div');
      el.className = 'bubble ' + (l.me ? 'me' : 'them');
      const spans = wordSpans(el, l.words);
      $('front').append(el);
      magnet.adopt(el, spans);
      // close the bubble around wrapped text
      const lines = [...spans.map(w => w.el.getBoundingClientRect())];
      const inner = Math.max(...lines.map(b => b.right)) - Math.min(...lines.map(b => b.left));
      const pad = parseFloat(getComputedStyle(el).paddingLeft);
      el.style.width = Math.ceil(inner + 2 * pad) + 1 + 'px';
      const w = el.offsetWidth, near = SIDE === 'right' ? start : W - until();
      el.style.left = (l.me ? near + width - w : near) + 'px';
      el.dataset.t = l.t;
      // in a duet the other one is seen typing before the line is sung
      const quiet = i ? l.t - shot.lines[i - 1].t : 1500, lead = duet ? clamp(quiet * 0.45, 90, 900) : 90;
      let dots = null;
      if (lead > 350) { dots = document.createElement('span'); dots.className = 'dots'; dots.append(...[0, 1, 2].map(() => document.createElement('i'))); el.append(dots); }
      return { el, l, spans, lead, dots, h: el.offsetHeight };
    });
    const draw = ms => {
      let moving = false;
      const leave = flowing() ? 0 : clamp((ms - shot.end + 260) / 260);
      let below = 0;
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i], a = outExpo((ms - it.l.t + it.lead) / 420);
        if (a <= 0) { it.el.style.visibility = 'hidden'; continue; }
        const y = floor - below - it.h;
        below += (it.h + gap) * a;
        const age = clamp((y - 0.2 * H) / (0.16 * H));
        it.el.style.visibility = age > 0 ? 'visible' : 'hidden';
        it.el.style.opacity = Math.min(1, a * 1.6) * age * (1 - leave);
        it.el.style.transform = `translateY(${y + (1 - a) * 18}px) scale(${0.94 + 0.06 * a})`;
        if (it.dots) {
          const typing = ms < it.l.t - 70;
          it.dots.style.display = typing ? '' : 'none';
          if (typing) { moving = true; [...it.dots.children].forEach((d, k) => { d.style.transform = `translateY(${-0.22 * Math.max(0, Math.sin(ms / 130 - k * 0.9))}em)`; }); }
        }
        if (it.spans.map(w => drawWord(w, ms, Infinity, 0.22)).some(Boolean) || a < 1) moving = true;
      }
      return moving || (leave > 0 && leave < 1);
    };
    draw.leave = () => { if (flowing()) items.filter(i => i.el.style.visibility === 'visible' && i.el.style.opacity > 0.5).forEach(i => debris.whole(i.el)); };
    return draw;
  },

  whisper(shot) {
    let line = null, spans = [];
    return ms => {
      const now = shot.lines.findLast(l => ms >= l.t - 60) || shot.lines[0];
      if (now !== line) {
        line = now;
        $('line').replaceChildren();
        spans = wordSpans($('line'), line.words);
        magnet.adopt($('line'), spans);
      }
      return spans.map(w => drawWord(w, ms, line.end, 0.3)).some(Boolean);
    };
  },

  divine: () => () => true,   // drawn in render(), so it can fade

  idle: () => () => false,
};

const mmss = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function drawCard(ms) {
  const at = clamp(ms, 0, song.duration), on = clock.playing || frozen;
  for (const box of [$('time'), $('dock')]) {
    const [past, left] = box.querySelectorAll('span');
    past.textContent = mmss(at);
    left.textContent = '-' + mmss(song.duration - at);
    box.querySelector('.scrub b').style.transform = `scaleX(${song.duration ? at / song.duration : 0})`;
  }
  document.querySelectorAll('.pause').forEach(e => { e.style.display = on ? '' : 'none'; });
  document.querySelectorAll('.play').forEach(e => { e.style.display = on ? 'none' : ''; });
}

// Slow values that glide to a new target: the camera and the quiet parts of the frame.
const glides = {};
function glide(name, to, wall, time) {
  const g = glides[name] ||= { from: to, to, at: -1e9 };
  const now = () => g.from + (g.to - g.from) * inOut((wall - g.at) / time);
  if (to !== g.to) { g.from = now(); g.to = to; g.at = wall; }
  if (wall - g.at < time) glide.busy = true;
  return now();
}

// The camera leaves early, so the subject has made room before the first word.
function framing(ms) {
  if (!clock.playing && !frozen && !scrubbing) return 'idle';
  const next = shots.find(s => s.t > ms);
  if (next && ms >= next.t - (onStage(next.scene) ? 750 : 250)) return next.scene;
  return shown ? shown.scene : 'idle';
}

function render(ms, wall) {
  if (!song) return false;
  const resting = !clock.playing && !frozen && !scrubbing;   // paused: back to the card
  const shot = resting ? null : shots.find(s => ms >= s.t - 700 && ms < s.end) || null;
  if (shot !== shown || !view) {
    const scene = shot ? shot.scene : 'idle';
    if (view && view.leave && shown && ms >= shown.end - 60 && ms < shown.end + 600) view.leave();
    shown = shot;
    $('behind').replaceChildren(); $('front').replaceChildren(); $('line').replaceChildren();
    view = scenes[scene](shot);
    document.body.dataset.scene = scene;
  }
  const moving = view(ms), scene = shown ? shown.scene : 'idle';
  glide.busy = false;
  const x = glide('camera', cameraFor(framing(ms)), wall, CAMERA) * W, [dx, dy] = drift;
  const kind = song.meta.kind || 'figure', t = wall / 1000;
  // breathing moves the whole cut-out as one piece, so the photo itself is never bent
  const breath = kind === 'figure' ? 0.0034 * Math.sin(t * 1.35) : 0, thump = sound.kick;
  const turn = kind === 'print' ? ` perspective(${W}px) rotateY(${dx * 9 + Math.sin(t * 0.4) * 1.5}deg) rotateX(${-dy * 6}deg)` : '';
  $('subject').style.transformOrigin = kind === 'print' ? `${(song.meta.box[0] + song.meta.box[1]) * 50}% 48%` : '50% 100%';
  $('subject').style.transform = `translate3d(${x + dx * 20}px,${dy * 7 + 7}px,0)${turn} scale(${kind === 'print' ? 1 + thump * 0.012 : 1.025 + breath + thump * 0.006})`;
  $('sheen').style.transformOrigin = $('subject').style.transformOrigin;
  $('sheen').style.transform = $('subject').style.transform;
  // a band of light crosses the artist now and then, and costs nothing in between
  const band = ((t / 17) % 1) * 4 - 1.5 + dx * 0.36, [bl, br] = song.meta.box, crossing = band > bl - 0.36 && band < br + 0.36 && artist;
  $('sheen').style.visibility = crossing ? 'visible' : 'hidden';
  if (crossing) $('sheen').firstElementChild.style.transform = `translate3d(${(band - 0.5) * 100}%,0,0)`;
  if (kind === 'scene') {
    // bending pixels by depth would bend a face too, so a scene with people in it only moves as a whole
    const sway = song.meta.faces ? [0, 0] : [dx * 0.016 + Math.sin(t * 0.33) * 0.0035, dy * 0.011 + Math.cos(t * 0.27) * 0.002];
    for (const [id, d] of [['land', land], ['near', near]]) { if (id === 'land' && document.body.classList.contains('whole')) continue; $(id).style.transform = `translate3d(${x + dx * 8}px,${dy * 4 + 5}px,0) scale(1.03)`; $(id).style.transformOrigin = '50% 100%';
      d.draw(...sway, [(x + dx * 8) / W - 0.015, (dy * 4 + 5 - 0.03 * H) / W, 1.03, 1.03 * H / W], song.meta.faces ? 0 : BEND); }
  }
  if (kind === 'print') {
    const s = 0.33 * W, cx = SIDE === 'right' ? song.meta.box[1] * W + PEEK * W - s / 2 : song.meta.box[0] * W - PEEK * W + s / 2;
    Object.assign($('disc').style, { width: s + 'px', height: s + 'px', left: cx - s / 2 + 'px', top: 0.48 * H - s / 2 + 'px',
      transform: `translate3d(${x + dx * 12}px,${dy * 5}px,0) rotate(${(ms * 0.2) % 360}deg)` });
  }
  const whole = document.body.classList.contains('whole');
  for (const id of ['edge', 'shade']) { $(id).style.transform = $('subject').style.transform; $(id).style.transformOrigin = $('subject').style.transformOrigin; }
  $('backdrop').style.transform = `translate3d(${x * 0.94 - dx * 16}px,${-dy * 8}px,0)`;
  const here = glide('artist', artist ? 1 : 0, wall, 800);
  if (!whole && far) {
    const onset = $('card').style.visibility === 'hidden' ? 1 : clamp(1 - $('card').style.opacity);   // the card keeps the backdrop it has always had
    const s = wall / 23000, big = 1 + sound.bass * 0.22 + thump * 0.1;
    far.draw(0, 0, [(x * 0.94 - dx * 16) / W - 0.28, (-dy * 8 - 0.03 * H) / W, 1.56, 1.06 * H / W], BEND,
      [0.5 + (Math.sin(s) * 0.16 + dx * 0.05) * 1.4, (0.5 + (Math.cos(s * 0.7) * 0.09 - 0.08) * 1.4) * H / W, 0.532 * big, 0.644 * big * H / W, ...song.meta.palette.light.map(v => v / 255), Math.min(1, 0.16 + sound.bass * 0.34 + thump * 0.3)], (1 - here) * onset);
  }
  // over a scene with people in it the light on the waves stays faint
  shine(kind === 'scene' && song.meta.faces ? 0.4 : 1);
  $('behind').style.transformOrigin = `${(S.l + S.r) / 2}px ${(S.t + S.b) / 2}px`;
  $('behind').style.transform = `perspective(${W}px) translate3d(${-dx * 7}px,${-dy * 4}px,0) rotateY(${dx * 2.2}deg) rotateX(${-dy * 1.6}deg) scale(${1 + thump * 0.026})`;
  $('front').style.transform = `translate3d(${dx * 7}px,${dy * 4 - thump * 3}px,0)`;
  if (!whole) dust(wall, rgb(song.meta.palette.light));
  const d = song.divine; let lone = here;
  if (d) {
    const there = glide('divine', scene === 'divine' ? 1 : 0, wall, 1300), set = (id, on, show) => { $(id).style.display = on ? 'block' : 'none'; $(id).style.opacity = show; };
    set('divine', there > 0 && !d.film, there); set('film', there > 0 && d.film, there);
    document.body.classList.toggle('whole', there > 0.999); document.body.classList.toggle('rolling', there > 0.999 && !!d.film);
    // in a film the artist is part of the picture, so that its light reaches the photo too; under the finale poster the photo comes out again
    let mine = here;
    if (d.film) {
      const q = d.curtain(ms), out = d.inside ? glide('out', d.poster && ms > d.until - 700 ? 1 : 0, wall, 600) : 1, xs = kind === 'scene' ? [(x + dx * 8) / W, (dy * 4 + 5) / H, 1.03, 1.03] : [(x + dx * 20) / W, (dy * 7 + 7) / H, 1.025 + breath + thump * 0.006, 1.025 + breath + thump * 0.006];
      d.body = d.inside ? xs : null; d.here = here; d.out = out; mine = here * q.guest * Math.max(clamp((1 - there) * 2.5), out);
    }
    lone = mine;
    set('edge', there > 0 && d.edged && mine > 0, there * mine);
    if (there > 0) d.draw(ms);
    if (d.film) {
      set('mist', there > 0 && mine > 0 && d.veil && d.veil.show > 0.02, there * mine * (d.veil ? d.veil.show : 0)); if (d.veil) css('--air', d.veil.colour);
      const lit = there > 0.99 ? `saturate(${d.veil.colours}) brightness(${(d.veil.light + d.veil.flash * 0.22).toFixed(2)})` : ''; if ($('subject').style.filter !== lit) $('subject').style.filter = lit;
      if (there < 1) $('sheet').style.display = 'none';
    }
    const over = there > 0.99 ? d.over : { filter: '', transform: '' };
    if ($('stage').style.filter !== over.filter) $('stage').style.filter = over.filter;
    $('stage').style.transform = over.transform;
  } else if (document.body.classList.contains('whole') || $('divine').style.display === 'block' || $('film').style.display === 'block') {
    for (const id of ['divine', 'film', 'edge', 'mist', 'sheet']) $(id).style.display = 'none';
    document.body.classList.remove('whole', 'rolling'); $('stage').style.filter = $('stage').style.transform = '';
  }
  Rain.step(wall, !!song.divine || whole || lite);
  const stage = glide('stage', onStage(framing(ms)) ? 1 : 0, wall, 620);
  const seen = clamp(stage * 1.8 - 0.5) * lone;
  for (const id of ['subject', 'near', 'land', 'disc', 'shade']) { $(id).style.opacity = seen; $(id).style.visibility = seen > 0 ? 'visible' : 'hidden'; }
  $('sheen').style.opacity = 0.5 * seen;
  $('card').style.opacity = 1 - clamp(stage * 1.7);
  $('card').style.transform = `perspective(${W}px) translate3d(${x * 0.45 + dx * 10}px,${dy * 6}px,0) rotateY(${dx * 5}deg) rotateX(${-dy * 5}deg) scale(${1 - stage * 0.05 + thump * 0.008})`;
  $('dock').style.opacity = $('dock').classList.contains('close') ? clamp(stage * 2 - 1) : 0;   // unseen until the pointer comes to it
  $('dock').style.visibility = stage > 0.5 ? 'visible' : 'hidden';
  $('card').style.visibility = stage < 1 ? 'visible' : 'hidden';
  const talk = glide('talk', scene === 'whisper' ? 1 : 0, wall, 420);
  $('controls').style.opacity = 1 - talk;
  $('controls').style.visibility = talk < 1 ? 'visible' : 'hidden';
  drawCard(ms);
  return moving || glide.busy;
}

/* ---------- data in ---------- */

const lum = c => c.map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  .reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const bestOn = (bg, ...c) => c.reduce((a, b) => ratio(b, bg) > ratio(a, bg) ? b : a);

const BEND = 0.02;   // how far the waves pull the picture, in screen widths
let asked = 0, plainLyrics = '[]', far = null, land = null, near = null;
/** Draws the white paper edge and the hard shadow of a cut-out artist, once per song. */
async function paperEdge(data, soft) {
  if ((data.meta.kind || 'figure') !== 'figure') return false;
  const im = new Image(); im.src = data.subject; await im.decode();
  const c = $('edge'), w = c.width = im.naturalWidth, g = c.getContext('2d'), u = w / 100; c.height = im.naturalHeight;
  g.filter = soft ? `drop-shadow(0 0 ${1.6 * u}px rgb(0 0 0 / .55)) drop-shadow(0 0 ${.25 * u}px rgb(0 0 0 / .5))` : `drop-shadow(${.16 * u}px 0 0 #fffdf2) drop-shadow(${-.16 * u}px 0 0 #fffdf2) drop-shadow(0 ${-.16 * u}px 0 #fffdf2) drop-shadow(${.5 * u}px ${.4 * u}px 0 rgb(0 0 0 / .45))`;
  g.drawImage(im, 0, 0);
  return true;
}

/** The cover's own background still clings to the rim of the cut-out. In front of another scene that rim is taken off:
    a pixel or two of the outline, and the old colour out of the few beside it. The photo inside it stays as it is. */
async function cleanRim(data) {
  const im = new Image(); im.src = data.subject; await im.decode();
  const w = im.naturalWidth, h = im.naturalHeight, r = Math.max(2, w / 480), [c, m] = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; });
  const g = c.getContext('2d', { willReadFrequently: true }), q = m.getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0); q.filter = `blur(${r}px)`; q.drawImage(im, 0, 0);
  const pic = g.getImageData(0, 0, w, h), d = pic.data, soft = q.getImageData(0, 0, w, h).data, old = data.meta.palette.base, sum = old[0] + old[1] + old[2] + 1;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3] || soft[i + 3] > 253) continue;
    const a = soft[i + 3] / 255, near = clamp((1 - a) * 3.2), all = d[i] + d[i + 1] + d[i + 2] + 1;
    // how much this pixel looks like the old background
    const like = clamp(1.75 - 4 * (Math.abs(d[i] / all - old[0] / sum) + Math.abs(d[i + 1] / all - old[1] / sum) + Math.abs(d[i + 2] / all - old[2] / sum))) * near, grey = all / 3 * 0.62;
    for (let k = 0; k < 3; k++) d[i + k] += (grey - d[i + k]) * like;
    d[i + 3] *= clamp((a - 0.58) / 0.3);
  }
  g.putImageData(pic, 0, 0);
  return URL.createObjectURL(await new Promise(done => c.toBlob(done, 'image/webp', 0.95)));
}

/** Puts a song's Divinity score on stage. A score with anything wrong in it is left out, and the song plays as usual. */
async function perform(data) {
  const old = data.divine, turn = data.staging = {};
  data.divine = null;
  if (old && old.film) old.film.close();
  if (!data.score) return;
  try {
    if (typeof data.score === 'string') data.score = await (await fetch(data.score)).json();
    if (data.score.film && losses > 2) { if (app) tell('error', 'no film for now: the graphics were lost too often'); return; }
    const lines = shots.flatMap(s => s.lines);
    if (!lines.length) return;
    data.hooks = [];
    // a build-up is often repeated too; the chorus itself starts with one of the lines that come back most
    const times = {};
    for (const l of lines) times[plain(l.text)] = (times[plain(l.text)] || 0) + 1;
    const most = Math.max(...Object.values(times));
    for (const l of lines) {
      // the first sixth of a song only introduces it, even when it opens with the chorus
      if (most < 2 || l.t < data.duration * 0.15 || times[plain(l.text)] < most * 0.6) continue;
      const last = data.hooks.at(-1);
      if (last && l.t - last.end < 20000) last.end = l.end; else data.hooks.push({ t: l.t, end: l.end });
    }
    const d = await Divine.stage(data.score, lines, data), stale = () => song !== data || data.staging !== turn;
    // the song may have changed while its world was being set up: then nobody needs it, and nothing is wrong with it
    if (stale()) { if (d.film) d.film.close(); return; }
    data.divine = d;
    const edged = await paperEdge(data, !!d.film), clean = d.film && edged ? await cleanRim(data) : null;
    if (d.film) {
      const kind = data.meta.kind || 'figure', photo = kind === 'figure' ? clean || data.subject : kind === 'scene' ? data.near : null;
      if (photo) { const im = new Image(); im.src = photo; await im.decode(); if (!stale()) { d.film.dress(im); d.inside = true; } }
    }
    if (stale()) { if (clean) URL.revokeObjectURL(clean); return; }
    d.edged = edged; data.clean = clean;
    $('subject').style.backgroundImage = `url("${clean || data.subject}")`;
    if (app) tell('score', '');
    shots = [{ t: -1e9, end: Infinity, scene: 'divine', lines }];
    // the app window shows the song's scenes and choruses too: names and moments only
    if (app) tell('reel', { title: data.title, film: !!d.film, shots: d.film ? data.score.film.shots.map((s, i) => [s.plate, i ? d.moment(s.at) : 0]).filter(s => s[1] < 1e9).sort((a, b) => a[1] - b[1]) : [], drops: data.hooks.map(h => [h.t, h.end]) });
  } catch (e) { if (song !== data || data.staging !== turn) return; if (app) { tell('error', 'divinity: ' + e.message); if (!mending && !e.graphics && !/^film:/.test(e.message) && !(Film.gl && Film.gl.isContextLost())) tell('score', e.message); } else console.error(e); }
}

async function setSong(data, turn = ++asked) {
  const p = data.meta.palette, pictures = {};
  await Promise.all(['backdrop', 'subject', 'cover', 'near', 'depth'].filter(k => data[k]).map(k => { const i = pictures[k] = new Image(); i.src = data[k]; return i.decode(); }));
  if (turn !== asked) return;   // a newer song arrived while the pictures loaded
  if (song && song.backdrop !== data.backdrop) {
    // the new song's colour washes over the old world, then clears
    const veil = $('veil'), wash = rgb(p.base);
    veil.style.background = wash;
    if (!frozen) await veil.animate({ opacity: [0, 1] }, { duration: 420, easing: 'ease-in', fill: 'forwards' }).finished;
    if (turn !== asked) return;
    if (!frozen) veil.animate({ opacity: [1, 0] }, { duration: 900, easing: 'ease-out', fill: 'forwards' });
  }
  const same = song && song.title === data.title && song.backdrop === data.backdrop;
  if (song && song !== data && song.divine && song.divine.film) { song.divine.film.close(); song.divine = null; if (song.clean) URL.revokeObjectURL(song.clean); }
  song = data;
  song.face = params.get('face') || pickFace(data.meta, data.lyrics || [], data.duration);
  plainLyrics = JSON.stringify(data.lyrics || []);
  shots = direct(JSON.parse(plainLyrics), data.duration);
  shown = null; view = null;
  if (!same) for (const k in glides) delete glides[k];
  glides.divine = { from: 0, to: 0, at: -1e9 };   // a song's own world always comes in softly
  for (const k of ['base', 'deep', 'light', 'accent', 'ink']) css('--' + k, rgb(p[k]));
  css('--art', data.meta.art || 1);
  const them = p.dark ? p.light : p.deep;
  let me = p.accent;
  if (ratio(me, p.base) < 1.35) me = p.ink;
  document.body.dataset.kind = data.meta.kind || 'figure';
  css('--them', rgb(them)); css('--themInk', rgb(bestOn(them, p.light, p.deep)));
  css('--me', rgb(me)); css('--meInk', rgb(bestOn(me, p.light, p.deep)));
  $('still').style.backgroundImage = $('backdrop').style.backgroundImage = `url("${data.backdrop}")`;
  $('subject').style.backgroundImage = `url("${data.subject}")`;
  far ||= new Diorama($('backdrop'), 1728);
  far.load(pictures.backdrop, quiet(pictures.backdrop, p.base, data.meta.kind === 'scene' ? 0.4 : 0.74));
  trail.dress(data.title || '', data.meta, pictures.cover, (data.lyrics || []).map(l => l.text).join(' '), song.face, data.artist);
  Rain.dress(data, pictures);
  if (data.near) {
    land ||= new Diorama($('land')); near ||= new Diorama($('near'));
    land.load(pictures.subject, pictures.depth); near.load(pictures.near, pictures.depth);
  }
  $('sheen').style.webkitMaskImage = `url("${data.subject}")`;
  $('disc').firstElementChild.style.backgroundImage = `url("${data.cover}")`;
  const alt = [p.accent, them, me].find(c => ratio(c, p.base) > 2.3 && ratio(c, p.ink) > 1.25) || them;
  css('--alt', rgb(alt));
  $('subject').style.filter = '';
  shadow(pictures.subject, !data.meta.depth && (data.meta.kind || 'figure') === 'figure');
  $('art').style.backgroundImage = `url("${data.cover}")`;
  $('source').textContent = data.source || 'Now playing';
  document.querySelector('#info h1').textContent = data.title || '';
  document.querySelector('#info h2').textContent = data.artist || '';
  // the song shows in its usual dress first; its own world comes in over it
  settled = performance.now();
  await perform(data);
  settled = performance.now();
  if (turn !== asked) return;
  shown = null; view = null; stir();
}

/** The backdrop still shows where the artist stood. With the artist away, this one takes its place: the same colours, spread out. */
function quiet(im, base, much) {
  const c = document.createElement('canvas'), w = c.width = 320, h = c.height = Math.round(320 * im.naturalHeight / im.naturalWidth), g = c.getContext('2d');
  g.filter = 'blur(26px)'; g.drawImage(im, -60, -60, w + 120, h + 120); g.filter = 'none';
  g.globalAlpha = much; g.fillStyle = rgb(base); g.fillRect(0, 0, w, h);
  return c;
}

/** The soft shadow of a cut-out artist, drawn once and small, instead of worked out anew for every frame. */
function shadow(im, wanted) {
  const c = $('shade'), w = c.width = 480, h = c.height = Math.round(480 * im.naturalHeight / im.naturalWidth), g = c.getContext('2d');
  if (!wanted) return;
  // only the shadow itself: the artist is drawn far outside the canvas
  g.shadowColor = 'rgb(0 0 0 / .38)'; g.shadowBlur = 0.068 * h; g.shadowOffsetX = 2 * w; g.shadowOffsetY = 0.022 * h;
  g.drawImage(im, -2 * w, 0, w, h);
}

function grain() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), d = g.createImageData(256, 256);
  let s = 7;
  for (let i = 0; i < d.data.length; i += 4) {
    s = (s * 16807) % 2147483647;
    const v = (s & 255) - 128;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v > 0 ? 255 : 0; d.data[i + 3] = v > 0 ? v * 0.05 : -v * 0.1;
  }
  g.putImageData(d, 0, 0);
  $('grain').style.backgroundImage = `url(${c.toDataURL()})`;
}

const position = () => scrubbing ? scrubbing.ms : clock.pos + (clock.playing ? Date.now() - clock.at : 0) + offset;

let last = 0, zoned = 0, zones = '', slow = 12, lite = false;
// graphics that were lost a moment ago get less to do, and after the third time no films for half an hour
const lately = () => JSON.parse(sessionStorage.lost || '[]').filter(t => Date.now() - t < 1800e3).length;
let losses = lately();
setInterval(() => { if (losses) losses = lately(); }, 60000);
const lighter = on => { lite = on; document.body.classList.toggle('lite', on); };
if (losses) lighter(true);
let stirred = 0, settled = 0, eased = 0, second = false;
const stir = () => { stirred = performance.now(); };
function frame(now) {
  requestAnimationFrame(frame);
  if (covered || Sono.opaque) return;   // a full-screen window hides the desktop, or Sonoverse stands in front
  // with the music paused and the pointer elsewhere the picture rests, and the graphics chip with it
  if (!clock.playing && !frame.alive && app && now - stirred > 7000) { last = now; return; }
  const following = Math.abs(mouse[0] - drift[0]) + Math.abs(mouse[1] - drift[1]) > 0.004;
  // full rate only while something is moving
  if (!frame.busy && !following && now - last < 32) return;
  // a song's own world is a big picture: half the rate keeps the laptop cool, and around a drop it gets all of it
  const half = document.body.classList.contains('whole') && song.divine && !song.divine.hot(position());
  if (half && now - last < 30) return;
  const dt = Math.min(now - last, 100);
  if (frame.busy && !document.hidden) {
    // the moments while a song or its world loads say nothing about how fast this laptop draws
    if (now - settled < 9000) slow = Math.min(slow, 16);
    else slow += (Math.min(half ? dt / 2 : dt, 60) - slow) * 0.012;
    // a sharp film stays sharp, whatever it costs; only lost graphics make it lighter for a while
    const kept = sharp && song.divine && song.divine.film;
    if (kept) { slow = Math.min(slow, 16); if (lite && !losses) lighter(false); }
    if (slow > 27 && !lite) { lighter(true); if (app) tell('error', `lighter drawing, ${slow.toFixed(0)} ms a frame`); eased = now; }
    // when it was only a busy moment, the full picture comes back, once
    if (lite && !losses && !second && eased && slow < 18.5 && now - eased > 40000) { lighter(false); second = true; slow = 14; }
  }
  last = now;
  drift = drift.map((v, i) => v + (mouse[i] - v) * (1 - Math.exp(-dt / 260)));
  const loud = settle(dt), loose = debris.step(now, dt), touched = song && touch.step(now, dt);
  frame.time = (frame.time || 1e4) + dt;   // stands still while the picture rests, so nothing jumps when it goes on
  const moving = render(position(), frame.time) || loose || touched || !!scrubbing;
  // the light and the breath that follow the music are slow enough for half the rate; whatever travels gets all of it
  frame.busy = moving; frame.alive = moving || loud;
  if (now - zoned > 110) { zoned = now; surroundings(); }
}

/* ---------- the hand on the desktop ---------- */

const seen = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
const area = (el, grow = 0) => { const r = el.getBoundingClientRect(); return [r.left - grow, r.top - grow, r.right + grow, r.bottom + grow]; };
const inside = ([l, t, r, b], x, y) => x >= l && x <= r && y >= t && y <= b;

/** What can be touched right now. The app keeps those clicks away from the desktop itself. */
function touchables() {
  const card = $('card').style.visibility !== 'hidden' && +$('card').style.opacity > 0.4, dock = $('dock').classList.contains('close') && $('dock').style.visibility !== 'hidden';
  const list = [];
  if (card && $('controls').style.visibility !== 'hidden') $('controls').querySelectorAll('button').forEach(el => list.push({ el, box: area(el, 4), button: el }));
  if (card) list.push({ box: area($('time').querySelector('.scrub'), 12), scrub: $('time').querySelector('.scrub') });
  if (dock) {
    $('dock').querySelectorAll('button').forEach(el => list.push({ box: area(el, 3), button: el }));
    list.push({ box: area($('dock').querySelector('.scrub'), 14), scrub: $('dock').querySelector('.scrub') });
    list.push({ box: area($('dock')), nothing: true });
  }
  for (const box of debris.boxes()) list.push({ box, letter: true });
  $('front').querySelectorAll('.bubble').forEach(el => { if (el.style.visibility === 'visible' && el.style.opacity > 0.4) list.push({ box: area(el), line: el }); });
  $('behind').querySelectorAll('.w').forEach(el => { if (el.style.opacity > 0.4) list.push({ box: area(el), word: el }); });
  return list;
}

function surroundings() {
  const floor = desk[3] * H, card = $('card').style.visibility !== 'hidden' ? [area($('card'))] : [];
  debris.solids([[-W, floor, 2 * W, floor + 400], [-400, -2 * H, 0, 2 * H], [W, -2 * H, W + 400, 2 * H], ...card, ...icons.map(([l, t, r, b]) => [l * W + 3, t * H + 3, r * W - 3, b * H - 3])]);
  if (!app) return;
  const list = [...Sono.zones(), ...touchables().map(z => z.box)].map(z => z.map((v, i) => +(v / (i % 2 ? H : W)).toFixed(3))), key = JSON.stringify(list);
  if (key !== zones && Sono.state !== 'opening') { zones = key; tell('zones', list); }
}

const timeAt = (scrub, x) => { const r = scrub.getBoundingClientRect(); return clamp((x - r.left) / r.width) * song.duration; };
function seek(ms) {
  sought = Date.now();
  clock = { ...clock, pos: ms - offset, at: Date.now() };
  view = null;
  if (app) tell('seek', Math.max(0, Math.round(ms - offset)));
}

let before = [0, 0];
function hand(what, x, y) {
  stir();
  if (what === 'away') {   // the pointer went to another window
    mouse = [0, 0];
    hover.leave();
    if (!scrubbing) $('dock').classList.remove('close');
    document.querySelectorAll('.hot').forEach(e => e.classList.remove('hot'));
    return;
  }
  const speed = [x - before[0], y - before[1]];
  before = [x, y];
  mouse = [x / W * 2 - 1, y / H * 2 - 1];
  hover.point(x, y);
  if (what === 'move') {
    const near = $('dock').style.visibility !== 'hidden' && inside(area($('dock'), 0.05 * H), x, y);
    $('dock').classList.toggle('close', near || !!scrubbing);
    if (scrubbing) scrubbing.ms = timeAt(scrubbing.el, x);
    debris.drag(x, y);
    debris.brush(x, y, ...speed);
    const over = touchables().find(z => inside(z.box, x, y) && (z.button || z.scrub));
    document.querySelectorAll('.hot').forEach(e => e.classList.remove('hot'));
    if (over) (over.button || over.scrub).classList.add('hot');
  }
  if (what === 'down') {
    const hit = touchables().find(z => inside(z.box, x, y));
    if ((!hit || hit.letter) && debris.grab(x, y)) return;
    if (hit && hit.button) press(hit.button);
    else if (hit && hit.scrub && song.duration) { scrubbing = { el: hit.scrub, ms: timeAt(hit.scrub, x) }; return; }
    else if (hit && hit.line) seek(+hit.line.dataset.t - 40);
    else if (hit && hit.word && view.poke) view.poke(hit.word);
    if (!hit || !hit.nothing) { water.drop(x, y); debris.burst(x, y); }
  }
  if (what === 'up') {
    debris.drop();
    if (scrubbing) { const ms = scrubbing.ms; scrubbing = null; seek(ms); }
  }
}
function relayout() {
  W = innerWidth; H = innerHeight;
  clearing();
  shots.forEach(s => (s.beats || []).forEach(b => delete b.fit));
  view = null;
  Sono.layout();
}
addEventListener('resize', relayout);

// Inside the Windows app the page talks to it directly; in a browser, to helper.py.
const app = window.chrome && window.chrome.webview;
const tell = (what, value) => { if (app && !Sono.keep(what, value)) app.postMessage({ do: what, value }); };

function press(button) {
  if (app || Sono.visiting) tell('press', button.dataset.do);
  else fetch('/control/' + button.dataset.do, { method: 'POST' });
}
// In the app the pointer belongs to the desktop above us and is passed down; in a browser it is our own.
if (!app) for (const [name, what] of [['mousemove', 'move'], ['mousedown', 'down'], ['mouseup', 'up']]) addEventListener(name, e => song && hand(what, e.clientX, e.clientY));

/** The graphics chip can drop everything drawn with it: after a crash, a sleep, a driver update. The plain picture
    stands in at once, and a fresh page draws it all anew, sooner the first time than the tenth. */
let mending = false;
function lost(id) {
  if (mending) return;
  mending = true; document.body.classList.add('mending');
  const past = JSON.parse(sessionStorage.lost || '[]').filter(t => Date.now() - t < 1800e3), wait = [2, 10, 40, 120][past.length] || 300;
  if (app) { tell('error', `graphics lost at ${id}, drawn anew in ${wait} s`); if (past.length) tell('nographics', id); }
  setTimeout(() => { sessionStorage.lost = JSON.stringify([...past, Date.now()]); location.reload(); }, wait * 1000);
}
for (const id of ['backdrop', 'land', 'near', 'shine', 'dots', 'film']) $(id).addEventListener('webglcontextlost', e => { e.preventDefault(); lost(id); });
// some losses come without word of them, and some pages never get any graphics at all
setInterval(() => { if (far && (!far.gl || far.gl.isContextLost())) lost('backdrop'); else if (Film.gl && Film.gl.isContextLost()) lost('film'); }, 1500);

const news = {
  ...Sono.news,
  song: async d => {
    if (d.meta) return setSong(d);
    // the app names a folder with the artwork it made from this song's cover
    const world = d.world || 'theme/', turn = ++asked;
    const meta = await (await fetch(world + 'meta.json')).json();
    const art = Object.fromEntries([['backdrop', 'jpg'], ['subject', 'webp'], ['cover', 'jpg']].map(([k, e]) => [k, `${world}${k}.${e}`]));
    if (meta.kind === 'scene') { art.near = world + 'near.webp'; art.depth = world + 'depth.jpg'; }
    return setSong({ ...d, meta, source: 'Spotify', ...art }, turn);
  },
  clock: d => {
    stir();
    // for a moment after a jump, Windows still reports the old place
    if (Date.now() - sought < 2500 && Math.abs(d.pos + (d.playing ? Date.now() - d.at : 0) - (clock.pos + (clock.playing ? Date.now() - clock.at : 0))) > 1500) { clock.playing = d.playing; return; }
    clock = d;
  },
  sound: heard,
  settings: d => {
    stir();
    offset = d.offset;
    hover.styles = new Set((d.hover || '').split(' ').filter(Boolean));
    Rain.on = d.rain ?? true;
    sharp = d.detail !== 'cool'; everyPixel = d.detail === 'full';
    if (artist !== (d.artist ?? true)) { artist = !artist; relayout(); }
    if (duet === !!d.duet) return;
    duet = !!d.duet;
    if (song) { shots = direct(JSON.parse(plainLyrics), song.duration); shown = null; view = null; perform(song).then(() => { shown = null; view = null; }); }
  },
  desk: d => { stir(); icons = d.icons; desk = d.area; relayout(); },
  covered: d => { stir(); covered = d; },
  poster: () => { if (song && song.divine && song.divine.poster) tell('poster', song.divine.poster.toDataURL('image/png')); },
  pointer: d => { if (Sono.pointer(d)) return; if (song) hand(d.what, d.x * W, d.y * H); },
};

function connect() {
  if (app) {
    app.addEventListener('message', e => {
      const { name, data } = e.data;
      if (name === 'song' && Sono.song(data) || name === 'clock' && Sono.clock(data)) return;   // another song's world is being visited
      if (news[name]) news[name](data);
    });
    addEventListener('error', e => tell('error', `${e.message} (${e.filename}:${e.lineno})`));
    addEventListener('unhandledrejection', e => tell('error', String(e.reason)));
    news.song({ title: 'Nothing playing yet', artist: 'Press play on Spotify', duration: 0, lyrics: [] });
    tell('ready');
    return;
  }
  const es = new EventSource('/events');
  for (const name of ['song', 'clock']) es.addEventListener(name, e => news[name](JSON.parse(e.data)));
}

(async () => {
  grain();
  clearing();
  await Promise.all(['800 20px Archivo', 'italic 500 20px Bodoni', '640 20px Bricolage', '500 20px Instrument'].map(f => document.fonts.load(f)));
  if (params.has('demo')) {
    const data = await (await fetch(`demo/${params.get('demo')}/song.json`)).json();
    await setSong(data);
    if (params.has('still')) {
      frozen = true;
      window.show = (ms, wall = 1e7) => { render(ms, wall - 1e5); render(ms, wall); };
      window.step = (ms, wall) => render(ms, wall);
      window.news = news; window.hand = hand;
      window.run = (now, dt) => { debris.step(now, dt); surroundings(); };
      window.ready = true;
      return;
    }
    clock = { pos: 0, at: Date.now(), playing: true };
  } else connect();
  requestAnimationFrame(frame);
})();
