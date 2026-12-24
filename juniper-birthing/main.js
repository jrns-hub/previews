// One camera, one continuous walk. Photographs and juniper branches stand in a real 3D space; scrolling moves the
// camera through it. Each photograph has a depth map, so what is near moves more than what is far.
// Without WebGL, with reduced motion, or with data saver on, the page stays as ordinary photographs and words.
const root = document.documentElement, mode = document.getElementById('mode');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const calm = matchMedia('(prefers-reduced-motion: reduce)'), force = new URLSearchParams(location.search).get('view');
const LENS = 1.5, GAP = 2.4; // focal length, and how far apart the scenes stand

// The branches: [scene they belong to, x, y, distance from that scene's viewpoint, size, turn, mirrored]
// x and y are fractions of the visible half width and half height at that distance.
const WIDE = [
  [0, .82, .2, .95, .56, -.1, 1], [0, -1.22, -1.3, .62, .4, 1.5, 0], [0, 1.02, -.75, 1.5, .5, 1.9, 1], [0, -.2, -.62, 2.3, .42, 2.6, 0],
  [1, -.9, .7, 1.75, .62, .1, 0], [1, .92, .72, 1.95, .62, -.1, 1], [1, -.95, -.75, 2.1, .6, 1.4, 0], [1, .9, -.8, 1.7, .55, -1.4, 1], [1, 1.0, .82, .8, .42, -.1, 1],
  [2, .98, -.86, .82, .3, 2.5, 0], [2, -.5, 1.22, 1.7, .5, .1, 0], [2, .35, .95, 2.05, .5, -.3, 1],
  [3, -.98, .84, .84, .32, .05, 0], [3, .95, 1.2, 1.75, .55, -.2, 1],
  [4, .98, .9, .84, .3, -.35, 1],
];
const TALL = [
  [0, .98, -.3, .95, .27, -.05, 1], [0, -.95, -.98, .7, .28, 1.4, 0], [0, .9, -.7, 1.6, .42, 1.9, 1],
  [1, -.8, .8, 1.8, .5, .1, 0], [1, .85, .75, 2.0, .5, -.1, 1], [1, -.85, -.8, 2.0, .5, 1.4, 0], [1, .85, -.85, 1.7, .45, -1.4, 1], [1, .9, .85, .85, .26, 0, 1],
  [2, -.95, .95, .84, .2, .1, 0],
  [3, .95, .95, .84, .2, -.1, 1],
  [4, -.95, .95, .84, .2, .1, 0],
];

const VERT = `#version 300 es
uniform vec3 pos,cam;uniform vec2 half_,turn,lens;out vec2 q;
void main(){
  vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=c;
  vec3 p=vec3(c*half_,0.);p.z=p.x*turn.y;p.x*=turn.x;p+=pos-cam;
  gl_Position=vec4(p.xy*lens,(p.z-.05)*.2,p.z);
}`;
const PHOTO = `#version 300 es
precision highp float;
uniform sampler2D img,dep;uniform vec3 eye,mist;uniform vec2 half_,crop,focus;uniform float relief,alpha,fog,edge,sky,round_;in vec2 q;out vec4 o;
vec2 at(vec2 p){return focus+vec2(p.x,-p.y)/half_*.5*crop;}
float S(vec2 p){return (1.-texture(dep,at(p)).r)*relief;}
void main(){
  vec2 p0=q*half_,r=(p0-eye.xy)/max(.08,-eye.z);
  if(edge<=0.){r/=1.+1.7*abs(r);p0-=r*relief*.5;} // prints: turn about the middle depth, and never look past the edge of the photograph
  float a=0.,b=relief,s;
  for(int i=1;i<=26;i++){s=relief*float(i)/26.;if(s>=S(p0+r*s)){b=s;break;}a=s;}
  for(int i=0;i<5;i++){s=.5*(a+b);if(s>=S(p0+r*s))b=s;else a=s;}
  vec2 uv=at(p0+r*b);vec3 c=texture(img,uv).rgb;
  float k=alpha;
  if(edge>0.){vec2 m=smoothstep(vec2(1.),vec2(1.-edge),abs(q));k*=m.x*m.y*mix(1.,1.-smoothstep(.45,1.,length(q)),round_);}
  else{vec2 w=fwidth(q),m=smoothstep(vec2(1.),1.-w*1.5,abs(q));k*=m.x*m.y;}
  if(sky>0.)k*=1.-smoothstep(.62,.9,min(c.r,min(c.g,c.b))+(.5-uv.y)*1.1);
  c=mix(c,mist,fog*mix(.75,1.,1.-texture(dep,uv).r));
  o=vec4(c*k,k);
}`;
const LEAF = `#version 300 es
precision highp float;
uniform sampler2D img;uniform vec3 mist;uniform float alpha,fog,blur,flip;in vec2 q;out vec4 o;
void main(){
  vec2 u=vec2(q.x*flip,-q.y)*.5+.5;vec4 c=vec4(0.);float n=0.;
  float lod=blur<=0.?0.:log2(1.+blur*420.);
  for(int i=0;i<13;i++){float f=float(i),r=sqrt(f/13.)*blur,t=f*2.4;vec2 v=u+vec2(cos(t),sin(t))*r;
    vec4 s=textureLod(img,v,max(lod,0.)+(blur<=0.?-1.:0.));
    if(v.x<0.||v.y<0.||v.x>1.||v.y>1.)s=vec4(0.);c+=s;n+=1.;if(blur<=0.)break;}
  if(blur<=0.){c=texture(img,u);n=1.;}
  c/=n;c.rgb=mix(c.rgb,mist*c.a,fog);o=c*alpha;
}`;
const VEIL = `#version 300 es
precision highp float;uniform vec4 tint;uniform float kind;in vec2 q;out vec4 o;
void main(){float a;
  if(kind<.5){vec2 d=abs(q)*vec2(1.25)-vec2(1.);a=exp(-9.*max(0.,length(max(d,-.18)+.18)))*step(0.,1.);} // soft shadow behind a print
  else if(kind<1.5)a=smoothstep(.62,-1.,q.x);                 // shade under words on the left
  else a=smoothstep(.35,-.95,q.y);                            // shade under words at the foot
  a*=tint.a;o=vec4(tint.rgb*a,a);}`;

let stop = null;
async function start() {
  const stage = document.querySelector('.stage'), canvas = stage.querySelector('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true });
  if (!gl) throw new Error('no WebGL 2');
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  if (force !== 'live' && /swiftshader|llvmpipe|basic render/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '')) throw new Error('no graphics hardware');
  const program = frag => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'shader');
    const at = new Map(), u = n => at.get(n) ?? (at.set(n, gl.getUniformLocation(p, n)), at.get(n));
    return { p, set: vals => { for (const [n, v] of Object.entries(vals)) { const l = u(n); if (l === null) continue; if (typeof v === 'number') gl.uniform1f(l, v); else gl['uniform' + v.length + 'fv'](l, v); } }, tex: (n, i) => gl.uniform1i(u(n), i) };
  };
  const P = program(PHOTO), L = program(LEAF), V = program(VEIL);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const texture = (src, mip, pre) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!pre);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    const wrap = pre ? gl.CLAMP_TO_EDGE : gl.MIRRORED_REPEAT;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mip) { gl.generateMipmap(gl.TEXTURE_2D); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4); }
    return t;
  };
  const load = async src => { const i = new Image(); i.src = src; await i.decode(); return i; };
  const beats = [...document.querySelectorAll('.journey .beat')], says = beats.map(b => b.querySelector('.say'));
  const photos = beats.map(() => null);
  async function photo(n) { // the same file the page shows, plus its depth map
    const img = beats[n].querySelector('figure img'); img.loading = 'eager'; await img.decode();
    const depth = await load(img.currentSrc.replace(/(-s)?\.webp(?=$|[?#])/, '-d.webp'));
    photos[n] = { img: texture(img, true), dep: texture(depth), aspect: img.naturalWidth / img.naturalHeight };
  }
  const [leaf] = await Promise.all([load('photos/juniper.webp').then(i => texture(i, true, true)), photo(0)]);

  let W = 0, H = 0, a = 1, tall = false, dpr = Math.min(devicePixelRatio || 1, 1.75), stops = [], raf = 0, last = 0, slow = 0, t = null;
  let world = [], leaves = [], line = [];
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  function measure() {
    const r = stage.getBoundingClientRect(); W = r.width; H = r.height; a = W / H; tall = a < .9;
    stops = beats.map(b => { const c = b.getBoundingClientRect(); return c.top + scrollY + (c.height - innerHeight) / 2; }); stops[0] = 0;
    const vh = 1 / LENS, vw = a / LENS; line = []; world = [];
    let cx = 0;
    const foot = e => e.getBoundingClientRect().bottom + scrollY, drop = tall ? Math.max(0, 2 * foot(says[0].querySelector('p')) / H - 1.14) : 0; // on phones, keep pictures clear of the words
    beats.forEach((b, i) => {
      const asp = photos[i]?.aspect || [1.26, 1.5, .668, .75, .75][i], z = i * GAP + 1; let x = 0, y = 0, hw, hh, o;
      if (i === 0) { hw = Math.max(vw * 1.42, .98); hh = hw / asp; y = (tall ? -.2 - drop : H < 620 ? -1.02 : -.12 - .5 * Math.max(0, a - 1.6)) * vh - hh * .3; if (y - hh > -vh * 1.12) y = -vh * 1.12 + hh; o = { relief: .3, edge: .16, sky: 0 }; }
      else if (i === 1) { hh = Math.max(vh * 1.3, vw * 1.3 / asp); hw = hh * asp; o = { relief: .34, edge: .3, focus: [tall ? .47 : .5, .5] }; }
      else {
        const side = b.classList.contains('right') ? 1 : -1;
        if (tall) { const low = Math.max(-.16, 1 - 2 * (says[i].offsetTop - 18) / H); hh = vh * (.95 - low) / 2; hw = Math.min(vw * .9, hh * asp); y = vh * (.95 + low) / 2; x = side * (vw * .9 - hw) * .5; }
        else { hh = vh * .87; hw = Math.min(hh * asp, vw * .44); x = side * vw * .49; }
        o = { relief: .15, edge: 0, side, print: 1 };
      }
      const box = hw / hh, crop = o.print ? .9 : .97; // trim to the frame, keep a margin for the camera to look round into
      o.crop = box < asp ? [crop * box / asp, crop] : [crop, crop * asp / box];
      line.push({ from: cx, to: cx + x });
      world.push({ i, x: cx + x, y, z, hw, hh, side: 0, focus: [.5, .5], ...o });
      cx += x;
    });
    leaves = (tall ? TALL : WIDE).map(([i, x, y, d, s, turn, flip]) => ({ x: mix(line[i].from, line[i].to, smooth(.7, 2.4, d)) + x * vw * d, y: (y - (i ? 0 : drop)) * vh * d, z: i * GAP + d, s: s * (tall ? 1 : Math.min(1.15, a / 1.6)), turn, flip }));
  }
  const where = () => { const y = scrollY; let i = 0; while (i < stops.length - 2 && y > stops[i + 1]) i++; return i + clamp((y - stops[i]) / (stops[i + 1] - stops[i]), 0, 1.6); };
  const paper = [.969, .98, .976];

  function draw() {
    const w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const end = beats.length - 1, n = Math.min(end, Math.floor(t)), u = t - n;
    // Linger where there are words to read, travel quickly between. After the last scene, step back from the table.
    const ease = u - .82 * Math.sin(2 * Math.PI * u) / (2 * Math.PI);
    const cz = t > end ? end * GAP - smooth(0, .6, t - end) * .34 : (n + ease) * GAP;
    const cx = (t > end ? line[end].from : mix(line[n].from, line[n].to, smooth(.12, .5, u))) + ptr.x * .035, cy = -ptr.y * .022 + (n === 0 ? smooth(0, .5, u) * (tall ? -.05 : -.09) : 0) * (1 - smooth(.5, .9, u));
    const lens = [LENS / a, LENS], cam = [cx, cy, cz], things = [];
    for (const p of world) if (photos[p.i]) things.push(p);
    for (const l of leaves) things.push(l);
    things.sort((p, q) => q.z - p.z);
    for (const o of things) {
      const d = o.z - cz; if (d < .08 || d > 3.4) continue;
      if (o.hw) {
        const far = 1 - smooth(o.i === 1 ? 2.5 : 1.75, o.i === 1 ? 3.3 : 2.75, d), alpha = far * smooth(o.print ? .12 : .16, o.print ? .42 : .55, d); if (alpha <= .002) continue;
        const ph = photos[o.i], ang = clamp((d - 1) * .34, -.12, .42) * -o.side, c = Math.cos(ang), s = Math.sin(ang);
        const rel = [cx - o.x, cy - o.y, -d], eye = [rel[0] * c + rel[2] * s, rel[1], -rel[0] * s + rel[2] * c];
        const place = { pos: [o.x, o.y, o.z], cam, lens, turn: [c, s] };
        if (o.print) { gl.useProgram(V.p); V.set({ ...place, pos: [o.x + .012, o.y - .035, o.z + .03], half_: [o.hw * 1.25, o.hh * 1.25], tint: [.08, .2, .22, .42 * alpha], kind: 0 }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
        gl.useProgram(P.p); P.tex('img', 0); P.tex('dep', 1);
        P.set({ ...place, eye, half_: [o.hw, o.hh], crop: o.crop, focus: o.focus, relief: o.relief, alpha, fog: smooth(1.1, 3, d) * .8, mist: paper, edge: o.edge, sky: o.sky || 0, round_: o.i === 1 ? smooth(1.15, 1.6, d) : 0 });
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ph.img); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, ph.dep); gl.activeTexture(gl.TEXTURE0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        if (o.i === 1) { // words sit on this one, so shade the photograph beneath them
          gl.useProgram(V.p); V.set({ pos: [cx, cy, cz + 1], cam, lens, turn: [1, 0], half_: [a / LENS, 1 / LENS], tint: [.045, .125, .115, .9 * smooth(1.5, 1.05, d) * alpha], kind: tall ? 2 : 1 }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      } else {
        const alpha = smooth(.1, .3, d) * (1 - smooth(2.3, 3.2, d)); if (alpha <= .002) continue;
        const ang = o.turn + (d - 1) * .05 * (o.flip ? 1 : -1), c = Math.cos(ang), s = Math.sin(ang);
        L.spin ||= 1; gl.useProgram(R.p); R.tex('img', 0);
        R.set({ pos: [o.x, o.y, o.z], cam, lens, spin: [c, s], half_: [o.s * 1.212, o.s], alpha, fog: smooth(1.2, 3.1, d) * .7, blur: d < .8 ? (.8 - d) * .045 : 0, mist: paper, flip: o.flip ? -1 : 1 });
        gl.bindTexture(gl.TEXTURE_2D, leaf); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
    says.forEach((el, i) => { const v = Math.abs(t - i), k = i === end && t > end ? 1 : 1 - smooth(i === 1 ? .16 : .2, i === 1 ? .27 : .34, v); el.style.opacity = k.toFixed(3); el.style.pointerEvents = k < .3 ? 'none' : ''; });
  }
  // Branches turn in the plane of the picture rather than about the vertical.
  const spinVert = VERT.replace('turn,lens', 'spin,lens').replace('vec3 p=vec3(c*half_,0.);p.z=p.x*turn.y;p.x*=turn.x;p+=pos-cam;', 'vec2 h=c*half_;vec3 p=vec3(h.x*spin.x-h.y*spin.y,h.x*spin.y+h.y*spin.x,0.)+pos-cam;');
  const R = (() => { const p = gl.createProgram(); for (const [type, src] of [[gl.VERTEX_SHADER, spinVert], [gl.FRAGMENT_SHADER, LEAF]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = n => gl.getUniformLocation(p, n), m = {}; return { p, tex: (n, i) => gl.uniform1i(m[n] ??= u(n), i), set: v => { for (const k in v) { const l = m[k] ??= u(k), x = v[k]; if (typeof x === 'number') gl.uniform1f(l, x); else gl['uniform' + x.length + 'fv'](l, x); } } }; })();

  function frame(now) {
    const dt = last ? Math.min(100, now - last) : 16, k = 1 - Math.exp(-dt / 130); last = now; let busy = false;
    const chase = (v, to, e) => { const n = v + (to - v) * k; if (Math.abs(to - n) < e) return to; busy = true; return n; };
    t = t === null ? where() : chase(t, where(), 3e-4); ptr.x = chase(ptr.x, ptr.tx, .004); ptr.y = chase(ptr.y, ptr.ty, .004);
    if (stage.getBoundingClientRect().bottom > 0) draw();
    slow = dt > 34 ? slow + 1 : Math.max(0, slow - 1); // sustained slow frames: draw fewer pixels
    if (slow > 10 && dpr > .7) { dpr = Math.max(.7, dpr * .8); slow = 0; }
    raf = busy ? requestAnimationFrame(frame) : 0; if (!raf) last = 0;
  }
  const wake = () => { if (!raf && root.classList.contains('live')) raf = requestAnimationFrame(frame); };
  const resize = () => { measure(); wake(); };
  const move = e => { ptr.tx = e.clientX / innerWidth * 2 - 1; ptr.ty = e.clientY / innerHeight * 2 - 1; wake(); };
  // A link reached with the keyboard must be on screen and readable.
  const focus = e => { const i = beats.findIndex(b => b.contains(e.target)); if (i >= 0 && Math.abs(where() - i) > .15) scrollTo({ top: stops[i], behavior: 'instant' }); };

  // Opening up the journey must not move someone who has already scrolled.
  const near = e => Math.abs(e.getBoundingClientRect().top), here = [...document.querySelectorAll('section[id]')].reduce((x, y) => near(y) < near(x) ? y : x), was = here.getBoundingClientRect().top;
  root.classList.add('live'); root.style.scrollBehavior = 'auto'; scrollBy(0, here.getBoundingClientRect().top - was); root.style.scrollBehavior = '';
  measure(); frame(performance.now());
  addEventListener('scroll', wake, { passive: true }); addEventListener('resize', resize); document.addEventListener('focusin', focus);
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) addEventListener('pointermove', move, { passive: true });
  const watch = new ResizeObserver(resize); watch.observe(document.querySelector('.journey')); document.fonts?.ready.then(resize);
  for (let i = 1; i < beats.length; i++) photo(i).then(() => { root.dataset.scenes = photos.filter(Boolean).length; resize(); }, () => {});
  stop = () => {
    root.classList.remove('live'); cancelAnimationFrame(raf); raf = 0; watch.disconnect(); says.forEach(s => s.removeAttribute('style'));
    removeEventListener('scroll', wake); removeEventListener('resize', resize); document.removeEventListener('focusin', focus); removeEventListener('pointermove', move); stop = null;
  };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); stop?.(); mode.hidden = true; });
}
const label = () => { mode.hidden = false; mode.textContent = stop ? 'Turn off the 3D' : 'Turn on the 3D'; };
const begin = () => start().then(label, e => { root.classList.remove('live'); root.dataset.still = e.message; });
mode.addEventListener('click', () => { if (stop) { stop(); label(); } else begin(); });
calm.addEventListener('change', () => { if (calm.matches) { stop?.(); label(); } });
const net = navigator.connection;
if (force === 'still' || (force !== 'live' && (calm.matches || net?.saveData || /2g/.test(net?.effectiveType || '')))) label(); else begin();
