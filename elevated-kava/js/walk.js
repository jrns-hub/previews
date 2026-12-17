// Ties scrolling, the pointer and the menu to the 3D walk. journey.js decides what gets drawn.
import { clamp, follow, ramp } from './math.js';
import { createPhotoLayer } from './photo-layer.js';
import { MirrorBall } from './mirror-ball.js';
import { RenderQuality } from './render-quality.js';
import { STOP, drawJourney } from './journey.js';
import { isSoftwareRendered } from './webgl.js';

const CEILING = [0.071, 0.051, 0.063, 1];
const FOLLOW_MS = 130; // how far the camera trails behind the scroll wheel
const FIRST_FRAME_MS = 16;
const LONGEST_FRAME_MS = 100; // after a stall, carry on from where we were and do not leap
const SWAY = { x: 0.012, y: 0.009 };
const CAPTION_FADE = [0.31, 0.2]; // words are gone before they reach the top bar

// This staircase is long and steep. At full depth its steps tear apart as the camera climbs.
const SHALLOW_RELIEF = { flattest: 0.28, deepest: 0.68 };

const page = document.documentElement;
const walk = document.querySelector('.walk');
const canvas = walk.querySelector('canvas');
const sections = [...walk.querySelectorAll(':scope > section')];
const scenes = sections.filter(section => section.matches('.scene'));
const menu = document.querySelector('#menu');

const toCamelCase = id => id.replace(/-(\w)/g, (_, letter) => letter.toUpperCase());
const pageTop = element => element.getBoundingClientRect().top + scrollY;

/** The page shows the photo as taken. The walk needs one without the ball, because it hangs a live one there. */
function emptyStage() {
  const image = new Image();
  image.src = 'img/stage-empty.webp';
  return image;
}

/** Adding the long scroll gaps makes the page taller. Keep whatever the reader was looking at where it was. */
function switchToLiveLayout() {
  const distance = element => Math.abs(element.getBoundingClientRect().top);
  const reading = [...document.querySelectorAll('main section[id]')].reduce((a, b) => (distance(b) < distance(a) ? b : a));
  const before = reading.getBoundingClientRect().top;

  page.classList.add('live');
  const linkedSection = location.hash && document.getElementById(location.hash.slice(1));
  if (linkedSection) linkedSection.scrollIntoView({ behavior: 'instant' });
  else scrollBy({ top: reading.getBoundingClientRect().top - before, behavior: 'instant' });
}

/** Resolves once the walk is running. `onGiveUp` is called with a reason if it has to stop later. */
export async function startWalk({ onGiveUp }) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL 2 is not available');

  const photoLayer = createPhotoLayer(gl);
  const ball = new MirrorBall(gl);
  const quality = new RenderQuality({ softwareRendered: isSoftwareRendered(gl) });
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const photos = {};
  const pointer = { x: 0, y: 0 };
  const pointerTarget = { x: 0, y: 0 };
  const screen = { width: 1, height: 1, aspect: 1, isPortrait: false, pixelRatio: 1 };
  let stops = [];
  let position = null;
  let frameRequest = 0;
  let lastFrameTime = 0;

  function measure() {
    screen.width = canvas.clientWidth;
    screen.height = canvas.clientHeight;
    screen.aspect = screen.width / screen.height;
    screen.isPortrait = screen.aspect < 1;
    screen.pixelRatio = quality.pixelRatio;
    canvas.width = Math.round(screen.width * screen.pixelRatio);
    canvas.height = Math.round(screen.height * screen.pixelRatio);

    // A scene is "reached" when it is centered on screen, the menu when its top is at the top
    stops = sections.map(section => (section === menu ? pageTop(menu) : pageTop(section) + (section.offsetHeight - innerHeight) / 2));
  }

  function scrollPosition() {
    const passed = stops.findLastIndex(stop => scrollY >= stop);
    const from = clamp(passed, 0, stops.length - 2);
    return STOP.baboon + from + clamp((scrollY - stops[from]) / (stops[from + 1] - stops[from]));
  }

  function fadeCaptions() {
    for (const section of sections) {
      const nearness = ramp(CAPTION_FADE, Math.abs(position - STOP[toCamelCase(section.id)]));
      for (const caption of section.querySelectorAll('[data-caption]')) caption.style.opacity = nearness;
    }
  }

  function drawFrame(time) {
    frameRequest = 0;
    const { top, bottom } = walk.getBoundingClientRect();
    if (bottom < 0 || top > innerHeight) {
      lastFrameTime = 0;
      return;
    }

    const elapsed = lastFrameTime ? Math.min(LONGEST_FRAME_MS, time - lastFrameTime) : FIRST_FRAME_MS;
    const resized = lastFrameTime > 0 && quality.record(time - lastFrameTime);
    lastFrameTime = time;
    if (quality.isHopeless) return stop('this device cannot keep up');
    if (resized) measure();

    const target = scrollPosition();
    const previous = position ?? target;
    position = follow(previous, target, elapsed, FOLLOW_MS, 0.0003);
    pointer.x = follow(pointer.x, pointerTarget.x, elapsed, FOLLOW_MS, 0.004);
    pointer.y = follow(pointer.y, pointerTarget.y, elapsed, FOLLOW_MS, 0.004);
    ball.advance(elapsed, position - previous);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(...CEILING);
    gl.clear(gl.COLOR_BUFFER_BIT);
    drawJourney({
      position, screen, photos, ball,
      paint: photoLayer.draw,
      sway: { x: -pointer.x * SWAY.x, y: -pointer.y * SWAY.y },
      seam: 0.5 + (stops[sections.findIndex(section => section.id === 'landing')] - scrollY) / screen.height,
      scrolledIntoMenu: Math.max(0, scrollY - stops.at(-1)),
    });
    fadeCaptions();

    const settled = position === target && pointer.x === pointerTarget.x && pointer.y === pointerTarget.y && !ball.isMoving;
    if (settled) lastFrameTime = 0;
    else requestFrame();
  }

  function requestFrame() {
    if (!frameRequest && page.classList.contains('live')) frameRequest = requestAnimationFrame(drawFrame);
  }

  function stop(reason) {
    page.classList.remove('live');
    for (const caption of walk.querySelectorAll('[data-caption]')) caption.style.opacity = '';
    onGiveUp(reason);
  }

  // Until a scene is ready its plain photo stays on the page, so a slow or failed download never leaves a hole
  async function loadScene(scene) {
    const image = scene.id === 'stage' ? emptyStage() : scene.querySelector('img');
    const relief = scene.id === 'dragon-stairs' ? SHALLOW_RELIEF : undefined;
    photos[toCamelCase(scene.id)] = await photoLayer.load(image, relief);
    scene.classList.add('ready');
  }

  function loadRemainingScenes() {
    const nearestFirst = scenes
      .filter(scene => !scene.classList.contains('ready'))
      .sort((a, b) => Math.abs(STOP[toCamelCase(a.id)]) - Math.abs(STOP[toCamelCase(b.id)]));
    for (const scene of nearestFirst) {
      loadScene(scene).then(requestFrame, error => console.warn(`Showing ${scene.id} as a flat photo.`, error));
    }
  }

  function listenToPointer() {
    const spotOnCanvas = event => {
      const { left, top } = canvas.getBoundingClientRect();
      return [event.clientX - left, event.clientY - top];
    };
    const canGrab = event => !event.target.closest?.('a, button') && ball.isUnder(...spotOnCanvas(event));

    walk.addEventListener('pointerdown', event => {
      if (!canGrab(event)) return;
      ball.grab(event.clientX, event.timeStamp);
      if (event.pointerType === 'mouse') event.preventDefault(); // or the drag selects text
    });
    addEventListener('pointermove', event => {
      if (event.pointerType === 'mouse') {
        pointerTarget.x = event.clientX / innerWidth * 2 - 1;
        pointerTarget.y = event.clientY / innerHeight * 2 - 1;
        walk.style.cursor = canGrab(event) ? 'grab' : '';
      }
      if (ball.isHeld) ball.dragTo(event.clientX, event.timeStamp);
      requestFrame();
    }, { passive: true });
    for (const ending of ['pointerup', 'pointercancel']) {
      addEventListener(ending, () => {
        ball.release();
        requestFrame();
      });
    }
  }

  function connectMenu() {
    const spinButton = document.querySelector('#spin');
    spinButton.hidden = false;
    spinButton.addEventListener('click', () => {
      ball.toggleSpin();
      spinButton.textContent = ball.spinning ? 'Stop the ball' : 'Spin the ball';
      requestFrame();
    });

    const elixirs = [...document.querySelectorAll('#elixirs button')];
    for (const elixir of elixirs) {
      const lights = elixir.dataset.lights.split(' ');
      elixir.style.setProperty('--picked', lights[0]);
      elixir.setAttribute('aria-pressed', 'false');
      elixir.addEventListener('click', () => {
        const picked = elixir.getAttribute('aria-pressed') !== 'true';
        for (const other of elixirs) other.setAttribute('aria-pressed', String(picked && other === elixir));
        ball.setLights(picked ? lights : null);
        requestFrame();
      });
    }
  }

  // The landing shows the first photo of each direction, so those two are all it takes to begin
  await Promise.all(scenes.filter(({ id }) => id === 'dragon-stairs' || id === 'downtown').map(loadScene));
  switchToLiveLayout();
  measure();
  drawFrame(performance.now());

  addEventListener('scroll', requestFrame, { passive: true });
  new ResizeObserver(() => {
    measure();
    requestFrame();
  }).observe(document.querySelector('main'));
  addEventListener('resize', () => {
    measure();
    requestFrame();
  });
  canvas.addEventListener('webglcontextlost', () => stop('the graphics card was reset'));
  listenToPointer();
  connectMenu();
  loadRemainingScenes();
}
