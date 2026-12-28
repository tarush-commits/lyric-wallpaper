'use strict';
/* What the pointer does to the picture: water that bends it, and the hover effects.
   Loaded before play.js; app.js hands over the pointer and calls touch.step once a frame. */

/* ---------- water ---------- */

// Rings are worked out rather than simulated, so every layer can bend by exactly the same wave.
// Lengths are in screen widths. A drop is x, y, age in seconds, strength. The twin of this is slope() below.
const DROPS = 6;
// A click used to fill the screen, about 0.57 widths from the middle to a corner. The aim is 65% of that.
const REACH = 0.37, SPEED = 0.22;
const WAVES = `
  uniform vec4 drops[${DROPS}];
  vec2 slope(vec2 p){
    vec2 g=vec2(0.);
    for(int i=0;i<${DROPS};i++){
      vec4 q=drops[i];
      if(q.w<=0.)continue;
      vec2 d=p-q.xy;float r=length(d)+1e-4;
      float s=q.z*${SPEED}-r+.0028*sin(d.x*31.+q.z*1.3)+.0028*sin(d.y*27.-q.z);
      if(s<-.03||r>${REACH})continue;
      float m=max(s,0.);
      g+=d/r*sin(s*(84.+30.*exp(-m*5.)))*smoothstep(-.03,.03,s)*exp(-m*2.2)*smoothstep(0.,.018,r)/(.62+1.15*sqrt(r))*(1.-smoothstep(${REACH * 0.6},${REACH},r))*q.w;
    }
    return g;
  }`;

const water = (() => {
  const LIFE = 5.5;
  let list = [], ended = false;
  const now = () => performance.now() / 1000;
  const flat = new Float32Array(DROPS * 4);
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  return {
    drop(x, y, power = 1) {
      list.push({ x: x / W, y: y / W, at: now(), power });
      if (list.length > DROPS) list.shift();
    },
    get alive() { return list.length > 0; },
    /** Ages the drops. True while the surface moves, and once more so that every layer ends up still. */
    step() {
      const t = now(), was = list.length;
      list = list.filter(d => t - d.at < LIFE);
      flat.fill(0);
      list.forEach((d, i) => { const age = t - d.at; flat.set([d.x, d.y, age, d.power * 1.1 * Math.exp(-age * 0.3) * (1 - age / LIFE) * Math.min(1, age * 7)], i * 4); });
      ended = was > 0 && !list.length;
      return was > 0;
    },
    get stirred() { return list.length > 0 || ended; },
    uniforms: flat,
    /** Which way, and how steeply, the surface leans at a point on the screen. */
    slope(x, y) {
      x /= W; y /= W;
      let gx = 0, gy = 0;
      for (let i = 0; i < list.length; i++) {
        const [qx, qy, age, power] = flat.subarray(i * 4, i * 4 + 4);
        const dx = x - qx, dy = y - qy, r = Math.hypot(dx, dy) + 1e-4;
        const s = age * SPEED - r + 0.0028 * Math.sin(dx * 31 + age * 1.3) + 0.0028 * Math.sin(dy * 27 - age);
        if (s < -0.03 || r > REACH) continue;
        const m = Math.max(s, 0);
        const v = Math.sin(s * (84 + 30 * Math.exp(-m * 5))) * smooth(-0.03, 0.03, s) * Math.exp(-m * 2.2) * smooth(0, 0.018, r) / (0.62 + 1.15 * Math.sqrt(r)) * (1 - smooth(REACH * 0.6, REACH, r)) * power;
        gx += dx / r * v; gy += dy / r * v;
      }
      return [gx, gy];
    },
  };
})();

function program(gl, vertex, fragment) {
  const make = (kind, code) => {
    const s = gl.createShader(kind); gl.shaderSource(s, code); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('shader: ' + gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, make(gl.VERTEX_SHADER, vertex)); gl.attachShader(p, make(gl.FRAGMENT_SHADER, fragment));
  gl.bindAttribLocation(p, 0, 'a');
  gl.linkProgram(p); gl.useProgram(p);
  return p;
}
const FLAT = 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}';
function triangle(gl) {
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
}

// The light on the waves: bright along the flanks that face it, a little shade on the others.
const shine = (() => {
  let gl, at, shown = false;
  const start = () => {
    gl = $('shine').getContext('webgl', { alpha: true, premultipliedAlpha: true });
    if (!gl) return;
    const p = program(gl, FLAT, `precision highp float;varying vec2 v;uniform float tall,time,gain;uniform vec3 light;${WAVES}
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
      void main(){
        vec2 p=vec2(v.x,v.y*tall),g=slope(p);
        float steep=length(g);
        if(steep<.004){gl_FragColor=vec4(0.);return;}
        // water is never perfectly round, so the light breaks into glints
        vec2 rough=vec2(noise(p*26.+time*.5),noise(p*26.+40.-time*.4))-.5;
        vec2 fine=vec2(noise(p*90.-time),noise(p*90.+9.+time))-.5;
        vec3 n=normalize(vec3(-(g+(rough*1.1+fine*.35)*min(steep,.5))*1.25,1.));
        float key=pow(max(dot(n,normalize(vec3(-.30,-.36,1.))),0.),130.);
        float fill=pow(max(dot(n,normalize(vec3(.34,.30,1.))),0.),46.);
        float on=smoothstep(.02,.22,steep);
        float glint=(key*1.15+fill*.62)*on*(.35+.95*noise(p*11.+3.));
        float shade=clamp(dot(g,vec2(-.6,-.7)),0.,1.)*.42+clamp(steep,0.,1.)*.07;
        vec3 c=mix(light,vec3(1.),clamp(glint*.9,0.,1.))*clamp(glint,0.,1.);
        gl_FragColor=vec4(c,clamp(shade+glint*.6,0.,.95))*gain;}`);
    triangle(gl);
    at = Object.fromEntries(['tall', 'time', 'light', 'drops', 'gain'].map(n => [n, gl.getUniformLocation(p, n)]));
  };
  return gain => {
    if (!water.stirred) return;
    if (!gl && gl !== null) start();
    if (!gl) return;
    const c = $('shine'), k = lite ? 0.45 : 0.8, w = Math.round(W * k), h = Math.round(H * k);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; gl.viewport(0, 0, w, h); }
    if (shown !== water.alive) { shown = water.alive; c.style.display = shown ? 'block' : 'none'; }
    if (!shown) return;
    gl.uniform1f(at.tall, H / W); gl.uniform1f(at.time, performance.now() / 1000 % 1000); gl.uniform1f(at.gain, gain);
    gl.uniform3fv(at.light, song.meta.palette.light.map(v => v / 255));
    gl.uniform4fv(at.drops, water.uniforms);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
})();

/* ---------- where the pointer is ---------- */

// `x`, `y` glide after the real pointer, which is only reported about sixty times a second.
const hover = { on: false, x: 0, y: 0, vx: 0, vy: 0, to: null, near: 0, styles: new Set(),
  point(x, y) { if (!this.on) { this.x = x; this.y = y; } this.to = [x, y]; this.on = true; },
  leave() { this.on = false; },
  step(dt) {
    if (this.to) {
      const k = 1 - Math.exp(-dt / 28), x = this.x + (this.to[0] - this.x) * k, y = this.y + (this.to[1] - this.y) * k;
      this.vx = (x - this.x) / dt * 16.7; this.vy = (y - this.y) / dt * 16.7;
      this.x = x; this.y = y;
    }
    this.near += ((this.on ? 1 : 0) - this.near) * (1 - Math.exp(-dt / 200));
  } };

/* ---------- lyrics that lean away ---------- */

const magnet = (() => {
  // scripts whose letters join up or stack stay whole words
  const APART = /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{N}\p{P}\p{S}\p{M}]+$/u;
  const JOINED = /^[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+$/u;
  let hosts = [], resting = true;

  /** Cuts words into letters without moving any of them, so that each can be pushed on its own. */
  function adopt(host, words) {
    const cuts = [];
    for (const { el, size } of words) {
      const text = el.textContent;
      if (!APART.test(text)) continue;
      const node = el.firstChild, whole = document.createRange(), marks = [];
      whole.selectNodeContents(el);
      let i = 0;
      for (const ch of text) {
        if (/\p{M}/u.test(ch) && marks.length) { marks.at(-1).ch += ch; marks.at(-1).end = i += ch.length; continue; }
        marks.push({ ch, from: i, end: i += ch.length });
      }
      for (const m of marks) { const r = document.createRange(); r.setStart(node, m.from); r.setEnd(node, m.end); m.wide = r.getBoundingClientRect().width; }
      cuts.push({ el, size, marks, k: el.offsetWidth / (el.getBoundingClientRect().width || 1), solid: JOINED.test(text) });
    }
    for (const c of cuts) {
      c.el.classList.toggle('solid', c.solid);
      c.el.replaceChildren(...c.marks.map(m => { const s = document.createElement('i'); s.className = 'l'; s.textContent = m.ch; s.style.width = m.wide * c.k / c.size + 'em'; return s; }));
    }
    const home = host.getBoundingClientRect();
    const parts = words.flatMap(({ el, size }) => (el.querySelector('.l') ? [...el.children] : [el]).map(l => {
      const r = l.getBoundingClientRect();
      return { l, whole: l === el, size, hx: r.left + r.width / 2 - home.left, hy: r.top + r.height / 2 - home.top, x: 0, y: 0, vx: 0, vy: 0, set: false };
    }));
    hosts = hosts.filter(h => h.host.isConnected);
    hosts.push({ host, parts });
  }

  function step(dt) {
    const pulling = hover.styles.has('lyrics') && hover.near > 0.01;
    if (!pulling && !water.stirred && resting) return false;
    hosts = hosts.filter(h => h.host.isConnected);
    const reach = 0.13 * W, places = hosts.map(h => h.host.style.visibility === 'hidden' ? null : h.host.getBoundingClientRect());
    let still = true;
    const t = Math.min(dt, 34) / 1000;
    hosts.forEach(({ parts }, i) => {
      const at = places[i];
      if (!at) return;
      for (const p of parts) {
        const px = at.left + p.hx, py = at.top + p.hy;
        let tx = 0, ty = 0;
        if (pulling) {
          const dx = px - hover.x, dy = py - hover.y, d = Math.hypot(dx, dy) || 1;
          if (d < reach) {
            const f = (1 - d / reach) ** 2 * Math.min(0.055 * W, p.size * 0.62) * hover.near;
            tx = dx / d * f; ty = dy / d * f;
          }
        }
        // a spring that overshoots a little on its way home
        for (const [a, v, to] of [['x', 'vx', tx], ['y', 'vy', ty]]) {
          p[v] += ((to - p[a]) * 190 - p[v] * 15) * t;
          p[a] += p[v] * t;
        }
        let [gx, gy] = water.alive ? water.slope(px, py) : [0, 0];
        const x = p.x + gx * Math.min(0.022 * W, p.size * 0.17), y = p.y + gy * Math.min(0.022 * W, p.size * 0.17);
        const busy = Math.abs(x) + Math.abs(y) + (Math.abs(p.vx) + Math.abs(p.vy)) * 0.02 > 0.08;
        if (busy) {
          still = false; p.set = true;
          p.l.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`;
          if (!p.whole) p.l.style.rotate = ((p.x / p.size) * 34 + gx * 9).toFixed(2) + 'deg';
        } else if (p.set) { p.set = false; p.x = p.y = p.vx = p.vy = 0; p.l.style.translate = p.l.style.rotate = ''; }
      }
    });
    resting = still && !water.alive;
    return !resting;
  }
  return { adopt, step };
})();

/* ---------- a field of glowing dots ---------- */

const dots = (() => {
  const GAP = 8.5, FIELDS = 5;
  let gl, at, buffer, nx = 0, ny = 0, sim, out, live = false, size = '';
  function start() {
    gl = $('dots').getContext('webgl', { alpha: true, premultipliedAlpha: true });
    if (!gl) return;
    const p = program(gl, `attribute vec4 a;uniform vec2 screen;uniform float scale;varying float b;
      void main(){b=a.z;gl_Position=vec4(a.x/screen.x*2.-1.,1.-a.y/screen.y*2.,0.,1.);gl_PointSize=(4.+5.6*min(b,1.2))*scale;}`,
      `precision mediump float;varying float b;uniform vec3 dim,bright;uniform float cover;
      void main(){float d=length(gl_PointCoord-.5)*2.;float core=smoothstep(.56,.34,d),halo=pow(max(1.-d,0.),2.2)*.5*min(b,1.);
        float k=clamp((core+halo)*min(b*1.5,1.),0.,1.);vec3 c=mix(dim,bright,smoothstep(.25,.85,b));gl_FragColor=vec4(c*k,k*cover);}`);
    buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    at = Object.fromEntries(['screen', 'scale', 'dim', 'bright', 'cover'].map(n => [n, gl.getUniformLocation(p, n)]));
  }
  function fit() {
    if (size === W + 'x' + H) return;
    size = W + 'x' + H;
    nx = Math.ceil(W / GAP) + 1; ny = Math.ceil(H / GAP) + 1;
    sim = new Float32Array(nx * ny * FIELDS); out = new Float32Array(nx * ny * 4);
    const c = $('dots'), k = Math.min(devicePixelRatio || 1, 1.5);
    c.width = Math.round(W * k); c.height = Math.round(H * k);
    gl.viewport(0, 0, c.width, c.height);
    gl.uniform2f(at.screen, W, H); gl.uniform1f(at.scale, k);
  }
  /** Two of the cover's colours, turned into light: a coloured glow and a nearly white heart. */
  function colours() {
    const p = song.meta.palette, f = c => c.map(v => v / 255), glow = f(p.accent), top = Math.max(...glow);
    return [glow.map(v => 0.12 + v / top * 0.8), f(p.light).map(v => 0.55 + v * 0.45), 0.55];
  }
  return dt => {
    const wanted = hover.styles.has('dots') && (hover.near > 0.01 || water.alive);
    if (!wanted && !live) return false;
    if (!gl && gl !== null) start();
    if (!gl) return false;
    fit();
    const t = Math.min(dt, 34) / 1000, fall = Math.exp(-dt / 620), hole = 0.042 * W, glow = 0.15 * W, ring = water.uniforms;
    const quick = Math.min(1, Math.hypot(hover.vx, hover.vy) / 9), active = hover.styles.has('dots') ? hover.near : 0;
    let n = 0;
    for (let j = 0, i = 0; j < ny; j++) for (let k = 0; k < nx; k++, i += FIELDS) {
      const hx = k * GAP, hy = j * GAP;
      let e = sim[i + 4] * fall, x = sim[i], y = sim[i + 1];
      const dx = hx + x - hover.x, dy = hy + y - hover.y, d2 = dx * dx + dy * dy, ex = hx - hover.x, ey = hy - hover.y, e2 = ex * ex + ey * ey;
      if (active > 0.01 && e2 < glow * glow * 5) e = Math.max(e, Math.exp(-e2 / (glow * glow)) * (0.62 + 0.25 * quick) * active);
      let shock = 0;
      if (hover.styles.has('dots')) for (let q = 0; q < ring.length; q += 4) if (ring[q + 3] > 0 && ring[q + 2] * SPEED < REACH) {
        // the first wave of a click lights the dots as it runs through them
        const s = (Math.hypot(hx - ring[q] * W, hy - ring[q + 1] * W) - ring[q + 2] * SPEED * W) / (0.02 * W);
        if (s * s < 9) shock = Math.max(shock, Math.exp(-s * s) * (1 - ring[q + 2] * SPEED / REACH));
      }
      e = Math.max(e, shock);
      sim[i + 4] = e;
      if (e < 0.012) { sim[i] = sim[i + 1] = sim[i + 2] = sim[i + 3] = 0; continue; }
      let fx = -x * 85, fy = -y * 85;
      if (active > 0.01 && d2 < hole * hole * 2.6) {
        const d = Math.sqrt(d2) || 1, f = (1 - d / (hole * 1.61)) * 9000 * active;
        fx += dx / d * f + hover.vx * 60 * (1 - d / (hole * 1.61)); fy += dy / d * f + hover.vy * 60 * (1 - d / (hole * 1.61));
      }
      const vx = sim[i + 2] = (sim[i + 2] + fx * t) * Math.exp(-9 * t), vy = sim[i + 3] = (sim[i + 3] + fy * t) * Math.exp(-9 * t);
      x = sim[i] = x + vx * t; y = sim[i + 1] = y + vy * t;
      const pushed = Math.min(1, Math.hypot(x, y) / (GAP * 1.6)), twinkle = 0.72 + 0.28 * Math.sin(k * 12.9 + j * 78.2 + performance.now() / 700);
      out[n++] = hx + x; out[n++] = hy + y; out[n++] = e * (0.8 * twinkle + 0.95 * pushed + sound.high * 0.3) + shock * 0.5; out[n++] = 0;
    }
    live = n > 0;
    // light needs some dark to glow in, so a pale cover is dimmed softly around the pointer
    const pool = $('pool').style, pale = song.meta.palette.dark ? 0.35 : 1;
    pool.opacity = active * pale;
    pool.transform = `translate(${hover.x}px,${hover.y}px)`;
    const [dim, bright, cover] = colours();
    gl.uniform3fv(at.dim, dim); gl.uniform3fv(at.bright, bright); gl.uniform1f(at.cover, cover);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (n) { gl.bufferData(gl.ARRAY_BUFFER, out.subarray(0, n), gl.DYNAMIC_DRAW); gl.drawArrays(gl.POINTS, 0, n / 4); }
    return live;
  };
})();

/* ---------- a trail from the song's own world ---------- */

// What a song can be about, the words that give it away (Hindi ones too), and what it would leave behind, best first.
const THEMES = {
  water: [/^(rain\w*|water\w*|oceans?|seas?|rivers?|tears?|cry\w*|cried|drown\w*|waves?|swim\w*|baa?rish|paa?ni|blue|aansu\w*)$/, ['water', 'bubble', 'fish', 'jelly']],
  fire: [/^(fires?|burn\w*|flames?|hot|heat|blaz\w*|smok\w*|ash(es)?|aag)$/, ['ember', 'smoke', 'spark']],
  cold: [/^(snow\w*|winter|christmas|cold\w*|ice|frozen|freez\w*|december|silver)$/, ['snow', 'glass', 'feather']],
  night: [/^(stars?|nights?|midnight|moon\w*|sky|skies|lights?|shin\w*|dream\w*|space|imagin\w*|raat\w*|cha+nd|taa?re)$/, ['star', 'firefly', 'light', 'feather']],
  love: [/^(love\w*|hearts?|kiss\w*|roses?|flowers?|baby|darling|honey|beautiful|pya+r|ishq|dil|mohabbat|jaan\w*)$/, ['petal', 'heart', 'rose', 'butterfly']],
  wild: [/^(leaf|leaves|autumn|trees?|garden|forest|wild\w*|summer|spring|grow\w*|green)$/, ['leaf', 'maple', 'butterfly', 'firefly']],
  free: [/^(fly\w*|flew|free\w*|wings?|high\w*|heaven|angels?|air|float\w*|away|udd?\w*|aasma+n)$/, ['feather', 'butterfly', 'bubble', 'light']],
  pain: [/^(br[eo]a?k\w*|broken?|shatter\w*|hurt\w*|pain|lonely|alone|lost|gone|goodbye|torn|toot\w*|dard|tanha\w*)$/, ['glass', 'smoke', 'feather', 'rose']],
  rich: [/^(money|gold\w*|rich|diamonds?|cash|king|queen|crown|luck\w*|game\w*|play\w*|win\w*|bet)$/, ['gold', 'dice', 'glass', 'confetti']],
  party: [/^(party|danc\w*|tonight|club|music|songs?|sing\w*|rock\w*|beat|boom|naach\w*|gaana)$/, ['confetti', 'light', 'note', 'spark']],
  talk: [/^(talk\w*|say\w*|said|words?|call\w*|phone|letters?|names?|tell\w*|told|lie[sd]?|baat\w*|naam)$/, ['letters', 'note', 'feather']],
  power: [/^(electric\w*|lightning|thunder\w*|power\w*|energy|shock\w*|crazy|run\w*|fast|wild|danger\w*)$/, ['spark', 'light', 'ember']],
};
const hsl = ([r, g, b]) => {
  r /= 255; g /= 255; b /= 255;
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2;
  const h = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
};

/** The average colour along the bottom of a cover: what its picture stands on. */
function groundOf(cover) {
  const c = document.createElement('canvas'); c.width = c.height = 24;
  const g = c.getContext('2d'); g.drawImage(cover, 0, 0, 24, 24);
  const px = g.getImageData(0, 17, 24, 6).data;
  return [0, 1, 2].map(k => { let n = 0; for (let i = k; i < px.length; i += 4) n += px[i]; return n / (px.length / 4); });
}

/** Everything this song could leave behind, with how well each fits: its title, its words, the ground in its cover, its colours. */
function materials(title, words, meta, ground) {
  const fit = {}, add = (what, n) => { fit[what] = (fit[what] || 0) + n; };
  const split = s => s.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean), named = split(title), sung = split(words);
  for (const [re, list] of Object.values(THEMES)) {
    const n = 5 * Math.min(2, named.filter(w => re.test(w)).length) + 3.5 * Math.min(1, sung.filter(w => re.test(w)).length / 12);
    if (n) list.forEach((what, i) => add(what, n * (1 - 0.14 * i)));
  }
  const p = meta.palette, [h, s, l] = hsl(ground), [ah, as] = hsl(p.accent);
  if (meta.kind === 'scene') {
    if (h > 18 && h < 52 && s > 0.18 && l > 0.38) add('sand', 6);
    if (l > 0.8 && s < 0.35) add('snow', 5);
    if (h > 170 && h < 250 && s > 0.2) add('water', 5);
    if (h > 62 && h < 165 && s > 0.15) add('leaf', 5);
  }
  const mood = as < 0.16 ? ['star', 'smoke', 'glass', 'feather'] : ah > 50 && ah < 168 ? ['leaf', 'butterfly', 'firefly', 'bubble'] : ah >= 168 && ah < 255 ? (p.dark ? ['light', 'star', 'jelly', 'spark'] : ['water', 'bubble', 'feather'])
    : ah >= 255 && ah < 290 ? ['light', 'butterfly', 'star'] : ah > 16 && ah <= 50 ? (p.dark ? ['ember', 'gold', 'maple', 'firefly'] : ['sand', 'gold', 'maple']) : ['petal', 'rose', 'heart', 'ember'];
  mood.forEach((what, i) => add(what, 2.6 - 0.3 * i));
  // things made of light need some dark around them, and clear ones drown on a pale cover
  if (!p.dark) { for (const what of ['spark', 'firefly', 'light', 'gold', 'ember']) add(what, -9); for (const what of ['bubble', 'glass', 'snow', 'water']) add(what, -2.5); }
  return fit;
}

const trail = (() => {
  // per material: how many a pixel travelled, size, fall, drift, life in ms; `photo` ones are small real things from the props
  const KINDS = {
    sand: { rate: 3.4, size: [1, 3.2], fall: 330, drag: 1.1, life: [900, 2300], spread: 46, floor: true },
    leaf: { rate: 0.05, size: [9, 21], fall: 70, drag: 2.6, life: [2200, 3800], spread: 70, sway: 60 },
    petal: { rate: 0.055, size: [7, 16], fall: 60, drag: 2.6, life: [2200, 3800], spread: 70, sway: 70 },
    water: { rate: 0.09, size: [2.5, 9], fall: 460, drag: 0.5, life: [900, 1700], spread: 70, floor: true },
    ember: { rate: 0.2, size: [1, 3.2], fall: -120, drag: 1.8, life: [700, 1800], spread: 60, sway: 50 },
    snow: { rate: 0.13, size: [1.5, 5], fall: 55, drag: 2.4, life: [1800, 3600], spread: 50, sway: 34 },
    star: { rate: 0.09, size: [4, 13], fall: 14, drag: 3, life: [700, 1700], spread: 46, sway: 10 },
    bubble: { rate: 0.05, size: [4, 19], fall: -46, drag: 2.2, life: [1500, 3400], spread: 60, sway: 46 },
    feather: { rate: 0.022, size: [16, 34], fall: 34, drag: 2.8, life: [2800, 4600], spread: 60, sway: 95 },
    smoke: { rate: 0.075, size: [16, 40], fall: -34, drag: 2.4, life: [1300, 2600], spread: 26, sway: 22 },
    glass: { rate: 0.075, size: [5, 18], fall: 420, drag: 0.7, life: [900, 1800], spread: 95, floor: true },
    confetti: { rate: 0.12, size: [4, 9], fall: 95, drag: 2.3, life: [1600, 3200], spread: 170, sway: 60 },
    gold: { rate: 0.34, size: [1.2, 4.6], fall: 70, drag: 2.4, life: [1000, 2600], spread: 60, sway: 40 },
    firefly: { rate: 0.035, size: [2, 4.2], fall: -8, drag: 1.6, life: [1800, 4200], spread: 80, sway: 90 },
    spark: { rate: 0.07, size: [14, 46], fall: 0, drag: 6, life: [90, 300], spread: 160 },
    heart: { rate: 0.03, size: [7, 17], fall: -52, drag: 2.4, life: [1700, 3200], spread: 60, sway: 55 },
    note: { rate: 0.026, size: [12, 23], fall: -46, drag: 2.4, life: [1700, 3000], spread: 60, sway: 60 },
    letters: { rate: 0.036, size: [19, 40], fall: 240, drag: 1, life: [1500, 2900], spread: 90, floor: true },
    light: { rate: 0, line: true, life: [900, 900] },
    butterfly: { rate: 0.011, size: [15, 30], fall: -36, drag: 1.7, life: [2600, 4600], spread: 90, sway: 130, photo: ['bluebutterfly', 'palebutterfly', 'whitebutterfly', 'redbutterfly'], few: 1, how: 'flap' },
    maple: { rate: 0.026, size: [13, 27], fall: 66, drag: 2.5, life: [2400, 4200], spread: 70, sway: 80, photo: ['leaf'], how: 'turn' },
    rose: { rate: 0.02, size: [12, 24], fall: 150, drag: 1.6, life: [1800, 3200], spread: 80, floor: true, photo: ['redrose', 'pinkrose', 'orangerose', 'whiterose'], few: 1, how: 'roll' },
    fish: { rate: 0.012, size: [14, 27], fall: 0, drag: 0.7, life: [2000, 3600], spread: 90, sway: 26, photo: ['goldfish', 'pinkfish'], few: 1, how: 'swim' },
    jelly: { rate: 0.011, size: [17, 34], fall: -40, drag: 1.7, life: [2600, 4400], spread: 50, sway: 36, photo: ['bluejelly', 'violetjelly', 'jellyfish'], few: 1, how: 'pulse' },
    dice: { rate: 0.02, size: [10, 19], fall: 560, drag: 0.4, life: [1400, 2600], spread: 130, floor: true, photo: ['dice', 'blackdice'], few: 2, how: 'roll' },
  };
  const MOST = 1500;
  let bits = [], path = [], owed = 0, kind = 'star', shades = [], stamps = [], text = [], face = 'soft', turn = {}, last = null, dirty = false, seed = 1, dressed = 0;
  const dice = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), white = [255, 255, 255];
  const number = s => { let n = 7; for (const c of s) n = (n * 31 + c.codePointAt(0)) % 2147483646; return n + 1; };

  /** A song keeps its trail once it has one. A new song takes what fits it best among the ones not seen lately. */
  function choose(name, fit) {
    let kept = {};
    try { kept = JSON.parse(localStorage.trails || '{}'); } catch { /* starts over */ }
    const songs = kept.songs || [], had = songs.find(s => s[0] === name);
    if (had && Object.hasOwn(KINDS, had[1])) return had[1];
    const lately = songs.slice(-12).map(s => s[1]).reverse();
    const score = what => fit[what] + dice(0, 1.6) - (lately.includes(what) ? 16 - lately.indexOf(what) : 0);
    // with nothing fresh among those that fit, any other is better than the same again
    const all = Object.keys(KINDS).map(what => { fit[what] ??= 0.4; return [score(what), what]; }).sort((a, b) => b[0] - a[0]);
    try { localStorage.trails = JSON.stringify({ songs: [...songs, [name, all[0][1]]].slice(-300) }); } catch { /* not kept */ }
    return all[0][1];
  }

  /** Small pictures made once and laid down many times. */
  function stamp(size, draw) { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); g.translate(size / 2, size / 2); draw(g, size / 2); return c; }
  const STAMP = {
    bubble: c => stamp(96, (g, r) => {
      r *= 0.94;
      const l = g.createRadialGradient(0, 0, r * 0.55, 0, 0, r);
      l.addColorStop(0, 'rgb(255 255 255/.02)'); l.addColorStop(0.72, 'rgb(255 255 255/.09)'); l.addColorStop(0.93, 'rgb(255 255 255/.5)'); l.addColorStop(1, 'rgb(255 255 255/0)');
      g.fillStyle = l; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
      // the thin film of a bubble shows other colours on each side
      const f = g.createConicGradient(0.6, 0, 0); [[0, '255 120 200'], [0.25, '120 210 255'], [0.5, c.join(' ')], [0.75, '150 255 190'], [1, '255 120 200']].forEach(([at, v]) => f.addColorStop(at, `rgb(${v}/.55)`));
      g.strokeStyle = f; g.lineWidth = r * 0.09; g.beginPath(); g.arc(0, 0, r * 0.9, 0, 7); g.stroke();
      g.fillStyle = 'rgb(255 255 255/.9)'; g.beginPath(); g.ellipse(-r * 0.42, -r * 0.46, r * 0.2, r * 0.1, -0.75, 0, 7); g.fill();
      g.fillStyle = 'rgb(255 255 255/.4)'; g.beginPath(); g.ellipse(r * 0.44, r * 0.5, r * 0.13, r * 0.06, -0.75, 0, 7); g.fill();
    }),
    feather: c => stamp(128, (g, r) => {
      // hundreds of fine barbs on a curved shaft
      const shaft = t => [r * (-0.92 + 1.84 * t), r * (0.16 - 0.5 * t * (1 - t) - 0.1 * t)], soft = mix(c, white, 0.45);
      for (let n = 0; n < 260; n++) {
        const t = 0.16 + 0.84 * n / 260, [x, y] = shaft(t), long = r * 0.36 * Math.sin(Math.PI * Math.min(1, (t - 0.1) * 0.98)) ** 0.6 * (0.9 + 0.1 * Math.sin(n * 1.7)), gap = Math.sin(n * 0.12) > 0.97 ? 0.5 : 1;
        for (const side of [-1, 1]) {
          g.strokeStyle = `rgb(${(side < 0 ? soft : c).map(Math.round).join(' ')}/.5)`; g.lineWidth = 1.1;
          g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + long * 0.35, y + side * long * 0.55 * gap, x + long * 0.95, y + side * long * 0.8 * gap); g.stroke();
        }
      }
      g.strokeStyle = 'rgb(255 255 255/.85)'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(...shaft(0)); for (let t = 0.05; t < 1; t += 0.05) g.lineTo(...shaft(t)); g.stroke();
    }),
    smoke: c => stamp(128, (g, r) => { for (let n = 0; n < 9; n++) { const a = n * 2.4, d = n ? r * 0.3 : 0, x = Math.cos(a) * d, y = Math.sin(a) * d, q = r * (0.42 + 0.14 * Math.sin(n * 5)), l = g.createRadialGradient(x, y, 0, x, y, q); l.addColorStop(0, `rgb(${c.join(' ')}/.13)`); l.addColorStop(1, `rgb(${c.join(' ')}/0)`); g.fillStyle = l; g.fillRect(-r, -r, 2 * r, 2 * r); } }),
    firefly: c => stamp(96, (g, r) => { const l = g.createRadialGradient(0, 0, 0, 0, 0, r); l.addColorStop(0, '#fff'); l.addColorStop(0.09, `rgb(${mix(c, white, 0.6).map(Math.round).join(' ')}/1)`); l.addColorStop(0.2, `rgb(${c.join(' ')}/.42)`); l.addColorStop(0.5, `rgb(${c.join(' ')}/.1)`); l.addColorStop(1, `rgb(${c.join(' ')}/0)`); g.fillStyle = l; g.fillRect(-r, -r, 2 * r, 2 * r); }),
    heart: c => stamp(96, (g, r) => {
      const shape = k => { const s = r * k; g.beginPath(); g.moveTo(0, s * 0.86); g.bezierCurveTo(-s * 1.35, -s * 0.05, -s * 0.72, -s * 1.08, 0, -s * 0.42); g.bezierCurveTo(s * 0.72, -s * 1.08, s * 1.35, -s * 0.05, 0, s * 0.86); };
      const l = g.createRadialGradient(-r * 0.3, -r * 0.4, 0, 0, 0, r * 1.1); l.addColorStop(0, rgb(mix(c, white, 0.5).map(Math.round))); l.addColorStop(0.4, rgb(c)); l.addColorStop(1, rgb(c.map(v => Math.round(v * 0.45))));
      shape(0.92); g.fillStyle = l; g.fill();
      g.filter = 'blur(2px)'; g.fillStyle = 'rgb(255 255 255/.75)'; g.beginPath(); g.ellipse(-r * 0.4, -r * 0.4, r * 0.17, r * 0.09, -0.7, 0, 7); g.fill(); g.filter = 'none';
    }),
  };
  STAMP.note = c => stamp(96, (g, r) => {
    const l = g.createLinearGradient(0, -r, 0, r), pair = dice() < 0.5; l.addColorStop(0, rgb(mix(c, white, 0.35).map(Math.round))); l.addColorStop(1, rgb(c));
    g.fillStyle = g.strokeStyle = l; g.lineWidth = r * 0.09;
    const head = x => { g.beginPath(); g.ellipse(x, r * 0.6, r * 0.25, r * 0.18, -0.45, 0, 7); g.fill(); g.beginPath(); g.moveTo(x + r * 0.2, r * 0.55); g.lineTo(x + r * 0.2, -r * 0.72); g.stroke(); };
    if (pair) { head(-r * 0.55); head(r * 0.35); g.beginPath(); g.moveTo(-r * 0.395, -r * 0.8); g.lineTo(r * 0.595, -r * 0.8); g.lineTo(r * 0.595, -r * 0.5); g.lineTo(-r * 0.395, -r * 0.5); g.fill(); }
    else { head(-r * 0.2); g.beginPath(); g.moveTo(0, -r * 0.76); g.bezierCurveTo(r * 0.05, -r * 0.3, r * 0.6, -r * 0.3, r * 0.4, r * 0.25); g.bezierCurveTo(r * 0.42, -r * 0.1, r * 0.1, -r * 0.2, 0, -r * 0.3); g.fill(); }
  });

  function dress(title, meta, cover, words = '', letters = 'soft', artist = '') {
    const name = `${title}|${artist}`.toLowerCase(), ground = groundOf(cover), p = meta.palette, mine = ++dressed;
    seed = number(name);
    kind = title === 'Nothing playing yet' ? 'star' : choose(name, materials(title, words, meta, ground)); bits = []; path = []; stamps = [];
    // two songs with the same trail still move and measure differently
    turn = { wind: dice(-34, 34), swirl: dice() < 0.4 ? dice(-150, 150) : 0, big: dice(0.85, 1.22), much: dice(0.85, 1.2) };
    const vivid = (() => { const c = [p.accent, p.light, p.ink, p.deep].reduce((a, b) => { const v = q => { const [, s, l] = hsl(q); return s * (1 - Math.abs(2 * l - 1)); }; return v(b) > v(a) ? b : a; }), [h, s] = hsl(c); return s > 0.25 ? c : null; })();
    // light needs a bright colour to glow with, whatever the cover has
    const glow = c => { const m = Math.max(...c); return c.map(v => Math.min(255, v / (m || 1) * 255)); };
    shades = ({
      sand: () => { const [h] = hsl(ground), s = h > 15 && h < 55 ? ground : p.accent; return [mix(s, white, 0.35), s, mix(s, [70, 40, 10], 0.28), mix(s, [70, 40, 10], 0.5)]; },
      leaf: () => { const [h] = hsl(p.accent), g = h > 62 && h < 165 ? p.accent : [118, 146, 38]; return [g, mix(g, p.deep, 0.4), mix(g, [226, 178, 40], 0.45), mix(g, p.light, 0.3)]; },
      petal: () => { const [h, s] = hsl(p.accent), r = s > 0.35 && (h > 290 || h < 20) ? p.accent : [222, 62, 92]; return [r, mix(r, white, 0.35), mix(r, p.deep, 0.28), mix(r, white, 0.6)]; },
      heart: () => { const [h, s] = hsl(p.accent), r = s > 0.35 && (h > 290 || h < 20) ? p.accent : [226, 40, 72]; return [r, mix(r, white, 0.25), mix(r, [120, 0, 40], 0.35)]; },
      water: () => [mix(p.light, white, 0.6)],
      ember: () => [[255, 214, 120], [255, 150, 50], [244, 84, 30]],
      snow: () => [white, mix(white, p.light, 0.3)],
      star: () => p.dark ? [white, mix(p.light, white, 0.4), mix(p.accent, white, 0.35)] : [p.deep, p.accent, p.ink],
      bubble: () => [glow(vivid || p.light), mix(p.light, white, 0.5)],
      feather: () => p.dark ? [[236, 232, 226], mix(p.light, white, 0.4), mix(vivid || p.light, white, 0.55)] : [[250, 250, 248], [58, 56, 62], mix(vivid || p.deep, white, 0.2)],
      smoke: () => p.dark ? [mix(p.light, white, 0.3), mix(vivid || p.light, white, 0.35)] : [p.deep, mix(p.deep, vivid || p.deep, 0.5)],
      glass: () => [mix(p.light, [190, 226, 255], 0.6), [214, 236, 255]],
      confetti: () => { const c = glow(vivid || p.accent), [r, g, b] = c; return [c, [g, b, r], [255, 205, 80], mix(p.light, white, 0.5), [b, r, g]]; },
      gold: () => [[255, 206, 92], [255, 232, 160], [214, 150, 40]],
      firefly: () => [[196, 255, 96], [255, 220, 96]],
      spark: () => [mix(glow(vivid || [120, 190, 255]), white, 0.35)],
      note: () => p.dark ? [mix(p.light, white, 0.4), mix(vivid || p.accent, white, 0.25)] : [p.deep, vivid || p.accent],
      letters: () => [p.ink, vivid || p.accent, p.dark ? p.light : p.deep],
      light: () => { const c = glow(vivid || p.light); return [c, mix(c, white, 0.6), mix(c, [c[2], c[0], c[1]], 0.45)]; },
    }[kind] || (() => [white]))().map(c => c.map(Math.round));
    face = letters === 'sharp' ? 'soft' : letters; text = [...title.replace(/\(.*?\)|\[.*?\]/g, '')].filter(c => /[\p{L}\p{N}]/u.test(c));
    if (kind === 'letters' && (!text.length || /[^\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{N}]/u.test(text.join('')))) text = ['♪', '♫'];
    if (STAMP[kind]) stamps = (kind === 'note' ? [...shades, ...shades] : shades).map(c => STAMP[kind](c));
    const { photo, few } = KINDS[kind];
    if (photo) {
      const start = Math.floor(dice(0, photo.length));
      photo.slice(0, few || photo.length).forEach(async (_, i) => {
        try {
          const im = new Image(); im.src = `props/${photo[(start + i) % photo.length]}.webp`; await im.decode();
          if (mine !== dressed) return;
          const k = 128 / Math.max(im.naturalWidth, im.naturalHeight);
          stamps.push(stamp(128, g => { g.imageSmoothingQuality = 'high'; g.drawImage(im, -im.naturalWidth * k / 2, -im.naturalHeight * k / 2, im.naturalWidth * k, im.naturalHeight * k); }));
        } catch { /* without its photo this trail stays away */ }
      });
    }
  }

  function shed(dt) {
    if (!hover.styles.has('trail') || !hover.on) { last = null; return; }
    const to = [hover.x, hover.y], from = last || to, k = KINDS[kind], far = Math.hypot(to[0] - from[0], to[1] - from[1]);
    last = to;
    if (far > 0.3 * W) return;
    if (k.line) { if (far > 0.6) path.push({ x: to[0], y: to[1], age: 0, far }); if (path.length > 120) path.shift(); return; }
    if (k.photo && !stamps.length) return;
    owed += far * k.rate * turn.much;
    for (; owed >= 1; owed--) {
      if (bits.length >= MOST) bits.shift();
      const t = dice(), a = dice(0, 6.283), s = dice() * k.spread, away = kind === 'sand' ? 7 : 5, along = [(to[0] - from[0]) / (far || 1), (to[1] - from[1]) / (far || 1)], curl = turn.swirl * dice(-1, 1);
      bits.push({ x: from[0] + (to[0] - from[0]) * t + Math.cos(a) * dice(0, away), y: from[1] + (to[1] - from[1]) * t + Math.sin(a) * dice(0, away),
        vx: hover.vx * 14 * dice(0.3, 1) + Math.cos(a) * s - along[1] * curl, vy: hover.vy * 14 * dice(0.3, 1) + Math.sin(a) * s + along[0] * curl,
        size: (k.size[0] + (k.size[1] - k.size[0]) * dice() ** 1.8) * turn.big, age: 0, life: dice(...k.life), turn: dice(0, 6.283), spin: dice(-2.4, 2.4), tilt: dice(0, 6.283),
        n: Math.floor(dice(0, 1e6)), c: shades[Math.floor(dice(0, shades.length))], down: false });
    }
  }

  const laid = (g, b, z, size, angle, wide = 1, tall = 1) => {
    const im = stamps[b.n % stamps.length];
    if (!im) return;
    g.save(); g.translate(b.x, b.y); g.rotate(angle); g.scale(wide, tall); g.globalAlpha = z; g.drawImage(im, -size, -size, 2 * size, 2 * size); g.restore();
  };
  const DRAW = {
    sand(g, b, z) { g.globalAlpha = z; g.fillStyle = rgb(b.c); g.fillRect(b.x, b.y, b.size, b.size); },
    snow(g, b, z) { g.globalAlpha = z * 0.92; g.fillStyle = rgb(b.c); g.beginPath(); g.arc(b.x, b.y, b.size, 0, 7); g.fill(); },
    ember(g, b, z) {
      const s = b.size * (0.8 + 0.4 * Math.sin(b.age / 60 + b.tilt));
      g.fillStyle = rgb(b.c);
      g.globalAlpha = z * 0.2; g.beginPath(); g.arc(b.x, b.y, s * 4, 0, 7); g.fill();
      g.globalAlpha = z; g.beginPath(); g.arc(b.x, b.y, s, 0, 7); g.fill();
    },
    star(g, b, z) {
      const s = b.size * (0.55 + 0.45 * Math.sin(b.age / 130 + b.tilt)), w = s * 0.13;
      g.globalAlpha = z; g.fillStyle = rgb(b.c);
      g.beginPath();
      for (let i = 0; i < 8; i++) { const r = i % 2 ? w * 1.5 : s, a = i * Math.PI / 4; g.lineTo(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r); }
      g.fill();
    },
    // a drop is a tiny lens: dark at the top, light gathered at the bottom, one hard glint
    water(g, b, z) {
      const s = b.size, long = 1 + Math.min(0.5, Math.abs(b.vy) / 1400);
      g.save(); g.translate(b.x, b.y); g.scale(1 / Math.sqrt(long), long);
      g.globalAlpha = z;
      const l = g.createRadialGradient(0, s * 0.45, s * 0.1, 0, 0, s);
      l.addColorStop(0, 'rgb(255 255 255/.62)'); l.addColorStop(0.65, 'rgb(255 255 255/.12)'); l.addColorStop(0.92, 'rgb(0 14 30/.3)'); l.addColorStop(1, 'rgb(0 14 30/0)');
      g.fillStyle = l; g.beginPath(); g.arc(0, 0, s, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-s * 0.34, -s * 0.38, s * 0.2, s * 0.13, -0.6, 0, 7); g.fill();
      g.restore();
    },
    // blades turn over as they fall, so one face is always a little lighter
    leaf(g, b, z) {
      const s = b.size, flat = Math.cos(b.tilt + b.age / 420);
      g.save(); g.translate(b.x, b.y); g.rotate(b.turn + b.spin * b.age / 1000); g.scale(1, 0.25 + 0.75 * Math.abs(flat));
      g.globalAlpha = z;
      const c = flat > 0 ? b.c : b.c.map(v => v * 0.8);
      g.fillStyle = rgb(c.map(Math.round)); g.beginPath(); g.moveTo(-s, 0); g.quadraticCurveTo(-s * 0.1, -s * 0.66, s, 0); g.quadraticCurveTo(-s * 0.1, s * 0.66, -s, 0); g.fill();
      g.strokeStyle = 'rgb(255 255 255/.4)'; g.lineWidth = Math.max(0.6, s * 0.05); g.beginPath(); g.moveTo(-s * 1.2, 0); g.lineTo(s * 0.85, 0); g.stroke();
      g.restore();
    },
    petal(g, b, z) {
      const s = b.size, flat = Math.cos(b.tilt + b.age / 460);
      g.save(); g.translate(b.x, b.y); g.rotate(b.turn + b.spin * b.age / 1000); g.scale(1, 0.3 + 0.7 * Math.abs(flat));
      g.globalAlpha = z * 0.95;
      const l = g.createLinearGradient(-s, 0, s, 0), dark = b.c.map(v => Math.round(v * 0.72));
      l.addColorStop(0, rgb(flat > 0 ? dark : b.c)); l.addColorStop(1, rgb(flat > 0 ? b.c : dark));
      g.fillStyle = l; g.beginPath(); g.moveTo(-s, 0); g.bezierCurveTo(-s * 0.5, -s * 0.95, s * 0.75, -s * 0.85, s * 0.82, -s * 0.12);
      g.quadraticCurveTo(s * 0.62, 0, s * 0.82, s * 0.12); g.bezierCurveTo(s * 0.75, s * 0.85, -s * 0.5, s * 0.95, -s, 0); g.fill();
      g.restore();
    },
    bubble(g, b, z) { const wob = 1 + 0.05 * Math.sin(b.age / 90 + b.tilt), left = b.life - b.age; laid(g, b, Math.min(1, b.age / 90, left / 60), b.size * (left < 90 ? 1 + (90 - left) / 160 : 1), 0, wob, 1 / wob); },
    feather(g, b, z) { laid(g, b, z * 0.96, b.size, b.turn + 0.7 * Math.sin(b.age / 430 + b.tilt), 1, 0.45 + 0.55 * Math.abs(Math.cos(b.age / 620 + b.tilt))); },
    smoke(g, b, z) { laid(g, b, z * (1 - b.age / b.life), b.size * (0.6 + 1.7 * b.age / b.life), b.turn + b.spin * b.age / 5000); },
    firefly(g, b, z) { g.globalCompositeOperation = 'lighter'; laid(g, b, z * (0.25 + 0.75 * Math.max(0, Math.sin(b.age / 260 + b.tilt))), b.size * 5.4, 0); g.globalCompositeOperation = 'source-over'; },
    heart(g, b, z) { const s = b.size * (1 + 0.1 * Math.sin(b.age / 120 + b.tilt)); laid(g, b, z, s, 0.35 * Math.sin(b.age / 420 + b.tilt), 0.55 + 0.45 * Math.abs(Math.cos(b.age / 700 + b.tilt))); },
    note(g, b, z) { laid(g, b, z, b.size, 0.4 * Math.sin(b.age / 380 + b.tilt)); },
    // a shard: clear in the middle, hard light on its edges, and a flash each time it faces the light
    glass(g, b, z) {
      const s = b.size, flat = Math.cos(b.tilt + b.age / 190), a = i => b.n % 97 * 0.31 + i * 2.1 + Math.sin(b.n * (i + 1)) * 0.6, r = i => s * (0.55 + 0.45 * Math.abs(Math.sin(b.n * 0.7 * (i + 2))));
      g.save(); g.translate(b.x, b.y); g.rotate(b.turn + b.spin * b.age / 500); g.scale(1, 0.2 + 0.8 * Math.abs(flat)); g.globalAlpha = z;
      g.beginPath(); for (let i = 0; i < 3; i++) g.lineTo(Math.cos(a(i)) * r(i), Math.sin(a(i)) * r(i)); g.closePath();
      const flash = Math.max(0, flat) ** 14, l = g.createLinearGradient(-s, -s, s, s); l.addColorStop(0, `rgb(${b.c.join(' ')}/${0.55 + 0.45 * flash})`); l.addColorStop(0.5, `rgb(${b.c.join(' ')}/${0.1 + 0.85 * flash})`); l.addColorStop(1, `rgb(${b.c.join(' ')}/${0.35 + 0.6 * flash})`);
      g.fillStyle = l; g.fill(); g.strokeStyle = 'rgb(255 255 255/.85)'; g.lineWidth = 0.9; g.stroke(); g.restore();
    },
    confetti(g, b, z) {
      const flat = Math.cos(b.tilt + b.age / 130), s = b.size, lit = 0.62 + 0.38 * Math.abs(flat), c = flat > 0.86 ? mix(b.c, white, 0.65) : b.c.map(v => v * lit);
      g.save(); g.translate(b.x, b.y); g.rotate(b.turn + b.spin * b.age / 600); g.scale(1, 0.12 + 0.88 * Math.abs(flat)); g.globalAlpha = z; g.fillStyle = rgb(c.map(Math.round)); g.fillRect(-s, -s * 0.55, 2 * s, 1.1 * s); g.restore();
    },
    gold(g, b, z) {
      const flat = Math.cos(b.tilt + b.age / 105), flash = Math.max(0, flat) ** 8, s = b.size;
      g.save(); g.translate(b.x, b.y); g.rotate(b.turn + b.spin * b.age / 700); g.globalAlpha = z * (0.55 + 0.45 * flash); g.fillStyle = rgb(mix(b.c.map(v => v * 0.8), [255, 250, 226], flash).map(Math.round));
      g.beginPath(); g.moveTo(-s, 0); g.lineTo(0, -s * (0.25 + 0.6 * Math.abs(flat))); g.lineTo(s, 0); g.lineTo(0, s * (0.25 + 0.6 * Math.abs(flat))); g.fill();
      if (flash > 0.5) { g.globalAlpha = z * flash * 0.22; g.beginPath(); g.arc(0, 0, s * 3.2, 0, 7); g.fill(); }
      g.restore();
    },
    // a crooked bolt that takes another way every few moments
    spark(g, b, z) {
      const step = Math.floor(b.age / 45), way = i => Math.sin(b.n * 3.1 + step * 7.7 + i * 1.3) * 0.7 + Math.sin(b.n * 1.7 + step * 3.1 + i * 5.9) * 0.45, s = b.size;
      g.save(); g.translate(b.x, b.y); g.rotate(b.turn); g.globalCompositeOperation = 'lighter'; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(-s, 0); for (let i = 1; i < 13; i++) g.lineTo(-s + i * s * 2 / 13, way(i) * s * 0.24); g.lineTo(s, 0); if (b.n % 3 === 0) { g.moveTo(-s / 13, way(6) * s * 0.24); for (let i = 1; i < 5; i++) g.lineTo(s * 0.13 * i, s * (0.1 * i + 0.1 * way(i + 20))); }
      for (const [w, a, c] of [[8, 0.09, b.c], [3, 0.35, b.c], [1, 1, white]]) { g.lineWidth = w; g.globalAlpha = Math.min(1, z * 2) * a; g.strokeStyle = rgb(c); g.stroke(); }
      g.restore();
    },
    letters(g, b, z) {
      g.save(); g.translate(b.x, b.y - (b.down ? b.size * 0.3 : 0)); g.rotate(0.5 * Math.sin(b.turn) + (b.spin * b.age / 900)); g.globalAlpha = z; g.fillStyle = rgb(b.c); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `${{ heavy: '800', sharp: 'italic 560', soft: '640' }[face]} ${b.size}px ${{ heavy: 'Archivo', sharp: 'Bodoni', soft: 'Bricolage' }[face]}, "Nirmala UI", "Yu Gothic UI", "Malgun Gothic", sans-serif`;
      g.fillText(text[b.n % text.length], 0, 0); g.restore();
    },
    photo(g, b, z) {
      const how = KINDS[kind].how, t = b.age / 1000, s = b.size;
      if (how === 'flap') laid(g, b, z, s, 0.35 * Math.sin(t * 1.9 + b.tilt) + Math.max(-0.5, Math.min(0.5, b.vx / 260)), 0.22 + 0.78 * Math.abs(Math.cos(t * 13 + b.tilt)), 1);
      else if (how === 'turn') laid(g, b, z, s, b.turn + b.spin * t, 1, 0.28 + 0.72 * Math.abs(Math.cos(t * 2.2 + b.tilt)));
      // both goldfish look to the left
      else if (how === 'swim') laid(g, b, z, s, Math.max(-0.5, Math.min(0.5, b.vy / 200)) * (b.vx > 0 ? 1 : -1), (b.vx > 0 ? -1 : 1) * (0.9 + 0.1 * Math.sin(t * 11 + b.tilt)), 1);
      else if (how === 'pulse') { const q = Math.sin(t * 4.2 + b.tilt); laid(g, b, z * 0.92, s, 0.16 * Math.sin(t + b.tilt), 1 - 0.13 * q, 1 + 0.1 * q); }
      else laid(g, b, z, s, b.turn + b.spin * (b.down ? b.landed : b.age) / 260);
    },
  };

  /** Threads of light that follow the pointer like silk and thin out behind it. */
  function ribbon(g) {
    const life = KINDS.light.life[0] * turn.big, n = path.length;
    if (n < 3) return;
    g.save(); g.globalCompositeOperation = song.meta.palette.dark ? 'lighter' : 'source-over'; g.lineCap = 'butt';
    for (let k = 0; k < 5; k++) {
      let run = 0, before = null;
      for (let i = 0; i < n - 1; i++) {
        const p = path[i], q = path[i + 1], left = 1 - p.age / life, dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1; run = p.run ??= (i ? path[i - 1].run + path[i - 1].far : 0);
        const off = Math.sin(run / (58 + k * 13) + k * 1.9 + p.age / 420) * (4 + 15 * (1 - left)) * (1 + 0.25 * k), at = [p.x - dy / d * off, p.y + dx / d * off];
        if (before && left > 0) {
          const mid = [(before[0] + at[0]) / 2, (before[1] + at[1]) / 2], w = 3.1 * left ** 1.4 * (k ? 0.55 : 1);
          if (before.mid) for (const [much, a, c] of [[7, 0.07, shades[k % 3]], [1, 0.8, k ? shades[k % 3] : shades[1]]]) { g.strokeStyle = rgb(c); g.globalAlpha = a * left; g.lineWidth = Math.max(0.3, w * much); g.beginPath(); g.moveTo(...before.mid); g.quadraticCurveTo(before[0], before[1], ...mid); g.stroke(); }
          at.mid = mid;
        }
        before = at;
      }
    }
    g.restore();
  }

  function step(dt) {
    shed(dt);
    if (!bits.length && !path.length && !dirty) return false;
    const c = $('trail'), k = KINDS[kind], scale = Math.min(devicePixelRatio || 1, 1.25), w = Math.round(W * scale), h = Math.round(H * scale);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d'), t = Math.min(dt, 40) / 1000, floor = desk[3] * H - 2, draw = k.photo ? DRAW.photo : DRAW[kind];
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, W, H);
    bits = bits.filter(b => (b.age += dt) < b.life);
    path = path.filter(p => (p.age += dt) < 900 * turn.big);
    if (k.line) ribbon(g);
    for (const b of bits) {
      if (!b.down) {
        const slowing = Math.exp(-k.drag * t);
        b.vx = b.vx * slowing + (k.sway ? (Math.cos(b.age / 330 + b.tilt) * k.sway + turn.wind) * t * k.drag : 0);
        b.vy = b.vy * slowing + k.fall * t * (k.sway ? k.drag : 1);
        b.x += b.vx * t; b.y += b.vy * t;
        const foot = k.photo ? b.size * 0.8 : 0;
        if (k.floor && b.y > floor - foot) { b.y = floor - foot - dice(0, 2); b.down = true; b.landed = b.age; if (kind === 'water') b.age = b.life; }
      }
      draw(g, b, Math.min(1, b.age / 90) * Math.min(1, (b.life - b.age) / 450));
    }
    g.globalAlpha = 1;
    dirty = bits.length > 0 || path.length > 0;
    return dirty;
  }
  return { dress, step, KINDS: Object.keys(KINDS), wear(what) { localStorage.trails = JSON.stringify({ songs: [[`${song.title || ''}|${song.artist || ''}`.toLowerCase(), what]] }); }, get kind() { return kind; }, get count() { return bits.length + path.length; } };
})();

/* ---------- once a frame ---------- */

const touch = {
  spent: { ripple: [0, 0], hover: [0, 0] },
  /** Notes in the log how smoothly the first few seconds of each effect ran on this computer. */
  time(what, dt) {
    const t = this.spent[what];
    if (t[1] < 240) { t[0] += dt; if (++t[1] === 240 && app) tell('error', `${what}: ${(t[0] / 240).toFixed(1)} ms a frame`); }
  },
  step(now, dt) {
    const waves = water.step();
    if (water.alive) this.time('ripple', dt); else if (hover.styles.size && hover.on && Math.hypot(hover.vx, hover.vy) > 1) this.time('hover', dt);
    hover.step(dt);
    const glowing = dots(dt), leaning = magnet.step(dt), shedding = trail.step(dt);
    // things that float ride the swell in one piece
    if (water.stirred) for (const [id, much] of [['subject', 0.005], ['disc', 0.006], ['card', 0.006], ['sheen', 0.005]]) {
      const [x, y] = water.alive ? water.slope(id === 'card' ? (S.l + S.r) / 2 : (song.meta.box[0] + song.meta.box[1]) / 2 * W, 0.55 * H) : [0, 0];
      $(id).style.translate = water.alive ? `${x * much * W}px ${y * much * W}px` : '';
    }
    return waves || glowing || leaning || shedding || (hover.styles.size > 0 && hover.on && Math.hypot(hover.vx, hover.vy) > 0.05);
  },
};
