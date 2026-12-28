'use strict';
/* Rain on a window: between the picture behind and everything that stands in front of it, so never on the artist or the
   words. It only comes for songs that are about rain or heartache, and only on the normal wallpaper. */

const Rain = (() => {
  const VERTEX = `#version 300 es
in vec2 at; out vec2 v; void main(){ v = at * .5 + .5; gl_Position = vec4(at, 0, 1); }`;
  const FRAGMENT = `#version 300 es
precision highp float; precision highp int;
in vec2 v; out vec4 o; uniform sampler2D pic; uniform float t, aspect, much, show, high; uniform vec3 mist; uniform int layers;
vec3 h(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
float cap(vec2 q, float r){ return r * sqrt(max(0., 1. - dot(q, q) / (r * r))); }
/** Drops that hang where they fell, and slowly dry. */
float beads(vec2 p, float s){ vec2 g = p * s, id = floor(g); vec3 k = h(id + s); float life = fract(k.z * 17. + t * .035 * (.5 + k.x)), r = (.05 + .30 * k.z * k.z) * smoothstep(0., .04, life) * smoothstep(1., .7, life) * step(1. - much * .42, k.y) + 1e-5; vec2 q = g - id - .5 - (k.xy - .5) * .5; q.y *= .88 + .3 * k.x; return cap(q, r) / s; }
/** Drops that run: they hold, let go, and leave a wet track with small beads in it. Gives the height and how clean the glass is. */
vec2 run(vec2 p, float s, float seed){
  float x = p.x * s, col = floor(x); vec3 k = h(vec2(col, seed)); float y = p.y * s * .24 + t * (.05 + .07 * k.x) + k.y * 9., row = floor(y), f = y - row; vec3 m = h(vec2(col + seed * 7., row)); float on = step(1. - much * .62, m.z);
  float a = t * (.22 + .30 * m.x) + m.y * 6.283, place = .54 + .36 * sin(a + .9 * sin(a + .6 * sin(a))), way = (m.y - .5) * .44 + .07 * sin(p.y * 19. + m.x * 6.) + .035 * sin(p.y * 43. + m.z * 6.);
  vec2 q = vec2(x - col - .5 - way, (f - place) / .24); float r = .10 + .11 * m.x, high_ = cap(vec2(q.x, q.y * (q.y > 0. ? .62 : 1.05)), r), up = clamp((f - place) / (1.02 - place), 0., 1.);
  float wide = r * .85 * sqrt(1. - up), wet = smoothstep(wide, wide * .55, abs(q.x)) * step(0., q.y) * (1. - up);
  float b = p.y * s * 1.9, cell = floor(b); vec3 n = h(vec2(cell, col + seed)); float small = cap(vec2(q.x + (n.x - .5) * .09, (b - cell - .5) / 1.9), wide * (.25 + .5 * n.y) + 1e-5) * step(.15, q.y);
  return vec2(max(high_, small) / s, max(wet, step(.001, high_))) * on;
}
vec2 glass(vec2 p){ vec2 a = vec2(max(beads(p, 27.), beads(p + 3.7, 52.)), 0.); for (int i = 0; i < layers; i++) { vec2 b = run(p, 7. + float(i) * 6., 3. + float(i) * 5.); a = vec2(max(a.x, b.x), max(a.y, b.y)); } return a; }
void main(){
  vec2 p = vec2(v.x * aspect, v.y); float e = 1.1 / high; vec2 a = glass(p); float x = glass(p + vec2(e, 0.)).x, y = glass(p + vec2(0., e)).x; vec2 n = clamp(vec2(x - a.x, y - a.x) / e, -3., 3.);
  float drop = smoothstep(0., e * 1.6, max(a.x, max(x, y))), steep = length(n); vec3 q = normalize(vec3(-n, 1.));
  // the world stands upside down in every drop, wide as through a fish's eye
  vec3 c = textureLod(pic, clamp(v + n * vec2(.10, .16), .01, .99) * vec2(1., -1.) + vec2(0., 1.), 2.5).rgb; c *= (1.06 - .20 * n.y) * (1. - .55 * smoothstep(.9, 2.8, steep));
  c += vec3(1., .99, .96) * (pow(max(dot(q, normalize(vec3(-.42, .72, .55))), 0.), 46.) * .85 + pow(max(dot(q, normalize(vec3(.35, -.75, .56))), 0.), 14.) * .10);
  vec3 soft = textureLod(pic, vec2(v.x, 1. - v.y), 5.).rgb; float fog = .22 * much * (1. - .9 * a.y) * (.75 + .25 * v.y);
  vec4 back = vec4(mix(soft, mist, .30) * fog, fog); o = mix(back, vec4(clamp(c, 0., 1.), 1.), drop) * show;
}`;
  let wanted = true, gl = null, at = {}, dead = false, picture = null, goal = 0, amount = 0, show = 0, last = 0, clock_ = 40, colour = [1, 1, 1];
  const canvas = () => document.getElementById('rain');

  function start() {
    if (gl || dead) return !dead;
    const c = canvas(); gl = c.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false }); if (!gl) { dead = true; return false; }
    c.addEventListener('webglcontextlost', () => { dead = true; c.style.display = 'none'; });   // the wallpaper goes on without the rain
    const p = gl.createProgram(); for (const [type, src] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); } gl.linkProgram(p);
    start.par = gl.getExtension('KHR_parallel_shader_compile'); start.program = p; gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); return true;
  }
  /** The shader is built beside everything else; until it is finished there is simply no rain yet. */
  function built() {
    if (at.t) return true; const p = start.program; if (start.par && !gl.getProgramParameter(p, start.par.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { dead = true; if (typeof tell === 'function' && app) tell('error', 'rain: ' + gl.getProgramInfoLog(p) + gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s)).join(' ')); return false; }
    gl.useProgram(p); for (const n of ['pic', 't', 'aspect', 'much', 'show', 'high', 'mist', 'layers']) at[n] = gl.getUniformLocation(p, n); const a = gl.getAttribLocation(p, 'at'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0); return true;
  }
  function upload() { const t = upload.t ||= gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); const c = document.createElement('canvas'); c.width = 1024; c.height = 576; c.getContext('2d').drawImage(picture, 0, 0, 1024, 576); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); picture = null; }

  const RAIN = /(?<!\p{L})(rain(s|y|ing|ed|drops?|fall)?|storm(s|y)?|thunder\w*|drizzl\w*|umbrella|monsoon|baa?rish\w*|barsaa?t\w*|barkha|saa?wan|megh\w*|lluvia|pluie|बारिश|बरसात|सावन)(?!\p{L})/giu;
  const SAD = /(?<!\p{L})(tears?|teardrops?|cry|cries|cried|crying|lonely|loneliness|goodbye|heartbr\w+|broken|hurts?|hurting|pain|sorrow|sad|sadness|miss(ing)? you|without you|(we |you |i )?don'?t (talk|love)|lost you|let you go|regret\w*|grave|aa?nsu\w*|judaa?i|juda|tanha\w*|dard|bewafa\w*|alvida|rona|roya|toota|aashiqui|आँसू|आंसू|दर्द|तन्हा\p{M}*|जुदा\p{M}*|अलविदा)(?!\p{L}|\p{M})/giu;
  /** How much it rains for a song: 0 not at all, about a half for heartache, 1 when the song itself is about rain. */
  function weather(title, lines) {
    const words = lines.map(l => l.text.replace(/’/g, "'")), text = words.join('\n'), n = Math.max(lines.length, 24), few = (s, r) => (s.match(r) || []).length, wet = few(text, RAIN), sad = words.filter(l => few(l, SAD)).length;
    if (few(title, RAIN)) return 1; if (wet >= 3 && wet / n > .05) return .95; if (few(title, SAD) && sad >= 1) return .62; return sad >= 4 && sad / n > .11 ? .55 : 0;
  }

  return {
    weather, get on() { return wanted; }, set on(v) { wanted = v; }, get much() { return goal; },
    dress(data, pictures) {
      const scene = data.meta.kind === 'scene'; goal = scene && data.meta.faces ? 0 : weather(data.title || '', data.lyrics || []); if (!goal) return;
      picture = scene ? pictures.subject : pictures.backdrop; colour = data.meta.palette.light.map(v => v / 255);
    },
    /** Called with every frame of the wallpaper. `away` while a world of the song's own stands in front, or while the computer is short of breath. */
    step(wall, away) {
      if (dead) return;
      const to = goal && wanted && !away && !dead ? 1 : 0, dt = Math.min(Math.max(wall - (last || wall), 0), 200); if (!to && !show) { last = wall; return; }
      if (to && !start()) return; if (last && dt < 30) return; last = wall; if (!built()) return;
      if (canvas().style.display !== 'block') { canvas().style.display = 'block'; amount = goal; } if (picture && to) { upload(); }
      show = Math.max(0, Math.min(1, show + (to ? dt / 3500 : -dt / 900))); amount += (goal || amount) > amount ? Math.min(dt / 9000, goal - amount) : 0; if (goal && amount > goal) amount = goal; clock_ += dt / 1000;
      if (!show) { canvas().style.display = 'none'; return; }
      const k = Math.min(devicePixelRatio || 1, 1.25) * .8, w = Math.round(innerWidth * k), h = Math.round(innerHeight * k), c = canvas(); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } gl.viewport(0, 0, w, h);
      gl.uniform1f(at.t, clock_); gl.uniform1f(at.aspect, w / h); gl.uniform1f(at.much, amount); gl.uniform1f(at.show, show * show * (3 - 2 * show)); gl.uniform1f(at.high, h); gl.uniform3fv(at.mist, colour); gl.uniform1i(at.layers, amount > .8 ? 3 : 2); gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    /** For the tests. */
    pose(s) { show = s; clock_ = 47; },
  };
})();
