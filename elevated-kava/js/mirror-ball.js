// The mirror ball over the stage. Each tile reflects a photo of the lounge, and the dots on the wall are worked out
// from where the tiles would really throw the three lamps.
import { clamp, follow } from './math.js';
import { bindTexture, createProgram, drawFullScreen } from './webgl.js';

const BALL_SHADER = `#version 300 es
precision highp float;

const float PI = 3.14159265;
const float ROWS = 26.;
const int LAMPS = 3;
const vec3 CEILING = vec3(.071, .051, .063);
const vec3 CORD = vec3(.25, .2, .2);
const float WALL_DISTANCE = .62;
const float CROOKED = .09;     // no two tiles are glued on quite straight
const float BLUR = 3.5;        // mipmap level of the reflected room

uniform sampler2D room;
uniform vec2 resolution, center;
uniform float radius, spin, wallOpacity, dotStrength, dotsBehindMenu, visibility;
uniform vec3 lampColors[LAMPS];
out vec4 color;

struct Tile { vec2 inside; vec2 id; float latitude, longitude; };

float random(vec2 seed) { return fract(sin(dot(seed, vec2(127.1, 311.7))) * 43758.5453); }

vec3 lampDirection(int i) {
  if (i == 0) return normalize(vec3(-.75, .55, .8));
  if (i == 1) return normalize(vec3(.95, .15, .75));
  return normalize(vec3(.1, -.8, .9));
}

Tile tileFacing(vec3 direction) {
  Tile tile;
  float v = (asin(clamp(direction.y, -1., 1.)) / PI + .5) * ROWS;
  float row = min(floor(v), ROWS - 1.);
  tile.latitude = ((row + .5) / ROWS - .5) * PI;
  float columns = max(4., floor(2. * ROWS * cos(tile.latitude))); // fewer tiles fit around the top and bottom
  float u = fract((atan(direction.x, direction.z) + spin) / (2. * PI)) * columns;
  float column = floor(u);
  tile.longitude = (column + .5) / columns * 2. * PI - spin;
  tile.inside = vec2(fract(u), fract(v)) - .5;
  tile.id = vec2(column, row);
  return tile;
}

// A wall spot is lit when some tile faces halfway between it and a lamp
vec3 dotsOnWall(vec2 fromCenter) {
  vec3 toWall = normalize(vec3(fromCenter, -WALL_DISTANCE));
  vec3 light = vec3(0);
  for (int i = 0; i < LAMPS; i++) {
    vec3 halfway = lampDirection(i) + toWall;
    Tile tile = tileFacing(normalize(halfway));
    float brightness = random(tile.id);
    vec2 fromDot = tile.inside * vec2(1., 1.15) + (brightness - .5) * .12;
    float spot = 1. - smoothstep(.22, .40, length(fromDot));
    float awayFromPoles = smoothstep(.5, .85, cos(tile.latitude));
    float awayFromShadow = smoothstep(.45, 1., length(halfway)); // straight behind the ball, dots bunch into a fan
    light += lampColors[i] * spot * awayFromPoles * awayFromShadow * mix(.25, 1., brightness);
  }
  return light * .62 / (1. + 1.5 * dot(fromCenter, fromCenter));
}

vec3 mirrors(vec3 normal) {
  Tile tile = tileFacing(normal);
  float tilt = random(tile.id), turn = random(tile.id.yx + 7.);
  float latitude = tile.latitude + (tilt - .5) * CROOKED, longitude = tile.longitude + (turn - .5) * CROOKED;
  vec3 facing = vec3(sin(longitude) * cos(latitude), sin(latitude), cos(longitude) * cos(latitude));
  vec3 reflected = normalize(2. * facing.z * facing - vec3(0, 0, 1) + vec3(tile.inside * .1, 0));

  vec2 roomSpot = vec2(.5 - atan(reflected.x, reflected.z) / (2. * PI), .5 - asin(clamp(reflected.y, -1., 1.)) / PI * .9);
  vec3 seen = textureLod(room, roomSpot, BLUR).rgb;
  vec3 light = seen * seen * 2.1 + .02;
  for (int i = 0; i < LAMPS; i++) {
    float glint = max(dot(reflected, lampDirection(i)), 0.);
    light += lampColors[i] * (pow(glint, 90.) * 5. + pow(glint, 9.) * .34);
  }
  float grout = smoothstep(.43, .48, max(abs(tile.inside.x), abs(tile.inside.y)));
  light *= mix(.55, 1., normal.z) * mix(.75, 1.25, tilt) * mix(1., .12, grout);
  return 1. - exp(-light * 1.5);
}

void main() {
  vec2 fromBall = gl_FragCoord.xy - center;
  vec2 onWall = fromBall / min(resolution.x, resolution.y);
  float menuSide = 1. - smoothstep(.45, .62, gl_FragCoord.x / resolution.x);

  vec3 glow = (lampColors[0] * .05 + lampColors[1] * .04) / (1. + 9. * dot(onWall, onWall));
  vec3 seen = dotsOnWall(onWall) * dotStrength * mix(1., dotsBehindMenu, menuSide) + (CEILING + glow) * wallOpacity;
  float alpha = wallOpacity;

  if (radius > 0.) {
    float cord = (1. - smoothstep(.6, 1.6, abs(fromBall.x))) * step(radius, fromBall.y) * visibility;
    seen = mix(seen, CORD, cord);
    alpha = max(alpha, cord);

    vec2 onBall = fromBall / radius;
    float inside = (1. - smoothstep(1. - 2. / radius, 1., length(onBall))) * visibility;
    if (inside > 0.) {
      vec3 normal = vec3(onBall, sqrt(max(0., 1. - dot(onBall, onBall))));
      seen = mix(seen, mirrors(normal), inside);
      alpha = max(alpha, inside);
    }
  }
  color = vec4(seen, alpha);
}`;

const HOUSE_LIGHTS = ['#ffbe6e', '#a25cff', '#ff4f9e'];
const LAMP_GAMMA = 1.6; // deepens the menu's colors so they read as light, not paint

// Speeds are in radians a second
const RESTING_SPEED = 0.28;
const FLOURISH_SPEED = 2.6;
const TOP_SPEED = 9;
const STOPPED = 0.01;
const FRICTION_MS = 900;
const COLOR_FADE_MS = 130;
const TURN_PER_STOP = 1.2; // extra turn from scrolling one scene
const SMALLEST_GRABBABLE = 40; // pixels

function toLampColors(hexColors) {
  return hexColors.flatMap(hex => [1, 3, 5].map(at => (parseInt(hex.slice(at, at + 2), 16) / 255) ** LAMP_GAMMA));
}

export class MirrorBall {
  #gl;
  #shader;
  #colors = toLampColors(HOUSE_LIGHTS);
  #targetColors = this.#colors;
  #angle = 0;
  #speed = 0;
  #held = null;
  #place = null; // { x, y, radius } in page pixels, or null while the ball is out of sight
  spinning = true;

  constructor(gl) {
    this.#gl = gl;
    this.#shader = createProgram(gl, BALL_SHADER);
  }

  get isMoving() {
    return this.#place !== null && (this.#speed !== 0 || this.#colors.some((value, i) => value !== this.#targetColors[i]));
  }

  hide() { this.#place = null; }

  setLights(hexColors) {
    this.#targetColors = toLampColors(hexColors ?? HOUSE_LIGHTS);
    if (this.spinning) this.#speed = FLOURISH_SPEED;
  }

  toggleSpin() {
    this.spinning = !this.spinning;
    if (!this.spinning) this.#speed = 0;
  }

  isUnder(x, y) {
    if (!this.#place || this.#place.radius < SMALLEST_GRABBABLE) return false;
    return Math.hypot(x - this.#place.x, y - this.#place.y) < this.#place.radius;
  }

  get isHeld() { return this.#held !== null; }
  grab(x, time) { this.#held = { x, time }; }
  release() { this.#held = null; }

  dragTo(x, time) {
    const radius = Math.max(SMALLEST_GRABBABLE, this.#place?.radius ?? 0);
    const turned = (x - this.#held.x) / radius;
    const seconds = Math.max(8, time - this.#held.time) / 1000; // some mice report two moves in the same millisecond
    this.#angle -= turned;
    this.#speed = clamp(-turned / seconds, -TOP_SPEED, TOP_SPEED);
    this.#held = { x, time };
  }

  advance(elapsedMs, stopsTravelled) {
    if (!this.isHeld) {
      this.#speed = follow(this.#speed, this.spinning ? RESTING_SPEED : 0, elapsedMs, FRICTION_MS, STOPPED);
    }
    this.#angle += this.#speed * elapsedMs / 1000;
    if (this.spinning) this.#angle += stopsTravelled * TURN_PER_STOP;
    this.#colors = this.#colors.map((value, i) => follow(value, this.#targetColors[i], elapsedMs, COLOR_FADE_MS, 0.004));
  }

  draw(place, { room, pixelRatio, visibility, wallOpacity, dotStrength, dotsBehindMenu }) {
    const gl = this.#gl;
    const { program, uniforms } = this.#shader;
    this.#place = place;
    gl.useProgram(program);
    bindTexture(gl, 0, room.texture);
    gl.uniform1i(uniforms.room, 0);
    gl.uniform2f(uniforms.resolution, gl.canvas.width, gl.canvas.height);
    gl.uniform2f(uniforms.center, place.x * pixelRatio, gl.canvas.height - place.y * pixelRatio);
    gl.uniform1f(uniforms.radius, place.radius * pixelRatio);
    gl.uniform1f(uniforms.spin, this.#angle % (2 * Math.PI));
    gl.uniform1f(uniforms.visibility, visibility);
    gl.uniform1f(uniforms.wallOpacity, wallOpacity);
    gl.uniform1f(uniforms.dotStrength, dotStrength);
    gl.uniform1f(uniforms.dotsBehindMenu, dotsBehindMenu);
    gl.uniform3fv(uniforms.lampColors, this.#colors);
    drawFullScreen(gl);
  }
}
