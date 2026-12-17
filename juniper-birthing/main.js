// The page is complete as plain photographs. This gives each photograph real depth, so scrolling moves a camera
// into the scene: every photo has a depth map, and the shader finds what that camera would see from its new position.
const root = document.documentElement, mode = document.getElementById('mode');
const view = new URLSearchParams(location.search).get('view');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const still = why => { root.classList.remove('live'); root.dataset.still = why; mode.textContent = 'Walk through it'; mode.href = '?view=live'; };

// Camera for each stretch of the journey: [x, y, z] at the start and end. z moves toward the scene.
const MOVES = [
  [[-.01, -.04, -.22], [.01, .05, .26]], // starts at the photo itself, then over the ridges, sinking toward the trees
  [[0, .02, .02], [.02, .02, .46]],    // down the path
  [[-.05, 0, .17], [.04, .02, .01]],    // past the plate, then back
  [[.08, .02, .05], [-.05, .02, .28]], // sideways and in to the dough
];
const VERT = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D img,dep;uniform vec2 size,origin,scale,focus;uniform vec3 cam;uniform float alpha,shade,tall;out vec4 o;
vec2 at(vec2 p){return clamp(focus+p*scale,.001,.999);}
float Z(vec2 p){return 1./(.25+.75*texture(dep,at(p)).r);}
void main(){
  vec2 s=(gl_FragCoord.xy-origin)/size,q=vec2(s.x-.5,.5-s.y)*.94,p=q;
  float w0=1.,w1=.25,w,z; // step through inverse depth from near to far, then refine the hit
  for(int i=0;i<28;i++){w=mix(1.,.25,float(i)/27.);z=1./w;p=(cam.xy+q*(z-cam.z))/z;if(z>=Z(p)-.002){w1=w;break;}w0=w;}
  for(int i=0;i<5;i++){w=.5*(w0+w1);z=1./w;p=(cam.xy+q*(z-cam.z))/z;if(z>=Z(p))w1=w;else w0=w;}
  z=1./w1;p=(cam.xy+q*(z-cam.z))/z;
  vec3 c=texture(img,at(p)).rgb;
  float near=texture(dep,at(p)).r,a=clamp(alpha*1.7-(1.-near)*.7,0.,1.);a=a*a*(3.-2.*a); // what is close arrives first
  float side=smoothstep(.72,.16,s.x)*.9,foot=smoothstep(tall>.5?.76:.68,.05,s.y)*(tall>.5?.93:.84);
  if(shade>=0.)c=mix(c,vec3(.035,.07,.055),tall>.5?foot:mix(foot,side,shade));
  o=vec4(c*a,a);
}`;

function blocked() {
  if (view === 'still') return 'chosen';
  if (view === 'live') return '';
  if (calm) return 'reduced motion';
  // Ordinary wifi often reports 3g, so only 2g or an explicit data saver turns the 3D off.
  if (navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType)) return 'data saver';
  return '';
}

async function start() {
  const glc = document.createElement('canvas');
  const gl = glc.getContext('webgl2', { alpha: true, antialias: false });
  if (!gl) return still('no WebGL 2');
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  if (/swiftshader|llvmpipe|basic render/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '')) return still('no graphics hardware');
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'shader');
  gl.useProgram(prog); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const U = Object.fromEntries(['img', 'dep', 'size', 'origin', 'scale', 'focus', 'cam', 'alpha', 'shade', 'tall'].map(n => [n, gl.getUniformLocation(prog, n)]));
  gl.uniform1i(U.img, 0); gl.uniform1i(U.dep, 1);

  let dpr = Math.min(devicePixelRatio, 1.5);
  const texture = (src, mip) => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  };
  async function photo(img) { // the same file the page shows, plus its depth map
    img.loading = 'eager'; await img.decode();
    const depth = new Image(); depth.src = img.currentSrc.replace(/(-s)?\.webp$/, '-d.webp'); await depth.decode();
    const focus = getComputedStyle(img).objectPosition.split(' ').map(v => parseFloat(v) / 100);
    return { aspect: img.naturalWidth / img.naturalHeight, focus, img: texture(img, true), dep: texture(depth) };
  }
  function draw(ph, w, h, y, cam, alpha, shade) {
    const a = w / h, sx = Math.min(1, a / ph.aspect), sy = Math.min(1, ph.aspect / a); // same crop as object-fit: cover
    gl.viewport(0, y, w, h); gl.uniform2f(U.size, w, h); gl.uniform2f(U.origin, 0, y); gl.uniform2f(U.scale, sx, sy);
    gl.uniform2f(U.focus, mix(sx / 2, 1 - sx / 2, ph.focus[0]), mix(sy / 2, 1 - sy / 2, ph.focus[1]));
    gl.uniform3f(U.cam, ...cam); gl.uniform1f(U.alpha, alpha); gl.uniform1f(U.shade, shade); gl.uniform1f(U.tall, a < 0.9 ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ph.img); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, ph.dep);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  const journey = document.querySelector('.journey'), stage = journey.querySelector('canvas'), beats = [...journey.querySelectorAll('.beat')];
  const frames = [...document.querySelectorAll('.r figure, .end figure')].map(el => ({ el, img: el.querySelector('img'), end: !!el.closest('.end'), pos: null }));
  const scenes = beats.map(() => null), ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  let stops = [], vh = innerHeight, raf = 0, last = 0, slow = 0, pos = null;
  const top = el => el.getBoundingClientRect().top + scrollY;
  const measure = () => {
    vh = innerHeight; stops = beats.map(b => top(b) + (b.offsetHeight - vh) / 2);
    for (const f of frames) { f.top = top(f.el); f.h = f.el.offsetHeight; f.w = f.el.offsetWidth; }
  };
  const where = () => { // which photo the reader is at, as 0 to 3 and a bit past the last
    const y = scrollY; let i = 0; while (i < stops.length - 2 && y > stops[i + 1]) i++;
    return i + clamp((y - stops[i]) / (stops[i + 1] - stops[i]), 0, 1.5);
  };
  const paint = (canvas, cw, ch, fn) => {
    const w = Math.round(cw * dpr), h = Math.round(ch * dpr);
    if (glc.width < w) glc.width = w;
    if (glc.height < h) glc.height = h;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); fn(w, h, glc.height - h);
    const c = canvas.getContext('2d'); c.clearRect(0, 0, w, h); c.drawImage(glc, 0, 0, w, h, 0, 0, w, h);
  };
  function frame(time) {
    const dt = last ? Math.min(100, time - last) : 16, k = 1 - Math.exp(-dt / 120); last = time;
    let busy = false;
    const chase = (v, t, e) => { const n = v + (t - v) * k; if (Math.abs(t - n) < e) return t; busy = true; return n; };
    ptr.x = chase(ptr.x, ptr.tx, 0.004); ptr.y = chase(ptr.y, ptr.ty, 0.004);
    const y = scrollY, box = stage.getBoundingClientRect();
    if (box.bottom > 0 && box.top < vh) {
      pos = pos === null ? where() : chase(pos, where(), 3e-4);
      paint(stage, box.width, box.height, (w, h, o) => scenes.forEach((ph, i) => {
        const u = pos - i + 0.5, a = i ? smooth(-0.17, 0.17, u) : 1; // u runs 0 to 1 while this photo leads
        if (!ph || a <= 0 || (scenes[i + 1] && u > 1.17)) return;
        const [from, to] = MOVES[i], e = clamp(u, -0.2, 1.2), cam = from.map((v, n) => mix(v, to[n], e));
        if (i === 2 && h > w) cam[1] += 0.09; // phones: lift the plate clear of the words
        cam[0] += ptr.x * 0.018; cam[1] += ptr.y * 0.012;
        draw(ph, w, h, o, cam, a, i ? 1 : 0);
      }));
    }
    for (const f of frames) {
      if (f.top > y + vh * 2.2 || f.top + f.h < y - vh) continue;
      f.load ||= photo(f.img).then(ph => { f.ph = ph; f.canvas = document.createElement('canvas'); f.canvas.setAttribute('aria-hidden', 'true'); f.el.append(f.canvas); wake(); }, () => {});
      if (!f.ph || f.top > y + vh || f.top + f.h < y) continue;
      const t = (f.top + f.h / 2 - y - vh / 2) / ((vh + f.h) / 2); // 1 entering from below, 0 centred, -1 leaving
      f.pos = f.pos === null ? t : chase(f.pos, t, 5e-4);
      const cam = [ptr.x * 0.02 + (f.end ? 0 : f.pos * 0.03), f.pos * 0.05 + ptr.y * 0.015, (0.17 - f.pos * 0.12) * (f.end ? 1.4 : 1)];
      paint(f.canvas, f.w, f.h, (w, h, o) => draw(f.ph, w, h, o, cam, 1, -1));
    }
    // Sustained slow frames: draw fewer pixels.
    slow = dt > 36 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 12 && dpr > 0.75) { dpr = Math.max(0.75, dpr * 0.82); slow = 0; }
    root.dataset.dpr = dpr.toFixed(2);
    raf = busy ? requestAnimationFrame(frame) : 0; if (!raf) last = 0;
  }
  function wake() { if (!raf && root.classList.contains('live')) raf = requestAnimationFrame(frame); }

  scenes[0] = await photo(beats[0].querySelector('img'));
  // Opening up the journey must not move the reader.
  const near = e => Math.abs(e.getBoundingClientRect().top);
  const here = [...document.querySelectorAll('section[id]')].reduce((a, b) => near(b) < near(a) ? b : a), was = here.getBoundingClientRect().top;
  root.classList.add('live'); root.style.scrollBehavior = 'auto'; scrollBy(0, here.getBoundingClientRect().top - was); root.style.scrollBehavior = '';
  measure(); frame(performance.now());
  beats.slice(1).forEach((b, i) => photo(b.querySelector('img')).then(p => { scenes[i + 1] = p; root.dataset.scenes = scenes.filter(Boolean).length; wake(); }));
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', () => { measure(); wake(); });
  new ResizeObserver(() => { measure(); wake(); }).observe(document.querySelector('main'));
  if (!calm && matchMedia('(hover: hover) and (pointer: fine)').matches)
    addEventListener('pointermove', e => { ptr.tx = e.clientX / innerWidth * 2 - 1; ptr.ty = e.clientY / innerHeight * 2 - 1; wake(); }, { passive: true });
  glc.addEventListener('webglcontextlost', () => { still('graphics reset'); document.querySelectorAll('figure canvas').forEach(c => c.remove()); });
}

const why = blocked();
if (why) still(why); else start().catch(e => { console.error(e); still('could not start'); });
