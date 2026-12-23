import gsap from 'gsap';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/** The shape of a wave through the bars at one second of the loop. */
interface Keyframe {
  time: number;
  gain: number;
  frequency: number;
  waveLength: number;
}

const LONG = Math.PI * 1.5;
const SHORT = 0.5;

/** Each bar is drawn twice, once for each of these two waves, so that they cross each other. */
const FIRST_WAVE: Keyframe[] = [
  { time: 0, gain: 10, frequency: 0, waveLength: SHORT },
  { time: 4, gain: 300, frequency: 1, waveLength: SHORT },
  { time: 6, gain: 300, frequency: 4, waveLength: LONG },
  { time: 8, gain: 225, frequency: 4, waveLength: LONG },
  { time: 10, gain: 500, frequency: 1, waveLength: LONG },
  { time: 14, gain: 225, frequency: 3, waveLength: LONG },
  { time: 22, gain: 100, frequency: 6, waveLength: LONG },
  { time: 28, gain: 0, frequency: 0.9, waveLength: SHORT },
  { time: 30, gain: 128, frequency: 0.9, waveLength: SHORT },
  { time: 32, gain: 190, frequency: 1.42, waveLength: SHORT },
  { time: 39, gain: 499, frequency: 4, waveLength: LONG },
  { time: 40, gain: 500, frequency: 4, waveLength: LONG },
  { time: 42, gain: 400, frequency: 2.82, waveLength: LONG },
  { time: 44, gain: 327, frequency: 2.56, waveLength: LONG },
  { time: 48, gain: 188, frequency: 5.4, waveLength: SHORT },
  { time: 52, gain: 32, frequency: 0.1, waveLength: SHORT },
  { time: 55, gain: 10, frequency: 0, waveLength: SHORT },
];

const SECOND_WAVE: Keyframe[] = [
  { time: 0, gain: 0, frequency: 0, waveLength: SHORT },
  { time: 9, gain: 0, frequency: 0, waveLength: SHORT },
  { time: 10, gain: 400, frequency: 1, waveLength: SHORT },
  { time: 13, gain: 300, frequency: 4, waveLength: LONG },
  { time: 24, gain: 96, frequency: 2, waveLength: SHORT },
  { time: 28, gain: 0, frequency: 0.9, waveLength: SHORT },
  { time: 30, gain: 142, frequency: 0.9, waveLength: SHORT },
  { time: 36, gain: 374, frequency: 4, waveLength: LONG },
  { time: 38, gain: 375, frequency: 4, waveLength: LONG },
  { time: 40, gain: 300, frequency: 2.26, waveLength: LONG },
  { time: 44, gain: 245, frequency: 2.05, waveLength: LONG },
  { time: 48, gain: 141, frequency: 5.12, waveLength: SHORT },
  { time: 52, gain: 8, frequency: 0, waveLength: SHORT },
];

/** The keyframes were drawn for a lively page. Behind text they run lower and slower. */
const calmed = (keyframes: Keyframe[]): Keyframe[] =>
  keyframes.map(({ time, gain, frequency, waveLength }) => ({
    time: time * 1.28,
    gain: gain * 0.82,
    frequency: frequency * 0.82,
    waveLength,
  }));

const LARGEST_GAIN = 500;
/** How much of the height the highest bar takes. */
const COVERAGE = 0.52;

const BAR_WIDTH = 14;
const BAR_GAP = 10;
const MOST_BARS = 256;
/** The bars lean to the right, so they begin outside the left edge. */
const LEAN = THREE.MathUtils.degToRad(23.4);
const LEFT_OVERHANG = 320;

const GLOW = { strongest: 32, gather: 1.5, fade: 3.3, falloff: 0.6 };
const POINTER = { follow: 22, speed: 0.34, speedFollow: 5.6 };

const BAR_VERTEX_SHADER = `
  attribute float aXPos, aPosNorm, aGroup, aGlow;
  uniform float uMouseClipX, uHalfW, uMaxGlowDist, uGlowFalloff;
  uniform float uGainMul, uBaseY;
  uniform float w1Gain, w1Len, w1Phase;
  uniform float w2Gain, w2Len, w2Phase;
  uniform float uRotationAngle;
  varying float vGlow, vPulse, vHeight;
  varying vec2 vUv;

  float sineH(float g, float len, float ph, float t){
    return max(20.0, (sin(ph + t * len) * 0.5 + 0.6) * g * uGainMul);
  }

  void main(){
    vUv = uv;
    float h1 = sineH(w1Gain, w1Len, w1Phase, aPosNorm);
    float h2 = sineH(w2Gain, w2Len, w2Phase, aPosNorm);
    vHeight = mix(h1, h2, aGroup);

    vec3 pos = position;
    float height = vHeight * uv.y;
    pos.x += aXPos + height * tan(uRotationAngle);
    pos.y = height + uBaseY;

    vec4 clip = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
    float dxPx = abs(uMouseClipX - clip.x / clip.w) * uHalfW;

    vGlow = aGlow;
    vPulse = clamp(1.0 - pow(dxPx / uMaxGlowDist, uGlowFalloff), 0.0, 1.0);
    gl_Position = clip;
  }
`;

const BAR_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  uniform float uAlpha;
  varying float vGlow, vPulse, vHeight;
  varying vec2 vUv;

  void main(){
    float tipProp = clamp(10.0 / vHeight, 0.0, 0.95);
    float transitionY = 1.0 - tipProp;
    float xFromCenter = abs(vUv.x - 0.5) * 2.0;
    float px = fwidth(vUv.x);

    float allowedWidth = vUv.y >= transitionY
      ? 1.0 - pow((vUv.y - transitionY) / tipProp, 0.9)
      : pow(vUv.y / transitionY, 0.5);

    float alpha = smoothstep(-px, px, allowedWidth - xFromCenter);
    if (alpha < 0.01) discard;

    float strength = 0.05 + vGlow * 0.9 + vPulse * 0.15;
    gl_FragColor = vec4(uColor * (1.0 + strength), uAlpha * alpha);
  }
`;

const FILM_GRAIN = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, intensity: { value: 0 } },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform float intensity;
    varying vec2 vUv;

    float sparkleNoise(vec2 p) {
      vec2 jPos = p + vec2(37.0, 17.0) * fract(time * 0.07);
      vec3 p3 = fract(vec3(jPos.xyx) * vec3(.1031, .1030, .0973) + time * 0.1);
      p3 += dot(p3, p3.yxz + 19.19);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      float noise = sparkleNoise(gl_FragCoord.xy * 0.25) * 2.0 - 1.0;
      gl_FragColor = vec4(color.rgb + noise * intensity * 0.1, color.a);
    }
  `,
};

/** A step towards a goal that is as large on a slow screen as on a fast one. */
const ease = (rate: number, seconds: number): number => 1 - Math.exp(-rate * seconds);

/**
 * Draws bars that rise and fall in two waves, until the returned function is called.
 *
 * Returns null where the browser cannot draw this: without WebGL, as in a virtual machine or with
 * graphics acceleration turned off.
 */
export function drawWaves(container: HTMLElement, isDark: boolean): (() => void) | null {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { alpha: true, antialias: false });
  if (!context) return null;

  let width = container.clientWidth;
  let height = container.clientHeight;
  let place = container.getBoundingClientRect();

  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: false });
  const finest = window.matchMedia('(max-resolution: 180dpi)').matches ? 1.5 : 2;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, finest) * 0.5);
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 0);
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1000, 1000);
  camera.position.z = 10;

  // The passes below do not keep what is transparent, so the page's own colour is drawn behind the bars.
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(10000, 10000),
    new THREE.MeshBasicMaterial({ color: isDark ? 0x000000 : 0xffffff, depthWrite: false }),
  );
  backdrop.position.z = -100;
  backdrop.renderOrder = -1;
  scene.add(backdrop);

  const uniforms = {
    uMouseClipX: { value: 0 },
    uHalfW: { value: 0 },
    uMaxGlowDist: { value: 0 },
    uGlowFalloff: { value: GLOW.falloff },
    uGainMul: { value: 1 },
    uBaseY: { value: 0 },
    w1Gain: { value: 0 },
    w1Len: { value: 0 },
    w1Phase: { value: 0 },
    w2Gain: { value: 0 },
    w2Len: { value: 0 },
    w2Phase: { value: 0 },
    uRotationAngle: { value: LEAN },
    uColor: { value: new THREE.Color(isDark ? 'hsl(51, 100%, 50%)' : 'hsl(0, 0%, 15%)') },
    uAlpha: { value: isDark ? 0.35 : 0.95 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: BAR_VERTEX_SHADER,
    fragmentShader: BAR_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: isDark ? THREE.AdditiveBlending : THREE.NormalBlending,
  });

  let bars: THREE.InstancedMesh | null = null;
  let centres = new Float32Array(0);
  let glow = new Float32Array(0);

  const layBars = () => {
    if (bars) {
      scene.remove(bars);
      bars.geometry.dispose();
      bars.dispose();
    }
    const span = width + LEFT_OVERHANG;
    const count = Math.min(MOST_BARS, Math.max(1, Math.floor((span + BAR_GAP) / (BAR_WIDTH + BAR_GAP))));
    const gap = count > 1 ? (span - count * BAR_WIDTH) / (count - 1) : 0;

    centres = Float32Array.from({ length: count }, (_, index) =>
      BAR_WIDTH / 2 - width / 2 - LEFT_OVERHANG + index * (BAR_WIDTH + gap));
    glow = new Float32Array(count * 2);
    const twice = (of: (index: number, group: number) => number) =>
      new THREE.InstancedBufferAttribute(
        Float32Array.from({ length: count * 2 }, (_, index) => of(index % count, index < count ? 0 : 1)), 1);

    const geometry = new THREE.PlaneGeometry(BAR_WIDTH, 1, 1, 1);
    geometry.translate(0, 0.5, 0);
    geometry.setAttribute('aXPos', twice((index) => centres[index]!));
    geometry.setAttribute('aPosNorm', twice((index) => (count > 1 ? index / (count - 1) : 0)));
    geometry.setAttribute('aGroup', twice((_, group) => group));
    geometry.setAttribute('aGlow', new THREE.InstancedBufferAttribute(glow, 1).setUsage(THREE.DynamicDrawUsage));

    bars = new THREE.InstancedMesh(geometry, material, count * 2);
    bars.frustumCulled = false;
    scene.add(bars);
    uniforms.uMaxGlowDist.value = (count * (BAR_WIDTH + BAR_GAP) - BAR_GAP) * 0.3;
  };

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  // Bloom washes out a light page.
  const bloom = isDark ? new UnrealBloomPass(new THREE.Vector2(width, height), 1, 0.68, 0) : null;
  if (bloom) composer.addPass(bloom);
  const grain = new ShaderPass(FILM_GRAIN);
  grain.uniforms.intensity!.value = isDark ? 0.9 : 0.3;
  composer.addPass(grain);

  const fit = () => {
    camera.left = -width / 2;
    camera.right = width / 2;
    camera.top = height / 2;
    camera.bottom = -height / 2;
    camera.updateProjectionMatrix();
    uniforms.uHalfW.value = width / 2;
    uniforms.uGainMul.value = (height * COVERAGE) / LARGEST_GAIN;
    uniforms.uBaseY.value = -height / 2 + (window.innerWidth < 768 ? 20 : 40);
    renderer.setSize(width, height);
    composer.setSize(width, height);
    bloom?.setSize(width, height);
    place = canvas.getBoundingClientRect();
    layBars();
  };
  fit();

  const pointer = { x: 0, y: 0, isActive: false };
  const follower = { x: 0, y: 0, hasStarted: false };
  const onPointer = (event: PointerEvent) => {
    pointer.x = event.clientX - place.left;
    pointer.y = event.clientY - place.top;
    pointer.isActive = true;
    if (!follower.hasStarted) Object.assign(follower, { x: pointer.x, y: pointer.y, hasStarted: true });
  };
  const onPointerEnd = () => {
    pointer.isActive = false;
  };

  const first = { ...FIRST_WAVE[0]!, phase: 0 };
  const second = { ...SECOND_WAVE[0]!, phase: 0 };
  const timeline = gsap.timeline({ repeat: -1 });
  for (const [wave, keyframes] of [[first, calmed(FIRST_WAVE)], [second, calmed(SECOND_WAVE)]] as const) {
    keyframes.slice(1).forEach(({ time, gain, frequency, waveLength }, index) => {
      const from = keyframes[index]!.time;
      timeline.to(wave, { gain, frequency, waveLength, duration: time - from, ease: 'power2.inOut' }, from);
    });
  }

  let speed = 0;
  const gatherGlow = (seconds: number) => {
    const at = follower.x - width / 2;
    const reach = uniforms.uMaxGlowDist.value;
    centres.forEach((centre, index) => {
      const distance = Math.abs(at - centre);
      const hit = distance < reach ? 1 - (distance / reach) ** GLOW.falloff : 0;
      const now = glow[index]!;
      const next = now + hit * speed * ease(GLOW.gather, seconds) - now * ease(GLOW.fade, seconds);
      glow[index] = glow[index + centres.length] = Math.min(next, GLOW.strongest);
    });
    bars!.geometry.getAttribute('aGlow').needsUpdate = true;
  };

  const draw = () => {
    const seconds = gsap.ticker.deltaRatio() / 60;
    for (const wave of [first, second]) wave.phase = (wave.phase + wave.frequency * seconds) % (Math.PI * 2);
    uniforms.w1Gain.value = first.gain;
    uniforms.w1Len.value = first.waveLength;
    uniforms.w1Phase.value = first.phase;
    uniforms.w2Gain.value = second.gain;
    uniforms.w2Len.value = second.waveLength;
    uniforms.w2Phase.value = second.phase;

    follower.x += (pointer.x - follower.x) * ease(POINTER.follow, seconds);
    follower.y += (pointer.y - follower.y) * ease(POINTER.follow, seconds);
    const moved = pointer.isActive ? Math.hypot(pointer.x - follower.x, (pointer.y - follower.y) * 0.1) : 0;
    speed += (moved * POINTER.speed - speed) * ease(POINTER.speedFollow, seconds);
    uniforms.uMouseClipX.value = (follower.x / width) * 2 - 1;
    gatherGlow(seconds);

    grain.uniforms.time!.value += seconds * 0.2;
    renderer.clear();
    composer.render();
  };

  const observer = new ResizeObserver(() => {
    if (container.clientWidth === width && container.clientHeight === height) return;
    width = container.clientWidth;
    height = container.clientHeight;
    fit();
  });
  const onVisibility = () => {
    timeline.paused(document.hidden);
  };

  gsap.ticker.add(draw);
  observer.observe(container);
  canvas.addEventListener('pointerdown', onPointer, { passive: true });
  canvas.addEventListener('pointermove', onPointer, { passive: true });
  canvas.addEventListener('pointerleave', onPointerEnd, { passive: true });
  window.addEventListener('pointerup', onPointerEnd, { passive: true });
  window.addEventListener('pointercancel', onPointerEnd, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);

  return () => {
    gsap.ticker.remove(draw);
    timeline.kill();
    observer.disconnect();
    window.removeEventListener('pointerup', onPointerEnd);
    window.removeEventListener('pointercancel', onPointerEnd);
    document.removeEventListener('visibilitychange', onVisibility);
    bars?.geometry.dispose();
    bars?.dispose();
    material.dispose();
    backdrop.geometry.dispose();
    backdrop.material.dispose();
    bloom?.dispose();
    grain.dispose();
    composer.dispose();
    renderer.dispose();
    canvas.remove();
  };
}
