'use strict';
/* Everything Sonoverse draws: planets, suns, the galaxy they are in and the sky behind them. sono.js says what is where.
   A planet's ground is worked out once, onto the six sides of a cube, from real maps of real worlds (NASA and USGS) and
   noise; every frame then only lights it: sun, air, clouds, water, rings and the shadows between them. */

const NOISE = `
float h1(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 h3(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
/* The random numbers come from a small block of them, four neighbours a texel, and the loops have an end only the graphics chip
   learns of. Worked out in the shader and with every loop written out, Intel's compiler was still busy after a minute. */
uniform highp sampler3D chance; uniform int none;
float vn(vec3 p){ vec3 f = fract(p); ivec3 i = ivec3(floor(p)); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  vec4 c = mix(texelFetch(chance, i & 63, 0), texelFetch(chance, (i + ivec3(0, 0, 1)) & 63, 0), f.z); vec2 y = mix(c.xy, c.zw, f.y); return mix(y.x, y.y, f.x); }
const mat3 TURN = mat3(.00, .80, .60, -.80, .36, -.48, -.60, -.48, .64);
float fbm(vec3 p, int n){ float a = .5, s = 0., t = 0.; for (int i = 0; i < n + none; i++) { s += a * vn(p); t += a; p = TURN * p * 2.03 + 1.7; a *= .5; } return s / t; }
float ridge(vec3 p, int n){ float a = .5, s = 0., t = 0., w = 1.; for (int i = 0; i < n + none; i++) { float v = 1. - abs(vn(p) * 2. - 1.); v *= v; s += a * v * w; w = clamp(v * 1.6, 0., 1.); t += a; p = TURN * p * 2.07 + 4.1; a *= .52; } return s / t; }
float luma(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
`;
const FULL = `#version 300 es
in vec2 at; out vec2 uv; void main(){ uv = at * .5 + .5; gl_Position = vec4(at, 0, 1); }`;
const TOP = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp samplerCube;
`;
/** Where a pixel of one side of a cube looks. */
const SIDE_OF = `
uniform int side;
vec3 look(vec2 u){ u = u * 2. - 1.; return normalize(side == 0 ? vec3(1, -u.y, -u.x) : side == 1 ? vec3(-1, -u.y, u.x) : side == 2 ? vec3(u.x, 1, u.y) : side == 3 ? vec3(u.x, -1, -u.y) : side == 4 ? vec3(u.x, -u.y, 1) : vec3(-u.x, -u.y, -1)); }
`;

const EARTH = `
#if FORM == 1 || FORM == 5
uniform int kind;
#else
const int kind = FORM;
#endif
in vec2 uv;

uniform sampler2D rock, veins, earth, mars, io, land, jupiter;
uniform vec3 seed; uniform vec3 deep, mid, base, high; uniform float size, sea, air, green, cities, gold, dust, cold;
${NOISE}${SIDE_OF}
vec2 flat_(vec3 d){ return vec2(atan(d.z, d.x) * .15915494 + .5, acos(clamp(d.y, -1., 1.)) * .31830989); }
mat3 spin(vec3 s){ vec3 a = normalize(s - .5 + vec3(.001)), b = normalize(cross(a, abs(a.y) < .8 ? vec3(0, 1, 0) : vec3(1, 0, 0))); return mat3(b, cross(a, b), a); }
mat3 A, B;
/** A real map, turned some other way for every planet and bent a little, so that nobody recognises the place. Near one map's pole the other takes over. */
vec3 real(sampler2D m, vec3 d, float l){ vec3 a = A * d, b = B * d; float w = smoothstep(.72, .9, abs(a.y));
  vec3 c = vec3(0); if (w < 1.) c += textureLod(m, flat_(a), l).rgb * (1. - w); if (w > 0.) c += textureLod(m, flat_(b), l).rgb * w; return c; }
float craters(vec3 d){
  float s = 0., f = 2.6, a = 1.;
  for (int k = 0; k < 6 + none; k++) {
    vec3 p = d * f + seed * 7. + float(k) * 11.3, i = floor(p - .5);
    for (int n = 0; n < 8 + none; n++) {
      ivec3 c = ivec3(i) + ivec3(n & 1, (n >> 1) & 1, (n >> 2) & 1); vec4 r = texelFetch(chance, ivec3(c.x * 2, c.y * 2, c.z) & 63, 0); vec3 q = vec3(c) + .3 + .4 * r.xyz;
      float big = mix(.12, .42, r.x * r.y), x = length(p - q) / big;
      float bowl = x < 1. ? (x * x - 1.) * .9 : 0., floor_ = max(bowl, -.62), rim = exp(-(x - 1.) * (x - 1.) * 22.) * .42 + (x > 1. ? exp(-(x - 1.) * 3.2) * .12 : 0.);
      s += (floor_ + rim) * big * a * step(r.w, .62);
    }
    f *= 2.15; a *= .5;
  }
  return s;
}
vec3 bent(vec3 d, float much){ return normalize(d + much * (vec3(fbm(d * 2.3 + seed, 3), fbm(d * 2.3 + seed + 17., 3), fbm(d * 2.3 + seed + 41., 3)) - .5)); }
float lands(vec3 d){ vec3 q = d * 1.45 + seed * 3.; return fbm(q + 1.15 * (vec3(fbm(q * 1.4 + 5., 4), fbm(q * 1.4 + 9., 4), fbm(q * 1.4 + 13., 4)) - .5), 8); }
bool gas(){ return kind == 5 || kind == 8; }
`;
/** How high the ground lies: one side of the cube and a pixel more all around, so that slopes meet at the edges. */
const HEIGHT = EARTH + `
layout(location = 0) out vec4 o0;
float height(vec3 d){
#if FORM == 5
  return air < .5 ? craters(d) : 0.;
#else
  float c = lands(d), rough = fbm(d * 16. + seed, 5) - .5;
#if FORM == 0
  return (c - .5) * .25 + craters(d) * .4 + rough * .04;
#else
  float m = ridge(d * 3.1 + seed * 2., 7);
#if FORM == 3
  float crack = abs(vn(d * 5. + 2. * fbm(d * 4. + seed, 4) + seed) - .5); return (c - .5) * .3 - .07 * exp(-crack * 60.) + m * .07 + craters(d) * .16 + rough * .02;
#elif FORM == 2
  return (c - .5) * .5 + m * .16 + craters(d) * .16 + rough * .06;
#elif FORM == 4
  return (c - .5) * .45 + m * .15 + rough * .03 + craters(d) * .2 + .008 * sin(dot(d, vec3(90, 30, 60)) + 9. * fbm(d * 7. + seed, 4));
#else
  return (c - .5) * .8 + m * m * .2 * smoothstep(.45, .62, c) + textureLod(earth, flat_(A * d), 0.).r * .05 + rough * .035 + craters(d) * .22 * (1. - .85 * max(air, sea));
#endif
#endif
#endif
}
void main(){ A = spin(seed); o0 = vec4(height(look((uv * (size + 2.) - 1.) / size)), 0, 0, 1); }`;
const GROUND = EARTH + `
layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2; uniform sampler2D lift;
vec3 lin(vec3 c){ return c * c; }
/** The cover's colours, from its darkest to its lightest. */
vec3 pal(float t){ t = clamp(t, 0., 1.) * 3.; return t < 1. ? mix(deep, mid, t) : t < 2. ? mix(mid, base, t - 1.) : mix(base, high, t - 2.); }
/** Takes on a colour without losing its own light and dark. */
vec3 dye(vec3 c, vec3 t, float much){ return mix(c, t * luma(c) / max(luma(t), .02), much); }
void main(){
  vec3 d = look(uv), t1 = normalize(cross(d, abs(d.y) < .9 ? vec3(0, 1, 0) : vec3(1, 0, 0))), t2 = cross(d, t1);
  A = spin(seed); B = spin(seed.zxy * .7 + .2);
  float l = log2(2048. / (4. * size)); ivec2 at = ivec2(gl_FragCoord.xy) + 1; float h = texelFetch(lift, at, 0).r;
  vec3 q = bent(d, .22), n = d, c; float gloss = 0., glow = 0., lit = 0., cloud = 0.;
  // the slope, from the heights to either side
  vec2 o = vec2(1. / size, 0.); vec3 a = look(uv + o) - look(uv - o), b = look(uv + o.yx) - look(uv - o.yx), up3 = cross(a, b);
  float da = texelFetch(lift, at + ivec2(1, 0), 0).r - texelFetch(lift, at - ivec2(1, 0), 0).r, db = texelFetch(lift, at + ivec2(0, 1), 0).r - texelFetch(lift, at - ivec2(0, 1), 0).r;
  n = normalize(d - (da * cross(b, up3) + db * cross(up3, a)) / dot(up3, up3) * (FORM == 0 ? .5 : FORM == 5 ? .3 : .34));
  vec3 stone = real(rock, d, l); float slope = 1. - dot(n, d), cool = abs(d.y);
  float wet = fbm(d * 2.6 + seed + 30., 5);
#if FORM == 0
  {   // a bare rock, like the Moon and Mercury
    float g = mix(real(rock, q, l).g, real(rock, q.zxy, l).b, .5) * .42 + (stone.r - .5) * .2 + (h + .1) * .16;
    c = dye(vec3(.17) * (.35 + 1.7 * g), pal(.3 + g), .38);
    cloud = smoothstep(.6, .85, fbm(d * vec3(2, 5, 2) + seed, 6)) * .7;
  }
#elif FORM == 2
  {   // fire: black crust over what still glows
    vec3 s = lin(real(io, q, l)); float v = real(veins, q, l).b;
    c = dye(mix(vec3(.028, .025, .024), s * .3, .28 + .2 * v), pal(.35), .10) * (.5 + stone.r * .8);
    float crack = abs(fbm(d * 3.4 + 1.6 * vec3(fbm(d * 3. + seed, 5)) + seed, 6) - .5), pool = smoothstep(.02, -.13, h);
    float fine = abs(fbm(d * 11. + seed * 2., 5) - .5);
    glow = clamp((exp(-crack * 52.) * smoothstep(.12, -.05, h) + pool * (.35 + .65 * exp(-fine * 26.)) + .5 * exp(-fine * 44.) * smoothstep(.1, -.06, h)) * mix(.22, 1., sea), 0., 1.);
    cloud = smoothstep(.55, .8, fbm(d * 3. + seed + 1.5 * fbm(d * 5., 4), 6)) * .6;
  }
#elif FORM == 3
  {   // ice, cracked like Europa's
    float v = real(veins, q, l).r, w = real(veins, q.yzx, l).r; float crack = abs(vn(d * 5. + 2. * fbm(d * 4. + seed, 4) + seed) - .5);
    c = mix(vec3(.34, .43, .52), vec3(.8, .86, .9), clamp(.5 + (v - .5) * 1.9 + (w - .5) * 1.1 + h * .8, 0., 1.)); c = mix(c, vec3(.1, .24, .34), .75 * exp(-crack * 48.)); c = mix(c, vec3(.40, .22, .14), .35 * smoothstep(.55, .3, v));
    c = dye(c, pal(.55 + .4 * v), .3) * mix(.5, .66, max(air, sea)); gloss = .35 + .4 * smoothstep(.02, -.1, h);
  }
#elif FORM == 4
  {   // sand and canyons, like Mars
    vec3 s = lin(real(mars, q, l)); c = mix(s * 1.25, vec3(.46, .27, .14) * (.55 + luma(s) * 1.6), .35) * (.75 + (stone.r - .5) * .7 + h * .7);
    c = dye(c, pal(.4 + luma(s)), .42); c = mix(c, vec3(.75, .74, .72), smoothstep(.93, .97, cool + (wet - .5) * .12) * max(air, sea));
  }
#elif FORM == 5
  {   // bands and storms, like Jupiter
    float lat = d.y; vec3 p = d; p.y += .045 * (fbm(d * vec3(3., 7., 3.) + seed, 5) - .5); float eddy = fbm(vec3(d.x, d.y * 3.4, d.z) * 5. + seed + 2.4 * fbm(vec3(d.x, d.y * 4., d.z) * 4. + seed * 2., 5), 7);
    p = normalize(p + .05 * (eddy - .5) * vec3(1, .9, 1)); vec2 u = flat_(p); u.x += seed.x; float w = fbm(vec3(lat * 9. + seed.y * 20., 0., 0.), 4);
    vec3 j = lin(textureLod(jupiter, vec2(u.x, clamp(.5 + (u.y - .5) * 1.12 + .05 * (w - .5), .01, .99)), l).rgb); float g = clamp(luma(j) * 1.5 + (eddy - .5) * .5 + (w - .5) * .55, 0., 1.);
    c = mix(j * 1.1, pal(.12 + g * .95), kind == 8 ? .8 : .62) * (.30 + .62 * g);
    // one great storm, drawn into its own whirl
    vec3 eye = normalize(vec3(cos(seed.z * 40.), .42 * (seed.x - .5), sin(seed.z * 40.))); vec3 o = d - eye; o.y *= 1.9; float r = length(o) / .2;
    if (r < 1.6) { float a = 7. * exp(-r * 1.7), cs = cos(a), sn = sin(a); vec3 r2 = d - eye, tx = normalize(cross(vec3(0, 1, 0), eye)); vec2 m = vec2(dot(r2, tx), r2.y * 1.9) / .2; m = mat2(cs, sn, -sn, cs) * m; float s = fbm(vec3(m * vec2(2.2, 3.4), seed.x * 9.), 6); c = mix(c, pal(.25 + s * .9) * (.5 + s * .7), smoothstep(1.25, .75, r) * .9); }
    if (kind == 5) { c = mix(vec3(.16, .19, .25) * (.3 + 1.1 * g * g), c * .5, .45); }
    c = mix(vec3(.12) * (.6 + stone.r * .7) + pal(.4) * .06, c, air); cloud = (kind == 5 ? .55 : .28) * smoothstep(.55, .8, eddy);
  }
#else
  {   // land and sea
    float shore = kind == 6 ? -.055 : .035, up = (h - shore), under = smoothstep(.004, -.004, up) * sea;
    vec3 soil = lin(real(land, q, l + .5)), red = lin(real(mars, q, l)); float grass = smoothstep(.36, .56, wet + (kind == 6 ? .20 : 0.) - up * .5) * green * smoothstep(.95, .7, cool);
    vec3 dry = mix(red * vec3(.8, 1., 1.2), vec3(.29, .22, .145), .7) * (.6 + stone.r * .8), woods = mix(vec3(.028, .062, .018), vec3(.11, .15, .045), fbm(d * 22. + seed, 5)) * (.7 + soil.g * 2.);
    if (kind == 7) { dry = vec3(.045, .046, .055) * (.6 + stone.r * .9); woods = vec3(.02, .035, .04); }
    c = mix(dye(dry, pal(.5), .2), dye(woods, pal(.45), .1), grass * .94); c = mix(c, vec3(.2, .185, .17) * (.5 + stone.r), smoothstep(.12, .3, up + slope * .12) * .8);
    c = mix(c, vec3(.82, .86, .9), smoothstep(.78, .86, cool + up * .35 + (wet - .5) * .22) * max(air, sea)); c = mix(c, vec3(.8, .83, .86), smoothstep(.22, .3, up) * air * .8);
    float depth = clamp(-up * 4.5, 0., 1.); vec3 water = mix(vec3(.03, .17, .2), vec3(.004, .018, .055), pow(depth, .45)); water = dye(water, mix(pal(.3), vec3(.01, .06, .13), .65), .3);
    c = mix(c, water, under); gloss = under; if (under > .5) n = d;
    c = mix(vec3(.16) * (.45 + real(rock, q, l).g * .8 + (stone.r - .5) * .6) + pal(.4) * .05, c, max(max(sea, green), air * .7));
    float town = textureLod(earth, flat_(A * q), max(0., l)).b; town += textureLod(earth, flat_(B * q), 0.).b;
    lit = clamp(town * 1.5 + smoothstep(.62, .8, fbm(d * 60. + seed, 3)) * smoothstep(.5, .62, wet) * .5 * step(.45, h1(floor(d * 300.))), 0., 1.) * (1. - under) * smoothstep(.3, .05, up) * (kind == 7 ? 1.6 : 1.); if (sea < .5) lit *= .6;
    vec3 w = bent(d, .3); cloud = textureLod(earth, flat_(B * w), max(0., l)).g;
    float more = fbm(d * 3.4 + seed + 1.8 * fbm(d * 4.2 + seed, 4), 7); cloud = clamp((cloud * 1.1 - .10) * mix(.35, 1.15, smoothstep(.30, .62, more)) + smoothstep(.62, .86, more) * .35, 0., 1.);
  }
#endif
  if (kind == 3 || kind == 4) { vec3 w = bent(d, .3); cloud = textureLod(earth, flat_(B * w), max(0., l)).g * (kind == 4 ? .42 : .8); }
  if (kind == 2 || kind == 4 || kind == 3 || gas() ) lit = pow(textureLod(earth, flat_(A * q), 0.).b, 1.3) * (gas() ? 0. : .9);
  if (cities < .5) lit = 0.;
  // gold: not a coat of paint but metal in the ground, brightest on the heights
  if (gold > 0.) { float vein = smoothstep(.42, .7, ridge(d * 4.5 + seed, 6) + up_(h)); vec3 metal = vec3(1., .62, .2) * (.35 + .9 * luma(c)); c = mix(dye(c, vec3(1., .66, .27), .55) * 1.12, metal, vein * .75 * (1. - .7 * gloss)); gloss = max(gloss, vein * .55); }
  // the years: first dust, then ice or green over everything
  if (dust > 0.) { float g = fbm(d * 7. + seed + 60., 6), lay = clamp(dust * (.55 + g * .8), 0., .86); c = mix(c, vec3(.30, .262, .215) * (.6 + g * .75), lay); gloss *= 1. - lay; glow *= 1. - lay * .9; lit *= 1. - dust * .95; cloud = mix(cloud, smoothstep(.4, .7, fbm(d * vec3(2., 6., 2.) + seed, 6)) * .45, dust * .7); }
  if (cold > 0.) { float g = fbm(d * 4. + seed + 80., 7), v = ridge(d * 6. + 1.5 * fbm(d * 5. + seed, 4) + seed, 7);
    if (kind == 6 || kind == 1 || kind == 4) { float k = smoothstep(.62 - .34 * cold, .78 - .3 * cold, v + g * .3); c = mix(c, mix(vec3(.016, .05, .014), vec3(.07, .16, .035), fbm(d * 40. + seed, 4)), k * .93); gloss *= 1. - k; n = normalize(n + (v - .5) * .3 * t1 * k); }
    else { float k = smoothstep(.75 - .55 * cold, .95 - .5 * cold, g + .25 * v + .3 * cool); c = mix(c, vec3(.42, .52, .61) * (.6 + .5 * v), k * .95); gloss = mix(gloss, .5, k); glow *= 1. - k; } }
  o0 = vec4(sqrt(clamp(c, 0., 1.)), gloss); o1 = vec4(n * .5 + .5, clamp(h * .8 + .5, 0., 1.)); o2 = vec4(clamp(cloud, 0., 1.), clamp(lit, 0., 1.), glow, 1.);
}`.replace('up_(h)', 'h * .5');

/** One planet, moon included, on a square that just covers it. Lengths are in its own radius. */
const PLANET = TOP + `
in vec3 ray; in vec2 px; out vec4 o;
uniform samplerCube skin, relief, sky_; uniform vec3 C, L, sun, tint, haze, ringA, ringB; uniform mat3 M; uniform float now, pix, air, clouds, turn, rings, tilt, fire, town, halo, beat, still, birth; uniform vec3 seed; uniform vec3 lava; uniform int steps;
${NOISE}
const float SHELL = 1.055;
float along(float c, float h, float X){ float r = X + h; float k = sqrt(1.5708 * r); if (c >= 0.) return k / (k * c + 1.) * exp(-h); float s = sqrt(max(0., 1. - c * c)), x0 = s * r, k0 = sqrt(1.5708 * x0); return 2. * k0 * exp(min(X - x0, 20.)) - k / (1. - k * c) * exp(-h); }
vec2 hit(vec3 p, vec3 d, float r){ float b = dot(p, d), q = b * b - dot(p, p) + r * r; if (q < 0.) return vec2(1e9, -1e9); q = sqrt(q); return vec2(-b - q, -b + q); }
float grain(float r){ float a = vn(vec3(r * 9., seed.x * 40., 0.)), b = vn(vec3(r * 34., seed.y * 40., 3.)), c = vn(vec3(r * 120., seed.z * 40., 7.)); return clamp(a * .75 + b * .5 + c * .3 - .22, 0., 1.); }
vec4 ring(float r, float w){ float inA = smoothstep(1.32, 1.38, r) * smoothstep(2.16, 2.08, r), gap = 1. - .92 * exp(-pow((r - 1.82) / .026, 2.)); float g = mix(grain(r), .5, smoothstep(.004, .05, w)); return vec4(mix(ringA, ringB, clamp(g * 1.3 - .2, 0., 1.)) * (.42 + .7 * g), inA * gap * (.15 + .85 * g)); }
void main(){
  vec3 d = normalize(ray), eye = -C; float mid = dot(C, d), near = length(cross(C, d));
  float w = pix * max(mid, .001), cover = smoothstep(1. + w, 1. - w, near);
  vec2 s = hit(eye, d, 1.), a = hit(eye, d, SHELL); bool solid = cover > 0. && mid > 0. && near < 1. + w; vec3 light = vec3(0); float alpha = 0.;
  float Hs = .0095 + .003 * still, X = 1. / Hs; vec3 beta = haze * air * 4.2;
  vec3 up = vec3(M[0][1], M[1][1], M[2][1]);   // the planet's own axis
  float ringShade = 1.;
  if (solid) {
    vec3 p = near < 1. ? eye + d * s.x : normalize(eye + d * mid), n = normalize(p), q = M * n;
    vec4 g = texture(skin, q), r = texture(relief, q), k = texture(sky_, q); vec3 m = normalize((r.xyz * 2. - 1.) * M); vec3 c = g.rgb * g.rgb;
    float sunny = dot(n, L), bump = dot(m, L), v = max(dot(n, -d), 0.);
    float hz = smoothstep(-.02, .06, sunny);
    if (rings > 0.) { float t = -dot(n, up) / dot(L, up); if (t > 0.) { float rr = length(n + L * t); ringShade = 1. - .8 * ring(rr, .02).a * rings * smoothstep(0., .05, sunny); } }
    // without air, ground throws light back evenly: a full moon looks flat. With air the edge falls off
    float flatish = max(bump, 0.) / (max(bump, 0.) + v + .08) * 1.5, soft = max(bump, 0.);
    float lum = mix(flatish, soft, clamp(air * .8 + .15, 0., 1.)) * hz;
    vec3 T = exp(-beta * Hs * 1.0 * along(max(sunny, -.06), 0., X)) ;
    // clouds, moving on their own, and the shadow they throw
    float cl = 0., cs = 0.; vec3 cn = n;
    if (clouds > .01) {
      float ca = cos(turn), sa = sin(turn); mat3 R = mat3(ca, 0, sa, 0, 1, 0, -sa, 0, ca);
      vec3 qc = R * q, flow = .012 * (vec3(vn(qc * 5. + now * .012), vn(qc * 5. + 9. - now * .010), vn(qc * 5. + 20.)) - .5);
      cl = texture(sky_, qc + flow).r; vec3 toL = M * (L - n * sunny); cs = texture(sky_, R * normalize(q + toL * .013) + flow).r;
      float side_ = texture(sky_, R * normalize(q + toL * .02) + flow).r; cl *= clouds; cs *= clouds;
      cn.x = side_;
    }
    vec3 direct = sun * .86 * lum * T * ringShade * (1. - .72 * cs);
    light = c * (direct + tint * .010 + vec3(.040, .048, .066) * (.3 + .7 * max(dot(m, -d), 0.)) + haze * air * .06 * smoothstep(-.15, .4, sunny));
    // water and metal catch the sun
    vec3 hv = normalize(L - d); float rough = mix(.30, .16, g.a), nh = max(dot(normalize(mix(n, m, .5)), hv), 0.), D = rough * rough / pow(nh * nh * (rough * rough - 1.) + 1., 2.) * .3183, F = .03 + .97 * pow(1. - max(dot(hv, -d), 0.), 5.);
    light += sun * T * g.a * min(D * F * .8, 9.) * hz * max(sunny, 0.) * ringShade * (1. - cs * .9);
    float dark = smoothstep(.10, -.12, sunny);
    light += vec3(1., .60, .27) * k.g * k.g * dark * town * 3.4 * (1. - cl * .75);
    float pulse = .75 + .25 * vn(q * 6. + vec3(0, now * .25, 0)) + beat * .8; light += (lava * k.b * 1.7 + vec3(1., .75, .4) * pow(k.b, 3.) * 2.4) * k.b * fire * pulse;
    if (cl > 0.) { float side2 = clamp((cl - cn.x * clouds) * 1.5, -.35, .35), sc = smoothstep(-.10, .35, sunny); vec3 lum2 = sun * T * (max(sunny + .06, 0.) * .92 + .02 + side2 * sc * .8) * ringShade; light = mix(light, mix(vec3(.86), tint, .16) * lum2 + tint * .008, clamp(cl * 1.05, 0., .97)); }
    // lightning under the clouds of a storm
    if (still < 0.) { float cell = floor(now * 2.7), b = fract(now * 2.7); for (int i = 0; i < 3; i++) { vec3 r3 = h3(vec3(cell, float(i) * 7., seed.x * 90.)), f3 = normalize(r3 - .5); if (r3.x > .55 + float(i) * .1) light += vec3(.65, .72, 1.) * exp(-dot(q - f3, q - f3) * 130.) * exp(-b * 7.) * (.3 + cl) * 5. * step(.25, abs(sin(b * 38.))) * smoothstep(.25, -.15, sunny); } }
    alpha = cover; light *= cover;
  }
  if (air > .001 && a.y > 0.) {
    float t0 = max(a.x, 0.), t1 = solid && near < 1. ? s.x : a.y; vec3 sum = vec3(0), od = vec3(0), mie = vec3(0); float ds = (t1 - t0) / float(steps), mu = dot(d, L);
    if (ds > 0.) { for (int i = 0; i < steps; i++) { vec3 p = eye + d * (t0 + (float(i) + .5) * ds); float R = length(p), h = max(R - 1., 0.) / Hs, den = exp(-h) * ds; vec3 half_ = beta * den * .5; od += half_; float c = dot(p, L) / R; vec3 tr = exp(-od - beta * Hs * along(c, h, X)); sum += den * tr; od += half_; }
      float ph = .75 * (1. + mu * mu), g = .78, mp = .12 * (1. - g * g) / pow(1. + g * g - 2. * g * mu, 1.5);
      vec3 add = sun * (beta * sum * ph + tint * air * 1.5 * sum * mp) * .85 * mix(1., ringShade, .5); vec3 T = exp(-od); light = light * T + add; float thick = 1. - luma(T); alpha = max(alpha, clamp(thick * 1.1, 0., 1.)); }
  }
  // a breath of light around the planet whose song is playing, or that was just born
  if (halo > 0.) { float x = max(near - 1., 0.); light += tint * halo * (exp(-x * 9.) * .22 + exp(-x * 2.6) * .05) * (.45 + 1.7 * beat) * (solid ? .35 : 1.); }
  if (birth > 0.) light += vec3(1., .93, .84) * birth * exp(-near * 1.1) * 7.;
  if (rings > 0.) {
    float dn = dot(d, up), t = -dot(eye, up) / dn; vec3 p = eye + d * t; float r = length(p);
    if (t > 0. && r > 1.25 && r < 2.2) { float w2 = pix * t / max(abs(dn), .02); vec4 g = ring(r, w2); g.a *= rings; bool front = !solid || t < s.x; if (!solid || front) {
      float b = dot(p, L), shade = b < 0. ? smoothstep(.95, 1.03, length(p - L * b)) : 1.; float ld = abs(dot(L, up)), same = dot(L, up) * dot(-d, up) > 0. ? 1. : .45;
      vec3 rc = g.rgb * sun * (.25 + .75 * ld) * same * shade * (1. + 1.2 * pow(max(dot(d, L), 0.), 6.)); float aa = g.a * (.55 + .45 * smoothstep(0., .5, abs(dn)) ) ; light = mix(light, rc, aa); alpha = max(alpha, aa * .9); } }
  }
  o = vec4(max(light, 0.), alpha);
}`;

const SUN = TOP + `
in vec3 ray; in vec2 px; out vec4 o; uniform vec3 C, hue; uniform float now, pix, beat, far; uniform sampler2D veins; uniform mat3 M;
${NOISE}
void main(){
  vec3 d = normalize(ray); float mid = dot(C, d), near = length(cross(C, d)); if (mid < 0.) { o = vec4(0); return; }
  float w = pix * mid, cover = smoothstep(1. + w, 1. - w, near); vec3 hot = mix(vec3(1., .93, .82), hue, .30), warm = mix(vec3(1., .52, .16), hue, .55), c = vec3(0);
  if (cover > 0.) {
    vec3 p = near < 1. ? -C + d * (mid - sqrt(max(0., 1. - near * near))) : normalize(-C + d * mid), n = normalize(p), q = M * n; float mu = max(dot(n, -d), 0.);
    float spots = textureLod(veins, vec2(atan(q.z, q.x) * .15915 + .5, acos(q.y) * .3183), 1.).g; float cells = fbm(q * 26. + vec3(0, now * .22, 0) + 2. * fbm(q * 9. - now * .05, 3), 4), fine = vn(q * 90. + now * .5);
    float e = .55 + .7 * spots + (cells - .5) * 1.1 + (fine - .5) * .25; vec3 body = mix(warm * warm * .55, mix(warm, hot, .55) * 1.35, clamp(e * e * .95 - .06, 0., 1.35)); c = body * mix(warm, vec3(1), .35 + .65 * mu) * (.34 + .66 * pow(mu, .55)) * (1. + beat * .5); c += warm * pow(1. - mu, 4.) * .9; c *= cover;
  }
  float x = max(near - 1., 0.); vec3 out_ = normalize(-C + d * mid); vec3 q = M * out_;
  float streams = fbm(q * 3.2 + vec3(0, now * .02, 0), 4), fine = fbm(q * 13. + vec3(now * .05), 3), tongues = smoothstep(.52, .8, fbm(q * 7. + vec3(now * .04, 0, x * 5. - now * .16), 4));
  float cor = exp(-x * 7.) * .85 * (.5 + fine) + exp(-x * mix(2.6, 1.1, streams)) * .20 * (.35 + 1.3 * streams) + tongues * exp(-x * 15.) * 1.7;
  cor *= smoothstep(6.8, 2.6, near) * (1. + beat * .8); c += (mix(warm, hot, exp(-x * 5.)) * cor * 1.0) * (1. - cover);
  o = vec4(c * smoothstep(0., .9, mid), cover * step(0., mid));
}`;

/** The stars of the sky and of the galaxy, all points; each knows its brightness and colour. */
const STARS_V = TOP + `
layout(location = 0) in vec4 at; layout(location = 1) in vec4 look; out vec4 col; uniform mat4 V; uniform vec3 eye; uniform float scale, gain, now, big; 
void main(){ vec4 p = V * vec4(at.xyz - eye, 1.); gl_Position = p; float s = at.w * scale; float tw = 1. + .16 * sin(now * (1.1 + look.a * 3.) + look.a * 90.) * step(big, .5); float seen = min(1., s / 1.6); gl_PointSize = max(s, 1.6); col = vec4(look.rgb * gain * tw * seen * seen, 1.); }`;
const STARS_F = TOP + `
in vec4 col; out vec4 o; void main(){ vec2 p = gl_PointCoord * 2. - 1.; float r = dot(p, p); if (r > 1.) discard; float g = exp(-r * 4.2) - .015; o = vec4(col.rgb * g, 0.); }`;

/** A light far away: glare, and the fine cross a telescope makes. */
const GLARE_V = TOP + `
layout(location = 0) in vec2 at; out vec2 uv; uniform vec4 box; void main(){ uv = at; gl_Position = vec4(box.xy + at * box.zw, 0, 1); }`;
const GLARE_F = TOP + `
in vec2 uv; out vec4 o; uniform vec3 hue; uniform float power, spikes, ringy, now; ${NOISE}
void main(){ float r = length(uv); if (r > 1.) discard; float fall = 1. - r; fall *= fall; float core = .0011 / (r * r + .0004), wide = .012 / (r + .03);
  float sp = spikes * (.0016 / (abs(uv.x) + .0022) * exp(-abs(uv.y) * 5.) + .0016 / (abs(uv.y) + .0022) * exp(-abs(uv.x) * 5.));
  vec3 c = mix(vec3(1.), hue, .45) * core + hue * (wide + sp);
  if (ringy > 0.) { float a = atan(uv.y, uv.x), n = fbm(vec3(uv * 5. / ringy, now * .1), 5), e = r / ringy - (.82 + .22 * n); c = c * (1. - ringy) + (hue * exp(-e * e * 90.) * (1. + n * 3.) + vec3(1., .8, .55) * exp(-e * e * 700.) * 2. + hue * .35 * smoothstep(.2, -.8, e) * n) * (1. - ringy) * 2.4; }
  o = vec4(c * power * fall, 0.); }`;

/** Orbits and the lines between songs: bands of even width, whatever the distance. */
const LINE_V = TOP + `
layout(location = 0) in vec4 a; layout(location = 1) in vec4 b; out vec3 v; uniform vec2 size; uniform float wide;
void main(){ vec4 p = gl_VertexID % 2 == 0 ? a : a; vec2 s0 = a.xy / a.w * size, s1 = b.xy / b.w * size, t = s1 - s0; float l = length(t); t = l > 0. ? t / l : vec2(1, 0); vec2 n = vec2(-t.y, t.x); float side = gl_VertexID % 2 == 0 ? 1. : -1., end = gl_VertexID < 2 ? 0. : 1.; if (gl_VertexID == 2 || gl_VertexID == 3) p = b; vec2 q = (end < .5 ? s0 : s1) + n * side * (wide + 1.); v = vec3(side * (wide + 1.), mix(a.z, b.z, end), wide); gl_Position = a.w < .02 || b.w < .02 ? vec4(2, 2, 2, 1) : vec4(q / size, 0, 1); }`;
const LINE_F = TOP + `
in vec3 v; out vec4 o; uniform vec4 hue; uniform float run, pulse; void main(){ float a = 1. - smoothstep(v.z - .6, v.z + .9, abs(v.x)); float f = pulse > 0. ? exp(-abs(v.x) * abs(v.x) * .35) * .5 + a * (.45 + 2.2 * exp(-pow(fract(v.y - run) - .5, 2.) * 260.)) : a * (v.y > 0. ? .2 + .8 * v.y : 1.); o = vec4(hue.rgb * f * hue.a, 0.); }`;

/** The galaxy seen from above, once: old stars, young stars, dust and glowing gas, and near each artist the colours of their covers. */
const DISC = TOP + `
in vec2 uv; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; uniform vec4 suns[32]; uniform vec4 hues[32]; uniform int count;
${NOISE}
void main(){
  vec2 p = (uv * 2. - 1.) * 1.15; float r = length(p) + 1e-4, a = atan(p.y, p.x), wind = log(r + .035) * 3.05;
  vec2 warp = vec2(fbm(vec3(p * 4., 1.), 5), fbm(vec3(p * 4., 8.), 5)) - .5; float ph = a - wind + warp.x * 1.5, rad = r + warp.y * .07;
  float two = pow(.5 + .5 * cos(2. * ph), 2.6), four = pow(.5 + .5 * cos(4. * ph + 1.2 + warp.y * 3.), 3.); float disc = exp(-rad * 2.9) * smoothstep(1.08, .55, rad), open = smoothstep(.08, .24, rad);
  float arm = (two * .85 + four * .35) * open;
  // gas is drawn out along the arms, so its noise is too
  float cs = cos(-wind), sn = sin(-wind); vec2 q = mat2(cs, sn, -sn, cs) * p; vec3 g = vec3(q.x * 9., q.y * 9., 3.); float n1 = fbm(g + 2.2 * (fbm(g * .8 + 5., 5) - .5), 8), n2 = ridge(vec3(p * 13. + warp * 2.4, 5.), 7), n3 = fbm(vec3(p * 38., 2.), 5);
  float lane = pow(.5 + .5 * cos(2. * (ph + .42)), 5.) * open; float dust = disc * 2.9 * (lane * 1.5 + arm * .55 + .12 * open) * smoothstep(.34, .70, n1 * .55 + n2 * .6) * (.35 + 1.5 * n3) * 1.5;
  float old_ = disc * (.16 + .55 * arm + .5 * exp(-rad * 7.)) * (.35 + 1.1 * n1 * n3 * 1.6), young = disc * arm * smoothstep(.34, .74, n1 * .7 + n2 * .35) * (.15 + 2.6 * n3 * n3) * 2.6;
  float knots = pow(vn(vec3(p * 95. + warp * 9., 9.)), 11.) * arm * disc * 46. * smoothstep(.42, .66, n1);
  vec3 near = vec3(0); for (int i = 0; i < count; i++) { vec2 e = p - suns[i].xy; float s = suns[i].z, m = length(e + warp * .16) / s; if (m < 3.) near += hues[i].rgb * exp(-m * m * 1.9) * smoothstep(.42, .86, n1 * .6 + n2 * .5) * (.3 + 1.9 * n3 * n3) * suns[i].w; }
  o0 = vec4(old_, young, dust, knots) * vec4(1., .8, 1., .8); o1 = vec4(near, 1.);
}`;
const GALAXY = TOP + `
in vec2 uv; out vec4 o; uniform sampler2D disc, glow; uniform vec3 eye, F, R, U; uniform vec2 lens, shift; uniform float jitter, now;
${NOISE}
void main(){
  vec2 s = (uv * 2. - 1. + shift) * lens; vec3 d = normalize(F + R * s.x + U * s.y);
  const float H = .034; vec3 light = vec3(0); float T = 1.; vec3 see = vec3(1);
  float t0 = 0., t1 = 4.; if (abs(d.y) > 1e-4) { float a = (H - eye.y) / d.y, b = (-H - eye.y) / d.y; t0 = max(min(a, b), 0.); t1 = max(a, b); } else if (abs(eye.y) > H) t1 = -1.;
  float bb = dot(eye.xz, d.xz), aa = dot(d.xz, d.xz) + 1e-6, cc = dot(eye.xz, eye.xz) - 1.21, q = bb * bb - aa * cc; if (q < 0.) t1 = -1.; else { q = sqrt(q); t0 = max(t0, (-bb - q) / aa); t1 = min(t1, (-bb + q) / aa); }
  // the middle: a round swarm of old stars
  float tb = max(-dot(eye * vec3(1, 1.45, 1), d * vec3(1, 1.45, 1)) / dot(d * vec3(1, 1.45, 1), d * vec3(1, 1.45, 1)), 0.); vec3 pb = (eye + d * tb) * vec3(1, 1.45, 1); float rb = length(pb); vec3 bulge = vec3(1., .74, .46) * (1.5 * exp(-rb * rb * 420.) + .42 * exp(-rb * 15.) + .02 * exp(-rb * 5.)); bool mid = false;
  if (t1 > t0) {
    float dt = (t1 - t0) / 32., noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy + jitter, vec2(.06711056, .00583715)))); float lod = clamp(log2(length(eye) * .62), 0., 4.);
    for (int i = 0; i < 32; i++) { float t = t0 + (float(i) + noise) * dt; if (!mid && t > tb) { light += see * bulge; mid = true; } vec3 p = eye + d * t; vec2 m = p.xz / 2.3 + .5; vec4 g = textureLod(disc, m, lod); vec3 n = textureLod(glow, m, lod).rgb; float y = abs(p.y);
      vec3 e = (vec3(1., .72, .47) * g.r * 1.7 + vec3(.27, .50, 1.) * g.g * 2.9) * exp(-y / .010) + vec3(1., .20, .34) * g.a * 2.2 * exp(-y / .0035) + n * n * 2.6 * exp(-y / .007); float k = g.b * exp(-y * y / .00006);
      see *= exp(-k * vec3(21., 31., 45.) * dt * 3.6); light += see * e * dt * 21.; }
  }
  if (!mid) light += see * bulge;
  o = vec4(light, 1.);
}`;

/** The sky inside the galaxy: the real Milky Way, and clouds of gas in the artist's colours. */
const SKY = TOP + `
in vec2 uv; out vec4 o; uniform sampler2D milky; uniform vec3 seed, c1, c2, c3; ${NOISE}${SIDE_OF}
void main(){ vec3 d = look(uv), q = d; float ca = cos(1.05), sa = sin(1.05); q.yz = mat2(ca, sa, -sa, ca) * q.yz; q.xy = mat2(cos(seed.x * 6.), sin(seed.x * 6.), -sin(seed.x * 6.), cos(seed.x * 6.)) * q.xy;
  vec3 m = textureLod(milky, vec2(atan(q.z, q.x) * .15915494 + .5 + seed.y, acos(clamp(q.y, -1., 1.)) * .31830989), 0.).rgb; m = m * m;
  vec3 p = d * 1.5 + seed * 5.; vec3 w = vec3(fbm(p + 3., 5), fbm(p + 11., 5), fbm(p + 23., 5)) - .5; float a = fbm(p + w * 2.1, 7), b = fbm(p * 1.6 - w * 2.6 + 7., 7), f = ridge(p * 1.7 + w * 1.8, 7), k = fbm(p * 2.6 + w * 3. + 40., 7);
  float body = smoothstep(.50, .80, a), veil = smoothstep(.52, .84, b) * .7, thread = f * f * smoothstep(.42, .72, a); vec3 n = c1 * body * (.35 + f) + c2 * veil * (.4 + .8 * a) + c3 * thread * .7; n *= mix(1., smoothstep(.30, .62, k), .82);
  o = vec4(sqrt(m / (1. + 1.9 * luma(m)) * .30 + n * .17 + vec3(.0009, .0011, .0016)), 1.); }`;
const SKY_DRAW = TOP + `
in vec2 uv; out vec4 o; uniform samplerCube sky; uniform vec3 F, R, U; uniform vec2 lens, shift; uniform float gain; void main(){ vec2 s = (uv * 2. - 1. + shift) * lens; vec3 c = texture(sky, F + R * s.x + U * s.y).rgb; o = vec4(c * c * gain, 1.); }`;

const COPY = TOP + `in vec2 uv; out vec4 o; uniform sampler2D a; uniform float gain; void main(){ o = vec4(texture(a, uv).rgb * gain, 1.); }`;
const DOWN = TOP + `in vec2 uv; out vec4 o; uniform sampler2D a; uniform vec2 px; uniform float first; void main(){ vec3 s = texture(a, uv).rgb * 4. + texture(a, uv + px * vec2(-1, -1)).rgb + texture(a, uv + px * vec2(1, -1)).rgb + texture(a, uv + px * vec2(-1, 1)).rgb + texture(a, uv + px * vec2(1, 1)).rgb; s /= 8.; if (first > 0.) { float l = max(s.r, max(s.g, s.b)); s *= clamp(l - .55, 0., 60.) / max(l, .001) ; s = min(s, vec3(40.)); } o = vec4(s, 1.); }`;
const UP = TOP + `in vec2 uv; out vec4 o; uniform sampler2D a; uniform vec2 px; uniform float gain; void main(){ vec3 s = (texture(a, uv + px * vec2(-1, 0)).rgb + texture(a, uv + px * vec2(1, 0)).rgb + texture(a, uv + px * vec2(0, -1)).rgb + texture(a, uv + px * vec2(0, 1)).rgb) * 2. + texture(a, uv + px * vec2(-1, -1)).rgb + texture(a, uv + px * vec2(1, -1)).rgb + texture(a, uv + px * vec2(-1, 1)).rgb + texture(a, uv + px * vec2(1, 1)).rgb; o = vec4(s / 12. * gain, 1.); }`;
/** The camera: bloom, film curve, a dark rim, and the clouds one falls through on the way into a world. */
const FINAL = TOP + `
in vec2 uv; out vec4 o; uniform sampler2D a, b; uniform float now, fog, dive, light, aspect; uniform vec3 air, sunlit; uniform vec2 middle;
${NOISE}
vec3 film(vec3 x){ x *= .82; return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
void main(){
  vec3 c = texture(a, uv).rgb + texture(b, uv).rgb * .075;
  if (fog > 0.) { vec2 p = (uv - middle) * vec2(aspect, 1.); float r = length(p) + .02, den = 0., lit = 0.;   // cloud after cloud comes up and past
    for (int i = 0; i < 4; i++) { float z = fract(dive + float(i) * .25), s = mix(5.5, .55, z * z), f = smoothstep(0., .3, z) * smoothstep(1., .72, z); vec3 q = vec3(p * s, float(i) * 9.1 + floor(dive + float(i) * .25) * 3.7); float n = fbm(q + .7 * fbm(q * 1.7, 3), 5), n2 = fbm(q + vec3(-.1, .16, 0.), 3); den += f * smoothstep(.40, .70, n); lit += f * (n - n2 + .1) * 1.4; }
    float k = clamp(fog * 1.6 * den + smoothstep(.45, 1., fog) * 1.3, 0., 1.); vec3 cl = mix(air * .55, sunlit * 1.05, clamp(.45 + lit + uv.y * .25, 0., 1.)); c = mix(c, cl, k * min(1., fog * 2.2)); }
  vec2 e = uv - .5; c *= 1. - dot(e, e) * .55; c = film(c * light); c = pow(c, vec3(1. / 2.2)); float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy + fract(now) * 61., vec2(.06711056, .00583715)))) - .5; c += g * .014; o = vec4(c, 1.);
}`;
/** Dust and sparks: a comet's tail. */
const SPARK_V = TOP + `
layout(location = 0) in vec4 at; layout(location = 1) in vec4 look; out vec4 col; uniform mat4 V; uniform float scale; void main(){ vec4 p = V * vec4(at.xyz, 1.); gl_Position = p; float s = at.w * scale / max(p.w, .001); gl_PointSize = clamp(s, 1.2, 90.); col = vec4(look.rgb * look.a * min(1., s / 1.2), 1.); }`;

class Cosmos {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('no graphics for Sonoverse');
    this.canvas = canvas; this.hdr = gl.getExtension('EXT_color_buffer_float'); this.fine = this.hdr ? gl.R32F : gl.RGBA16F; this.hdr ||= gl.getExtension('EXT_color_buffer_half_float'); if (!this.hdr) throw new Error('sonoverse: no fine colours on this graphics chip'); gl.getExtension('OES_texture_float_linear');
    this.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.square = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.square); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.programs = {}; this.skins = new Map(); this.sizes = {}; this.maps = {}; this.targets = {};
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
  }

  static VERTEX = TOP + `layout(location = 0) in vec2 at; out vec3 ray; out vec2 px; uniform vec4 box; uniform vec3 F, R, U; uniform vec2 lens, shift; void main(){ vec2 p = box.xy + at * box.zw; px = p; vec2 s = (p + shift) * lens; ray = F + R * s.x + U * s.y; gl_Position = vec4(p, 0, 1); }`;
  /** One pair of shaders for each kind of ground: together they were too much for Intel's compiler. */
  static GROUNDS = Object.fromEntries([0, 1, 2, 3, 4, 5].flatMap(k => [['height' + k, [FULL, TOP + `#define FORM ${k}\n` + HEIGHT]], ['ground' + k, [FULL, TOP + `#define FORM ${k}\n` + GROUND]]]));
  static FORM = [0, 1, 2, 3, 4, 5, 1, 1, 5];
  static SOURCES = { ...Cosmos.GROUNDS, planet: [null, PLANET], sun: [null, SUN], stars: [STARS_V, STARS_F], glare: [GLARE_V, GLARE_F], line: [LINE_V, LINE_F], disc: [FULL, DISC], galaxy: [FULL, GALAXY], sky: [FULL, SKY], skyDraw: [FULL, SKY_DRAW], copy: [FULL, COPY], down: [FULL, DOWN], up: [FULL, UP], final: [FULL, FINAL], spark: [SPARK_V, STARS_F] };

  /** Pictures and shaders, fetched and built side by side so that nothing stands still for long. */
  async ready() {
    const gl = this.gl, par = gl.getExtension('KHR_parallel_shader_compile');
    const pictures = Object.entries({ rock: 'rock-pack', veins: 'veins-pack', earth: 'earth-pack', mars: 'mars', io: 'io', land: 'land', jupiter: 'jupiter', milky: 'milkyway' }).map(async ([k, f]) => {
      const b = await createImageBitmap(await (await fetch(`space/${f}.jpg`)).blob(), { colorSpaceConversion: 'none' }), t = this.maps[k] = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, b); b.close(); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    });
    const n = 64, some = new Uint8Array(n ** 3), four = new Uint8Array(n ** 3 * 4); let x = 2463534242; for (let i = 0; i < some.length; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; some[i] = x >>> 11; }
    for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const at = (x, y) => some[(z * n + y % n) * n + x % n]; four.set([at(x, y), at(x + 1, y), at(x, y + 1), at(x + 1, y + 1)], ((z * n + y) * n + x) * 4); }
    gl.bindTexture(gl.TEXTURE_3D, this.chance = gl.createTexture()); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, n, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, four); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.NEAREST);
    const began = performance.now(), made = Object.entries(Cosmos.SOURCES).map(([name, [v, f]]) => { const p = gl.createProgram(), parts = [[gl.VERTEX_SHADER, v || Cosmos.VERTEX], [gl.FRAGMENT_SHADER, f]].map(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s; }); gl.linkProgram(p); return [name, p, parts]; });
    await Promise.all(pictures);
    for (const [name, p, parts] of made) {
      if (par) while (!gl.isContextLost() && !gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR)) { if (performance.now() - began > 40000) throw new Error(`sonoverse: the graphics chip is still working on "${name}" after 40 s`); await new Promise(r => setTimeout(r, 8)); }
      if (gl.isContextLost()) throw new Error('sonoverse: graphics lost while getting ready');
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`sonoverse ${name}: ${gl.getProgramInfoLog(p)} ${parts.map(s => gl.getShaderInfoLog(s)).join(' ')}`.slice(0, 900));
      const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const a = gl.getActiveUniform(p, i), n = a.name.replace(/\[0\]$/, ''); u[n] = [gl.getUniformLocation(p, a.name), a.type, a.size]; }
      this.programs[name] = { p, u };
    }
  }

  use(name, values) {
    const gl = this.gl, { p, u } = this.programs[name]; gl.useProgram(p); let unit = 0; if (u.chance) values = { ...values, chance: this.chance };
    for (const k in values) { const a = u[k], v = values[k]; if (!a) continue; const [at, type] = a;
      if (type === gl.FLOAT) gl.uniform1f(at, v); else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, v); else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, v); else if (type === gl.FLOAT_VEC4) gl.uniform4fv(at, v); else if (type === gl.INT) gl.uniform1i(at, v); else if (type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(at, false, v); else if (type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(at, false, v);
      else { const kind = type === gl.SAMPLER_CUBE ? gl.TEXTURE_CUBE_MAP : type === gl.SAMPLER_3D ? gl.TEXTURE_3D : gl.TEXTURE_2D; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, v); gl.uniform1i(at, unit++); } }
  }
  attribute(at, buffer, n, stride = 0, offset = 0, divisor = 0) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, n, gl.FLOAT, false, stride, offset); gl.vertexAttribDivisor(at, divisor); }
  screen() { this.gl.disableVertexAttribArray(1); this.attribute(0, this.quad, 2); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }
  patch() { this.gl.disableVertexAttribArray(1); this.attribute(0, this.square, 2); this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4); }

  target(name, w, h, type = 'half', count = 1, mips = false) {
    const gl = this.gl, was = this.targets[name]; w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); if (was && was.w === w && was.h === h) return was; if (was) { was.t.forEach(t => gl.deleteTexture(t)); gl.deleteFramebuffer(was.f); }
    const f = gl.createFramebuffer(), half = type === 'half' && this.hdr, exact = type === 'exact' && this.hdr; gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    const t = Array.from({ length: count }, (_, i) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, exact ? this.fine : half ? gl.RGBA16F : gl.RGBA8, w, h); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, exact ? gl.NEAREST : mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); if (exact) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); return t; });
    gl.drawBuffers(t.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); return this.targets[name] = { f, t, w, h };
  }
  onto(t) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.f : null); gl.viewport(0, 0, t ? t.w : this.canvas.width, t ? t.h : this.canvas.height); }

  cube(size, count) {
    const gl = this.gl, f = gl.createFramebuffer(), t = Array.from({ length: count }, () => () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_CUBE_MAP, t); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, Math.log2(size) + 1, gl.RGBA8, size, size); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR); const a = this.sharpen ??= gl.getExtension('EXT_texture_filter_anisotropic') || 0; if (a) gl.texParameterf(gl.TEXTURE_CUBE_MAP, a.TEXTURE_MAX_ANISOTROPY_EXT, 4); return t; });
    if (size < 1024 || count < 2) t.forEach((make, i) => { t[i] = make(); });   // a large one takes its room piece by piece
    return { size, f, t, w: size, h: size, done: 0, band: 0 };
  }
  /** Works out a piece of a cube: a band of one side at a time, so that no picture has to wait for it. True once all six sides and their smaller copies are there. */
  part(c, program, values) {
    const gl = this.gl; if (c.ready) return true; const empty = c.t.findIndex(t => typeof t === 'function'); if (empty >= 0) { c.t[empty] = c.t[empty](); return false; }
    if (c.done === 6) { c.copied ||= 0; gl.bindTexture(gl.TEXTURE_CUBE_MAP, c.t[c.copied]); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); return c.ready = ++c.copied === c.t.length; }
    const ground = program === 'ground', bands = Math.max(1, c.size ** 2 >> 16), form = ground && Cosmos.FORM[values.kind], name = 'lift' + c.size; this.lifts ||= {};
    if (ground && c.band >= bands && this.lifts[name] !== c) c.band = 0;   // another planet of this size used the sheet for the heights in the meantime
    const i = c.band % bands, strip = high => { const from = Math.floor(high * i / bands), to = Math.floor(high * (i + 1) / bands); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, from, high, to - from); };
    gl.disable(gl.BLEND); values = { ...this.maps, ...values, side: c.done, size: c.size };
    if (ground && c.band < bands) { const t = this.target(name, c.size + 2, c.size + 2, 'exact'); this.lifts[name] = c; this.onto(t); strip(c.size + 2); this.use('height' + form, values); this.screen(); }
    else {
      if (ground) { values.lift = this.targets[name].t[0]; program += form; } this.onto(c);
      c.t.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_CUBE_MAP_POSITIVE_X + c.done, t, 0)); gl.drawBuffers(c.t.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
      strip(c.size); this.use(program, values); this.screen();
    }
    gl.disable(gl.SCISSOR_TEST); if (++c.band === (ground ? 2 : 1) * bands) { c.band = 0; c.done++; } return false;
  }
  /** Goes on with a cube for as many points as it is given, and returns what is left of them. */
  fill(c, program, values, budget) { const piece = Math.min(c.size ** 2, 1 << 16); while (!c.ready && budget > 0) { this.part(c, program, values); budget -= piece; } return budget; }
  /** One whole side at once, for the tools that measure and compare. */
  side(c, program, values) { const from = c.done; while (c.done === from && !c.ready) this.part(c, program, values); while (c.done === 6 && !c.ready) this.part(c, program, values); return !!c.ready; }
  drop(c) { if (!c) return; const gl = this.gl; c.t.forEach(t => typeof t === 'function' || gl.deleteTexture(t)); gl.deleteFramebuffer(c.f); }

  /** Asks for a planet's ground in a size. What is there already is used until the finer one is finished. */
  skin(key, size, look) {
    let s = this.skins.get(key); if (!s) this.skins.set(key, s = { now: null, next: null, used: 0 });
    s.used = this.frame;
    const wanted = JSON.stringify(look); if ((!s.now || s.now.size < size || s.now.look !== wanted) && (!s.next || s.next.look !== wanted || s.next.size < size)) { this.drop(s.next); s.next = this.cube(size, 3); s.next.look = wanted; s.next.values = look; }
    return s.now;
  }
  /** How many points can be worked out beside a picture without holding it up: more while there is time left, less as soon as pictures come late. */
  share(dt) { return this.pot = Math.min(1 << 20, Math.max(1 << 16, (this.pot || 1 << 17) * (dt < 19 ? 1.1 : dt < 26 ? .8 : .5))); }
  /** A share of the work that is waiting. */
  work(budget = 1 << 20) {
    for (const [key, s] of this.skins) {
      if (this.frame - s.used > 900) { this.drop(s.now); this.drop(s.next); this.skins.delete(key); continue; }
    }
    const waiting = [...this.skins.values()].filter(s => s.next && this.frame - s.used < 4).sort((a, b) => !!a.now - !!b.now || a.next.size - b.next.size);
    for (const s of waiting) if (budget > 0) { budget = this.fill(s.next, 'ground', s.next.values, budget); if (s.next.ready) { this.drop(s.now); s.now = s.next; s.next = null; } }
    return waiting.some(s => s.next);
  }
  /** Draws once with every program, out of sight; of the grounds only with the ones that somebody's songs have. The graphics chip only finishes a program when it is first used, and that was in the middle of the first flight. */
  async prime(forms) {
    const gl = this.gl, none = this.cube(1, 1), spot = this.points(new Float32Array(8));
    for (const [name, { u }] of Object.entries(this.programs)) {
      if (gl.isContextLost()) return; const mine = this.programs[name], form = /^(height|ground)(\d)/.exec(name); if (mine.used || form && !forms.includes(+form[2])) continue; mine.used = true; const values = { box: [0, 0, 1, 1] }; for (const k in u) if (u[k][1] === gl.SAMPLER_CUBE) values[k] = none.t[0]; else if (u[k][1] === gl.SAMPLER_2D) values[k] = this.maps.rock;
      const t = this.target('prime ' + name, 4, 4, /^height/.test(name) ? 'exact' : /^(ground|disc|sky$|final)/.test(name) ? 'eight' : 'half', /^ground/.test(name) ? 3 : name === 'disc' ? 2 : 1); this.onto(t); gl.disable(gl.BLEND);
      if (['stars', 'spark', 'stream', 'shell'].includes(name)) this.dots(spot, name, values); else { this.use(name, values); if (name === 'line') { this.attribute(0, spot.b, 4, 0, 0, 1); this.attribute(1, spot.b, 4, 0, 0, 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1); gl.vertexAttribDivisor(0, 0); gl.vertexAttribDivisor(1, 0); } else if (Cosmos.SOURCES[name][0] === FULL) this.screen(); else this.patch(); }
      gl.flush(); t.t.forEach(x => gl.deleteTexture(x)); gl.deleteFramebuffer(t.f); delete this.targets['prime ' + name]; await new Promise(r => setTimeout(r, 0));
    }
    this.drop(none); gl.deleteBuffer(spot.b);
  }

  /** Points as one buffer: place and size, then colour and a number of its own. */
  points(list) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, list, gl.STATIC_DRAW); return { b, n: list.length / 8 }; }
  dots(p, program, values) { const gl = this.gl; this.use(program, values); this.attribute(0, p.b, 4, 32, 0); this.attribute(1, p.b, 4, 32, 16); gl.drawArrays(gl.POINTS, 0, p.n); }

  begin(w, h, scale) {
    const gl = this.gl; this.frame = (this.frame || 0) + 1; if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.scene = this.target('scene', w * scale, h * scale); return this.scene;
  }
  add() { const gl = this.gl; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); }
  over() { const gl = this.gl; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }

  lines(points, count, values) {   // points: clip x, y, share of the way, w for every point; drawn as one band a stretch
    const gl = this.gl; this.lineBuffer ||= gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer); gl.bufferData(gl.ARRAY_BUFFER, points, gl.DYNAMIC_DRAW); this.use('line', { size: [this.scene.w / 2, this.scene.h / 2], ...values });
    this.attribute(0, this.lineBuffer, 4, 16, 0, 1); this.attribute(1, this.lineBuffer, 4, 16, 16, 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count - 1); gl.vertexAttribDivisor(0, 0); gl.vertexAttribDivisor(1, 0);
  }
  sparks(list, V, scale) { const gl = this.gl; this.sparkBuffer ||= gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.sparkBuffer); gl.bufferData(gl.ARRAY_BUFFER, list, gl.DYNAMIC_DRAW); this.dots({ b: this.sparkBuffer, n: list.length / 8 }, 'spark', { V, scale }); }

  end(values) {
    const gl = this.gl, { w, h } = this.scene, n = 6; gl.disable(gl.BLEND); let from = this.scene;
    for (let i = 0; i < n; i++) { const t = this.target('bloom' + i, w >> (i + 1), h >> (i + 1)); this.onto(t); this.use('down', { a: from.t[0], px: [1 / from.w, 1 / from.h], first: i ? 0 : 1 }); this.screen(); from = t; }
    this.add(); for (let i = n - 1; i > 0; i--) { const t = this.targets['bloom' + (i - 1)], f = this.targets['bloom' + i]; this.onto(t); this.use('up', { a: f.t[0], px: [1 / f.w, 1 / f.h], gain: 1.05 }); this.screen(); }
    gl.disable(gl.BLEND); this.onto(null); this.use('final', { a: this.scene.t[0], b: this.targets.bloom0.t[0], aspect: w / h, ...values }); this.screen();
  }
  close() { const e = this.gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); }
}
