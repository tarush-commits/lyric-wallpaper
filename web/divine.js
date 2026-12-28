'use strict';
/* Divinity: a song's own world. A score, written once per song, says what is on stage and how every
   word moves. A score is only data: pictures as SVG, movement as small sums over time. Nothing in it can run.

   score = { cues: {drop: 'L6.2'}, art: {name: svg}, actors: [...], lines: {0: {...}} }
   Also: line (what every line starts from), stage {drain, shake, zoom}, freeze {from, to}, note (one sentence), poster {at, rows, back}.
   heroes {word: [acts]}: how a word moves each time it is sung, in turn. eras [{from, ...}]: how lines look from a moment on.
   A moment is 'L6' (line), 'L6.2' (word 2 of line 6), 'H1' (first chorus), 'H1e' (its end), 'end', a cue's name, or any of these plus '+0.5' seconds. */

/* ---------- sums ---------- */

const sums = (() => {
  const ramp = (t, a, b) => { const v = clamp((t - a) / ((b - a) || 1e-6)); return v * v * (3 - 2 * v); };
  const FN = {
    sin: Math.sin, cos: Math.cos, abs: Math.abs, exp: Math.exp, floor: Math.floor, sqrt: v => Math.sqrt(Math.max(0, v)), sign: Math.sign,
    min: Math.min, max: Math.max, pow: (a, b) => Math.sign(a) * Math.abs(a) ** b, mod: (a, b) => ((a % b) + b) % b, clamp: (v, a = 0, b = 1) => clamp(v, a, b),
    /** 0 before a, 1 after b, smooth between. */
    ramp,
    /** Like ramp, but arrives fast and settles slowly. */
    rush: (t, a, b) => { const v = clamp((t - a) / ((b - a) || 1e-6)); return 1 - (1 - v) ** 4; },
    /** Starts slowly and ends fast, as things that fall do. */
    drop: (t, a, b) => { const v = clamp((t - a) / ((b - a) || 1e-6)); return v * v; },
    /** Overshoots 1 and rings out. */
    spring: (t, speed = 14, damp = 5) => t <= 0 ? 0 : 1 - Math.exp(-t * damp) * Math.cos(t * speed),
    /** 1 at once, then dying away. */
    hit: (t, damp = 6) => t < 0 ? 0 : Math.exp(-t * damp),
    if: (v, a, b) => v > 0 ? a : b,
    noise: v => { const i = Math.floor(v), f = v - i, h = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }; return (h(i) + (h(i + 1) - h(i)) * f * f * (3 - 2 * f)) * 2 - 1; },
  };
  const made = new Map();
  /** Turns a sum into a function of the named values. Knows numbers, names, + - * / ( ) and the functions above; nothing else. */
  return text => {
    if (typeof text === 'number') return () => text;
    if (made.has(text)) return made.get(text);
    const parts = String(text).match(/\d*\.?\d+|[a-zA-Z_]\w*|[-+*/(),]|\S/g) || [];
    let at = 0;
    const take = what => { if (parts[at] !== what) throw new Error(`score: "${text}" at "${parts[at]}"`); at++; };
    const list = [['+', '-'], ['*', '/']];
    const level = n => {
      if (n === 2) return one();
      let a = level(n + 1);
      while (list[n].includes(parts[at])) {
        const op = parts[at++], l = a, r = level(n + 1);
        a = op === '+' ? v => l(v) + r(v) : op === '-' ? v => l(v) - r(v) : op === '*' ? v => l(v) * r(v) : v => l(v) / (r(v) || 1e-6);
      }
      return a;
    };
    const one = () => {
      const p = parts[at++];
      if (p === '-') { const a = one(); return v => -a(v); }
      if (p === '(') { const a = level(0); take(')'); return a; }
      if (/^[\d.]/.test(p || '')) { const n = +p; return () => n; }
      if (/^[a-zA-Z_]/.test(p || '')) {
        if (parts[at] !== '(') return v => v[p] ?? 0;
        const f = Object.hasOwn(FN, p) && FN[p]; if (!f) throw new Error(`score: no function "${p}"`);
        at++; const args = [];
        if (parts[at] !== ')') do args.push(level(0)); while (parts[at] === ',' && ++at);
        take(')');
        return args.length === 1 ? v => f(args[0](v)) : args.length === 2 ? v => f(args[0](v), args[1](v)) : v => f(...args.map(a => a(v)));
      }
      throw new Error(`score: "${text}" at "${p}"`);
    };
    const whole = level(0);
    if (at < parts.length) throw new Error(`score: "${text}" at "${parts[at]}"`);
    made.set(text, whole);
    return whole;
  };
})();

/* ---------- the stage ---------- */

class Divine {
  /** Checks the whole score and draws its pictures once. Throws when anything in it is wrong, so a bad score never reaches the wall. */
  static async stage(score, lines, about) {
    const d = new Divine();
    d.lines = lines; d.hooks = about.hooks || [];
    d.cues = {};
    for (const [k, v] of Object.entries(score.cues || {})) d.cues[k] = d.moment(v);
    const compile = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, sums(o[k])]));
    const MOVES = ['x', 'y', 'turn', 'size', 'wide', 'tall', 'skew', 'show', 'mix', 'deep', 'cut', 'drawn'];
    d.art = {};
    if (score.film) d.film = await Film.load(score.film, score.poster, { sums, moment: t => d.moment(t) });
    await Promise.all(Object.entries(score.art || {}).map(async ([name, svg]) => {
      const im = new Image();
      // a picture made this way can neither run anything nor fetch anything
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      await im.decode();
      const k = Math.min(1.5, Math.max(1, (devicePixelRatio || 1) * W / 1920)), c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      // a picture without any hole in it hides whatever was drawn before it
      const t = document.createElement('canvas'); t.width = t.height = 48;
      const q = t.getContext('2d', { willReadFrequently: true }); q.drawImage(c, 0, 0, 48, 48);
      const solid = q.getImageData(0, 0, 48, 48).data.every((v, i) => i % 4 < 3 || v > 252);
      d.art[name] = { im: c, w: im.naturalWidth, h: im.naturalHeight, solid };
    }));
    d.actors = (score.actors || []).map(a => {
      if (a.art && !d.art[a.art]) throw new Error(`score: no picture "${a.art}"`);
      return { ...a, at: a.at ? d.moment(a.at) : 0, from: a.from ? d.moment(a.from) : -1e9, to: a.to ? d.moment(a.to) : 1e12, count: Math.min(a.count || 1, 120), move: compile(a, MOVES), points: Math.min(a.points || 48, 160), away: a.away || 0 };
    });
    if (d.actors.reduce((n, a) => n + a.count, 0) > 1500) throw new Error('score: too many copies in all');
    d.whole = compile(score.stage || {}, ['drain', 'shake', 'zoom']);
    d.freeze = score.freeze && [d.moment(score.freeze.from), d.moment(score.freeze.to)];
    d.note = String(score.note || '').slice(0, 120);
    d.title = about.title || ''; d.artist = about.artist || '';
    d.words = {};
    const heroes = Object.entries(score.heroes || {}).map(([k, acts]) => ({ keys: k.split(' '), acts: [].concat(acts), sung: 0 }));
    const eras = (score.eras || []).map(e => ({ ...e, at: e.from ? d.moment(e.from) : -1e9 }));
    d.tags = {};
    lines.forEach((l, i) => {
      const all = (score.lines || {})[i] || {}, base = { ...(score.line || {}), ...(eras.filter(e => e.at <= l.t + 60).at(-1) || {}), ...all };
      const parts = l.words.map((w, j) => { const h = heroes.find(h => h.keys.includes(plain(w.text))); if (h) d.tags[`L${i}.${j}`] = h.keys[0]; return h ? h.acts[h.sung++ % h.acts.length] : {}; });
      base.prize = new Set(l.words.filter((_, j) => d.tags[`L${i}.${j}`]));
      d.words[i] = { ...base, face: base.face || 'heavy', words: l.words.map((w, j) => { const own = { ...base, ...parts[j], ...((all.words || {})[j] || {}) }; return { ...own, move: compile(own, MOVES), ink: d.film ? d.film.ink(own.fill, own.colour || '#fff6e6') : 0 }; }) };
    });
    if (d.film) { d.title_ = d.film.ink('gold', score.film.title || '#ffe9c4', true); d.small = d.film.inks.push({ key: 'small', m: .4, rgb: d.film.rgb('#fff6e6') }) - 1; d.dark = d.film.ink('plain', '#0c1016', true); }
    // every sum runs once here, so a wrong name shows up now and not in the middle of the song
    d.draw(d.cues.drop ?? lines[0].t);
    if (score.poster && (score.poster.rows || Object.values(d.tags).some(t => score.poster.heroes.includes(t)))) { d.until = d.moment(score.poster.at); d.poster = await d.print(score.poster, about); }
    if (d.film) { d.film.warm(); for (const q of Object.values(d.film.plates)) q.im = null; }
    return d;
  }

  moment(text) {
    const m = /^(?:L(\d+)(?:\.(\d+))?|(end)|([a-z]\w*)|H(\d)(e?))?\s*([+-]\s*[\d.]+)?$/.exec(text);
    if (!m) throw new Error(`score: no such moment "${text}"`);
    let ms = 0;
    if (m[1] !== undefined) { const l = this.lines[+m[1]], w = l && l.words[+(m[2] || 0)]; if (!w) throw new Error(`score: no such word "${text}"`); ms = m[2] === undefined ? l.t : w.t; }
    else if (m[3]) ms = this.lines.at(-1).end;
    // a chorus this song does not have never comes
    else if (m[5]) { const h = this.hooks[m[5] - 1]; ms = h ? m[6] ? h.end : h.t : 1e9; }
    else if (m[4]) { if (!(m[4] in this.cues)) throw new Error(`score: no cue "${m[4]}"`); ms = this.cues[m[4]]; }
    return ms + (m[7] ? parseFloat(m[7].replace(/\s/g, '')) * 1000 : 0);
  }

  /** The keepsake: the song's biggest words, its art and its artist on one sheet. */
  async print(p, about) {
    const c = document.createElement('canvas'), g = c.getContext('2d'), w = c.width = 1080, h = c.height = 1500, pad = 44, kept = this.g, ink = p.ink || '#fffbe6';
    const film = !!this.film; g.fillStyle = film ? '#000' : '#fffbe6'; g.fillRect(0, 0, w, h);
    g.save(); g.beginPath(); film ? g.rect(0, 0, w, h) : g.rect(pad, pad, w - pad * 2, h - pad * 2); g.clip();
    if (p.plate) {
      // a film's poster is a still of it: the photo over the whole sheet, darker where words and names stand
      const q = this.film && this.film.plates[p.plate]; if (!q) throw new Error(`score: no plate "${p.plate}"`);
      const s = Math.max(w / q.w, h / q.h), left = clamp((p.x ?? 50) / 100) * (w - q.w * s);
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.filter = 'saturate(.85) contrast(1.08)'; g.drawImage(q.im, left, (h - q.h * s) / 2, q.w * s, q.h * s); g.filter = 'none';
      const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, 'rgb(4 8 14 / .62)'); f.addColorStop(0.45, 'rgb(4 8 14 / .18)'); f.addColorStop(1, 'rgb(4 8 14 / .82)'); g.fillStyle = f; g.fillRect(0, 0, w, h);
    }
    for (const b of p.back || []) { const a = this.art[b.art]; if (!a) throw new Error(`score: no picture "${b.art}"`); const s = b.size || 1; g.globalAlpha = b.show ?? 1; g.drawImage(a.im, w * (b.x ?? 50) / 100 - a.w * s / 2, h * (b.y ?? 50) / 100 - a.h * s / 2, a.w * s, a.h * s); }
    g.globalAlpha = 1;
    this.g = g;
    let y = pad + 46;
    const wide = w - pad * 2 - 92, tall = 560, rows = (p.rows || p.heroes.map(h => [Object.keys(this.tags).find(k => this.tags[k] === h)]).filter(r => r[0])).map(r => r.map(k => { const m = /^L(\d+)\.(\d+)$/.exec(k), word = m && this.lines[m[1]]?.words[m[2]]; if (!word) throw new Error(`score: no such word "${k}"`); return word.text.replace(/[^\p{L}\p{N}'’-]/gu, '').toUpperCase(); }).join(' '));
    const fit = rows.map(r => { this.font(100, 'heavy'); return 100 * wide / g.measureText(r).width; }), k = Math.min(1, tall / fit.reduce((a, v) => a + v * 0.76, 0));
    rows.forEach((r, i) => {
      const em = fit[i] * k; this.font(em, 'heavy'); g.letterSpacing = '0px'; y += em * 0.7;
      g.save(); g.translate(pad + 46, y); g.scale(wide / g.measureText(r).width, 1);
      const deep = film ? 0 : em * 0.05; g.fillStyle = p.side || '#000';
      if (film) { g.shadowColor = 'rgb(0 0 0 / .6)'; g.shadowBlur = 40; }
      for (let o = deep; o > 0; o -= 2) g.fillText(r, o, o);
      g.fillStyle = (p.colours || [])[i % (p.colours || [1]).length] || ink; g.fillText(r, 0, 0); g.restore();
      y += em * 0.09;
    });
    // the photo goes on as it is: only placed and scaled as one piece
    if (about.subject && (about.meta.kind || 'figure') === 'figure') {
      const im = new Image(); im.src = about.clean || about.subject; await im.decode();
      const [a, b] = about.meta.box, high = h - pad - y - 14, s = Math.min((high + (film ? pad : 0)) / im.naturalHeight, 610 / ((b - a) * im.naturalWidth));
      const o = document.createElement('canvas'), q = o.getContext('2d'); o.width = im.naturalWidth * s; o.height = im.naturalHeight * s; q.drawImage(im, 0, 0, o.width, o.height);
      g.filter = film ? 'drop-shadow(0 0 36px rgb(0 0 0 / .7))' : 'drop-shadow(4px 0 0 #fffbe6) drop-shadow(-4px 0 0 #fffbe6) drop-shadow(0 -4px 0 #fffbe6) drop-shadow(10px 8px 0 rgb(0 0 0 / .4))';
      g.drawImage(o, pad + 26 - a * o.width, h - (film ? 0 : pad) - o.height); g.filter = 'none';
    }
    const left = w - pad - 370;
    g.fillStyle = ink; g.textAlign = 'left'; g.letterSpacing = '0px';
    const lay = (text, font, x, top, room, step) => { g.font = font; let row = ''; for (const word of text.split(/\s+/)) { if (row && g.measureText(row + ' ' + word).width > room) { g.fillText(row, x, top); top += step; row = ''; } row += (row ? ' ' : '') + word; } g.fillText(row, x, top); return top + step; };
    let t = h - pad - 640;
    t = lay(about.title || '', 'italic 560 74px Bodoni, "Nirmala UI", serif', left, t, 330, 74) - 18;
    t = lay(about.artist || '', '600 32px Instrument, "Nirmala UI", sans-serif', left, t, 330, 40) + 22;
    lay(this.note, '500 30px Instrument, "Nirmala UI", sans-serif', left, t, 335, 39);
    if (film) { g.globalAlpha = 0.6; lay('Photos: ' + this.film.by.join(', '), '500 15px Instrument, "Nirmala UI", sans-serif', pad, h - 40, w - pad * 2, 18); g.globalAlpha = 1; }
    g.restore();
    this.g = kept;
    return c;
  }

  draw(ms) {
    const real = ms;
    if (this.freeze && ms > this.freeze[0] && ms < this.freeze[1]) ms = this.freeze[0];
    if (this.film) return this.roll(real, ms);
    const c = $('divine'), k = Math.min(devicePixelRatio || 1, lite ? 0.75 : 1.25), w = Math.round(W * k), h = Math.round(H * k);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = this.g ||= c.getContext('2d', { alpha: false });
    const v = this.values(ms);
    this.k = k;
    g.setTransform(k, 0, 0, k, 0, 0);
    const skip = this.hidden(ms, v);
    for (const layer of ['back', 'words', 'front']) {
      if (layer === 'words') { this.speak(g, ms, v); continue; }
      for (const [n, a] of this.actors.entries()) if (n >= skip || a.layer === 'front') if ((a.layer || 'back') === layer && ms >= a.from && ms <= a.to) {
        // a score is written with the artist on the left; for the other side the world is turned around
        const turned = SIDE !== 'right' && !a.beside;
        if (turned) { g.save(); g.transform(-1, 0, 0, 1, W, 0); }
        this.act(g, a, ms, v);
        if (turned) g.restore();
      }
    }
    this.open(g, ms);
    const at = this.sheet(real);
    if (at) {
      const { x, y, s, show, turn } = at;
      g.save(); g.globalAlpha = show; g.translate(x, y); g.rotate(turn * Math.PI / 180); g.scale(s, s);
      g.shadowColor = 'rgb(0 0 0 / .45)'; g.shadowBlur = 50 * k * s; g.shadowOffsetX = 14 * k * s; g.shadowOffsetY = 22 * k * s;
      g.drawImage(this.poster, -this.poster.width / 2, -this.poster.height / 2);
      g.restore();
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    this.blow(real, v);
    return true;
  }

  /** The values every sum can use. */
  values(ms) {
    const v = { bass: sound.bass, high: sound.high, kick: sound.kick, px: drift[0], py: drift[1], now: ms / 1000 };
    for (const [n, t] of Object.entries(this.cues)) v[n] = (ms - t) / 1000;
    return v;
  }

  /** The countdown and the blow: the stage as one flat picture loses its colour, shakes or leans in. */
  blow(real, v) {
    v.t = v.now;
    const m = this.whole, drain = m.drain ? clamp(m.drain(v)) : 0, shake = m.shake ? clamp(m.shake(v), 0, 1.5) : 0, zoom = m.zoom ? clamp(m.zoom(v), 1, 1.3) : 1;
    this.over = { filter: drain > 0.01 ? `grayscale(${drain.toFixed(2)})` : '', transform: shake > 0.01 || zoom > 1.0005 ? `translate(${(Math.sin(real * 0.071) * shake * 0.6).toFixed(3)}vw,${(Math.cos(real * 0.093) * shake * 0.6).toFixed(3)}vw) scale(${(zoom + shake * 0.014).toFixed(4)})` : '' };
  }

  /** Where the finale poster is while it rises into place. */
  sheet(real) {
    if (!this.poster || real <= this.until) return null;
    const t = (real - this.until) / 1000, e = outExpo(t / 1.5), high = (S.b - S.t) * 0.86, s = high / this.poster.height * (1.12 - 0.12 * e);
    const x = Math.min((edge(cameraFor('divine'), S.t, S.b) + until()) / 2 + 0.01 * W, until() - this.poster.width * s / 2);
    return { x: SIDE === 'right' ? x : W - x, y: (S.t + S.b) / 2 - 0.004 * H + (1 - e) * H * 0.9, s, show: clamp(t * 4), turn: 2.2 + (1 - e) * 14 };
  }

  /** One moment of a film: the words go into a mask, and film.js puts them into the picture. */
  roll(real, ms) {
    const c = Divine.mask ||= document.createElement('canvas'), k = Film.fine(), w = Math.round(W * k), h = Math.round(H * k);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = this.g = Divine.pen ||= c.getContext('2d'), v = this.values(ms), look = this.film.at(ms, v, this.curtain(ms).title);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.setTransform(k, 0, 0, k, 0, 0);
    this.drew = false; this.sign = 0;
    this.flock(g, look.get('birds'), v.now);
    this.speak(g, ms, v);
    this.open(g, ms);
    // words that stand still are already with the film
    this.film.draw(v, this.drew ? c : null, this.sign, this.place(ms, v, look));
    // fog and lightning reach the artist too: a veil in front of the photo, and light on it as a whole
    const fog = clamp(look.get('fog') * 0.75 + look.get('rain') * 0.2), [a, b] = look.two.map(q => q[0].plate.mean), air = a.map((x, i) => Math.round((x + (b[i] - x) * look.fade) * 0.9 + 14));
    this.veil = { colour: `rgb(${air})`, show: fog, flash: look.bolt ? look.bolt.power : 0,
      // the photo as a whole takes on the light of the scene, in small steps
      colours: (Math.round(clamp(0.45 + 0.4 * look.get('colour'), 0.6, 0.95) * 20) / 20).toFixed(2), light: Math.round(clamp(0.72 + 0.2 * look.get('light'), 0.78, 1) * 25) / 25 };
    const at = this.sheet(real), p = $('sheet');
    // the poster lies ready, unseen, a while before it is needed
    if (!at && this.poster && real > this.until - 9000 && real < this.until && p.firstChild !== this.poster) { p.replaceChildren(this.poster); p.style.cssText = `display:block;opacity:.004;transform:translate(${W * .6}px,${H / 2}px) scale(.5) translate(-50%,-50%)`; }
    if (at) { if (p.firstChild !== this.poster) p.replaceChildren(this.poster); p.style.cssText = `display:block;opacity:${at.show};transform:translate(${at.x}px,${at.y}px) rotate(${at.turn}deg) scale(${at.s}) translate(-50%,-50%)`; } else if (p.style.display === 'block' && !(real > this.until - 9000 && real < this.until)) { p.style.display = 'none'; p.replaceChildren(); }
    this.blow(real, v);
    return true;
  }

  /** How the opening goes: out of the dark, the bars, the title, and then the artist. */
  curtain(ms) {
    const first = this.lines[0].t; if (!this.film || first < 2400) return { dawn: 1, bars: 0, title: 0, guest: 1, end: 0 };
    const end = Math.min(first - 350, 9500), come = Math.min(900, end * .16), leave = Math.min(900, end * .2);
    return { dawn: inOut(clamp((ms - 100) / Math.min(2600, end * .5))), bars: .118 * (1 - inOut(clamp((ms - end + leave * 1.4) / (leave * 1.8)))), title: clamp((ms - come) / 900) * clamp((end - ms) / leave), guest: inOut(clamp((ms - end + leave * .35) / (leave * 1.2))), come, end };
  }

  /** Where the words stand in the scene and how: turned a little into the picture, with the side near the artist farther away. */
  place(ms, v, look) {
    const film = this.film, q = this.curtain(ms), right = SIDE === 'right' ? 1 : -1; let box = null, em = 0;
    if (q.title > 0) { box = [(S.l + S.r) / 2 / W, .47, .3, .47 + (this.titled || .15)]; em = .07 * W; }
    else for (const s of Object.values(this.seats)) if (s.letters) { const a = s.letters[0], z = s.letters.at(-1), l = (a.x - a.w / 2) / W, r = (z.x + z.w / 2) / W, t = (s.base - s.up * s.em) / H, b = s.base / H; box = box ? [Math.min(box[0], l), Math.min(box[1], t), Math.max(box[2], r), Math.max(box[3], b)] : [l, t, r, b]; em = Math.max(em, s.em); }
    if (box && !(q.title > 0)) box = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2, box[1], box[3], box[0], box[2]];
    if (box) this.stood = [box, em]; else if (this.stood) [box, em] = this.stood;
    let hidden = 0;
    if (box && box.length > 4) {
      // only where a few near things reach into the words, never where they would hide them
      const [p, s] = look.two[1], get = n => s[NAMES.indexOf(n)]; let all = 0, near = 0;
      for (let i = 0; i < 12; i++) for (let j = 0; j < 6; j++) { let [x, y] = film.under(p.plate, get, box[4] + (box[5] - box[4]) * (i + .5) / 12, box[2] + (box[3] - box[2]) * (j + .5) / 6); if (right < 0) x = 1 - x; all++; if ((p.plate.near[Math.round(clamp(y) * 26) * 48 + Math.round(clamp(x) * 47)] || 0) > .6) near++; }
      hidden = look.going ? 0 : clamp((.2 - near / all) / .08) * .9;
    }
    this.hid = (this.hid || 0) + (hidden - (this.hid || 0)) * .06;
    const lying = q.title > 0, x = v.now;
    return { values: t => this.values(t), box: box && box.slice(0, 4), near: lying ? 1 + .05 * clamp((ms - q.come) / 9000) : .972 + .006 * Math.sin(x * .31), lean: lying ? .05 * Math.sin(x * .3) : right * (.27 + .05 * Math.sin(x * .23)) - drift[0] * .1,
      solid: clamp(em / (.075 * W), .45, 1.5), hidden: this.hid, man: this.body, guest: (this.here ?? 1) * q.guest * (1 - (this.out || 0)), colours: this.veil ? +this.veil.colours : .9, lit: this.veil ? this.veil.light : .95, bars: q.bars, dawn: q.dawn };
  }

  /** Sums up what is written into the mask, to notice when nothing in it changed. */
  mark(n) { this.sign = (Math.imul(this.sign, 31) + n) | 0; }

  /** How a letter is written into the mask: which ink, how far it has become its material, how high up. */
  tone(g, ink, mix, half) {
    const f = g.createLinearGradient(0, -half, 0, half), r = ink * 16 + 8, m = Math.round(clamp(mix) * 255);
    this.mark(r * 256 + m);
    f.addColorStop(0, `rgb(${r} ${m} 0)`); f.addColorStop(1, `rgb(${r} ${m} 255)`); this.drew = true;
    return f;
  }

  /** Birds far away: a loose flock that crosses the sky. */
  flock(g, much, now) {
    if (much < 0.01) return;
    this.mark(Math.round(now * 1000));
    g.fillStyle = this.tone(g, this.dark, 0, 1); g.globalAlpha = clamp(much * 3);
    for (let i = 0, n = Math.round(34 * clamp(much)); i < n; i++) {
      const r = this.chance(i, 1), q = this.chance(i, 2), z = this.chance(i, 3), row = Math.floor(i / 2) * (i % 2 ? 1 : -1);
      let x = (((now * (0.9 + z * 0.12) + 26 - Math.abs(row) * 1.5 + r * 2.2) % 130) + 130) % 130 - 12; const y = 25 + row * 0.75 + q * 2.2 + Math.sin(now * 0.4 + i) * 0.7 - x * 0.09;
      if (SIDE !== 'right') x = 100 - x;
      const s = (0.34 + z * 0.3) * W / 100, beat = now * (7 + q * 2) + r * 9, up = Math.sin(beat) * (Math.sin(now * 0.7 + i) > 0.55 ? 0.2 : 1), a = (-0.62 * up - 0.08) * s, b = (0.12 + 0.3 * Math.cos(beat)) * s;
      g.save(); g.translate(x * W / 100, y * H / 100); g.rotate(-0.08 * (SIDE === 'right' ? 1 : -1));
      g.beginPath(); g.moveTo(0, -0.07 * s);
      for (const d of [1, -1]) { g.moveTo(0.16 * s * d, 0); g.quadraticCurveTo(0.5 * s * d, a * 0.9 - 0.12 * s, 1.15 * s * d, a - b * 0.6); g.quadraticCurveTo(0.55 * s * d, a * 0.72 + 0.05 * s, 0, 0.12 * s); g.lineTo(0, -0.08 * s); }
      g.ellipse(0.08 * s, 0.02 * s, 0.34 * s, 0.09 * s, 0, 0, 7); g.fill(); g.restore();
    }
    g.globalAlpha = 1;
  }

  /** Around the start of a chorus everything moves fast. */
  hot(ms) { return this.hooks.some(h => ms > h.t - (this.film ? 600 : 1800) && ms < h.t + (this.film ? 2700 : 3500)); }

  /** The last actor that covers the whole screen by itself: everything before it need not be drawn. */
  hidden(ms, v) {
    for (let n = this.actors.length - 1; n > 0; n--) {
      const a = this.actors[n], pic = a.art && this.art[a.art];
      if (!pic || !pic.solid || a.count > 1 || a.beside || a.layer === 'front' || a.blend || ms < a.from || ms > a.to) continue;
      const m = a.move, k = (f, or) => f ? f(v) : or;
      Object.assign(v, { t: (ms - a.at) / 1000, n: 1, i: 0, c: 0, r: this.chance(0, 1), q: this.chance(0, 2), z: this.chance(0, 3), u: 0 });
      if (k(m.show, 1) < 0.999 || Math.abs(k(m.turn, 0)) > 0.01) continue;
      const s = k(m.size, 1) * W / 1920, w = pic.w * s * k(m.wide, 1), h = pic.h * s * k(m.tall, 1), [ox, oy] = a.hold || [50, 50];
      const x = k(m.x, 50) * W / 100 - v.px * a.away * W / 100 - w * ox / 100, y = k(m.y, 50) * H / 100 - v.py * a.away * W / 160 - h * oy / 100;
      if (w > 0 && h > 0 && x <= 0 && y <= 0 && x + w >= W && y + h >= H) return n;
    }
    return 0;
  }

  chance(a, b) { const s = Math.sin(a * 91.7 + b * 311.3 + 17.1) * 43758.5453; return s - Math.floor(s); }

  /** One actor: a picture, or a line drawn through points. Places are in hundredths of the screen's width and height. */
  act(g, a, ms, v) {
    const m = a.move, home = a.beside ? this.seats && this.seats[a.beside] : null;
    if (a.beside && !home) return;
    v.t = home && home.t !== undefined ? home.t : (ms - a.at) / 1000; v.n = a.count;
    for (let i = 0; i < a.count; i++) {
      v.i = i; v.c = a.count > 1 ? i / (a.count - 1) * 2 - 1 : 0;
      v.r = this.chance(i, 1); v.q = this.chance(i, 2); v.z = this.chance(i, 3); v.u = 0;
      const show = (m.show ? clamp(m.show(v)) : 1) * (home && home.gone !== undefined ? home.gone : 1);
      if (show < 0.004) continue;
      g.globalAlpha = show;
      if (a.curve) { this.curve(g, a, v); continue; }
      const pic = this.art[a.art], unit = home ? [home.em, home.em] : [W / 100, H / 100];
      const x = (home ? home.x : 0) + (m.x ? m.x(v) : home ? 0 : 50) * unit[0] - v.px * a.away * W / 100, y = (home ? home.y : 0) + (m.y ? m.y(v) : home ? 0 : 50) * unit[1] - v.py * a.away * W / 160;
      // pictures are drawn for a screen 1920 wide
      const s = (m.size ? m.size(v) : 1) * (home ? home.em / 100 : W / 1920);
      g.save();
      g.translate(x, y);
      if (m.turn) g.rotate(m.turn(v) * Math.PI / 180);
      g.scale(s * (m.wide ? m.wide(v) : 1), s * (m.tall ? m.tall(v) : 1));
      const [ox, oy] = a.hold || [50, 50];
      g.globalCompositeOperation = a.blend || 'source-over';
      g.drawImage(pic.im, -pic.w * ox / 100, -pic.h * oy / 100, pic.w, pic.h);
      g.restore();
    }
    g.globalAlpha = 1;
  }

  curve(g, a, v) {
    const m = a.move, drawn = m.drawn ? clamp(m.drawn(v)) : 1;
    if (drawn <= 0) return;
    g.beginPath();
    for (let j = 0; j <= a.points; j++) {
      v.u = j / a.points;
      if (v.u > drawn) break;
      g.lineTo(m.x(v) * W / 100 - v.px * a.away * W / 100, m.y(v) * H / 100 - v.py * a.away * W / 160);
    }
    g.lineJoin = g.lineCap = 'round';
    g.strokeStyle = a.colour || '#000'; g.lineWidth = (a.weight || 3) * W / 1920;
    g.stroke();
  }

  /** Before the first word: the song's name and, in one line, what this world is about. */
  open(g, ms) {
    if (this.film) return this.billing(g, ms);
    const first = this.lines[0].t, show = clamp((ms - 500) / 700) * clamp((first - 250 - ms) / 450);
    if (first < 2400 || show <= 0) return;
    this.mark(Math.round(show * 400) + Math.round(S.l + S.r) * 1000 + Math.round(edge(cameraFor('divine'), S.t, S.b)));
    const a = edge(cameraFor('divine'), S.t, S.b) + 0.035 * W, b = until() - 0.02 * W, x = SIDE === 'right' ? (a + b) / 2 : W - (a + b) / 2, room = (b - a) * 0.8, em = 0.021 * W;
    g.globalAlpha = show; g.fillStyle = this.film ? this.tone(g, this.title_, 0, 1) : this.words[0].colour || '#fff'; g.textAlign = 'center'; g.letterSpacing = '0px'; g.fontStretch = 'normal';
    const lay = (text, font, y, step) => { g.font = font; const rows = ['']; for (const w of text.split(/\s+/)) { const t = (rows.at(-1) + ' ' + w).trim(); if (rows.at(-1) && g.measureText(t).width > room) rows.push(w); else rows[rows.length - 1] = t; } rows.forEach((r, i) => g.fillText(r, x, y + i * step)); return y + rows.length * step; };
    const big = this.title.length > 14 ? 1.9 : 2.6, y = lay(this.title, `italic 560 ${em * big}px Bodoni, "Nirmala UI", serif`, (big > 2 ? 0.42 : 0.36) * H, em * big * 0.96);
    lay(this.note, `500 ${em}px Instrument, "Nirmala UI", sans-serif`, y - em * 0.15, em * 1.35);
    g.globalAlpha = 1; g.textAlign = 'start';
  }

  /** The title of the film, standing in its first scene: the song in big letters, and whose it is. */
  billing(g, ms) {
    const q = this.curtain(ms); if (q.title <= 0) return;
    const mid = (S.l + S.r) / 2, room = (S.r - S.l) * .92, name = this.title.replace(/\s*[([](?:feat|ft|with)\.?.*$/i, '').toUpperCase(), t = (ms - q.come) / 1000;
    const font = em => { g.font = `800 ${em}px Archivo, "Nirmala UI", sans-serif`; g.fontStretch = 'condensed'; g.letterSpacing = .045 * em + 'px'; };
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    // one, two or three rows, whichever lets the letters be biggest
    const words = name.split(/\s+/); let best = null;
    for (let n = 1; n <= Math.min(3, words.length); n++) {
      font(100); const all = g.measureText(name).width, rows = ['']; for (const w of words) { const next = (rows.at(-1) + ' ' + w).trim(); if (rows.at(-1) && rows.length < n && g.measureText(next).width > all / n * 1.12) rows.push(w); else rows[rows.length - 1] = next; }
      const em = Math.min(room / Math.max(...rows.map(r => g.measureText(r).width)) * 100, (S.b - S.t) * .5 / rows.length / .86, .17 * W); if (!best || em > best.em * 1.04) best = { em, rows };
    }
    const { em, rows } = best, step = em * .86, top = .47 * H - step * rows.length / 2 + em * .72;
    let n = 0;
    rows.forEach((r, i) => {
      font(em); const start = mid - g.measureText(r).width / 2 + .02 * em; let before = '';
      for (const ch of r) {
        const come = outExpo(clamp((t - .05 * n) / 1.5)), x = start + g.measureText(before).width; before += ch; n++;
        if (ch === ' ' || come <= 0) continue;
        g.globalAlpha = clamp(come * 1.2) * clamp(q.title * 1.6); g.fillStyle = this.tone(g, this.title_, .25 + .75 * clamp((t - .4 - .05 * n) / 1.4), em * .4); const y = top + i * step + (1 - come) * .14 * em;
        this.mark(Math.round(x * 4) + Math.round(y * 40) + ch.codePointAt(0) * 7 + Math.round(g.globalAlpha * 200) * 977);
        g.save(); g.translate(0, y - em * .36); g.fillText(ch, x, em * .36); g.restore();
      }
    });
    const low = top + step * (rows.length - 1); this.titled = (low - .47 * H) / H;
    const line = (text, size, y, from, max) => { const show = inOut(clamp((t - from) / 1.1)) * clamp(q.title * 1.6); if (!text || show <= 0) return; g.fontStretch = 'normal'; g.font = `600 ${size}px Instrument, "Nirmala UI", sans-serif`; g.letterSpacing = max + 'px'; g.textAlign = 'center'; const fit = Math.min(1, room / g.measureText(text).width); g.globalAlpha = show; this.mark(Math.round(show * 300) + Math.round(y)); g.save(); g.translate(mid, y); g.scale(fit, fit); g.fillStyle = this.tone(g, this.small, 0, size); g.fillText(text, max / 2, 0); g.restore(); };
    const u = .0145 * W; line(this.artist.toUpperCase(), u, low + .055 * H + u * .6, 1, u * .42); line(this.note, u * .98, low + .055 * H + u * 2.6, 1.7, u * .02);
    g.globalAlpha = 1; g.textAlign = 'start'; g.letterSpacing = '0px';
  }

  /** Where the letters of a line stand: beside the artist as always, or strung along a curve. */
  seat(i) {
    const line = this.words[i], key = `${i}|${artist}|${W}|${H}|${S.l}|${S.r}|${S.t}|${S.b}`;
    if (line.key === key) return line.seated;
    line.key = key;
    const words = this.lines[i].words, face = line.face, spot = [];
    const fit = fitPoster(words, face, (line.rows || 3) + (words.length > 7 ? 1 : 0), line.split, line.prize);
    let j = 0;
    fit.rows.forEach((row, r) => {
      const em = fit.sizes[r], left = SIDE === 'right' ? fit.lefts[r] : W - fit.lefts[r] - fit.wide[r] * em;
      this.font(em, face);
      const upper = face === 'heavy', whole = row.map(w => upper ? w.text.toUpperCase() : w.text).join(' '), k = fit.wide[r] * em / (this.g.measureText(whole).width || 1);
      let before = '';
      for (const w of row) {
        const text = upper ? w.text.toUpperCase() : w.text, chars = [...text];
        const start = this.g.measureText(before).width;
        const letters = chars.map((ch, n) => { const a = this.g.measureText(chars.slice(0, n).join('')).width, b = this.g.measureText(chars.slice(0, n + 1).join('')).width; return { ch, x: left + (start + (a + b) / 2) * k, w: (b - a) * k }; });
        const base = fit.tops[r] + fit.inks[r].up * em;
        spot.push({ em, letters, base, up: fit.inks[r].up, k, x: (letters[0].x - letters[0].w / 2 + letters.at(-1).x + letters.at(-1).w / 2) / 2, y: base - fit.inks[r].up * em / 2 });
        before += text + ' '; j++;
      }
    });
    return line.seated = spot;
  }

  font(em, face) {
    const g = this.g;
    g.fontStretch = face === 'heavy' ? 'condensed' : 'normal';
    g.letterSpacing = (face === 'heavy' ? -0.012 : face === 'sharp' ? -0.02 : -0.035) * em + 'px';
    g.font = `${{ heavy: '800', sharp: 'italic 560', soft: '640' }[face]} ${em}px ${{ heavy: 'Archivo', sharp: 'Bodoni', soft: 'Bricolage' }[face]}, "Nirmala UI", sans-serif`;
  }

  speak(g, ms, v) {
    this.seats = {};
    for (let i = 0; i < this.lines.length; i++) {
      const l = this.lines[i], next = this.lines[i + 1], line = this.words[i], linger = (line.linger || 0) * 1000;
      const end = Math.min(l.end, next ? next.t - 200 : Infinity, this.poster ? this.until - 200 : Infinity);
      if (ms < l.t - 700 || ms > end + linger + 260) continue;
      const seats = this.seat(i);
      l.words.forEach((w, j) => {
        const p = line.words[j], s = seats[j], m = p.move;
        v.t = (ms - w.t) / 1000; v.left = (end - ms) / 1000; v.word = j;
        this.seats[`L${i}.${j}`] = s;
        const tag = this.tags[`L${i}.${j}`];
        if (tag && v.t > -0.1) this.seats[tag] = { ...s, t: v.t, gone: clamp((end - ms) / 250) };
        const leaving = p.stays ? 1 : clamp(1 - (ms - end) / 220);
        if (v.t < -0.1 && !p.early) return;
        this.font(s.em, line.face);
        g.textBaseline = 'alphabetic'; g.textAlign = 'center';
        g.letterSpacing = '0px';
        const n = s.letters.length;
        for (let a = 0; a < n; a++) {
          const L = s.letters[a];
          v.i = a; v.n = n; v.c = n > 1 ? a / (n - 1) * 2 - 1 : 0; v.r = this.chance(a + j * 13, i + 5); v.q = this.chance(a + j * 13, i + 6); v.z = this.chance(a + j * 13, i + 7);
          for (const side of p.halves ? [-1, 1] : [0]) {
            v.s = side;
            const show = clamp(m.show ? m.show(v) : outExpo((v.t + 0.06) / 0.3)) * leaving;
            if (show < 0.004) continue;
            const rise = m.y ? m.y(v) : m.show ? 0 : (1 - outExpo((v.t + 0.06) / 0.35)) * 0.18;
            g.save();
            g.globalAlpha = show;
            g.translate(L.x + (m.x ? m.x(v) : 0) * s.em, s.base - s.up * s.em / 2 + rise * s.em);
            if (m.turn) g.rotate(m.turn(v) * Math.PI / 180);
            if (m.skew) g.transform(1, 0, Math.tan(m.skew(v) * Math.PI / 180), 1, 0, 0);
            const z = m.size ? m.size(v) : 1;
            g.scale(z * (m.wide ? m.wide(v) : 1) * s.k, z * (m.tall ? m.tall(v) : 1));
            if (side) {
              // a torn edge, the same for both halves
              const e = s.em, tear = u => (this.chance(Math.round(u * 6) + a * 7, i) - 0.5) * 0.08 * e;
              g.beginPath(); g.moveTo(-e, side * e * 1.5);
              for (let u = -1; u <= 1.001; u += 1 / 3) g.lineTo(u * e, tear(u) + v.c * 0.04 * e);
              g.lineTo(e, side * e * 1.5); g.closePath(); g.clip();
            }
            const y = s.up * s.em / 2;
            if (this.film) {
              if (p.fill === 'smoke') v.i = 0;   // smoke is one cloud, not one for each letter
              g.fillStyle = this.tone(g, p.ink, m.mix ? m.mix(v) : outExpo((v.t - 0.05) / 0.9), y); g.fillText(L.ch, 0, y);
              const q = g.getTransform(); for (const x of [q.a, q.b, q.c, q.d, q.e / 40, q.f / 40, show, side, L.ch.codePointAt(0)]) this.mark(Math.round(x * 400));
              g.restore(); continue; }
            const deep = m.deep ? m.deep(v) : 0;
            if (deep > 0.004) {
              g.fillStyle = p.side || '#000';
              const steps = Math.ceil(deep * s.em / 2.2);
              for (let d = steps; d > 0; d--) { const o = deep * s.em * d / steps; g.fillText(L.ch, o, y + o); }
            }
            const mix = m.mix ? clamp(m.mix(v)) : 0;
            g.fillStyle = p.colour || '#fff'; g.fillText(L.ch, 0, y);
            if (mix > 0 && p.colour2) { g.globalAlpha = show * mix; g.fillStyle = p.colour2; g.fillText(L.ch, 0, y); g.globalAlpha = show; }
            if (p.edge) { g.strokeStyle = p.edge; g.lineWidth = s.em * 0.02; g.strokeText(L.ch, 0, y); }
            g.restore();
          }
        }
      });
    }
    g.globalAlpha = 1; g.textAlign = 'start';
  }
}
