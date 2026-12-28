'use strict';
/* Ribbon glow: a few folded sheets of light, made of fine threads, in the colour of the cover. It lies behind the controls,
   and across the stage while the wallpaper is off. It moves while the user is at the window and comes to rest after. */

const Ribbon = (() => {
  const FRAGMENT = `#version 300 es
precision highp float; out vec4 o; uniform vec2 size; uniform float t, near, lift; uniform vec3 pop, cool; uniform vec2 hand; uniform int sheets;
void main(){
  vec2 p = gl_FragCoord.xy / size; float x = p.x * size.x / size.y; vec3 c = vec3(0);
  for (int i = 0; i < sheets; i++) {
    float f = float(i), k = t * (.10 + .03 * f), hx = hand.x * size.x / size.y, pull = near * exp(-pow((x - hx) * 1.5, 2.));
    float mid = .50 + .20 * sin(x * (.85 + .2 * f) + k + f * 2.1) + .09 * sin(x * 2.1 - k * 1.3 + f) + (hand.y - .5) * .35 * pull;
    // the sheet turns about its own middle: where it stands on edge the threads run together and shine
    float w = .30 * sin(x * (1.25 - .17 * f) - k * 1.4 + f * 1.9 + pull * 1.6) + .07 * sin(x * 3.1 + k), a = max(abs(w), .006), u = (p.y - mid) / a;
    float lines = 17., thick = lines / (a * size.y), s = abs(fract(u * lines * .5) - .5) * 2.; float thread = smoothstep(1., 0., (1. - s) / max(thick * 1.5, .001)) * min(1., 1.2 / max(thick, .001)), body = smoothstep(1., .55, abs(u));
    float shine = .035 / (a + .035), silk = body * (thread * .55 + .10 + .42 * shine), halo = .06 * exp(-abs(p.y - mid) * 7.) * (.4 + shine);
    c += mix(pop, cool, clamp(.5 + .5 * sin(x * .8 + f * 2.6 + u * .5), 0., 1.) * .75) * (silk * (.55 + shine) + halo) * (.95 - .2 * f);
  }
  c *= smoothstep(0., .10, p.y) * smoothstep(1., .88, p.y) * lift; c = 1. - exp(-c * 1.15); o = vec4(c, 0.);
}`;
  const c = document.createElement('canvas'), still = matchMedia('(prefers-reduced-motion:reduce)'); c.id = 'ribbon'; c.setAttribute('aria-hidden', 'true');
  let gl = null, at = {}, dead = false, going = false, last = 0, t = 20, pace = 0, seen = 0, hand = [.5, .5], aim = [.5, .5], near = 0, over = false, tones = [[.9, .8, .3], [.4, .5, .9]], toned = 0, place = '';
  function start() {
    gl = c.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' }); if (!gl) { dead = true; return; }
    c.addEventListener('webglcontextlost', () => { dead = true; c.remove(); });
    const p = gl.createProgram(); for (const [type, src] of [[gl.VERTEX_SHADER, '#version 300 es\nin vec2 at; void main(){ gl_Position = vec4(at, 0, 1); }'], [gl.FRAGMENT_SHADER, FRAGMENT]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); } gl.linkProgram(p); start.p = p; start.par = gl.getExtension('KHR_parallel_shader_compile');
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  }
  function built() {
    if (at.t) return true; if (start.par && !gl.getProgramParameter(start.p, start.par.COMPLETION_STATUS_KHR)) return false; if (!gl.getProgramParameter(start.p, gl.LINK_STATUS)) { dead = true; ask('error', 'ribbon: ' + gl.getAttachedShaders(start.p).map(s => gl.getShaderInfoLog(s)).join(' ')); return false; }
    gl.useProgram(start.p); for (const n of ['size', 't', 'near', 'lift', 'pop', 'cool', 'hand', 'sheets']) at[n] = gl.getUniformLocation(start.p, n); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(gl.getAttribLocation(start.p, 'at'), 2, gl.FLOAT, false, 0, 0); c.classList.add('up'); return true;
  }
  /** The two colours as they are on the page at this moment, so that they change with the cover. */
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); probe.canvas.width = probe.canvas.height = 1;
  const tone = v => { probe.fillStyle = v; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => (v / 255) ** 1.6); };
  function draw(now) {
    if (dead) { going = false; return; } const dt = Math.min(now - last, 100);
    if (dt < 32) { requestAnimationFrame(draw); return; } last = now; if (!built()) { requestAnimationFrame(draw); return; }
    const awake = !document.hidden && !still.matches && now - seen < 5000; pace += ((awake ? 1 : 0) - pace) * (1 - Math.exp(-dt / 700)); t += dt / 1000 * pace; hand = hand.map((v, i) => v + (aim[i] - v) * (1 - Math.exp(-dt / 220))); near += ((over && awake ? 1 : 0) - near) * (1 - Math.exp(-dt / 500));
    if (now - toned > 90) { toned = now; const s = getComputedStyle(document.documentElement); tones = [tone(s.getPropertyValue('--glow')), tone(s.getPropertyValue('--sheen'))]; }
    const w = Math.max(2, Math.round(c.clientWidth)), h = Math.max(2, Math.round(c.clientHeight)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } gl.viewport(0, 0, w, h);
    gl.uniform2f(at.size, w, h); gl.uniform1f(at.t, t); gl.uniform1f(at.near, near); gl.uniform1f(at.lift, 1); gl.uniform3fv(at.pop, tones[0]); gl.uniform3fv(at.cool, tones[1]); gl.uniform2f(at.hand, ...hand); gl.uniform1i(at.sheets, 3); gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (awake || pace > .01 || now - seen < 5000) requestAnimationFrame(draw); else going = false;
  }
  const go = () => { seen = performance.now(); if (dead || going || document.hidden) return; if (!gl) start(); going = true; last = 0; requestAnimationFrame(draw); };
  addEventListener('pointermove', e => { const r = c.getBoundingClientRect(); aim = [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height]; over = aim[1] > -.05 && aim[1] < 1.05; go(); });
  addEventListener('pointerout', e => { if (!e.relatedTarget) over = false; }); addEventListener('focus', go); addEventListener('resize', go); document.addEventListener('visibilitychange', () => { if (!document.hidden) go(); });
  return {
    /** Behind the controls while the wallpaper is on, across the dark stage while it is off. */
    show(on) { const where = on ? 'room' : 'stage'; if (where === place) { go(); return; } place = where; if (on) document.body.prepend(c); else document.getElementById('dark').after(c); go(); },
    get resting() { return !going; },
  };
})();
