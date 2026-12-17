import { status, upcoming } from './when.js';

// ---- hours and calendar (works with or without the graphics) ----
const root = document.documentElement, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const rows = list => list.map(e => {
  const li = document.createElement('li'), t = document.createElement('time'), b = document.createElement('b'), h = document.createElement('h3'), at = document.createElement('span'), p = document.createElement('p');
  t.dateTime = e.date.toISOString().slice(0, 10); b.textContent = e.date.getUTCDate();
  t.append(e.date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }), b);
  h.textContent = e.name; at.textContent = e.time; p.textContent = e.note;
  if (e.today) li.className = 'now';
  li.append(t, h, at, ...e.note ? [p] : []); return li;
});
const fill = () => {
  const s = status('downtown'), list = upcoming('downtown', 9);
  $$('.status').forEach(e => { e.textContent = s.text; });
  $$('.status-west').forEach(e => { e.textContent = status('west').text; });
  $('#tonight').textContent = list[0]?.today ? `Tonight: ${list[0].name}${list[0].time && ', ' + list[0].time}` : s.open === true ? 'Nothing booked tonight, so grab the good couch.' : '';
  $('#events').replaceChildren(...rows(list)); $('#events-west').replaceChildren(...rows(upcoming('west', 5)));
};
fill(); setInterval(fill, 60000);

// The bar up top turns solid over the colored sections, and leaves the logo to the landing
{
  const bar = $('header'), walk = $('.walk'), home = $('.landing');
  const set = () => {
    const w = walk.getBoundingClientRect(), h = home.getBoundingClientRect();
    bar.classList.toggle('solid', w.top > 40 || w.bottom < 60 || $('.menu').getBoundingClientRect().top < 0); bar.classList.toggle('home', Math.abs(h.top) < innerHeight * .4);
  };
  addEventListener('scroll', set, { passive: true }); set();
}

// Posters: drag with a mouse; touch and keyboard already scroll
{
  const s = $('.strip'); let x = null;
  s.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { x = e.clientX; s.setPointerCapture(e.pointerId); } });
  s.addEventListener('pointermove', e => { if (x !== null) { s.scrollLeft -= e.clientX - x; x = e.clientX; } });
  for (const n of ['pointerup', 'pointercancel']) s.addEventListener(n, () => { x = null; });
}

// ---- the walk: up to West, down to Downtown ----
// Each photo has a depth map, so a camera can move into it. Three of them have an opening (the top of West's stairs, the
// door glass, the doorway at the foot of Downtown's stairs) that the camera passes through into the next photo. The last one has a mirror ball, which is
// drawn live from then on: every tile reflects a photo of the lounge, and the dots on the wall are where tiles throw light.
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const view = new URLSearchParams(location.search).get('view'), mode = $('#mode');
const still = why => { root.classList.remove('live'); root.dataset.still = why; mode.textContent = 'See it in motion'; mode.href = '?view=live'; };

// Where things sit in their photos, as fractions of the picture
const SUMMIT = { x: .27, y: .33, w: .3, h: .2 }, GLASS = { x: .48, y: .689, w: .2, h: .37 }, DOORWAY = { x: .535, y: .935, w: .3, h: .13 }, BALL = { x: .4331, y: .1638, r: .0385 };

const VERT = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;
const PHOTO = `#version 300 es
precision highp float;
uniform sampler2D img,dep;uniform vec2 size,scale,focus;uniform vec3 cam;uniform vec4 gate;uniform vec2 relief;uniform float alpha,shade,tall;out vec4 o;
vec2 at(vec2 p){return clamp(focus+p*scale,.001,.999);}
float Z(vec2 p){return 1./(.25+.75*(relief.x+relief.y*texture(dep,at(p)).r));}
void main(){
  vec2 s=gl_FragCoord.xy/size,q=vec2(s.x-.5,.5-s.y)*.94,p=q;
  float a0=1./max(1.,cam.z+.06),w0=a0,w1=.25,w,z; // step through inverse depth from near to far, then refine the hit
  for(int i=0;i<28;i++){w=mix(a0,.25,float(i)/27.);z=1./w;p=(cam.xy+q*(z-cam.z))/z;if(z>=Z(p)-.002){w1=w;break;}w0=w;}
  for(int i=0;i<5;i++){w=.5*(w0+w1);z=1./w;p=(cam.xy+q*(z-cam.z))/z;if(z>=Z(p))w1=w;else w0=w;}
  z=1./w1;p=(cam.xy+q*(z-cam.z))/z;
  vec3 c=texture(img,at(p)).rgb;
  float near=texture(dep,at(p)).r,a=clamp(alpha*2.6-(1.-near)*1.6,0.,1.);a=a*a*(3.-2.*a); // what is close arrives first
  vec2 g=vec2(s.x,1.-s.y),e=(gate.zw-gate.xy)*.04+.0005;
  g=smoothstep(gate.xy,gate.xy+e,g)*(1.-smoothstep(gate.zw-e,gate.zw,g));a*=g.x*g.y;
  float foot=smoothstep(tall>.5?.72:.66,.04,s.y)*.93,side=tall>.5?1.:smoothstep(.74,.34,s.x);
  c=mix(c,vec3(.071,.051,.063),foot*side*shade);
  o=vec4(c*a,a);
}`;
const MIRROR = `#version 300 es
precision highp float;
uniform sampler2D env;uniform vec2 size,at;uniform float rad,spin,wall,throwing,calmLeft;uniform vec3 col[3];out vec4 o;
const float PI=3.14159265,ROWS=26.;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
// which tile a direction lands on: xy is the place within the tile, zw is the tile's own address
vec4 tile(vec3 n,out float lat,out float lon){
  float v=(asin(clamp(n.y,-1.,1.))/PI+.5)*ROWS,row=min(floor(v),ROWS-1.);lat=((row+.5)/ROWS-.5)*PI;
  float cols=max(4.,floor(2.*ROWS*cos(lat))),u=fract((atan(n.x,n.z)+spin)/(2.*PI))*cols,c=floor(u);
  lon=(c+.5)/cols*2.*PI-spin;return vec4(fract(u)-.5,fract(v)-.5,c,row);
}
void main(){
  vec3 L[3];L[0]=normalize(vec3(-.75,.55,.8));L[1]=normalize(vec3(.95,.15,.75));L[2]=normalize(vec3(.1,-.8,.9));
  float unit=min(size.x,size.y),lat,lon;vec2 px=gl_FragCoord.xy-at;
  vec3 c=vec3(0),d=normalize(vec3(px/unit,-.62)); // d points from the ball to this spot on the wall behind it
  float far=dot(px,px)/(unit*unit);
  for(int i=0;i<3;i++){
    vec4 t=tile(normalize(L[i]+d),lat,lon);float h=hash(t.zw);
    c+=col[i]*smoothstep(.5,.85,cos(lat))*smoothstep(.40,.22,length(t.xy*vec2(1.,1.15)+(h-.5)*.12))*(.25+.75*h)*.62/(1.+1.5*far);
  }
  c*=throwing*mix(1.,calmLeft,smoothstep(.62,.45,gl_FragCoord.x/size.x));
  c+=(vec3(.071,.051,.063)+(col[0]*.05+col[1]*.04)/(1.+9.*far))*wall;float a=wall;
  if(rad>0.){
    c=mix(c,vec3(.25,.2,.2),smoothstep(1.6,.6,abs(px.x))*step(rad,px.y)*wall); // the cord it hangs from
    float r=length(px)/rad,inside=smoothstep(1.,1.-2./rad,r);
    if(inside>0.){
      vec3 n=vec3(px/rad,sqrt(max(0.,1.-r*r)));vec4 t=tile(n,lat,lon);float h=hash(t.zw),h2=hash(t.wz+7.);
      lat+=(h-.5)*.09;lon+=(h2-.5)*.09; // no two tiles are glued on quite straight
      vec3 f=vec3(sin(lon)*cos(lat),sin(lat),cos(lon)*cos(lat)),R=normalize(2.*f.z*f-vec3(0,0,1)+vec3(t.xy*.10,0));
      vec2 uv=vec2(.5-atan(R.x,R.z)/(2.*PI),.5-asin(clamp(R.y,-1.,1.))/PI*.9);
      vec3 m=textureLod(env,uv,3.5).rgb;m=m*m*2.1+.02;
      for(int i=0;i<3;i++){float g=max(dot(R,L[i]),0.);m+=col[i]*(pow(g,90.)*5.+pow(g,9.)*.34);}
      m*=(.55+.45*n.z)*(.75+.5*h)*mix(1.,.12,smoothstep(.43,.48,max(abs(t.x),abs(t.y))));
      c=mix(c,1.-exp(-m*1.5),inside);a=max(a,inside);
    }
  }
  o=vec4(c,a);
}`;

async function start() {
  const canvas = $('.stage canvas'), gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) return still('no WebGL 2');
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  if (view !== 'live' && /swiftshader|llvmpipe|basic render/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '')) return still('no graphics hardware');
  const program = (frag, names) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      gl.attachShader(p, s);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'shader');
    return { p, u: Object.fromEntries(names.map(n => [n, gl.getUniformLocation(p, n)])) };
  };
  const photoP = program(PHOTO, ['img', 'dep', 'size', 'scale', 'focus', 'cam', 'relief', 'gate', 'alpha', 'shade', 'tall']);
  const ballP = program(MIRROR, ['env', 'size', 'at', 'rad', 'spin', 'wall', 'throwing', 'calmLeft', 'col']);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const texture = src => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  };
  async function load(img) {
    const relief = img.closest('#climb') ? [.28, .4] : [0, 1]; // the long staircase is kept shallow so its steps do not tear
    img.loading = 'eager'; await img.decode();
    const d = new Image(); d.src = img.currentSrc.replace(/(-s)?\.webp$/, '-d.webp'); await d.decode();
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(d, 0, 0, 64, 64);
    const zAt = (u, v) => 1 / (.25 + .75 * (relief[0] + relief[1] * x.getImageData(clamp(u) * 63 | 0, clamp(v) * 63 | 0, 1, 1).data[0] / 255));
    return { aspect: img.naturalWidth / img.naturalHeight, img: texture(img), dep: texture(d), zAt, relief };
  }

  const FIRST = -3, stopsAt = $$('.walk > section'), names = ['headlights', 'copper', 'climb', 'downtown', 'stairs', 'lounge', 'bar', 'stagelight'], scenes = {};
  const says = stopsAt.flatMap((b, i) => b.matches('.beat') ? [[b.querySelector('.say'), i + FIRST]] : []);
  says.push([$('.way.up'), 0], [$('.way.dn'), 0], [$('.floor'), 0]);
  const menu = $('.menu'), walk = $('.walk');
  let W = 1, H = 1, dpr = Math.min(devicePixelRatio, 1.5), stops = [], menuTop = 0;
  let raf = 0, last = 0, slow = 0, pos = null, spin = 0, speed = 0, spinning = true, ball = { x: 0, y: 0, r: 0 }, held = null;
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  const hex = s => s.split(' ').flatMap(c => [0, 2, 4].map(i => (parseInt(c.slice(i, i + 2), 16) / 255) ** 1.6));
  const HOUSE = hex('ffbe6e a25cff ff4f9e'); let want = HOUSE, col = [...HOUSE];

  const measure = () => {
    const top = e => e.getBoundingClientRect().top + scrollY;
    W = canvas.clientWidth; H = canvas.clientHeight; menuTop = top(menu);
    stops = stopsAt.map(b => b === menu ? menuTop : top(b) + (b.offsetHeight - innerHeight) / 2);
    const w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  };
  const where = () => { // 0 is the landing. -1 to -3 climb to West, 1 to 5 go down to Downtown, 6 is the menu
    const y = scrollY; let i = 0; while (i < stops.length - 2 && y > stops[i + 1]) i++;
    return FIRST + i + clamp((y - stops[i]) / (stops[i + 1] - stops[i]));
  };

  // The part of a photo that fills the screen. look: where in the photo to aim. span: at most this much of its height.
  const frameOf = (ph, look, span = 1) => {
    const a = W / H; let sx = Math.min(1, a / ph.aspect), sy = Math.min(1, ph.aspect / a);
    if (sy > span) { sx *= span / sy; sy = span; }
    return { sx, sy, fx: mix(sx / 2, 1 - sx / 2, look[0]), fy: mix(sy / 2, 1 - sy / 2, look[1]) };
  };
  const OPEN = [-1, -1, 2, 2];
  function draw(ph, f, cam, { alpha = 1, shade = 0, gate = OPEN } = {}) {
    const { p, u } = photoP; gl.useProgram(p);
    gl.uniform1i(u.img, 0); gl.uniform1i(u.dep, 1); gl.uniform2f(u.size, canvas.width, canvas.height); gl.uniform2f(u.scale, f.sx, f.sy); gl.uniform2f(u.focus, f.fx, f.fy);
    gl.uniform3f(u.cam, ...cam); gl.uniform2f(u.relief, ...ph.relief); gl.uniform4f(u.gate, ...gate); gl.uniform1f(u.alpha, alpha); gl.uniform1f(u.shade, shade); gl.uniform1f(u.tall, W / H < .9 ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ph.img); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, ph.dep);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // Move the camera so the thing at (x, y) in the photo grows by `grow` and slides to `to` on screen as t runs 0 to 1.
  const approach = (ph, f, x, y, grow, to, t, sway) => {
    const z = ph.zAt(x, y), k = grow ** t, cz = z * (1 - 1 / k), px = (x - f.fx) / f.sx, py = (y - f.fy) / f.sy;
    const qx = mix(px, to[0], t) + sway[0] * (1 - t), qy = mix(py, to[1], t) + sway[1] * (1 - t);
    return { cam: [px * z - qx * (z - cz), py * z - qy * (z - cz), cz], qx, qy, k };
  };
  const through = (ph, f, g, t, sway) => {
    const hx = g.w / 2 / f.sx, hy = g.h / 2 / f.sy, m = approach(ph, f, g.x, g.y, .6 / Math.min(hx, hy), [0, 0], t, sway), s = v => v / .94 + .5;
    return { cam: m.cam, gate: [s(m.qx - hx * m.k), s(m.qy - hy * m.k), s(m.qx + hx * m.k), s(m.qy + hy * m.k)] };
  };

  function frame(time) {
    const dt = last ? Math.min(100, time - last) : 16, k = 1 - Math.exp(-dt / 130); last = time;
    let busy = false;
    const chase = (v, t, e) => { const n = v + (t - v) * k; if (Math.abs(t - n) < e) return t; busy = true; return n; };
    const span = walk.getBoundingClientRect();
    if (span.bottom < 0 || span.top > innerHeight) { raf = 0; last = 0; return; }
    ptr.x = chase(ptr.x, ptr.tx, .004); ptr.y = chase(ptr.y, ptr.ty, .004);
    const before = pos; pos = pos === null ? where() : chase(pos, where(), 3e-4);
    const sway = [-ptr.x * .012, -ptr.y * .009], tall = W / H < .9, lit = i => smooth(.5, .12, Math.abs(pos - i));
    const { climb, copper, headlights, downtown: door, stairs, lounge, bar, stagelight: stage } = scenes;
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(.071, .051, .063, 1); gl.clear(gl.COLOR_BUFFER_BIT);

    // the landing: West's stairs above the seam, Downtown's door below it, and the seam moves with the page
    const seam = .5 + (stops[-FIRST] - scrollY) / H, up = -pos, open = smooth(0, .8, Math.abs(pos));

    // up past the dragon and in at the top of the stairs
    const t0 = smooth(1.12, 1.86, up);
    if (climb && seam > 0 && t0 < 1) {
      const f = frameOf(climb, [tall ? .3 : .5, mix(.47, .42, open)], tall ? .8 : 1), m = through(climb, f, SUMMIT, t0, sway);
      m.cam[2] += mix(-.05, .16, smooth(0, 1.1, up)) * (1 - t0);
      draw(climb, f, m.cam, { gate: [-1, -1, 2, seam < 1 ? seam : 2], shade: lit(-1) });
      if (copper && t0 > .4) draw(copper, frameOf(copper, [.4, .5]), [0, 0, -.4 * (1 - t0)], { gate: m.gate, alpha: smooth(.4, .72, t0) });
    }
    if (copper && t0 >= 1 && up < 2.72) {
      const t = smooth(1.85, 2.75, up); draw(copper, frameOf(copper, [tall ? mix(.3, .62, t) : .5, .5]), [mix(0, .06, t) - sway[0] * 2, -sway[1] * 2, mix(0, .5, t)], { shade: lit(-2) });
    }
    if (headlights && up > 2.3) {
      const t = smooth(2.3, 3.4, up); draw(headlights, frameOf(headlights, [.52, .5]), [-sway[0] * 2.5, mix(.05, 0, t) - sway[1] * 2.5, mix(-.15, .3, t)], { alpha: smooth(2.33, 2.67, up), shade: lit(-3) });
    }

    // through the glass and down the stairs
    const t1 = smooth(1.12, 1.82, pos), t2 = smooth(2.45, 2.95, pos);
    if (door && seam < 1 && t1 < 1) {
      const f = frameOf(door, [.5, mix(.39, .42, open)], tall ? .8 : 1), m = through(door, f, GLASS, t1, sway);
      m.cam[2] += mix(-.05, .1, smooth(0, 1, pos)) * (1 - t1);
      draw(door, f, m.cam, { gate: [-1, seam > 0 ? seam : -1, 2, 2], shade: lit(1) });
      if (stairs && t1 > .25) draw(stairs, frameOf(stairs, [.55, 0], .62), [0, 0, -.5 * (1 - t1)], { gate: m.gate, alpha: smooth(.25, .6, t1) });
    }
    if (stairs && pos > 1 && t1 >= 1 && t2 < 1) {
      const f = frameOf(stairs, [.55, smooth(1.78, 2.6, pos)], .62), m = through(stairs, f, DOORWAY, t2, sway);
      draw(stairs, f, m.cam, { shade: lit(2) * .6 });
      if (lounge && t2 > .1) draw(lounge, frameOf(lounge, [tall ? .42 : .5, .5]), [0, 0, -.3 * (1 - t2)], { gate: m.gate, alpha: smooth(.1, .5, t2) });
    }
    if (lounge && pos > 2 && t2 >= 1 && pos < 3.72) {
      const t = smooth(2.95, 3.75, pos);
      draw(lounge, frameOf(lounge, [tall ? mix(.42, .62, t) : .5, .5]), [mix(0, .05, t) - sway[0] * 2, -sway[1] * 2, mix(0, .55, t)], { shade: lit(3) });
    }
    if (bar && pos > 3.3 && pos < 4.72) {
      const t = clamp((pos - 3.3) / 1.4);
      draw(bar, frameOf(bar, [.4, .42], .9), [mix(-.06, .04, t) - sway[0] * 2, -sway[1] * 2, mix(-.1, .5, t)], { alpha: smooth(3.33, 3.67, pos), shade: lit(4) });
    }

    // the room with the ball
    ball.r = 0;
    if (stage && pos > 4.3) {
      const t = smooth(5.18, 5.96, pos), f = frameOf(stage, [tall ? .36 : .5, .3], .94), r0 = BALL.r / f.sx / .94 * W;
      const R = tall ? W * .29 : Math.min(W * .17, H * .33), to = tall ? [0, -.235] : [.265, -.03];
      const m = approach(stage, f, BALL.x, BALL.y, R / r0, to, t, sway), wall = smooth(5.35, 5.9, pos), arrive = smooth(4.33, 4.67, pos);
      const past = tall ? Math.max(0, scrollY - menuTop) : 0; // on phones the ball leaves with the scroll so the menu stays readable
      ball = { x: (m.qx / .94 + .5) * W, y: (m.qy / .94 + .5) * H - past, r: r0 * m.k };
      if (wall < 1) draw(stage, f, m.cam, { alpha: arrive, shade: lit(5) });

      if (!held) speed += ((spinning ? .28 : 0) - speed) * (1 - Math.exp(-dt / 900));
      if (!spinning && Math.abs(speed) < .01) speed = 0;
      spin += speed * dt / 1000 + (spinning && before !== null ? (pos - before) * 1.2 : 0); if (speed) busy = true;
      col = col.map((v, i) => chase(v, want[i], .004));
      const { p, u } = ballP; gl.useProgram(p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, (lounge || stage).img);
      gl.uniform1i(u.env, 0); gl.uniform2f(u.size, canvas.width, canvas.height); gl.uniform2f(u.at, ball.x * dpr, canvas.height - ball.y * dpr);
      gl.uniform1f(u.rad, arrive < .9 ? 0 : ball.r * dpr); gl.uniform1f(u.spin, spin % (2 * Math.PI)); gl.uniform1f(u.wall, wall);
      gl.uniform1f(u.throwing, smooth(4.75, 5.2, pos) * mix(.55, 1, wall)); gl.uniform1f(u.calmLeft, tall ? .42 : .34); gl.uniform3fv(u.col, col);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    slow = dt > 36 ? slow + 1 : Math.max(0, slow - 1); // sustained slow frames: draw fewer pixels
    if (slow > 12 && dpr > .7) { dpr = Math.max(.7, dpr * .82); slow = 0; measure(); busy = true; }
    says.forEach(([e, at]) => { e.style.opacity = smooth(.31, .2, Math.abs(pos - at)); }); // words leave before they reach the top bar
    root.dataset.pos = pos.toFixed(2); root.dataset.dpr = dpr.toFixed(2);
    raf = busy ? requestAnimationFrame(frame) : 0; if (!raf) last = 0;
  }
  const wake = () => { if (!raf && root.classList.contains('live')) raf = requestAnimationFrame(frame); };

  const bring = async n => { scenes[n] = await load($(`#${n} > img`)); root.dataset.scenes = Object.keys(scenes).length; };
  await Promise.all([bring('climb'), bring('downtown')]);
  const near = e => Math.abs(e.getBoundingClientRect().top); // opening up the walk must not move the reader
  const here = $$('section[id]').reduce((a, b) => near(b) < near(a) ? b : a), was = here.getBoundingClientRect().top;
  root.classList.add('live'); scrollBy({ top: here.getBoundingClientRect().top - was, behavior: 'instant' });
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' }); // the taller layout cancels the browser's own jump
  measure(); frame(performance.now());

  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', () => { measure(); wake(); });
  new ResizeObserver(() => { measure(); wake(); }).observe($('main'));
  if (matchMedia('(hover: hover) and (pointer: fine)').matches)
    addEventListener('pointermove', e => { ptr.tx = e.clientX / innerWidth * 2 - 1; ptr.ty = e.clientY / innerHeight * 2 - 1; wake(); }, { passive: true });

  // Give the ball a push
  const hit = e => { const b = canvas.getBoundingClientRect(); return ball.r > 40 && !e.target.closest?.('a,button') && Math.hypot(e.clientX - b.left - ball.x, e.clientY - b.top - ball.y) < ball.r; };
  walk.addEventListener('pointerdown', e => { if (hit(e)) { held = { x: e.clientX, t: e.timeStamp }; if (e.pointerType === 'mouse') e.preventDefault(); } });
  addEventListener('pointermove', e => {
    if (!held) { walk.style.cursor = ball.r > 40 && hit(e) ? 'grab' : ''; return; }
    const d = (e.clientX - held.x) / Math.max(40, ball.r), dt = Math.max(8, e.timeStamp - held.t);
    spin -= d; speed = clamp(-d / dt * 1000, -9, 9); held = { x: e.clientX, t: e.timeStamp }; wake();
  }, { passive: true });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { held = null; wake(); });
  const stop = $('#spin'); stop.hidden = false;
  stop.addEventListener('click', () => { spinning = !spinning; if (!spinning) speed = 0; stop.textContent = spinning ? 'Stop the ball' : 'Spin the ball'; wake(); });

  const picks = $$('#elixirs button');
  for (const b of picks) {
    b.setAttribute('aria-pressed', 'false'); b.style.setProperty('--pick', '#' + b.dataset.c.split(' ')[0]);
    b.addEventListener('click', () => {
      const off = b.getAttribute('aria-pressed') === 'true';
      picks.forEach(x => x.setAttribute('aria-pressed', String(x === b && !off)));
      want = off ? HOUSE : hex(b.dataset.c); if (spinning) speed = 2.6; wake();
    });
  }

  canvas.addEventListener('webglcontextlost', () => { still('graphics reset'); stop.hidden = true; });
  for (const n of names) if (!scenes[n]) bring(n).then(wake, () => { still('a photo did not load'); stop.hidden = true; });
}

const net = navigator.connection;
const why = view === 'still' ? 'chosen' : view === 'live' ? '' : matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced motion' : net?.saveData || /2g|3g/.test(net?.effectiveType) ? 'data saver' : '';
if (why) still(why); else start().catch(e => { console.error(e); still('could not start'); });
