// Draws a photo as if it had depth. For every pixel a ray is walked into the depth map until it hits something, which is
// what makes near things slide past far ones when the camera moves.
import { clamp, mix } from './math.js';
import { FARTHEST, LENS, distanceFromDepth } from './camera.js';
import { bindTexture, createProgram, createTexture, drawFullScreen } from './webgl.js';

const PHOTO_SHADER = `#version 300 es
precision highp float;

const float NEAREST_STEP = 1.;
const float FARTHEST_STEP = ${1 / FARTHEST};
const int STEPS = 28;       // coarse walk from near to far
const int REFINEMENTS = 5;  // then halve the last step this many times
const float HIT_MARGIN = .002;
const vec3 CEILING = vec3(.071, .051, .063);

uniform sampler2D photo, depthMap;
uniform vec2 resolution, cropSize, cropCenter, relief;
uniform vec3 camera;
uniform vec4 window;        // left, top, right, bottom on screen
uniform float opacity, captionShade;
uniform bool portrait;
out vec4 color;

vec2 toPhoto(vec2 p) { return clamp(cropCenter + p * cropSize, .001, .999); }
float depthAt(vec2 p) { return texture(depthMap, toPhoto(p)).r; }
float surfaceAt(vec2 p) { return 1. / mix(FARTHEST_STEP, 1., mix(relief.x, relief.y, depthAt(p))); }
vec2 rayAt(vec2 ray, float z) { return (camera.xy + ray * (z - camera.z)) / z; }

// Steps are even in 1 / distance, so they bunch up close by where depth shows most
vec2 castRay(vec2 ray) {
  float start = NEAREST_STEP / max(1., camera.z + .06);
  float before = start, after = FARTHEST_STEP;
  for (int i = 0; i < STEPS; i++) {
    float here = mix(start, FARTHEST_STEP, float(i) / float(STEPS - 1));
    if (1. / here >= surfaceAt(rayAt(ray, 1. / here)) - HIT_MARGIN) { after = here; break; }
    before = here;
  }
  for (int i = 0; i < REFINEMENTS; i++) {
    float here = .5 * (before + after);
    if (1. / here >= surfaceAt(rayAt(ray, 1. / here))) after = here; else before = here;
  }
  return rayAt(ray, 1. / after);
}

float insideWindow(vec2 screen) {
  vec2 feather = (window.zw - window.xy) * .04 + .0005;
  vec2 edges = smoothstep(window.xy, window.xy + feather, screen) * (1. - smoothstep(window.zw - feather, window.zw, screen));
  return edges.x * edges.y;
}

// Near things arrive first when one photo fades in over another
float fadeByDepth(float depth) { return smoothstep(0., 1., opacity * 2.6 - (1. - depth) * 1.6); }

// Darkens the bottom left, behind the words. Phones get the full width.
float behindCaption(vec2 uv) {
  float fromBelow = (1. - smoothstep(.04, portrait ? .72 : .66, uv.y)) * .93;
  return captionShade * fromBelow * (portrait ? 1. : 1. - smoothstep(.34, .74, uv.x));
}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution;
  vec2 hit = castRay(vec2(uv.x - .5, .5 - uv.y) * ${LENS});
  vec3 seen = mix(texture(photo, toPhoto(hit)).rgb, CEILING, behindCaption(uv));
  float alpha = fadeByDepth(depthAt(hit)) * insideWindow(vec2(uv.x, 1. - uv.y));
  color = vec4(seen * alpha, alpha);
}`;

const DEPTH_SAMPLES = 64; // a thumbnail is plenty for asking how far away one spot is
const FULL_RELIEF = { flattest: 0, deepest: 1 };
const STILL_CAMERA = { x: 0, y: 0, z: 0 };
const WHOLE_SCREEN = { left: -1, top: -1, right: 2, bottom: 2 }; // well past the edges, so the feathering is out of sight

async function loadDepthMap(photoUrl) {
  const depthMap = new Image();
  depthMap.src = photoUrl.replace(/(-small)?\.webp$/, '-depth.webp');
  await depthMap.decode();
  return depthMap;
}

function depthReader(depthMap) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = DEPTH_SAMPLES;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(depthMap, 0, 0, DEPTH_SAMPLES, DEPTH_SAMPLES);

  const toPixel = place => Math.floor(clamp(place) * (DEPTH_SAMPLES - 1));
  return (x, y) => context.getImageData(toPixel(x), toPixel(y), 1, 1).data[0] / 255;
}

export function createPhotoLayer(gl) {
  const { program, uniforms } = createProgram(gl, PHOTO_SHADER);

  /** `relief` squeezes the depth range, for photos that tear when seen at full depth. */
  async function load(image, relief = FULL_RELIEF) {
    image.loading = 'eager';
    await image.decode();
    const depthMap = await loadDepthMap(image.currentSrc);
    const depthAt = depthReader(depthMap);
    return {
      aspect: image.naturalWidth / image.naturalHeight,
      texture: createTexture(gl, image),
      depthTexture: createTexture(gl, depthMap),
      relief,
      distanceAt: (x, y) => distanceFromDepth(mix(relief.flattest, relief.deepest, depthAt(x, y))),
    };
  }

  function draw(photo, crop, { camera = STILL_CAMERA, window = WHOLE_SCREEN, opacity = 1, captionShade = 0 } = {}) {
    const { width, height } = gl.canvas;
    gl.useProgram(program);
    bindTexture(gl, 0, photo.texture);
    bindTexture(gl, 1, photo.depthTexture);
    gl.uniform1i(uniforms.photo, 0);
    gl.uniform1i(uniforms.depthMap, 1);
    gl.uniform2f(uniforms.resolution, width, height);
    gl.uniform2f(uniforms.cropSize, crop.width, crop.height);
    gl.uniform2f(uniforms.cropCenter, crop.centerX, crop.centerY);
    gl.uniform2f(uniforms.relief, photo.relief.flattest, photo.relief.deepest);
    gl.uniform3f(uniforms.camera, camera.x, camera.y, camera.z);
    gl.uniform4f(uniforms.window, window.left, window.top, window.right, window.bottom);
    gl.uniform1f(uniforms.opacity, opacity);
    gl.uniform1f(uniforms.captionShade, captionShade);
    gl.uniform1i(uniforms.portrait, height > width ? 1 : 0);
    drawFullScreen(gl);
  }

  return { load, draw };
}
