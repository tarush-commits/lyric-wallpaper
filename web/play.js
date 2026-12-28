'use strict';
/* Everything that answers to the hand, the beat or gravity. app.js decides what is on
   screen; this file moves it. Loaded before app.js and driven by its frame loop. */

/* ---------- letters with weight ---------- */

const debris = (() => {
  const { Engine, Bodies, Body, Composite, Sleeping, Query } = Matter;
  const engine = Engine.create({ enableSleeping: true, gravity: { x: 0, y: 1, scale: 0.0016 } });
  const MOST = 34;
  let pieces = [], fixed = [], held = null, still = '';

  // floor, sides, desktop icons and the card are solid
  function solids(list) {
    const key = JSON.stringify(list.map(b => b.map(Math.round)));
    if (key === still) return;
    still = key;
    Composite.remove(engine.world, fixed);
    fixed = list.map(([l, t, r, b]) => Bodies.rectangle((l + r) / 2, (t + b) / 2, r - l, b - t, { isStatic: true, friction: 0.7, chamfer: { radius: 4 } }));
    Composite.add(engine.world, fixed);
    pieces.forEach(p => Sleeping.set(p.body, false));
  }

  function pin(p, size, clear) {
    const { x, y } = p.body.position;
    p.el.style.transform = `translate(${x - p.w / 2}px,${y - p.h / 2}px) rotate(${p.body.angle}rad) scale(${size})`;
    p.el.style.opacity = clear;
  }

  function add(el, box, scale, { push = [0, 0], life = 7500 } = {}) {
    const w = Math.max(6, box.width * scale), h = Math.max(6, box.height * scale);
    const body = Bodies.rectangle(box.left + box.width / 2, box.top + box.height / 2, w, h,
      { restitution: 0.32, friction: 0.55, frictionAir: 0.008, density: 0.0012, chamfer: { radius: Math.min(w, h) * 0.12 } });
    Body.setVelocity(body, { x: push[0] + (Math.random() - 0.5) * 3, y: push[1] - Math.random() * 2 });
    Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.16);
    Composite.add(engine.world, body);
    const p = { el, body, w: box.width, h: box.height, scale, clear: 1, born: performance.now(), life };
    pieces.push(p);
    pin(p, 1, 1);
    // the oldest make room
    pieces.slice(0, Math.max(0, pieces.length - MOST)).forEach(q => { q.life = Math.min(q.life, performance.now() - q.born + 500); });
    return p;
  }

  /** Breaks words into letters and lets go of them. */
  function letters(words, scale = 0.4, options) {
    const host = $('debris'), found = [];
    for (const el of words.flatMap(w => +getComputedStyle(w).opacity < 0.2 ? [] : w.querySelector('.l') ? [...w.querySelectorAll('.l')] : [w])) {
      const text = el.firstChild;
      if (!text || text.nodeType !== 3) continue;
      const style = getComputedStyle(el), upper = style.textTransform === 'uppercase', size = parseFloat(style.fontSize);
      let i = 0;
      for (const ch of text.data) {
        const range = document.createRange();
        range.setStart(text, i); range.setEnd(text, i += ch.length);
        const r = range.getBoundingClientRect();
        if (ch.trim() && r.width) found.push({ ch: upper ? ch.toUpperCase() : ch, r, size, style });
      }
    }
    for (const { ch, r, size, style } of found) {
      ruler.font = `${style.fontStyle} ${style.fontWeight} ${size}px ${style.fontFamily}`;
      const m = ruler.measureText(ch), up = m.actualBoundingBoxAscent, down = m.actualBoundingBoxDescent;
      const base = r.top + r.height / 2 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
      const box = { left: r.left, top: base - up, width: r.width, height: Math.max(4, up + down) };
      const s = document.createElement('i');
      s.className = 'piece';
      s.style.cssText = `width:${box.width}px;height:${box.height}px;font:${style.fontStyle} ${style.fontWeight} ${size}px/1 ${style.fontFamily};font-stretch:${style.fontStretch};color:${style.color}`;
      const g = document.createElement('b');
      g.textContent = ch;
      g.style.top = r.top - box.top + (r.height - size) / 2 + 'px';
      s.append(g); host.append(s);
      add(s, box, scale, options);
    }
  }

  /** Lets a whole element drop as one solid thing. */
  function whole(el, scale = 0.9) {
    const r = el.getBoundingClientRect(), copy = el.cloneNode(true);
    copy.classList.add('piece');
    copy.style.cssText += `;left:0;top:0;margin:0;width:${r.width}px;height:${r.height}px;opacity:1;visibility:visible;transform-origin:50% 50%`;
    copy.querySelectorAll('.w').forEach(w => { w.style.opacity = 1; w.style.transform = w.style.filter = 'none'; });
    $('debris').append(copy);
    add(copy, r, scale, { life: 5200 });
  }

  function step(now, dt) {
    if (!pieces.length) return false;
    // a letter falling past the words of the next line would only make both unreadable
    const read = [...$('behind').querySelectorAll('.w')].filter(e => +e.style.opacity > 0.02).map(e => e.getBoundingClientRect());
    let awake = false;
    for (let left = Math.min(dt, 50); left > 0; left -= 8.4) Engine.update(engine, Math.min(left, 8.4));
    pieces = pieces.filter(p => {
      const age = now - p.born, going = clamp((age - p.life) / 700);
      const { y } = p.body.position;
      if (going >= 1 || y > H * 1.5) {
        Composite.remove(engine.world, p.body); p.el.remove();
        if (held && held.p === p) held = null;
        return false;
      }
      if (!p.body.isSleeping || going || age < 700) {
        awake = true;
        const s = 1 + (p.scale - 1) * outExpo(age / 620), { min, max } = p.body.bounds;
        const crossing = read.some(r => max.x > r.left - 6 && min.x < r.right + 6 && max.y > r.top - 4 && min.y < r.bottom + 4);
        p.clear += ((crossing ? 0 : 1) - p.clear) * (1 - Math.exp(-dt / (crossing ? 45 : 130)));
        if (Math.abs(p.clear - (crossing ? 0 : 1)) > 0.02) awake = true;
        pin(p, s * (1 - going * 0.4), (1 - going) * p.clear * (1 - 0.28 * clamp(age / 1200)));
      }
      return true;
    });
    // pieces about to fade must be looked at again even when everything sleeps
    return awake || !!held || pieces.some(p => now - p.born > p.life - 60);
  }

  const wake = p => Sleeping.set(p.body, false);
  return {
    solids, letters, whole, step,
    get count() { return pieces.length; },
    clear() { pieces.forEach(p => { p.life = 0; }); },
    /** The bass kicks what lies on the floor. */
    kick(power) {
      for (const p of pieces) if (p.body.speed < 1.4) {
        wake(p);
        Body.setVelocity(p.body, { x: p.body.velocity.x + (Math.random() - 0.5) * 2.4 * power, y: -(2.2 + Math.random() * 3.4) * power });
        Body.setAngularVelocity(p.body, (Math.random() - 0.5) * 0.12 * power);
      }
    },
    /** A click throws things outward. */
    burst(x, y) {
      for (const p of pieces) {
        const dx = p.body.position.x - x, dy = p.body.position.y - y, d = Math.hypot(dx, dy) || 1, reach = 0.24 * W;
        if (d > reach) continue;
        wake(p);
        const f = (1 - d / reach) * 17;
        Body.setVelocity(p.body, { x: dx / d * f, y: dy / d * f - 5 });
      }
    },
    /** The passing pointer nudges. */
    brush(x, y, vx, vy) {
      for (const b of Query.point(pieces.map(p => p.body), { x, y })) if (!held || held.p.body !== b) {
        Sleeping.set(b, false);
        Body.setVelocity(b, { x: b.velocity.x + clamp(vx * 0.35, -9, 9), y: b.velocity.y + clamp(vy * 0.35, -9, 9) });
      }
    },
    grab(x, y) {
      const b = Query.point(pieces.map(p => p.body), { x, y })[0];
      if (!b) return false;
      held = { p: pieces.find(p => p.body === b), x, y };
      held.p.life += 5000; wake(held.p);
      return true;
    },
    drag(x, y) {
      if (!held) return;
      const b = held.p.body;
      Sleeping.set(b, false);
      Body.setVelocity(b, { x: (x - b.position.x) * 0.32, y: (y - b.position.y) * 0.32 });
    },
    drop() { held = null; },
    boxes: () => pieces.map(p => p.body.bounds).map(b => [b.min.x, b.min.y, b.max.x, b.max.y]),
  };
})();

/* ---------- the sound ---------- */

// Levels from the app, 0 to 1. `kick` jumps on a beat and dies away.
const sound = { bass: 0, high: 0, kick: 0, seen: 0, want: [0, 0] };
function heard(d) {
  sound.want = [d.b, d.h]; sound.seen = performance.now();
  if (d.k > 0) {
    sound.kick = Math.max(sound.kick, d.k);
    if (d.k > 0.55) debris.kick(d.k);
  }
}
function settle(dt) {
  if (performance.now() - sound.seen > 400) sound.want = [0, 0];
  const quick = 1 - Math.exp(-dt / 55), slow = 1 - Math.exp(-dt / 170);
  sound.bass += (sound.want[0] - sound.bass) * (sound.want[0] > sound.bass ? quick : slow);
  sound.high += (sound.want[1] - sound.high) * (sound.want[1] > sound.high ? quick : slow);
  sound.kick *= Math.exp(-dt / 150);
  return sound.bass + sound.high + sound.kick > 0.02;
}

/* ---------- dust in the light ---------- */

const dust = (() => {
  const motes = Array.from({ length: 46 }, (_, i) => ({ x: (i * 0.618) % 1, y: (i * 0.377) % 1, z: 0.3 + (i * 0.733) % 0.7, s: i * 1.7 }));
  return (wall, colour) => {
    const c = $('dust'), w = Math.round(W / 2), h = Math.round(H / 2);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d');
    g.clearRect(0, 0, w, h);
    g.fillStyle = colour;
    for (const m of motes) {
      const t = wall / 1000;
      const x = ((m.x + t * 0.006 * m.z + Math.sin(t * 0.21 + m.s) * 0.012 + drift[0] * 0.018 * m.z) % 1 + 1) % 1;
      const y = ((m.y - t * 0.009 * m.z + Math.cos(t * 0.17 + m.s) * 0.014 + drift[1] * 0.014 * m.z) % 1 + 1) % 1;
      g.globalAlpha = (0.16 + 0.3 * Math.sin(t * 0.5 + m.s) ** 2) * m.z * (1 + sound.high * 1.6) * Math.min(1, y * 6, (1 - y) * 6);
      g.beginPath(); g.arc(x * w, y * h, (0.5 + 1.15 * m.z) * (1 + sound.high * 0.7), 0, 7); g.fill();
    }
  };
})();

/* ---------- a scene with depth ---------- */

// Slides the pixels of a landscape by how far away they are. Never used on a cut-out person.
// The same surface carries the click waves, which bend it whether or not it has depth.
class Diorama {
  constructor(canvas, widest = 4096) {
    this.canvas = canvas; this.widest = widest;
    const gl = this.gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true });
    if (!gl) return;
    const p = program(gl, FLAT, `precision highp float;varying vec2 v;uniform sampler2D image,depth;uniform vec2 move;uniform vec4 place;uniform float bend;uniform vec4 lamp,glow;uniform float calm;${WAVES}
      void main(){
        vec2 u=v;
        if(bend>0.)u-=slope(place.xy+v*place.zw)*bend/place.zw;
        // walk back along the view until the surface there has moved to this pixel
        vec2 at=u;
        if(move!=vec2(0.))for(int i=0;i<7;i++){float d=texture2D(depth,at).r;at=mix(at,u-move*(d-.35),.6);}
        vec4 c=texture2D(image,clamp(at,.0005,.9995));
        if(calm>0.)c=mix(c,texture2D(depth,v),calm);
        // the light that breathes with the music, laid on softly: it lifts what is bright and leaves the dark alone
        if(glow.a>0.){float a=glow.a*max(0.,1.-length((place.xy+v*place.zw-lamp.xy)/lamp.zw)/.72);
          vec3 b=c.rgb,d=mix(((16.*b-12.)*b+4.)*b,sqrt(b),step(.25,b)),s=glow.rgb;
          c.rgb=mix(b,mix(b-(1.-2.*s)*b*(1.-b),b+(2.*s-1.)*(d-b),step(.5,s)),a);}
        gl_FragColor=c;}`);
    triangle(gl);
    this.textures = [0, 1].map(i => {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
      return t;
    });
    this.at = Object.fromEntries(['image', 'depth', 'move', 'place', 'bend', 'drops', 'lamp', 'glow', 'calm'].map(n => [n, gl.getUniformLocation(p, n)]));
    gl.uniform1i(this.at.image, 0); gl.uniform1i(this.at.depth, 1);
  }
  load(image, depth) {
    const gl = this.gl;
    if (!gl) return false;
    const k = Math.min(1, this.widest / image.naturalWidth);
    this.canvas.width = Math.round(image.naturalWidth * k); this.canvas.height = Math.round(image.naturalHeight * k);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    [image, depth].forEach((im, i) => { if (!im) return; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.textures[i]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); });
    this.last = '';
    return true;
  }
  /** `place` is where the layer sits on the screen, in screen widths; `bend` is how far a wave pulls the picture.
      `light` is a soft light on it: middle and reach in screen widths, colour, strength. A layer without depth can carry
      a second picture instead, and `calm` is how much of that one shows. Nothing is drawn while nothing changed. */
  draw(x, y, place = [0, 0, 1, 1], bend = 0, light = null, calm = 0) {
    const key = x.toFixed(4) + y.toFixed(4) + (light ? light.map(v => v.toFixed(2)) : '') + calm.toFixed(3), waves = bend > 0 && water.alive;
    if (!this.gl || (key === this.last && !waves && !this.wavy)) return;
    this.last = key; this.wavy = waves;
    const gl = this.gl;
    gl.uniform2f(this.at.move, x, y);
    gl.uniform4f(this.at.place, ...place);
    gl.uniform1f(this.at.bend, waves ? bend : 0);
    gl.uniform1f(this.at.calm, calm);
    if (light) { gl.uniform4f(this.at.lamp, ...light.slice(0, 4)); gl.uniform4f(this.at.glow, ...light.slice(4)); }
    if (waves) gl.uniform4fv(this.at.drops, water.uniforms);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

/* ---------- words that act ---------- */

const ACTS = [
  ['fall', /^(fall(s|ing|en)?|fell|drop(s|ped|ping)?|slip(s|ped|ping)?|trip|tumbl\w+|gir\w*)$/],
  ['sink', /^(sink(s|ing)?|sank|drown\w*|shame|below|under|deep(er)?|heavy|lonely)$/],
  ['melt', /^(overdos\w*|melt\w*|drunk|dizzy|wasted|burn\w*|fire|flames?|blur\w*|poison|aag)$/],
  ['shake', /^(shak\w+|afraid|scared?|cold|freez\w+|scream\w*|crazy|insane|trembl\w+|thunder|earthquake)$/],
  ['rise', /^(fly(ing)?|flew|ris(e|ing)|higher|heaven|float\w*|sky|wings?|udd?\w*|aasmaan)$/],
  ['break', /^(break(s|ing)?|brok(e|en)|shatter\w*|crash\w*|crack\w*|torn|heartbreak\w*|toot\w*|tuta)$/],
  ['fade', /^(gone|goodbye|disappear\w*|vanish\w*|fad(e|es|ed|ing)|ghost|forgotten|alvida)$/],
  ['beat', /^(heart(s|beat)?|pulse|alive|dil|dhadkan\w*)$/],
];
const SILENCED = /\b(don'?t|never|no|not|can'?t|won'?t|without)\b.*\b(talk\w*|speak\w*|words?)\b/;

/** Gives a few words a part to play: at most one a line, and never two within seven seconds. */
function cast(lines) {
  let free = -Infinity;
  for (const l of lines) {
    if (l.t < free) continue;
    const silenced = SILENCED.test(l.text.toLowerCase().replace(/’/g, "'"));
    for (const w of l.words) {
      const bare = w.text.toLowerCase().replace(/[^\p{L}']/gu, '');
      const act = silenced && /^(talk|speak|word)/.test(bare) ? 'cut' : (ACTS.find(([, re]) => re.test(bare)) || [])[0];
      if (act) { w.act = act; free = l.t + 7000; break; }
    }
  }
}

/** The pose of an acting word a while after it is sung. Null once it has nothing more to do. */
function pose(act, ms, em, wide = em) {
  const p = clamp(ms / 1000), out = outExpo(ms / 900), spring = 1 - Math.exp(-ms / 260) * Math.cos(ms / 95);
  switch (act) {
    case 'fall': return { origin: '4% 88%', transform: `rotate(${Math.min(11, 15 * em / wide) * spring}deg)`, busy: ms < 1800 };
    case 'sink': return { transform: `translateY(${0.24 * em * inOut(ms / 1500)}px)`, opacity: 1 - 0.5 * inOut(ms / 1500), busy: ms < 1500 };
    case 'melt': return { origin: '50% 0', transform: `scaleY(${1 + 0.13 * inOut(ms / 1700)}) skewX(${Math.sin(ms / 310) * 3.4 * p}deg)`, blur: 0.022 * em * (0.5 + 0.5 * Math.sin(ms / 420 - 1.5)) * p, busy: true };
    case 'shake': { const a = 0.035 * em * Math.exp(-ms / 650); return { transform: `translate(${Math.sin(ms / 11) * a}px,${Math.cos(ms / 14) * a * 0.6}px)`, busy: ms < 2600 }; }
    case 'rise': return { transform: `translateY(${-0.13 * em * out + Math.sin(ms / 520) * 0.02 * em}px) rotate(${Math.sin(ms / 700) * 1.1}deg)`, busy: true };
    case 'break': return { crack: spring * Math.min(1, 2 * em / wide), busy: ms < 1800 };
    case 'fade': return { opacity: 1 - 0.74 * inOut(ms / 1500), blur: 0.03 * em * inOut(ms / 1500), busy: ms < 1500 };
    case 'cut': return { clip: ms < 210 ? null : 'inset(-20% 46% -20% -10%)', transform: ms > 210 && ms < 330 ? `translateX(${0.03 * em}px)` : 'none', busy: ms < 400 };
    case 'beat': { const t = ms % 860, b = Math.exp(-t / 90) + 0.6 * Math.exp(-Math.abs(t - 210) / 70); return { transform: `scale(${1 + 0.055 * b})`, busy: true }; }
  }
  return null;
}
