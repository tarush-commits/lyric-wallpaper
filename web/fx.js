'use strict';
/* The hand-picked effects, written anew for this app: a black hole, a flight at the speed of light, stardust, a
   burning comet and the streams of the galaxy for Sonoverse, and rain on a window for the wallpaper.
   Every shader here is small, and every long loop ends on a uniform: Intel's compiler chokes on anything larger. */

/** The middle of the galaxy. Light is followed step by step around the hole, so the far side of the disc stands above it. Lengths are in the hole's own radius. */
const HOLE = TOP + `
in vec3 ray; in vec2 px; out vec4 o; uniform samplerCube sky; uniform vec3 C, hot, cool; uniform mat3 M; uniform float now, gain, beat, bend; uniform int steps;
${NOISE}
/** What glows in the disc at one place: rings torn into threads by their own speed, with two brighter arms. */
vec4 disc(vec3 p, vec3 v){
  float r = length(p.xz), a = atan(p.z, p.x), w = 5.2 * pow(r, -1.5); float in_ = smoothstep(2.5, 3.3, r) * smoothstep(12.5, 6., r);
  float s = 0., k = 0.; vec2 e = vec2(fract(now * .05), fract(now * .05 + .5));   // two turns of the same threads, one fading in while the other winds up
  for (int i = 0; i < 2 + none; i++) { float t = e[i], b = a + w * (t - .5) * 20.; vec3 q = vec3(cos(b) * 1.7, sin(b) * 1.7, r * 2.7 + float(i) * 9.); float f = 1. - abs(t * 2. - 1.); s += f * (.55 * fbm(q * vec3(1., 1., 1.6), 4) + .45 * vn(q * vec3(3., 3., 7.))); k += f; }
  s /= max(k, .01); float arm = .72 + .5 * pow(.5 + .5 * cos(2. * (a - 3.1 * log(r)) + now * .55), 2.); float thread = smoothstep(.24, .74, s) * arm;
  vec3 way = normalize(vec3(-p.z, 0., p.x)); float shift = 1. / (1. + .46 * inversesqrt(max(r - 1.4, .4)) * 1.35 * dot(way, v)); shift *= shift * shift;
  float heat = pow(3. / r, 1.35); vec3 c = mix(cool, hot, clamp(heat * 1.1 * shift, 0., 1.)); c = mix(c, vec3(1., .97, .93), clamp(heat * shift - .75, 0., .8));
  return vec4(c * (.10 + 2.2 * thread) * heat * shift * (1. + beat * .7) * in_ * 2.1, clamp(in_ * (.25 + 1.1 * thread), 0., .97));
}
void main(){
  vec3 v = M * normalize(ray), eye = M * -C; float mid = -dot(eye, v); vec3 at = eye + v * mid; float b = length(at); const float R = 15.;
  if (b > R || mid < -R) { o = vec4(0); return; }
  float into = max(mid - sqrt(R * R - b * b), 0.); vec3 p = eye + v * into; float h2 = dot(cross(p, v), cross(p, v)), see = 1., done = 0.; vec3 light = vec3(0);
  float shake = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  for (int i = 0; i < steps; i++) {
    float r2 = dot(p, p), r = sqrt(r2); if (r < 1.02) { done = 1.; break; } if (r > R + .1 && dot(p, v) > 0. || see < .02) break;
    float d = clamp((r - .75) * .16, .05, 1.3) * (i == 0 ? .3 + shake : 1.); v += -1.5 * h2 * p / (r2 * r2 * r) * d; vec3 q = p + v * d;
    if (p.y * q.y < 0.) { vec3 x = mix(p, q, p.y / (p.y - q.y)); float rr = length(x); if (rr > 2.4 && rr < 12.6) { vec4 g = disc(x, normalize(v)); light += see * g.rgb; see *= 1. - g.a; } }
    // two faint beams from the poles
    float side_ = length(q.xz), up = abs(q.y); light += see * cool * .05 * d * exp(-side_ * side_ / (.05 + .018 * up)) * exp(-up * .22) * smoothstep(1.2, 2.4, up) * (.5 + vn(vec3(q.xz * 2., up * 1.6 - now * 3.)));
    p = q;
  }
  float edge = smoothstep(R * .98, R * .55, b) * bend; vec3 back = texture(sky, normalize(v) * M).rgb; light += see * (1. - done) * back * back * edge;
  float solid = max(1. - see, max(done, edge)); o = vec4(light * gain * (2.4 - 1.4 * bend), solid * gain);
}`;

/** Stars drawn out into lines by speed: one looks down a tunnel of them. Four rings of lines, each at its own distance. */
const WARP = TOP + `
in vec2 uv; out vec4 o; uniform vec2 middle; uniform float aspect, run, much, stretch, high, clear; uniform vec3 hue, other; uniform int rings;
${NOISE}
void main(){
  vec2 p = (uv - middle) * vec2(aspect, 1.); float r = length(p) + 1e-4, a = atan(p.y, p.x) * .15915494 + .5; vec3 c = vec3(0);
  for (int i = 0; i < rings; i++) {
    float f = float(i), n = 54. + 40. * f, wide = .16 + .15 * f, x = a * n + f * .37, id = floor(x); vec4 k = texelFetch(chance, ivec3(int(id) & 63, int(id) >> 6, 7 + i * 5) & 63, 0);
    float z = wide * (.7 + .6 * k.y) / r, way = z * .30 + run * (.55 + .45 * k.x) + k.z * 17., cell = floor(way), t = way - cell; float m = texelFetch(chance, ivec3(int(cell) & 63, int(id) & 63, 31 + i) & 63, 0).x;
    // how far along the line, and how far off it, in pixels, so that no line is ever thinner than one
    float len = mix(.02, .62, stretch), line = smoothstep(len, 0., t) * smoothstep(0., .015, t), off = abs(fract(x) - .5 - (k.w - .5) * .5) / n * 6.2832 * r * high, fat = .5 + .9 * m * m * smoothstep(0., .9, r);
    float g = exp(-off * off / (fat * fat)) + .10 * exp(-off * off / (fat * fat * 30.));
    float near = smoothstep(.015, .30, r) * exp(-z * .045); vec3 q = mix(mix(vec3(.80, .88, 1.), hue, .15 + .85 * k.x), other, step(.62, k.y) * .85); c += q * g * line * near * step(.52, m) * (.12 + 2.4 * pow(m, 5.));
  }
  c *= smoothstep(clear * .95, clear * 1.9 + .02, r);
  // the glow far ahead, where all of them come from, and thin light on the walls
  float walls = vn(vec3(cos(a * 6.2832) * 2.6, sin(a * 6.2832) * 2.6, .42 / r + run * .5)); c += hue * hue * (.060 * exp(-r * 3.2) + .007 / (r * r * 60. + .05)) + mix(hue, other, .4) * .030 * walls * walls * smoothstep(.1, .8, r);
  o = vec4(c * much, 0.);
}`;

/** Stardust that gathers into a ball. Each speck knows its place in it, and flies there on its own. */
const SHELL_V = TOP + `
layout(location = 0) in vec4 at; layout(location = 1) in vec4 look; out vec4 col; uniform vec2 middle, size; uniform float now, form, turn, gain, small; uniform vec3 hue, other;
void main(){
  float t = clamp(form * 1.9 - look.x * .9, 0., 1.), e = 1. - pow(1. - t, 3.), far = 1. + (1. - e) * (2.6 + 5. * look.y); float c = cos(turn), s = sin(turn);
  vec3 d = vec3(at.x * c + at.z * s, at.y, at.z * c - at.x * s); float cb = cos(.32), sb = sin(.32); d = vec3(d.x, d.y * cb - d.z * sb, d.y * sb + d.z * cb);
  vec3 p = d * far * (1. + .035 * (look.z - .5) + .008 * sin(now * (1. + look.y * 2.) + look.x * 40.)); float z = 1. - p.z * .22, rim = 1. - abs(d.z);
  float lit = mix(.30, 1.25, rim * rim) * (d.z < 0. ? .35 : 1.) * (.62 + .38 * sin(now * (1.4 + look.z * 3.) + look.y * 60.)); lit = mix(.8, lit, e) * smoothstep(0., .1, t);
  gl_Position = z < .1 ? vec4(2, 2, 2, 1) : vec4(middle + p.xy / z * size, 0, 1); gl_PointSize = clamp(at.w * small * (1. + .8 * (1. - e)) / z, 1.3, 9.); col = vec4(mix(mix(hue, vec3(1), .10 + .45 * look.w), other, step(.72, look.y)) * lit * gain, 1.);
}`;

/** Matter that never stops streaming along the two arms towards the middle. */
const STREAM_V = TOP + `
layout(location = 0) in vec4 at; layout(location = 1) in vec4 look; out vec4 col; uniform mat4 V; uniform vec3 eye, hand; uniform float scale, gain, now;
void main(){
  float r = .06 + .92 * fract(at.x - now * (.0035 + .003 * look.a) / (.25 + at.x)), a = log(r + .035) * 3.05 + at.y / (.35 + r * 1.6); vec3 p = vec3(cos(a) * r, at.z * (.4 + r), sin(a) * r);
  float d = length(p.xz - hand.xy), near = hand.z * exp(-d * d * 60.); p.y += near * .035; p.xz += (hand.xy - p.xz) * near * .22; float show = smoothstep(.06, .16, r) * smoothstep(.98, .74, r);
  vec4 q = V * vec4(p - eye, 1.); gl_Position = q; float s = at.w * scale * (1. + near * .9), seen = min(1., s / 1.5); gl_PointSize = max(s, 1.5); col = vec4(look.rgb * gain * show * seen * seen * (1. + near * 2.6) * (.75 + .25 * sin(now * (.8 + look.a * 2.) + look.a * 80.)), 1.);
}`;

/** A ball of molten rock with its flame behind it. One unit is the ball; it flies to the right. */
const FIRE = TOP + `
in vec2 uv; out vec4 o; uniform float now, gain; uniform vec2 way; uniform vec3 hue;
${NOISE}
void main(){
  vec2 p = vec2(dot(uv, way), dot(uv, vec2(-way.y, way.x))) * 7.6; float r = length(p), s = max(-p.x, 0.); vec3 c = vec3(0); float a = 0.;
  vec3 dark = vec3(.55, .055, .012), mid_ = vec3(1., .26, .035), hot = vec3(1., .74, .26);
  // the flame: torn wider and thinner the further it is behind
  vec2 q = p; float flow = now * 3.6; q.y += (fbm(vec3(p.x * .75 + flow, p.y * .8, now * .6), 3) - .5) * (.22 + s * .42); float wide = (1.04 - .058 * s) * smoothstep(7.4, 4.2, s), n = fbm(vec3(q.x * .62 + flow, q.y * 1.7, 3. + now * .5), 5), fine = ridge(vec3(q.x * 1.1 + flow * 1.3, q.y * 3.2, 8.), 4);
  float body = smoothstep(wide, wide * .1, abs(q.y)) * smoothstep(.6, -.5, p.x) * smoothstep(1.6, .9, abs(p.y)), burn = body * smoothstep(.10 + s * .058, .66 + s * .03, n * .85 + fine * .40), core = burn * exp(-s * .30) * smoothstep(1., 0., abs(q.y));
  c += mix(dark, mid_, clamp(burn * 1.5 - s * .07, 0., 1.)) * burn * 1.7 + hot * core * core * 2.4; a = burn * .72;
  // sparks shaken loose, and shreds of vapour wound around it
  for (int i = 0; i < 3 + none; i++) { float f = float(i); vec2 g = vec2(p.x * (1.5 + f * .7) + flow * (1.6 + f * .5), p.y * (2.2 + f * .8) + f * 7.3), id = floor(g); vec4 k = texelFetch(chance, ivec3(id, 40 + i * 3) & 63, 0); vec2 e = (g - id - .5 - (k.xy - .5) * .6) * vec2(.42, 1.); c += mix(mid_, hot, k.z) * step(.55, k.w) * exp(-dot(e, e) * 320.) * 2.6 * smoothstep(1.25 + s * .12, .3, abs(p.y)) * smoothstep(7., .8, s) * smoothstep(.2, -.3, p.x); }
  for (int i = 0; i < 2 + none; i++) { float f = float(i), y = sin(s * 1.55 - now * 5.2 + f * 2.7) * (1.16 + .10 * s), e = (p.y - y) / (.05 + .05 * s); c += vec3(1., .74, .55) * exp(-e * e) * .26 * smoothstep(4.6, .3, s) * smoothstep(.3, -.4, p.x) * (.3 + 1.2 * vn(vec3(s * 2. - now * 4., f * 9., 1.))); }
  if (r < 1.03) { float z = sqrt(max(0., 1. - r * r)); vec3 m = vec3(p, z); float vein = ridge(vec3(m.x * 1.15 + now * .55, m.y * 1.9, m.z * 1.5) + .7 * fbm(m * 2. + now * .3, 3), 5), g = smoothstep(.30, .92, vein); vec3 rock = mix(vec3(.10, .016, .006), mid_ * .8, smoothstep(.05, .5, vein)); rock = mix(rock, hot * 2.6, g * g) + mid_ * pow(1. - z, 2.2) * 1.5 + hot * smoothstep(.2, 1., p.x) * .5; float k = smoothstep(1.03, .97, r); c = mix(c, rock, k); a = max(a, k); }
  c += mid_ * (.16 * exp(-max(r - 1., 0.) * 1.5) + .05 * exp(-abs(p.y) * .9) * smoothstep(6.5, 0., s) * step(p.x, .5)); c = mix(c, c * hue * 1.25, .28); vec2 e = smoothstep(1., .82, abs(uv)); o = vec4(c * gain * e.x * e.y, a * gain * e.x * e.y);
}`;

/** A star up close: the surface boils in place, bright ropes of fire run over it, and flames stream off its edge. */
const SUN2 = TOP + `
in vec3 ray; in vec2 px; out vec4 o; uniform vec3 C, hue; uniform float now, pix, beat; uniform mat3 M;
${NOISE}
void main(){
  vec3 d = normalize(ray); float mid = dot(C, d), near = length(cross(C, d)); if (mid < 0.) { o = vec4(0); return; }
  float w = pix * mid, cover = smoothstep(1. + w, 1. - w, near); vec3 hot = mix(vec3(1., .86, .56), hue, .22), warm = mix(vec3(1., .30, .05), hue * hue, mix(.36, .94, smoothstep(.95, .60, hue.r))), deep = warm * warm * .10, c = vec3(0); float cold = smoothstep(.95, .60, hue.r), leaf = clamp((hue.g - max(hue.r * .82, hue.b)) * 4., 0., 1.); warm = mix(warm, vec3(.62, .78, 1.), cold * .22); warm = mix(warm, vec3(1., .50, .10), leaf * .75);   // no star is green
  if (cover > 0.) {
    vec3 p = near < 1. ? -C + d * (mid - sqrt(max(0., 1. - near * near))) : normalize(-C + d * mid), n = normalize(p), q = M * n; float mu = max(dot(n, -d), 0.);
    // three drifts at different speeds bend the pattern, so it churns instead of sliding along
    vec3 a = vec3(vn(q * 2.6 + now * .045), vn(q * 2.6 + 9. - now * .037), vn(q * 2.6 + 21. + now * .029)) - .5, b = vec3(vn(q * 7. + a * 2. - now * .09), vn(q * 7. + 13. + now * .08), vn(q * 7. + 31.)) - .5; vec3 s = q * 3.1 + a * 2.3 + b * .75;
    float rope = ridge(s, 6), grain = fbm(q * 34. + b * 3. + vec3(0, now * .20, 0), 3), pool = fbm(s * .8 + 5., 4);
    float e = .55 * grain + .75 * pool, f = smoothstep(.34, .86, rope * (.45 + .95 * pool)); vec3 body = mix(deep, warm * .62, smoothstep(.42, .92, e)); body += (warm * .8 + hot * f * 2.6) * f; body *= .42 + .58 * pow(mu, .5); body = mix(body, body * warm * 1.2, (1. - mu) * .4);
    c = (body * (1.05 + cold * .55) + warm * pow(1. - mu, 3.2) * .9) * (1. + beat * .5) * cover;
  }
  // the crown, looked up by direction and not by angle, so there is no seam in it
  float x = max(near - 1., 0.); vec3 q = M * normalize(-C + d * mid); vec3 bend = q * 5.5 + 1.1 * (vn(q * 3. + now * .05) - .5); float hair = ridge(vec3(bend * 1.7) + vec3(0, 0, x * .5 - now * .05), 5), long_ = fbm(q * 3.4 + vec3(0, now * .025, 0), 4), lick = smoothstep(.48, .80, fbm(q * 8. + vec3(now * .05, 0, x * 4. - now * .20), 4));
  float reach = .16 + .75 * long_ * long_ + .55 * hair * hair, cor = .085 / (x / reach + .10) * exp(-x / reach * .85) * (.35 + 1.25 * hair) + lick * exp(-x * 11.) * 1.5 + exp(-x * 20.) * .9;
  cor *= smoothstep(6.8, 2.6, near) * (1. + beat * .8); c += mix(warm, hot, exp(-x * 6.) * .8) * cor * (1. - cover); o = vec4(c * smoothstep(0., .9, mid), cover * step(0., mid));
}`;

Object.assign(Cosmos.SOURCES, { sun: [null, SUN2], hole: [null, HOLE], warp: [FULL, WARP], shell: [SHELL_V, STARS_F], stream: [STREAM_V, STARS_F], fire: [GLARE_V, FIRE] });

/** The specks that the shaders above move about. Always the same ones. */
const Fx = (() => {
  const dice = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
  return {
    /** Spread evenly over a ball. */
    ball(n) { const r = dice(777), l = new Float32Array(n * 8); for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + .5) / n, q = Math.sqrt(1 - y * y), a = i * 2.39996; l.set([q * Math.cos(a), y, q * Math.sin(a), 1.5 + 2.6 * r() ** 5, r(), r(), r(), r()], i * 8); } return l; },
    /** Along the galaxy's two arms, blue at the edge and gold near the middle. */
    stream(n) { const r = dice(4242), bell = () => (r() + r() + r() + r() - 2) * 1.2, l = new Float32Array(n * 8); for (let i = 0; i < n; i++) { const side = i & 1, k = r() ** 6, c = side ? [1, .66, .42] : [.50, .68, 1], w = r() < .3 ? .6 : 0; l.set([r(), side * Math.PI + bell() * (r() < .5 ? .16 : .42), bell() * .010, .5 + k * 1.3, ...c.map(v => (v + (1 - v) * w) * (.16 + .30 * r() + k)), r()], i * 8); } return l; }
  };
})();
