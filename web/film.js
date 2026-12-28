'use strict';
/* The film behind a song's own world: real photos given depth, weather, light and film colours, with the sung
   words standing inside the picture as light, fire, ice, gold or smoke. divine.js says what happens when;
   everything here only draws it. The words arrive as a mask: red is the ink's number, green how far the word
   has turned into its material, blue the height inside the letter. */

const FILLS = ['plain', 'glow', 'fire', 'ice', 'water', 'gold', 'smoke', 'ash', 'electric'];
const SHOT = { // what a shot can set, and what it is when it doesn't
  x: 0, y: 0, zoom: 1, push: 0, roll: 0, light: 1, sky: 0.15, swirl: 0, water: 0, fog: 0.15, rain: 0, wind: 0.1, lens: 0,
  dust: 0, embers: 0, snow: 0, rays: 0, sunx: 70, suny: 25, bolts: 0, soft: 0, bloom: 0.5, contrast: 1.05, colour: 1, tint: 0.35, birds: 0,
};
const NAMES = Object.keys(SHOT);
const PROP = { // the same for a real object that comes into the picture
  x: 70, y: 45, size: 34, turn: 0, wide: 1, show: 1, light: 1, near: 0.5, soft: 0, flap: 0, sway: 0, burn: 0, smoke: 0, shatter: 0, ground: 0,
};
const PARTS = Object.keys(PROP);

const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 uv; out vec4 o;
uniform float P[${NAMES.length}]; uniform float now, aspect, flash, kick; uniform vec2 px;
${NAMES.map((n, i) => `#define ${n}_ P[${i}]`).join('\n')}
float h1(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.1; a *= .5; } return s; }
float luma(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
`;
/* One plate: where the camera looks, how the near moves against the far, and a sky that drifts.
   A still sky moves by being pulled along twice, half a beat apart, and faded from one pull to the other. */
const PLATE = `
uniform sampler2D plate0, plate1, map0, map1; uniform vec4 cam[2]; uniform vec4 cam2[2]; uniform vec4 look[2]; uniform vec2 size[2]; uniform float cool; uniform float blend, flip, haste; uniform vec3 way;
vec2 seat(int i, vec2 u){
  if (flip > 0.) u.x = 1. - u.x;
  vec2 p = u - .5; p.x *= aspect;
  float r = cam2[i].x, c = cos(r), s = sin(r); p = mat2(c, s, -s, c) * p; p.x /= aspect;
  float a = size[i].x / size[i].y / aspect;                       // the plate always covers the screen
  p *= a > 1. ? vec2(1. / a, 1.) : vec2(1., a);
  p /= cam[i].z * 1.07;
  return p + .5 + cam[i].xy;
}
vec4 mapAt(int i, vec2 q){
  vec4 m = i == 0 ? texture(map0, q) : texture(map1, q);
  if (look[i].x > 0.) { float above = 1. - smoothstep(look[i].x - .035, look[i].x + .005, q.y); m.g = above; m.r *= 1. - above; }
  return m;
}
vec3 tap(int i, vec2 q, float l){ q = clamp(q, .002, .998); return i == 0 ? textureLod(plate0, q, l).rgb : textureLod(plate1, q, l).rgb; }
vec3 scene(int i, vec2 u, float lod, out vec4 m){
  vec2 q = seat(i, u), mid = vec2(.5, look[i].x > 0. ? look[i].x : .55), par = px * vec2(-.012, -.007) * (flip > 0. ? vec2(-1, 1) : vec2(1));
  vec2 g = q; float d = 0.;
  for (int k = 0; k < 3; k++) { if (k > 1 && cool > 0.) break; d = mapAt(i, g).r; g = q + par * (d - .25) - (q - mid) * cam[i].w * d; }
  m = mapAt(i, g);
  float speed = look[i].y, still = 1. - m.g;
  if (look[i].w > 0. && still > .5) {                             // open water: long low waves, finer towards the horizon
    float away = max(g.y - cam2[i].z, .004), w = look[i].w * smoothstep(.0, .03, away);
    vec2 wp = vec2(g.x * aspect / (away + .06), 1. / (away + .05));
    g += vec2(vn(wp * vec2(2., 3.) + now * .7) - .5, vn(wp * vec2(3., 4.) - now * .9) - .5) * vec2(.016, .011) * w * (.3 + away * 3.);
  }
  lod += haste * 2.6 * length(q - mid);
  vec3 c = tap(i, g, lod);
  if (m.g > .02 && speed + abs(look[i].z) > .001) {
    vec2 from = g - vec2(.55, mid.y + .1);                        // clouds come out of the horizon and pass overhead
    vec2 go = from * vec2(.9, .8) * speed + vec2(-from.y, from.x) * look[i].z;
    float t = now * .11, a = fract(t), b = fract(t + .5);
    float curl = (vn(g * 7. + now * .06) - .5) * .02 * min(1., speed + abs(look[i].z));
    vec2 qa = g - go * (a - .5) * .34 + curl, qb = g - go * (b - .5) * .34 + curl;
    // never pull the ground up into the sky
    float ga = mapAt(i, qa).g, gb = mapAt(i, qb).g, wa = (1. - abs(2. * a - 1.)) * ga + .0001, wb = (1. - abs(2. * b - 1.)) * gb + .0001;
    c = mix(c, (tap(i, qa, lod) * wa + tap(i, qb, lod) * wb) / (wa + wb), m.g * smoothstep(0., .3, max(ga, gb)));
  }
  return c * cam2[i].y;
}
vec3 world(vec2 u, float lod, out vec4 m){
  if (blend <= 0.) return scene(0, u, lod, m);
  float cloud = fbm(u * vec2(aspect, 1.) * 3. + vec2(0., now * .1)), k;
  vec3 a = vec3(0), b = vec3(0); vec4 n = vec4(0); m = n;
  if (way.z > 1.5) { // the camera travels: what is near stays longest and passes by, the next place opens up behind it
    float d = way.z > 2.5 ? dot(u - .5, way.xy) + .5 : clamp(mapAt(0, seat(0, u)).r * 1.15, 0., 1.);
    k = smoothstep(-.2, .2, blend * 1.75 - .35 - d * .78 - cloud * .4);
    // each place is only worked out where it can be seen
    if (k < .996) a = scene(0, u, lod, m);
    if (k > .004) b = scene(1, u, lod, n);
    if (k <= .004) return a;
    if (k >= .996) { m = n; return b; }
  } else { // the same place in another light: it grows out of the bright and cloudy parts of the old picture
    a = scene(0, u, lod, m); b = scene(1, u, lod, n);
    k = smoothstep(-.25, .25, blend * 1.5 - .25 - (1. - clamp(luma(a) * 1.3, 0., 1.)) * .55 - cloud * .45);
  }
  k = blend >= 1. ? 1. : k;
  vec3 c = mix(a, b, k);
  // cloud streams past where one place turns into the other
  if (way.z > 1.5) c = mix(c, mix(tap(0, vec2(.5, .4), 7.), tap(1, vec2(.5, .4), 7.), blend) * (.8 + .9 * cloud), k * (1. - k) * 2.6 * (.35 + .65 * cloud));
  m = mix(m, n, k); return c;
}
`;
/* Real objects are cut out photos on a fine net, so that wings can beat and arms can drift. They are drawn into a
   layer of their own, lit by the scene behind them, and the film pass lays that layer into the picture. */
const NET = 14, NETTED = `#version 300 es
precision highp float;
uniform vec4 place, pose; uniform vec4 bend; uniform vec3 shard; uniform float aspect, now, ratio; out vec2 at, uv;
void main(){
  int q = gl_VertexID / 6, k = gl_VertexID % 6; vec2 cell = vec2(q % ${NET}, q / ${NET}) + vec2(k == 1 || k == 3 || k == 4, k == 2 || k == 4 || k == 5);
  at = (cell / ${NET.toFixed(1)} - .5) * pose.w + .5;
  vec2 p = at - .5; float out_ = abs(p.x) * 2.;
  p.y += bend.x * .3 * (out_ * out_ - .25); p.x *= 1. - .18 * abs(bend.x);
  p.x += bend.y * .12 * sin(at.y * 5. - now * 2.2) * smoothstep(.1, 1., at.y) / ratio;
  p.x *= ratio * pose.y; p += shard.xy;
  float c = cos(pose.x + shard.z), s = sin(pose.x + shard.z); p = mat2(c, s, -s, c) * p * place.z;
  uv = place.xy + vec2(p.x / aspect, p.y);
  gl_Position = vec4(uv.x * 2. - 1., uv.y * 2. - 1., 0, 1);
}`;
const PASS = {
  prop: HEAD + `
in vec2 at; uniform sampler2D tex; uniform vec4 gone, lamp; uniform vec3 air_, sun_; uniform float soft, self, cell; uniform vec2 toward;
vec4 pick(vec2 q, float l){ vec4 t = textureLod(tex, clamp(q, 0., 1.), l); vec2 e = step(vec2(0), q) * step(q, vec2(1)); return t * e.x * e.y; }
void main(){
  vec2 q = at; float size = lamp.z;
  if (cell < -1.5) { vec2 h = (q - .5) * 2.; o = vec4(0, 0, 0, .7 * exp(-dot(h, h) * 3.2) * smoothstep(1., .7, length(h))) * lamp.z; return; } // the shadow under it
  if (cell >= 0.) { // this copy of the net shows one splinter only
    vec2 g = q * vec2(6., 5.), i = floor(g); float best = 9., who = -1.;
    for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 n = clamp(i + vec2(x, y), vec2(0), vec2(5, 4)), s = n + .1 + .8 * h2(n + 3.); float d = length(g - s); if (d < best) { best = d; who = n.x + n.y * 6.; } }
    if (abs(who - cell) > .5) discard;
  }
  float e = 0.;
  if (gone.y > 0.) q += (vec2(fbm(q * 4. + vec2(0, now * .5)), fbm(q * 4. + vec2(5, now * .4))) - vec2(.47, .3)) * gone.y * vec2(.22, .3);
  float lod = soft + gone.y * 2.5; vec4 t = pick(q, lod);
  if (gone.x > 0.) { float z = fbm(q * 5. * vec2(1, 1)) * .8 + vn(q * 40.) * .16 + q.y * -.12 + .06, edge = gone.x * 1.15 - z; t *= 1. - smoothstep(-.012, .012, edge); e = smoothstep(-.09, -.01, edge) * t.a; t.rgb *= 1. - .92 * smoothstep(-.2, -.04, edge); }
  if (gone.y > 0.) t *= 1. - smoothstep(.2, .95, gone.y + (fbm(q * 6. + now * .2) - .5) * .8 * gone.y);
  // the light of the scene: its colour in the shade, and its sun along the edge that is turned to it
  vec2 far = vec2(1.) / 64.; vec2 n = vec2(pick(q - vec2(far.x, 0), 3.).a - pick(q + vec2(far.x, 0), 3.).a, pick(q - vec2(0, far.y), 3.).a - pick(q + vec2(0, far.y), 3.).a);
  float edge_ = clamp(dot(n, toward) - .06, 0., 1.), shade = 1. - .3 * clamp(-dot(n, toward), 0., 1.);
  vec3 col = t.rgb;
  if (self > 0.) { float f = .88 + .12 * vn(vec2(now * 7., lamp.w)) ; col *= 1.35 * f * lamp.x; vec2 h = (at - .5); float r = length(h); col += air_ * 0. + sun_ * exp(-r * r * 9.) * smoothstep(.98, .5, r) * .4 * f * lamp.x * (1. - gone.x) * (1. - gone.y); t.a *= .9; }
  else { float l = luma(col); col = mix(col, vec3(l) * 1.02, .22); col *= (air_ * .75 + .3) * lamp.x * shade * (1. + flash * .9); col += t.a * sun_ * edge_ * .42 * lamp.x; col += t.a * vec3(.8, .85, 1.) * edge_ * flash * .5; col = mix(col, air_ * .42 * t.a, lamp.y); }
  col += e * vec3(2.2, .75, .16);
  o = vec4(col, t.a) * lamp.z;
}`,
  // a small picture of everything soft: fog, and light streaming from the sun
  air: HEAD + PLATE + `
void main(){
  vec4 m; vec3 c = vec3(0);
  vec2 sun = vec2(sunx_, suny_) / 100.; if (flip > 0.) sun.x = 1. - sun.x;
  if (rays_ > .004 || bloom_ > .004) {
    vec4 n; vec2 step_ = (sun - uv) / 14. * .8, u = uv + step_ * h1(uv * 791.); float w = 1.;
    for (int i = 0; i < 14; i++) { vec3 s = tap(blend > .5 ? 1 : 0, seat(blend > .5 ? 1 : 0, u), 3.5); c += max(s - .55, 0.) * w; w *= .93; u += step_; }
    c *= rays_ * .28;
  }
  vec2 p = uv * vec2(aspect, 1.);
  float f = fbm(p * vec2(1.6, 3.4) + vec2(-now * (.03 + wind_ * .22), now * .02));
  f = fbm(p * vec2(2.2, 4.) + f * 1.3 + vec2(-now * (.05 + wind_ * .4), 0.));
  o = vec4(c, f);
}`,
  // the words' own light (rgb) and their shape (a), small, before it is blurred
  ember: HEAD + `
uniform sampler2D words; uniform vec4 inks[16]; uniform vec2 px1;
void main(){
  vec3 c = vec3(0); float a = 0.;
  for (int i = 0; i < 4; i++) {
    vec4 t = texture(words, uv + (vec2(i & 1, i >> 1) - .5) * px1 * 2.); a += t.a * .25;
    if (t.a < .1) continue;
    vec4 k = inks[int(t.r / t.a * 16.)]; float g = clamp(t.g / t.a, 0., 1.); int m = int(k.a + .5);
    float e = m == 1 ? 1.2 : m == 2 ? 1. : m == 7 ? .35 * step(.02, g) * (1. - g) : m == 8 ? .8 : m == 3 ? .22 : m == 5 ? .25 : 0.;
    vec3 col = m == 2 ? vec3(1., .42, .1) : m == 7 ? vec3(1., .35, .08) : m == 3 ? vec3(.5, .8, 1.) : k.rgb;
    c += col * e * g * t.a * .25;
  }
  o = vec4(c, a);
}`,
  blur: HEAD + `
uniform sampler2D from; uniform vec2 way;
void main(){ vec4 s = texture(from, uv) * .16; float w[6] = float[](.15, .12, .08, .04, .02, .01);
  for (int i = 0; i < 6; i++) { vec2 d = way * (float(i) * 1.7 + 1.2); s += (texture(from, uv + d) + texture(from, uv - d)) * w[i]; } o = s; }`,
  film: HEAD + PLATE + `
uniform sampler2D words, air, glow, bolt, things; uniform float props; uniform vec4 inks[16]; uniform vec2 px1; uniform vec4 strike; uniform vec3 dark, bright; uniform float said, flames, smokes;
uniform sampler2D man, glass; uniform vec4 body, crack, stand, pool; uniform vec3 suit; uniform vec2 opening; uniform float tilt_;
// the words stand in the picture like a wall of their own: a little turned, and coming closer as the camera moves on
vec2 lay(vec2 u){ vec2 p = u - stand.xy; p /= stand.z * (1. + tilt_ * p.x); return p + stand.xy; }
vec4 letters(vec2 u){ return texture(words, clamp(lay(u), 0., 1.)); }
vec4 halo(vec2 u){ return texture(glow, clamp(lay(u), 0., 1.)); }
vec3 grade(vec3 c){
  float l = luma(c);
  vec3 t = mix(dark, bright, smoothstep(0., .85, l));
  c = mix(c, t * (.25 + l * 1.1), tint_ * (1. - .55 * smoothstep(.5, 1., l)));
  c *= mix(vec3(1), bright, tint_ * .8 * smoothstep(.45, 1., l));
  c = mix(vec3(luma(c)), c, colour_);
  c = max((c - .42) * contrast_ + .42, 0.);
  return c;
}
float streaks(vec2 p, float s, float speed){
  p.x += p.y * (wind_ * .55); p *= vec2(s, s * .07); p.y -= now * speed;
  vec2 i = floor(vec2(p.x, 0.)); p.y += h1(i) * 17.; i.y = floor(p.y); vec2 f = fract(p), r = h2(i + 3.7);
  return (1. - smoothstep(0., .09, abs(f.x - .2 - r.x * .6))) * smoothstep(0., .25, f.y) * (1. - smoothstep(.3, .75, f.y)) * step(r.y, .55);
}
// drops of rain on the lens: x and y bend what is behind, z is how much of a drop is here
vec3 drops(vec2 u, float s, float speed){
  vec2 p = u * vec2(aspect, 1.) * s; p.y += speed * now; float col = floor(p.x); p.y += h1(vec2(col, 5.)) * 9.;
  vec2 i = floor(p), f = fract(p) - .5, r = h2(i + s); float life = fract(r.x * 7. + now * (.05 + r.y * .06));
  vec2 d = f - (r - .5) * .5; d.y *= .85; float rad = (.09 + .17 * r.y) * smoothstep(0., .2, life) * (1. - smoothstep(.7, 1., life)) * step(r.x, lens_);
  if (rad < .004) return vec3(0);
  float k = 1. - smoothstep(rad * .55, rad, length(d)); return vec3(-d * k / max(rad, .01), k);
}
vec3 bits(vec2 u, float s, vec2 go, float size, float soft){
  vec2 p = u * vec2(aspect, 1.) * s - go * now; p += (vec2(vn(p * .35 + now * .2), vn(p * .35 - now * .17 + 9.)) - .5) * 1.4;
  vec2 i = floor(p), r = h2(i), d = fract(p) - .25 - r * .5; float tw = .55 + .45 * sin(now * (1. + r.x * 4.) + r.y * 40.);
  float a = (1. - smoothstep(size * soft, size, length(d))) * tw; return vec3(a, r);
}
void main(){
  vec2 u = uv; vec3 wet = vec3(0);
  if (lens_ > .01) { wet = drops(uv, 9., .02) + drops(uv + .37, 17., .0) * .8; u += wet.xy * .035; }
  vec2 p = uv * vec2(aspect, 1.);
  vec4 t = said > 0. ? letters(uv) : vec4(0), glowing = said > 0. ? halo(uv) : vec4(0);
  int mat = 0; float g = 0., high = 0.; vec3 ink = vec3(1); vec2 n = vec2(0);
  float cover = t.a;
  if (glowing.a > .02 || t.a > .01) {
    // smoke leaves its letters, so look around for where this bit came from
    vec4 near = t;
    if (near.a < .3 && smokes > 0.) for (int i = 0; i < 10; i++) { float w = float(i) * 1.2566, far = i < 5 ? .012 : .03; vec4 k = letters(uv + vec2(cos(w) * far / aspect, sin(w) * far + far * .35)); if (k.a > near.a) near = k; }
    if (near.a > .1) { vec4 k = inks[int(near.r / near.a * 16.)]; int m = int(k.a + .5); float q = near.g / near.a;
      if (m == 6 && q > .01) { vec2 dr = vec2(vn(p * 3.2 + vec2(0, now * .45)) - .5, vn(p * 3.2 + vec2(5, now * .5)) - .25) * q * vec2(.05, .09) + (vec2(vn(p * 13. + vec2(0, now * .8)), vn(p * 13. + vec2(7, now * .9))) - .5) * q * .022;
        t = letters(uv + dr); float e = .0012 + q * .006, soft4 = (letters(uv + dr + vec2(e, 0)).a + letters(uv + dr - vec2(e, 0)).a + letters(uv + dr + vec2(0, e)).a + letters(uv + dr - vec2(0, e)).a) * .25;
        cover = mix(t.a, soft4 * t.a, min(1., q * 2.)) * (1. - smoothstep(.3, .95, q * 1.05 + (fbm(p * 8. + vec2(0., now * .35)) - .5) * 1.3 * q)); }
    }
    if (t.a > .02) { vec4 k = inks[int(t.r / t.a * 16.)]; ink = k.rgb; mat = int(k.a + .5); g = clamp(t.g / t.a, 0., 1.); high = clamp(t.b / t.a, 0., 1.); }
    vec2 e = px1 * 3.; n = vec2(halo(uv - vec2(e.x, 0)).a - halo(uv + vec2(e.x, 0)).a, halo(uv - vec2(0, e.y)).a - halo(uv + vec2(0, e.y)).a) * 5.;
  }
  // before the world breaks, it cracks: every piece already leans its own way
  float line = 0.;
  if (crack.z > 0.) { vec4 g4 = texture(glass, uv); float far = length((uv - crack.xy) * vec2(aspect, 1.)), on = 1. - smoothstep(crack.z - .05, crack.z, far + (g4.r + g4.g - 1.) * .12); u += (g4.rg - .5) * .035 * on * crack.w; line = g4.b * on; }
  bool clear_ = mat == 3 || mat == 4;
  if (clear_ && cover > .01) u += (n * .055 + (mat == 4 ? (vec2(vn(p * 9. + now * 1.3), vn(p * 9. - now * 1.1 + 4.)) - .5) * .05 : (vec2(vn(p * 26.), vn(p * 26. + 9.)) - .5) * .02)) * g * cover;
  vec4 m; vec3 c = world(u, soft_ * 3. + (clear_ ? 1.2 * g * cover : 0.) - wet.z, m);
  vec4 a = texture(air, u); vec3 mist = tap(blend > .5 ? 1 : 0, seat(blend > .5 ? 1 : 0, vec2(u.x, .35 + u.y * .3)), 7.);
  // lightning lights the clouds from inside, most where the bolt is
  float by = exp(-3.2 * length((uv - strike.xy) * vec2(aspect, .8)));
  c *= 1. + flash * (m.g * (1.6 * by + .5) * (.5 + a.a) + (1. - m.g) * .7);
  if (strike.z > 0.) { vec2 b = (uv - vec2(strike.x, 0.)) * vec2(aspect / 1.0, 1. / strike.w) + vec2(.5, 0.); if (b.x > 0. && b.x < 1. && b.y < 1.) { vec2 bl = texture(bolt, b).rg; c += (vec3(1., .97, 1.) * bl.r * 1.7 + vec3(.55, .5, 1.) * bl.g * 1.1) * strike.z * (.25 + .75 * m.g); } }
  float land = m.r;
  if (props > 0.) { vec4 th = texture(things, u); if (said > 0.) th.rgb *= 1. - .5 * smoothstep(.01, .4, texture(glow, uv).a) * smoothstep(.15, .6, luma(th.rgb)); c = c * (1. - th.a) + th.rgb; m.r = mix(m.r, 1.1, th.a); }
  float low = smoothstep(.35, 1., uv.y), dens = fog_ * (smoothstep(.25, .75, a.a) * (.35 + low) + fog_ * .35) * (1. - m.r * .6) ;
  c = mix(c, mist * (1.12 + flash * .5) + .03, clamp(dens, 0., .92));
  c += a.rgb;
  c = grade(c);
  vec2 v = uv - .5; c *= 1. - dot(v, v) * .95;
  vec3 around = grade(mist);
  // the picture is held back behind the words: their own soft shadow
  // on water and wet ground the words lie a second time, upside down and broken by the waves
  if (said > 0. && pool.y > .003 && uv.y > pool.x) {
    float deep = uv.y - pool.x, wave = (vn(vec2(p.x * 7. + now * .5, deep * 70. - now * 1.6)) - .5) * (.004 + deep * .05); vec2 back = vec2(uv.x + wave, pool.x - deep * 1.08 + wave * .6);
    vec4 r = letters(back) * .4 + (letters(back + vec2(.002 + deep * .012, .003)) + letters(back - vec2(.002 + deep * .012, .003))) * .3; vec4 gleam = halo(back);
    if (r.a > .01) { vec4 k = inks[int(clamp(r.r / r.a, 0., .99) * 16.)]; c = mix(c, k.rgb * (.3 + .5 * luma(around)) + c * .5, r.a * pool.y * exp(-deep * 5.5)); }
    c += gleam.rgb * pool.y * exp(-deep * 4.) * .9;
  }
  if (said > 0.) c *= 1. - glowing.a * clamp(.3 + .75 * luma(c), 0., .68);
  if (flames > 0. && glowing.a > .003) {
    float f = 0.; float up = 0.;
    for (int i = 1; i <= 5; i++) { up = float(i) * .013; vec4 k = letters(uv + vec2((fbm(vec2(p.x * 9., p.y * 6. + now * 2.6)) - .5) * up * 1.3, up)); if (k.a > .3 && int(inks[int(k.r / k.a * 16.)].a + .5) == 2) f = max(f, (k.g / k.a) * (1. - float(i) / 6.2)); }
    float lick = smoothstep(.25, .8, fbm(vec2(p.x * 13., p.y * 7. + now * 3.4)) * .75 + f * .62); f *= lick * step(.001, f);
    c += (vec3(1.5, .42, .06) * f + vec3(1., .8, .3) * f * f * 1.4) * (1. - t.a);
  }
  // the sides of the letters, going back into the picture
  if (glowing.a > .02 && cover < .98) {
    float side = 0.; vec4 of = vec4(0); vec2 back = vec2(-.45 - px.x * .5, -1.) * vec2(1. / aspect, 1.) * .0021 * pool.z;
    float grit = cool * h1(floor(uv / px1)) * .9;   // fewer points show the layers, so they are broken up
    for (int i = 1; i < 7; i++) { vec4 k = letters(uv + back * (float(i) - grit)); if (k.a > side) { side = k.a; of = vec4(k.rgb / k.a, float(i)); } }
    if (side > .02) { vec4 k = inks[int(of.r * 16.)]; int q = int(k.a + .5); float solid = k.a > .2 && k.a < .5 ? 0. : q == 0 || q == 5 || q == 1 ? 1. : 1. - clamp(of.g * 1.6, 0., 1.);
      vec3 wall = k.rgb * mix(vec3(.4), around * .9 + .08, .6) * (.95 - of.a * .1) * (1. + flash * .8); c = mix(c, wall, side * solid * (1. - cover)); }
  }
  // what stands closer than the words hides them a little
  float before = pool.w > 0. ? smoothstep(.6, .78, land) * pool.w * smoothstep(stand.y - .02, stand.y + .1, uv.y) : 0.; cover *= 1. - before;
  if (cover > .004) {
    float lit = .95 + .07 * (1. - high) + n.y * -.12 + flash * (.3 + .5 * clamp(dot(n, normalize(vec2(strike.x, .1) - uv)), 0., 1.)), rim = clamp(length(n) * 1.1, 0., 1.);
    vec3 plain = ink * 1.13 * lit * mix(vec3(1), around / max(luma(around), .08), .12), w = plain;
    float key = clamp(dot(normalize(vec3(-n, .55)), normalize(vec3(-.45, .75, .6))), 0., 1.);
    if (mat == 1) w = mix(ink * 1.25, vec3(1.35), .55 * (1. - rim)) * (1. + kick * .25);
    else if (mat == 2) { float f = fbm(vec2(p.x * 10., p.y * 8. + now * 2.2)); f = smoothstep(.15, .85, f * .8 + high * .55); w = mix(vec3(.35, .03, .0), vec3(1.25, .45, .06), f); w = mix(w, vec3(1.4, 1.1, .55), smoothstep(.62, 1., f)); }
    else if (mat == 3) { float cr = abs(vn(p * 15.) - .5); w = c * .95 + vec3(.16, .26, .34) + vec3(.8, .93, 1.) * (pow(rim, 1.5) * .75 + (1. - smoothstep(0., .03, cr)) * .35) + pow(key, 18.) * 1.1; }
    else if (mat == 4) { w = c * 1.12 + ink * .07 + pow(key, 14.) * 1.25 + vec3(.75, .9, 1.) * pow(rim, 2.) * .55 - (1. - key) * rim * .12; }
    else if (mat == 5) { float env = .5 + .5 * sin(n.y * 5. + n.x * 3. + high * 5. + now * .5 + uv.x * 9.); w = mix(ink * .28, ink * 1.12, smoothstep(.15, .7, env)) + vec3(1., .93, .75) * smoothstep(.8, 1., env) * .75 + pow(key, 22.) * .9; }
    else if (mat == 6) w = mix(plain, around * 1.6 + .14, .5 * g);
    else if (mat == 7) { float z = fbm(p * 12.) * .75 + vn(p * 60.) * .25, edge = g * 1.05 - z + .02; cover *= 1. - smoothstep(-.01, .02, edge); w = mix(plain, vec3(.05, .04, .04), smoothstep(-.2, -.05, edge) * step(.01, g)) + vec3(1.8, .55, .1) * smoothstep(-.07, -.01, edge) * step(.01, g); }
    else if (mat == 8) { float r = abs(vn(vec2(p.x * 16. + now * 9., p.y * 16. - now * 7.)) - .5); w = mix(ink * .5, vec3(1.5), (1. - smoothstep(0., .09, r))) + rim * ink * .7; }
    c = mix(c, mix(plain, w, mat == 0 || mat == 7 ? (mat == 7 ? 1. : 0.) : g), clamp(cover, 0., 1.));
    // fog drifts in front of the feet of the letters
    c = mix(c, around * 1.15, clamp(dens * .28 * low, 0., .4) * cover);
  }
  float body_ = 0.;
  if (body.w > 0. && suit.z > 0.) {
    vec2 q = (uv - vec2(.5, 1.) - body.xy) / body.zw + vec2(.5, 1.); vec4 a4 = vec4(0), s4 = vec4(0);
    if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) a4 = texture(man, q, -.6);
    s4 = textureLod(man, clamp(q, .002, .998), 5.);
    c *= 1. - .34 * s4.a * suit.z * (1. - a4.a);                     // the photo keeps the picture behind it a little darker
    if (a4.a > .003) {
      vec3 skin = a4.rgb / a4.a; skin = mix(vec3(luma(skin)), skin, suit.x) * suit.y * mix(vec3(1), around / max(luma(around), .06), .2);
      // light only ever falls on the photo as a whole, from outside: along its edge and in one wide sweep across it
      vec2 e = vec2(.012, .02), n2 = vec2(textureLod(man, q - vec2(e.x, 0), 4.).a - textureLod(man, q + vec2(e.x, 0), 4.).a, textureLod(man, q - vec2(0, e.y), 4.).a - textureLod(man, q + vec2(0, e.y), 4.).a);
      vec2 sun = vec2(sunx_, suny_) / 100.; if (flip > 0.) sun.x = 1. - sun.x;
      vec2 from = (sun - uv) * vec2(aspect, 1.), to = normalize(from + 1e-4), bolt_ = normalize((vec2(strike.x, .12) - uv) * vec2(aspect, 1.) + 1e-4);
      float shine = .3 + .7 * clamp(rays_ + bloom_ * .35, 0., 1.), edge_ = clamp(dot(n2, to) - .05, 0., 1.);
      skin *= 1. + .2 * clamp(dot((uv - body.xy - vec2(.3, .55)) * vec2(aspect, 1.), to) * 1.6, -1., 1.) - .22 * clamp(-dot(n2, to), 0., 1.);
      skin += bright * edge_ * shine * (.55 + .25 * kick) * (.3 + skin);
      // lightning comes from where the bolt is, fire from below and never still
      skin *= 1. + min(flash, 1.) * (.16 + .42 * clamp(dot(n2, bolt_) + .3, 0., 1.)); skin += vec3(.75, .84, 1.) * clamp(dot(n2, bolt_), 0., 1.) * min(flash, 1.) * .9;
      if (embers_ > .02) { float f = .7 + .3 * vn(vec2(now * 6., 2.)) + .25 * vn(vec2(now * 15., 5.)); skin += skin * vec3(1., .46, .16) * embers_ * f * (.09 + .34 * smoothstep(.35, 1., uv.y)); skin += vec3(1., .42, .12) * clamp(n2.y * -.2 + abs(n2.x) * .6, 0., 1.) * embers_ * f * .4; }
      skin += skin * glowing.rgb * 1.6 + glowing.rgb * clamp(dot(n2, vec2(1., 0.)) * (flip > 0. ? -1. : 1.), 0., 1.) * .5;   // and the words shine on the artist too
      float peak = max(skin.r, max(skin.g, skin.b)); if (peak > .74) skin *= (.74 + .24 * (1. - exp(-(peak - .74) / .24))) / peak;   // light may be strong, but the face never burns out
      skin = mix(skin, around * 1.12, clamp(dens * 1.1 * smoothstep(.5, 1.05, uv.y), 0., .8));
      body_ = a4.a * suit.z; c = mix(c, skin, body_);
    }
  }
  // weather passes in front of the artist only low down, never across the face
  float open_ = 1. - body_ * (1. - .55 * smoothstep(.62, .95, uv.y));
  c += glowing.rgb * 1.5 * (1. - body_);
  if (rain_ > .004) { vec2 q = p; float r = streaks(q, 34., 2.3) * .5 + streaks(q + 3., 60., 1.9) * .4 + streaks(q + 8., 95., 1.6) * .3; c += r * rain_ * open_ * (around * .9 + .16) * (.75 + flash * 1.6); c = mix(c, around * 1.2, rain_ * .16 * low * open_); }
  if (dust_ > .004) { vec3 b = bits(uv, 7., vec2(.12 + wind_, -.05), .035, .0) + bits(uv + .3, 13., vec2(.2 + wind_ * 1.6, .03), .05, .1) * .7; c += open_ * b.x * dust_ * (bright * .55 + around * .4); }
  if (embers_ > .004) { vec3 b = bits(uv, 9., vec2(.3 + wind_ * 2., 1.1), .045, .15) + bits(uv + .7, 16., vec2(.4 + wind_ * 2., 1.7), .06, .2) * .7; c += open_ * b.x * embers_ * vec3(1.6, .55, .12); }
  if (snow_ > .004) { vec3 b = bits(uv, 6., vec2(.2 + wind_ * 2., -.8), .07, .2) + bits(uv + .7, 12., vec2(.3 + wind_ * 2., -1.1), .08, .3) * .8 + bits(uv + .1, 22., vec2(.3 + wind_ * 2., -1.3), .1, .3) * .6; c += open_ * b.x * snow_ * (around * .4 + .6); }
  c += line * (vec3(.75, .86, .95) * (.25 + .55 * luma(around)) + flash) * (1. - body_ * .9) * (1. - .55 * cover);
  c += wet.z * .05 + max(-wet.y, 0.) * wet.z * .12;
  c = c / (1. + max(c - .75, 0.) * .6);                             // bright things roll off as on film
  float gr = h1(gl_FragCoord.xy + fract(now) * 517.) - .5; c += gr * .045 * (1. - luma(c) * .6);
  // a film begins in the dark, between two black bars
  c *= opening.y; c *= smoothstep(opening.x - .0015, opening.x, min(uv.y, 1. - uv.y));
  o = vec4(c, 1);
}`,
  // the broken pieces of the world that was, still showing it while they fall
  shards: HEAD + `
in vec3 face; in vec2 rim; uniform sampler2D old, man, words; uniform float age, power, tilt_, guest; uniform vec4 body, stand; uniform vec2 full;
void main(){
  vec2 u = uv + face.xy * .03; vec3 c = textureLod(old, clamp(u, .001, .999), 0.).rgb;
  float glint = pow(clamp(dot(normalize(face), normalize(vec3(.35, .5, .8))), 0., 1.), 22.), edge = 1. - smoothstep(0., .05, rim.x);
  c = c * (.72 + .4 * face.z) + vec3(.8, .9, 1.) * (glint * .75 + edge * .55 * smoothstep(0., .05, age)) * (.6 + .4 * power);
  float a = (1. - smoothstep(1.5 + rim.y * .5, 2.1 + rim.y * .5, age));
  a *= clamp(rim.x / (fwidth(rim.x) + 1e-5), 0., 1.);   // smooth edges
  // they fly behind the artist and behind the words
  vec2 at = vec2(gl_FragCoord.x, full.y - gl_FragCoord.y) / full, q = (at - vec2(.5, 1.) - body.xy) / body.zw + vec2(.5, 1.), p = at - stand.xy; p /= stand.z * (1. + tilt_ * p.x);
  if (guest > 0. && q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) a *= 1. - texture(man, q).a * guest;
  a *= 1. - .9 * smoothstep(.1, .6, age) * texture(words, clamp(p + stand.xy, 0., 1.)).a;
  o = vec4(c * a, a);
}`,
};
const FLYING = `#version 300 es
precision highp float;
layout(location=0) in vec2 spot; layout(location=1) in vec2 heart; layout(location=2) in vec3 own; uniform float aspect, age, power; uniform vec2 hit; out vec2 uv, rim; out vec3 face;
void main(){
  uv = vec2(spot.x / aspect, spot.y); rim = own.xy; vec2 away = heart - hit; float far = length(away), t = max(0., age - far * .07);
  // a blow, a moment in which everything hangs, and then it falls
  float go = .13 * (1. - exp(-t * 10.)) + .16 * t + .42 * t * t; vec2 dir = away / max(far, .02);
  float r1 = fract(own.y * 7.31), r2 = fract(own.y * 13.7), turn = go * (3. + 7. * r1) * (own.z > 0. ? 1. : -1.); vec3 ax = normalize(vec3(r1 - .5, r2 - .5, .35 * (r2 - .5)) + 1e-3);
  vec3 p = vec3(spot - heart, 0.); p = p * cos(turn) + cross(ax, p) * sin(turn) + ax * dot(ax, p) * (1. - cos(turn));
  vec3 n = vec3(0, 0, 1); face = n * cos(turn) + cross(ax, n) * sin(turn) + ax * dot(ax, n) * (1. - cos(turn)); if (face.z < 0.) face = -face;
  float near = p.z + go * (r2 * 1.5 - .25) * power, k = 1. / max(.12, 1. - near * .75);
  vec2 at = heart + dir * go * (.5 + r1 * .9) * power + vec2(0., .95 * t * t * (.5 + .5 * r2)) + p.xy; at = hit + (at - hit) * k;
  gl_Position = vec4(at.x / aspect * 2. - 1., 1. - at.y * 2., 0, 1);
}`;

const luck = n => { const s = Math.sin(n * 91.7 + 4.1) * 43758.5453; return s - Math.floor(s); };

class Film {
  /** How many points the film is drawn with for each one of the page. A little fewer than there are saves a third of the work, and photos in motion don't show it. */
  static fine() { return lite ? 0.62 : everyPixel ? devicePixelRatio || 1 : Math.min(devicePixelRatio || 1, 1) * (sharp ? 1 : 0.8); }

  /** Loads the photos a score names from the library and checks every shot. */
  static async load(film, poster, tools) {
    const f = new Film(), c = f.c = $('film'), gl = f.gl = Film.gl ||= c.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
    if (!gl || gl.isContextLost()) throw Object.assign(new Error('no graphics for a film'), { graphics: true });
    Film.programs ||= Object.fromEntries(Object.entries(PASS).map(([k, src]) => [k, Film.program(gl, src, k === 'prop' ? NETTED : k === 'shards' && FLYING)]));
    Film.linear ??= !!gl.getExtension('EXT_color_buffer_float');
    const all = Film.library ||= await (await fetch('library/list.json')).json(), used = [...new Set([...(film.shots || []).map(s => s.plate), poster && poster.plate].filter(Boolean))];
    if (used.length > 10) throw new Error(`score: ${used.length} photos are too many, at most 10`);
    f.plates = {}; f.by = used.flatMap(n => all[n] && all[n].by ? [all[n].by] : []);
    await Promise.all(used.map(async name => {
      const p = Object.hasOwn(all, name) && all[name]; if (!p) throw new Error(`score: the library has no photo "${name}"`);
      const [im, map] = await Promise.all(['.webp', '.map.jpg'].map(async end => { const i = new Image(); i.src = 'library/' + name + end; await i.decode(); return i; }));
      f.plates[name] = { im, tex: f.texture(im, true), map: f.texture(map), w: im.naturalWidth, h: im.naturalHeight, horizon: (p.horizon || 0) / 100, sun: p.sun || null, still: !!p.still, under: /under ?water|coral|kelp|reef|sunken/.test(p.what), all: (p.horizon || 0) > 94, near: Film.grid(map), water: (p.water || 0) / 100, dim: Film.dimmer(im), mean: Film.mean(im) };
    }));
    const rgb1 = h => { const m = /^#([0-9a-f]{6})$/i.exec(h || ''); if (!m) throw new Error(`score: "${h}" is no colour like #12ab34`); return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255); };
    f.rgb = rgb1;
    f.shots = (film.shots || []).map((s, i) => {
      if (!f.plates[s.plate]) throw new Error('score: a shot has no "plate"');
      for (const k of Object.keys(s)) if (!(k in SHOT) && !['plate', 'at', 'fade', 'dark', 'bright', 'strike', 'pass'].includes(k)) throw new Error(`score: a shot has no "${k}"`);
      return { plate: f.plates[s.plate], at: i ? tools.moment(s.at) : -1e9, from: s.at ? tools.moment(s.at) : 0, fade: Math.max(0, +(s.fade ?? 2.5)) * 1000, pass: s.pass, dark: rgb1(s.dark || film.dark || '#0b1420'), bright: rgb1(s.bright || film.bright || '#ffe9c4'),
        strike: [].concat(s.strike || []).map(tools.moment), sums: NAMES.map(n => s[n] !== undefined ? tools.sums(s[n]) : film.all && film.all[n] !== undefined ? tools.sums(film.all[n]) : f.plates[s.plate].sun && (n === 'sunx' || n === 'suny') ? () => +f.plates[s.plate].sun[n === 'suny' ? 1 : 0] || 0 : () => SHOT[n]) };
    }).sort((a, b) => a.at - b.at);
    if (!f.shots.length) throw new Error('score: the film has no shots');
    f.route();
    await f.gather(film.props || [], tools);
    f.inks = []; f.bolt = document.createElement('canvas'); f.bolt.width = f.bolt.height = 512; f.boltTex = gl.createTexture(); f.wordTex = gl.createTexture();
    return f;
  }

  /** Uses every picture and program once while the song loads, so the graphics chip has them ready and nothing stutters at their first appearance. */
  warm() {
    const gl = this.gl, to = this.room('touch', 4, 4), { p, at } = Film.programs.blur;
    gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, 4, 4); gl.uniform1f(at.aside, 1); gl.uniform1i(at.from, 0); gl.uniform2f(at.way, .1, .1); gl.activeTexture(gl.TEXTURE0);
    for (const t of [...Object.values(this.plates).flatMap(q => [q.tex, q.map]), ...(this.props || []).map(q => q.it.tex)]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    if (this.breaks.length) {
      this.splinter(this.breaks[0]); const s = Film.programs.shards; gl.useProgram(s.p); gl.uniform1f(s.at.aspect, W / H); gl.uniform1f(s.at.age, .5);
      ['old', 'man', 'words'].forEach((n, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.boltTex); gl.uniform1i(s.at[n], i); });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(Film.shape); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); gl.disable(gl.BLEND);
      const k = Film.fine(); this.room('kept', Math.round(W * k), Math.round(H * k));
    }
    gl.flush();
  }

  /** How the camera gets from each place to the next. A hard cut is a moment when the world breaks. */
  route() {
    this.breaks = [];
    this.shots.forEach((s, i) => {
      const from = this.shots[i - 1]; if (!from) return;
      if (s.fade <= 300) { if (from.plate !== s.plate) { this.breaks.push({ at: s.at, seed: i * 131 + 7 }); s.fade = 0; } return; }
      s.fade = Math.min(6000, Math.max(3200, s.fade));
      const next = this.shots[i + 1]; if (next) s.fade = Math.min(s.fade, Math.max(1200, next.at - s.at - 400));
      s.way = from.plate === s.plate ? 'light' : ['through', 'rise', 'dive', 'turn', 'light'].includes(s.pass) ? s.pass : s.plate.under ? 'dive' : s.plate.all || from.plate.under ? 'rise' : i % 3 === 2 ? 'turn' : 'through';
      s.hand = luck(i * 3.3) < .5 ? -1 : 1;
    });
    // each break is bigger than the one before
    this.breaks.forEach((b, i, all) => { b.power = all.length > 1 ? .72 + .5 * i / (all.length - 1) : 1; });
  }

  /** How near things are in a photo, on a coarse grid. */
  static grid(map) { const c = document.createElement('canvas'); c.width = 48; c.height = 27; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(map, 0, 0, 48, 27); const d = g.getImageData(0, 0, 48, 27).data; return Float32Array.from({ length: 48 * 27 }, (_, i) => d[i * 4] / 255); }

  /** Where a point of a photo lies on the screen, and the other way round. */
  seen(plate, get, x, y) { const a = plate.w / plate.h / (W / H), z = clamp(get('zoom'), 1, 3) * 1.07; return [(x - .5 - get('x') / 100) * z * (a > 1 ? a : 1) + .5, (y - .5 - get('y') / 100) * z / (a > 1 ? 1 : a) + .5]; }
  under(plate, get, x, y) { const a = plate.w / plate.h / (W / H), z = clamp(get('zoom'), 1, 3) * 1.07; return [(x - .5) / z / (a > 1 ? a : 1) + .5 + get('x') / 100, (y - .5) / z * (a > 1 ? 1 : a) + .5 + get('y') / 100]; }

  /** The artist's photo, which the film lights like everything else in it. */
  dress(im) { const gl = this.gl; gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); this.man = this.texture(im, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); }

  /** Breaks the screen into pieces around one point: the pieces themselves, and a picture of the cracks between them. */
  splinter(b) {
    if (this.split === b) return; this.split = b;
    const gl = this.gl, wide = W / H, r = n => luck(b.seed + n), side = SIDE === 'right' ? 1 : -1, hit = b.hit = [wide * (.5 + side * (.1 + .16 * r(1))), .34 + .24 * r(2)];
    const n = Math.round(12 + 5 * b.power), rings = [0, .04, .13, .27, .44, .68, 1.02, 1.6, 2.8], at = rings.map((q, j) => Array.from({ length: n }, (_, i) => { const a = (i + (r(i * 3 + 5) - .5) * .95 + (r(i * 5 + j * 17) - .5) * .5 * Math.min(1, j / 4)) / n * Math.PI * 2, d = q * (.62 + .76 * r(i * 7 + j * 31)); return [hit[0] + Math.cos(a) * d, hit[1] + Math.sin(a) * d]; }));
    const c = Film.pane ||= document.createElement('canvas'); c.width = 960; c.height = 540;
    const g = c.getContext('2d'), v = [], S = 540, X = 960 / wide; g.fillStyle = 'rgb(128 128 0)'; g.fillRect(0, 0, 960, 540); g.lineJoin = 'round';
    const cells = []; for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < n; i++) { const k = (i + 1) % n; cells.push(j ? [at[j][i], at[j][k], at[j + 1][k], at[j + 1][i]] : [hit, at[1][k], at[1][i]]); }
    cells.forEach((q, m) => {
      const h = [0, 1].map(d => q.reduce((s, p) => s + p[d], 0) / q.length), own = r(m * 5 + 90);
      if (Math.max(...q.map(p => p[0])) < 0 || Math.min(...q.map(p => p[0])) > wide || Math.max(...q.map(p => p[1])) < 0 || Math.min(...q.map(p => p[1])) > 1) return;
      for (let i = 0; i < q.length; i++) { const [a, z] = [q[i], q[(i + 1) % q.length]]; v.push(...a, ...h, 0, own, r(m) - .5, ...z, ...h, 0, own, r(m) - .5, ...h, ...h, 1, own, r(m) - .5); }
      g.beginPath(); q.forEach(p => g.lineTo(p[0] * X, p[1] * S)); g.closePath(); g.fillStyle = `rgb(${128 + Math.round((r(m * 3) - .5) * 200)} ${128 + Math.round((r(m * 3 + 1) - .5) * 200)} 0)`; g.fill();
    });
    g.globalCompositeOperation = 'lighter';
    // cracks run outwards, jagged and thinner on the way; only some of them meet sideways
    const crack = (a, z, m, wide, strong) => { const jag = [a]; for (let i = 1; i < 5; i++) { const u = i / 5, side = (r(m * 11 + i) - .5) * .05 * Math.hypot(z[0] - a[0], z[1] - a[1]); jag.push([a[0] + (z[0] - a[0]) * u + (z[1] - a[1]) * side * 2, a[1] + (z[1] - a[1]) * u - (z[0] - a[0]) * side * 2]); } jag.push(z);
      for (const [w, s] of [[wide * 4, .16], [wide, strong]]) { g.beginPath(); jag.forEach(p => g.lineTo(p[0] * X, p[1] * S)); g.strokeStyle = `rgb(0 0 ${Math.round(255 * s)})`; g.lineWidth = w; g.stroke(); } };
    for (let i = 0; i < n; i++) for (let j = 0; j + 1 < rings.length; j++) {
      const m = i * 37 + j * 101; crack(j ? at[j][i] : hit, at[j + 1][i], m, Math.max(.6, 2 - j * .24) * (.6 + .8 * r(m)), .8);
      if (j && r(m + 3) < (j < 3 ? .7 : .42)) crack(at[j][i], at[j][(i + 1) % n], m + 5, .5 + .7 * r(m + 1), .3 + .4 * r(m + 2));
      if (j > 1 && r(m + 7) < .5) { const o = at[j][i], z = at[j + 1][(i + (r(m) < .5 ? 1 : n - 1)) % n], u = .3 + .4 * r(m + 8); crack(o, [o[0] + (z[0] - o[0]) * u, o[1] + (z[1] - o[1]) * u], m + 9, .6, .4); }
    }
    // where it was hit, the glass is crushed to white
    for (let i = 0; i < 26; i++) { const a = r(i * 3 + 400) * 6.3, d = .03 * r(i * 5 + 401) ** 1.5, e = a + r(i + 402) * 2; crack([hit[0] + Math.cos(a) * d, hit[1] + Math.sin(a) * d], [hit[0] + Math.cos(e) * .03 * r(i + 403), hit[1] + Math.sin(e) * .03 * r(i + 404)], i + 500, .9, .7); }
    g.globalCompositeOperation = 'source-over';
    Film.paneTex ||= gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, Film.paneTex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); this.fit();
    Film.heap ||= gl.createBuffer(); Film.shape ||= gl.createVertexArray();
    gl.bindVertexArray(Film.shape); gl.bindBuffer(gl.ARRAY_BUFFER, Film.heap); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    [[0, 2, 0], [1, 2, 8], [2, 3, 16]].forEach(([i, k, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, k, gl.FLOAT, false, 28, o); }); gl.bindVertexArray(null);
    this.pieces = v.length / 7; this.kept = null;
  }

  /** Loads the objects that come into the picture and checks when and how they do. */
  async gather(props, tools) {
    const all = Film.store ||= await (await fetch('props/list.json')).json(), odd = [];
    // a slip in one object costs that object, not the film
    this.props = props.slice(0, 40).flatMap((p, k) => {
      try {
        if (!Object.hasOwn(all, p.prop)) throw new Error(`there is no object "${p.prop}"`);
        if (!p.at || !p.until) throw new Error('an object needs "at" and "until"');
        for (const key of Object.keys(p)) if (!(key in PROP) && !['prop', 'at', 'until', 'fade', 'count', 'mirror'].includes(key)) throw new Error(`an object has no "${key}"`);
        return [{ name: p.prop, k, at: tools.moment(p.at), until: tools.moment(p.until), fade: Math.max(.05, +(p.fade ?? 1.5)) * 1000, count: clamp(Math.round(p.count || 1), 1, 24), mirror: !!p.mirror, sums: PARTS.map(n => p[n] !== undefined ? tools.sums(p[n]) : () => PROP[n]) }];
      } catch (e) { odd.push(e.message); return []; }
    });
    const used = [...new Set(this.props.map(p => p.name))].slice(0, 28), own = {}, gl = this.gl;
    await Promise.all(used.map(async name => {
      const p = all[name], im = new Image(); im.src = `props/${name}.webp`; await im.decode();
      this.by.push(p.by); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      own[name] = { tex: this.texture(im, true), ratio: im.naturalWidth / im.naturalHeight, high: im.naturalHeight, glow: !!p.glow }; gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }));
    this.props = this.props.filter(p => p.it = own[p.name]); this.by = [...new Set(this.by)];
    if (odd.length) console.warn('film:', odd.join('; '));
  }

  /** The objects in the picture now, the far ones first. */
  cast(ms, v) {
    const list = [];
    for (const p of this.props) {
      if (ms < p.at || ms > p.until) continue;
      const here = clamp((ms - p.at) / p.fade) * clamp((p.until - ms) / p.fade), show = here * here * (3 - 2 * here); if (show < .004) continue;
      for (let i = 0; i < p.count; i++) {
        const own = { ...v, t: (ms - p.at) / 1000, i, n: p.count, c: p.count > 1 ? 2 * i / (p.count - 1) - 1 : 0, r: luck(i * 7.3 + p.k * 3.1), q: luck(i * 3.7 + p.k * 5.3 + 1), z: luck(i * 5.9 + p.k * 2.3 + 2) };
        const at = Object.fromEntries(PARTS.map((n, j) => [n, p.sums[j](own)])); at.show = clamp(at.show) * show; if (at.show < .004 || list.length > 59) continue;
        list.push({ ...at, it: p.it, mirror: p.mirror, came: show, seed: i * 3.7 + p.k });
      }
    }
    return list.sort((a, b) => a.near - b.near);
  }

  /** The colour of the air low in a photo, for what lies in front of the artist. */
  static mean(im) { const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; const s = document.createElement('canvas'); s.width = s.height = 32; s.getContext('2d').drawImage(im, 0, 0, 32, 32); g.filter = 'none'; g.drawImage(s, 0, 12, 32, 16, 0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3); }

  /** Words are pale, so a photo that is bright where they stand is only lit as far as they can still be read. */
  static dimmer(im) {
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = 16;
    g.drawImage(im, im.naturalWidth * .45, im.naturalHeight * .1, im.naturalWidth * .42, im.naturalHeight * .7, 0, 0, 16, 16);
    const px = g.getImageData(0, 0, 16, 16).data, rows = []; for (let y = 0; y < 16; y += 4) { let v = 0; for (let i = y * 64; i < (y + 4) * 64; i += 4) v += px[i] * .3 + px[i + 1] * .59 + px[i + 2] * .11; rows.push(v / 64 / 255); }
    const most = .4 / Math.max(...rows, .1);
    return light => light > most ? most + (light - most) * .2 : light;
  }

  static program(gl, src, net) {
    const p = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, net || '#version 300 es\nout vec2 uv; uniform float aside; void main(){ vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; uv = vec2(p.x, aside > 0. ? p.y : 1. - p.y); gl_Position = vec4(p * 2. - 1., 0, 1); }'], [gl.FRAGMENT_SHADER, src]]) {
      const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('film: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('film: ' + gl.getProgramInfoLog(p));
    const at = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); at[n] = gl.getUniformLocation(p, n); }
    return { p, at };
  }

  texture(im, mips) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    this.fit(mips); return t;
  }
  fit(mips) { const gl = this.gl; for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
  room(name, w, h) {
    const gl = this.gl, r = (Film.rooms ||= {})[name] ||= { t: gl.createTexture(), f: gl.createFramebuffer() };
    if (r.w !== w || r.h !== h) {
      r.w = w; r.h = h; gl.bindTexture(gl.TEXTURE_2D, r.t);
      gl.texImage2D(gl.TEXTURE_2D, 0, Film.linear ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, Film.linear ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null); this.fit();
      gl.bindFramebuffer(gl.FRAMEBUFFER, r.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, r.t, 0);
    }
    return r;
  }

  /** The number of an ink: a material and a colour. The mask the words are drawn into carries only this number. */
  ink(fill, colour, own) {
    const m = FILLS.indexOf(fill || 'plain'); if (m < 0) throw new Error(`score: no fill "${fill}"`);
    const key = m + (colour || '#ffffff'); let i = this.inks.findIndex(k => k.key === key);
    // two places are kept for the title and the birds; when the others are taken, a word gets the closest ink there is
    if (i < 0 && this.inks.length >= (own ? 16 : 13)) {
      const want = this.rgb(colour || '#ffffff'), off = k => (k.m === m ? 0 : k.m ? 9 : 4) + Math.hypot(...k.rgb.map((v, j) => v - want[j]));
      return this.inks.reduce((best, k, j) => off(k) < off(this.inks[best]) ? j : best, 0);
    }
    if (i < 0) { i = this.inks.push({ key, m, rgb: this.rgb(colour || '#ffffff') }) - 1; }
    return i;
  }

  /** Lets go of the photos of a song that is over. */
  close() { const gl = this.gl; for (const p of Object.values(this.plates)) { gl.deleteTexture(p.tex); gl.deleteTexture(p.map); } for (const p of Object.values(this.own || {})) gl.deleteTexture(p.tex); gl.deleteTexture(this.boltTex); if (this.man) gl.deleteTexture(this.man); gl.deleteTexture(this.wordTex); }

  /** A bolt grows by splitting its way down again and again, each time a little to the side. */
  forge(seed) {
    let s = seed * 7919 + 13; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 5; i++) r();
    const g = this.bolt.getContext('2d'), way = (a, b, wild) => { let p = [a, b]; for (let k = 0; k < 7; k++) { const q = [p[0]]; for (let i = 1; i < p.length; i++) { const [m, n] = [p[i - 1], p[i]], l = Math.hypot(n[0] - m[0], n[1] - m[1]); q.push([(m[0] + n[0]) / 2 + (r() - .5) * l * wild, (m[1] + n[1]) / 2 + (r() - .5) * l * wild * .4], n); } p = q; } return p; };
    g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512); g.globalCompositeOperation = 'lighter'; g.lineJoin = 'round';
    const draw = (p, w, a) => { for (const [k, c, b] of [[w * 7, `rgb(0 ${70 * a} 0)`, 9], [w * 2.4, `rgb(0 ${150 * a} 0)`, 3], [w, `rgb(${255 * a} ${120 * a} 0)`, 0]]) { g.filter = b ? `blur(${b}px)` : 'none'; g.strokeStyle = c; g.lineWidth = k; g.beginPath(); p.forEach(q => g.lineTo(...q)); g.stroke(); } g.filter = 'none'; };
    const limb = (p, w, a, deep) => { draw(p, w, a); if (deep < 1) return; for (let i = 0, n = deep > 1 ? 5 : 2; i < n; i++) { const at = Math.floor(p.length * (.1 + r() * .7)), o = p[at], side = r() < .5 ? -1 : 1, l = (deep > 1 ? 150 : 60) * (.4 + r()); limb(way(o, [o[0] + side * l * (.4 + r() * .7), Math.min(505, o[1] + l * (.5 + r() * .6))], .5), w * .5, a * .55, deep - 1); } };
    limb(way([256 + (r() - .5) * 120, -8], [256 + (r() - .5) * 200, 512], .42), 2.6, 1, 2);
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.boltTex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.bolt); this.fit();
  }

  /** The lightning at this moment: asked for by the score, or by chance as often as "bolts" says. */
  weather(ms, shot, bolts) {
    const chance = n => { const s = Math.sin(n * 91.7 + 4.1) * 43758.5453; return s - Math.floor(s); };
    let best = null;
    const slot = Math.floor(ms / 1100);
    for (let k = slot - 1; k <= slot; k++) if (chance(k) < bolts) { const at = k * 1100 + chance(k + .3) * 700; if (at <= ms) best = { at, seed: k + 3, big: .55 + .35 * chance(k + .6) }; }
    for (const s of this.shots) for (const at of s.strike) if (at <= ms && ms - at < 1600 && (!best || at > best.at - 400)) best = { at, seed: Math.round(at / 50) + 1, big: 1.25 };
    if (!best) return null;
    const t = (ms - best.at) / 1000, power = best.big * Math.exp(-t * 3.6) * (t < .5 ? .62 + .38 * Math.sign(Math.sin(t * 62 + best.seed)) : 1);
    if (power < .01) return null;
    if (best.seed !== this.seed) { this.seed = best.seed; this.forge(best.seed); }
    return { x: .5 + chance(best.seed + .7) * .38, power, seen: Math.exp(-t * 6.5) * Math.min(1.2, power * 1.6) };
  }

  /** Works out what the picture is made of at this moment. The words need to know before anything is drawn. */
  at(ms, v, alone = 0) {
    const n = Math.max(0, this.shots.findLastIndex(s => ms >= s.at)), b = this.shots[n], a = this.shots[n - 1], fade = a && b.fade > 0 ? clamp((ms - b.at) / b.fade) : 1, going = a && fade < 1;
    const look = s => { v.t = (ms - s.from) / 1000; return s.sums.map((f, i) => s.plate.still && (NAMES[i] === 'sky' || NAMES[i] === 'swirl') ? 0 : f(v)); };
    const nb = look(b), na = going ? look(a) : nb, P = nb.map((x, i) => na[i] + (x - na[i]) * fade), get = name => P[NAMES.indexOf(name)];
    // the last chorus gets the most of everything that falls, glows and flies
    const last = this.breaks.findLast(q => ms >= q.at), lift = last && ms < last.at + 26000 ? last.power * clamp((last.at + 26000 - ms) / 6000) + 1 - clamp((last.at + 26000 - ms) / 6000) : 1, since = last ? (ms - last.at) / 1000 : 1e9, soon = this.breaks.find(q => ms < q.at && ms > q.at - 1000 - 1900 * q.power);
    if (last && ms < last.at + 26000) for (const k of ['rain', 'embers', 'snow', 'dust', 'rays', 'bolts', 'wind', 'swirl', 'sky']) P[NAMES.indexOf(k)] *= lift;
    if (since < 1.2) { P[NAMES.indexOf('light')] *= 1; this.blaze = Math.exp(-since * 5) * last.power; } else this.blaze = 0;
    const p = going ? inOut(fade) : 1, how = going ? b.way || 'light' : 'light', bell = going && how !== 'light' ? Math.sin(Math.PI * fade) : 0;
    const trip = { through: [[1 + 1.5 * p ** 1.7, 0, 0, .5 * p ** 1.4], [1 - .15 * (1 - p) ** 2, 0, 0, -.05 * (1 - p)]], rise: [[1 + .42 * p, 0, -.17 * p, .05 * p], [1 + .3 * (1 - p), 0, .13 * (1 - p), 0]], dive: [[1 + .42 * p, 0, .17 * p, .05 * p], [1 + .3 * (1 - p), 0, -.13 * (1 - p), 0]],
      turn: [[1 + .42 * p, .17 * p * b.hand, 0, .04 * p], [1 + .34 * (1 - p), -.15 * (1 - p) * b.hand, 0, 0]], light: [[1, 0, 0, 0], [1, 0, 0, 0]] }[how];
    this.trip = { trip: going ? trip : [[1, 0, 0, 0], [1, 0, 0, 0]], bell, way: how === 'light' ? [0, 0, 0] : how === 'through' ? [0, 0, 2] : how === 'rise' ? [0, 1, 3] : how === 'dive' ? [0, -1, 3] : [-b.hand * (SIDE === 'right' ? 1 : -1), 0, 3] };
    this.now = { ms, last, since, soon, P, get, b, fade, going, two: going ? [[a, na], [b, nb]] : [[b, nb], [b, nb]], bolt: this.weather(ms, b, get('bolts')), cast: this.cast(ms, v) };
    // while the title stands, the scene has nothing else in it
    if (alone > 0) this.now.cast = this.now.cast.filter(o => (o.show *= 1 - alone) > .01);
    return this.now;
  }

  /** Draws the objects into their own layer. */
  stage(cast, w, h, v, two, bolt) {
    const gl = this.gl, room = this.room('things', w, h), { p, at } = Film.programs.prop, get = (s, n) => s[NAMES.indexOf(n)], { fade } = this.now, side = SIDE === 'right' ? 1 : -1;
    const mix = f => two[0][0] === two[1][0] ? f(two[1]) : f(two[0]).map((x, i) => x + (f(two[1])[i] - x) * fade);
    const air = mix(([q, s]) => q.plate.mean.map(x => .25 + x / 255 * 1.1 * Math.min(1, get(s, 'light')))), sun = mix(([q]) => q.bright), way = mix(([, s]) => [get(s, 'sunx') / 100, get(s, 'suny') / 100]), cam = mix(([, s]) => [get(s, 'x'), get(s, 'y')]);
    gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, room.f); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(at.tex, 0);
    gl.uniform1f(at.aspect, W / H); gl.uniform1f(at.now, v.now % 3600); gl.uniform1f(at.flash, bolt ? bolt.power : 0); gl.uniform3fv(at.air_, air);
    for (const o of cast) {
      const x = side > 0 ? o.x : 100 - o.x, deep = .4 + o.near, px = x / 100 - (cam[0] * .35 * deep * side + v.px * 1.6 * deep) / 100, py = o.y / 100 - (cam[1] * .35 * deep + v.py * deep) / 100, high = o.size / 100;
      const d = [way[0] * (side > 0 ? 1 : -1) + (side > 0 ? 0 : 1) - px, way[1] - py], far = Math.hypot(...d) || 1, tilt = o.turn * Math.PI / 180 * side, flip = (o.mirror ? -1 : 1) * side, c = Math.cos(-tilt), s = Math.sin(-tilt), dir = [d[0] / far, d[1] / far];
      if (o.ground > 0) { // it stands on something: its shadow lies there
        const foot = high * .5 * o.it.ratio * Math.abs(o.wide);
        gl.uniform4f(at.place, px, py + high * .47, high * .2, 0); gl.uniform4f(at.pose, 0, 1, 0, 1); gl.uniform4f(at.bend, 0, 0, 0, 0); gl.uniform1f(at.ratio, foot * 2.6 / (high * .2)); gl.uniform4f(at.lamp, 1, 0, o.show * clamp(o.ground), 0); gl.uniform1f(at.cell, -2); gl.uniform3f(at.shard, 0, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, NET * NET * 6);
      }
      gl.bindTexture(gl.TEXTURE_2D, o.it.tex); gl.uniform4f(at.place, px, py, high, 0); gl.uniform4f(at.pose, tilt, o.wide * flip, 0, o.it.glow ? 2 : o.smoke > 0 ? 1.4 : 1); gl.uniform4f(at.bend, o.flap, o.sway, 0, 0); gl.uniform1f(at.ratio, o.it.ratio);
      gl.uniform4f(at.gone, clamp(o.burn), clamp(o.smoke), 0, 0); gl.uniform4f(at.lamp, o.light, clamp(.4 - o.near * .5), o.show, o.seed); gl.uniform3fv(at.sun_, sun); gl.uniform2f(at.toward, (dir[0] * c - dir[1] * s) * Math.sign(o.wide * flip || 1), dir[0] * s + dir[1] * c);
      // nothing pops up: it comes into focus. A small copy takes the small version of its photo.
      gl.uniform1f(at.soft, Math.max(0, Math.log2(o.it.high / Math.max(8, high * h))) + clamp(o.soft) * 5 + (1 - o.came) * 3); gl.uniform1f(at.self, o.it.glow ? 1 : 0);
      if (o.shatter > .001) for (let k = 0; k < 30; k++) {
        const a = [(k % 6 + .5) / 6 - .5, (Math.floor(k / 6) + .5) / 5 - .5], f = o.shatter * (.6 + luck(k + 11) * .9);
        gl.uniform1f(at.cell, k); gl.uniform3f(at.shard, a[0] * f * 1.5 * o.it.ratio, a[1] * f * 1.2 + f * f * .55 - f * .15, (luck(k + 40) - .5) * f * .9); gl.drawArrays(gl.TRIANGLES, 0, NET * NET * 6);
      } else { gl.uniform1f(at.cell, -1); gl.uniform3f(at.shard, 0, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, NET * NET * 6); }
    }
    gl.disable(gl.BLEND); return room;
  }

  /** `scene` says where the words stand, how the artist is dressed and how far the opening has come. */
  draw(v, mask, sign, scene = {}) {
    const gl = this.gl, c = this.c, k = Film.fine(), w = Math.round(W * k), h = Math.round(H * k);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const { P, b, fade, going, two, bolt, last, since, soon, ms } = this.now, { trip, bell, way } = this.trip, get = (s, name) => s[NAMES.indexOf(name)];
    const tint = key => two[1][0][key].map((x, j) => two[0][0][key][j] + (x - two[0][0][key][j]) * fade);
    const small = [Math.max(2, w >> 2), Math.max(2, h >> 2)], air = this.room('air', ...small), hot = this.room('hot', ...small), side = this.room('side', ...small);
    const fresh = mask && (sign !== Film.sign || Film.from !== this || Film.wide !== w * h); Film.sign = mask ? sign : null; Film.from = this; Film.wide = w * h;
    if (fresh) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.wordTex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); this.fit(); }
    const inks = new Float32Array(64); this.inks.forEach((q, i) => inks.set([...q.rgb, q.m], i * 4));
    const run = (name, to, tex, more) => {
      const { p, at } = Film.programs[name]; gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null); gl.viewport(0, 0, to ? to.w : w, to ? to.h : h);
      gl.uniform1f(at.aside, to ? 1 : 0); gl.uniform1fv(at.P, P); gl.uniform1f(at.now, v.now % 3600); gl.uniform1f(at.aspect, W / H); gl.uniform1f(at.cool, sharp && !lite ? 0 : 1); gl.uniform1f(at.flash, (bolt ? bolt.power : 0) + (scene.still ? 0 : this.blaze * .8)); gl.uniform1f(at.kick, v.kick); gl.uniform2f(at.px, v.px, v.py);
      gl.uniform2f(at.px1, 1 / W, 1 / H); gl.uniform4fv(at.inks, inks);
      if (at.cam) {
        gl.uniform4fv(at.cam, two.flatMap(([, s], i) => [get(s, 'x') / 100 + trip[i][1], get(s, 'y') / 100 + trip[i][2], clamp(get(s, 'zoom'), 1, 3) * trip[i][0], get(s, 'push') + trip[i][3]]));
        gl.uniform1f(at.haste, bell); gl.uniform3fv(at.way, way);
        gl.uniform4fv(at.cam2, two.flatMap(([q, s]) => [get(s, 'roll') * Math.PI / 180, q.plate.dim(get(s, 'light')), q.plate.water, 0]));
        gl.uniform4fv(at.look, two.flatMap(([q, s]) => [q.plate.horizon, get(s, 'sky'), get(s, 'swirl'), q.plate.water ? get(s, 'water') : 0]));
        gl.uniform2fv(at.size, two.flatMap(([q]) => [q.plate.w, q.plate.h])); gl.uniform1f(at.blend, going ? Math.max(fade, 1e-4) : 0); gl.uniform1f(at.flip, SIDE === 'right' ? 0 : 1);
        tex = { ...tex, plate0: two[0][0].plate.tex, plate1: two[1][0].plate.tex, map0: two[0][0].plate.map, map1: two[1][0].plate.map };
      }
      Object.entries(tex).forEach(([name, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(at[name], i); });
      if (more) more(at);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    run('air', air, {});
    if (fresh) {
      run('ember', hot, { words: this.wordTex });
      run('blur', side, { from: hot.t }, at => gl.uniform2f(at.way, 1 / small[0], 0));
      run('blur', hot, { from: side.t }, at => gl.uniform2f(at.way, 0, 1 / small[1]));
    }
    // the last moment of the old world is kept, so that its pieces can go on showing it
    const falling = last && since < 2.8 && !scene.still ? last : null;
    if (soon && !scene.still) this.splinter(soon); else if (falling) this.splinter(falling);
    if (falling && (this.kept !== falling || this.keptAt !== w * h)) {
      const now = this.now, trips = this.trip, blaze = this.blaze, was = this.seed; this.kept = falling; this.keptAt = w * h;
      this.at(falling.at - 1, scene.values(falling.at - 1)); this.draw(scene.values(falling.at - 1), null, 0, { ...scene, still: this.room('kept', w, h), guest: 0, crackAll: true });
      this.now = now; this.trip = trips; this.blaze = blaze; if (was !== this.seed && bolt) this.forge(this.seed = was);
      return this.draw(v, mask, NaN, scene);
    }
    const cast = this.now.cast, things = cast.length ? this.stage(cast, w, h, v, two, bolt) : null;
    // words on open water are mirrored in it; on ground wet from rain a little too
    const box = scene.box || [.65, .5, .3, .7], horizon = q => q[0].plate.water ? this.seen(q[0].plate, n => get(q[1], n), .5, q[0].plate.water)[1] : 0, wet = q => q[0].plate.water ? .8 : Math.min(.4, get(q[1], 'rain') * .45);
    const level = Math.max(box[3] + .012, Math.min(.93, horizon(two[1]))), mirror = wet(two[0]) + (wet(two[1]) - wet(two[0])) * fade;
    run('film', scene.still || null, { words: this.wordTex, air: air.t, glow: hot.t, bolt: this.boltTex, things: things ? things.t : this.boltTex, man: this.man || this.boltTex, glass: Film.paneTex || this.boltTex }, at => {
      const steps = soon ? Math.max(0, ...[1, .66, .36, .14].map((q, i) => { const lead = (soon.at - ms) / 1000, from = q * (.9 + 1.9 * soon.power); return lead < from ? [.17, .34, .62, 1.15][i] * outExpo((from - lead) / .3) + .02 * (from - lead) : 0; })) : 0;
      const g = soon || this.split; gl.uniform4f(at.crack, g ? g.hit[0] / (W / H) : 0, g ? g.hit[1] : 0, scene.crackAll ? 9 : steps, 1);
      gl.uniform4f(at.stand, box[0], box[1], scene.near || 1, 0); gl.uniform1f(at.tilt_, scene.lean || 0); gl.uniform4f(at.pool, level, mask ? mirror : 0, scene.solid ?? 1, scene.hidden || 0);
      const m = scene.man && this.man ? scene.man : [0, 0, 1, 0]; gl.uniform4f(at.body, ...m); gl.uniform3f(at.suit, scene.colours || 1, scene.lit || 1, scene.man ? scene.guest : 0); gl.uniform2f(at.opening, scene.bars || 0, scene.dawn ?? 1);
      gl.uniform1f(at.props, things ? 1 : 0);
      gl.uniform1f(at.said, mask ? 1 : 0); gl.uniform1f(at.smokes, this.inks.some(q => q.m === 6) ? 1 : 0); gl.uniform1f(at.flames, this.inks.some(q => q.m === 2) ? 1 : 0);
      gl.uniform3fv(at.dark, tint('dark')); gl.uniform3fv(at.bright, tint('bright')); gl.uniform4f(at.strike, bolt ? bolt.x : .7, .15, bolt ? bolt.seen : 0, b.plate.horizon || .62);
    });
    if (falling && this.kept === falling) {
      const { p, at } = Film.programs.shards; gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.room('kept', w, h).t); gl.uniform1i(at.old, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.man || this.boltTex); gl.uniform1i(at.man, 1); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.wordTex); gl.uniform1i(at.words, 2);
      gl.uniform4f(at.body, ...(scene.man && this.man ? scene.man : [0, 0, 1, 0])); gl.uniform1f(at.guest, scene.man && this.man ? scene.guest : 0); gl.uniform4f(at.stand, box[0], box[1], scene.near || 1, 0); gl.uniform1f(at.tilt_, scene.lean || 0); gl.uniform2f(at.full, w, h); gl.uniform1f(at.aspect, W / H); gl.uniform1f(at.age, since); gl.uniform1f(at.power, falling.power); gl.uniform2f(at.hit, ...falling.hit);
      gl.bindVertexArray(Film.shape); gl.drawArrays(gl.TRIANGLES, 0, this.pieces); gl.bindVertexArray(null); gl.disable(gl.BLEND);
    }
  }
}
