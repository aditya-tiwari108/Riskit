import {
  CanvasTexture, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, OrthographicCamera,
  Quaternion, Scene, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { diceFlightDuration, dieLandingTime, pips } from '../game/dice';

const up = new Vector3(0, 1, 0);
// RoundedBoxGeometry's material groups are +X, -X, +Y, -Y, +Z, -Z.
const faces = [
  { value: 3, normal: new Vector3(1, 0, 0) }, { value: 4, normal: new Vector3(-1, 0, 0) },
  { value: 1, normal: up }, { value: 6, normal: new Vector3(0, -1, 0) },
  { value: 2, normal: new Vector3(0, 0, 1) }, { value: 5, normal: new Vector3(0, 0, -1) },
];

function faceMaterial(value: number) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 128;
  const ctx = tile.getContext('2d')!;
  ctx.fillStyle = '#efede8';
  ctx.fillRect(0, 0, 128, 128);
  for (const pip of pips[value]) {
    const x = 35 + (pip % 3) * 29;
    const y = 35 + Math.floor(pip / 3) * 29;
    const ink = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, 9.5);
    ink.addColorStop(0, '#211f24');
    ink.addColorStop(.72, '#18161c');
    ink.addColorStop(.87, '#343135');
    ink.addColorStop(.96, '#c1bab0');
    ink.addColorStop(1, '#efede8');
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(x, y, 9.5, 0, Math.PI * 2);
    ctx.fill();
  }
  const map = new CanvasTexture(tile);
  map.colorSpace = SRGBColorSpace;
  return new MeshStandardMaterial({ map, roughness: .45 });
}

function createPainter() {
  const buffer = document.createElement('canvas');
  const gl = buffer.getContext('webgl2', { antialias: true, alpha: true });
  if (!gl) return null;
  const renderer = new WebGLRenderer({ canvas: buffer, context: gl, antialias: true, alpha: true });
  const scene = new Scene();
  const camera = new OrthographicCamera(-.86, .86, .86, -.86, .1, 20);
  camera.position.set(3.1, 4.1, 3.7);
  camera.lookAt(0, 0, 0);

  const die = new Mesh(new RoundedBoxGeometry(1, 1, 1, 5, .17), faces.map(({ value }) => faceMaterial(value)));
  scene.add(die, new HemisphereLight(0xf7f5ff, 0x817b93, 1.3));
  const key = new DirectionalLight(0xfff3e1, 2.3);
  key.position.set(-3, 6, 4);
  const fill = new DirectionalLight(0xdce5ff, .8);
  fill.position.set(4, 3, -4);
  scene.add(key, fill);

  let size = 0;
  return (canvas: HTMLCanvasElement, context: CanvasRenderingContext2D, rotation: Quaternion) => {
    const width = Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio, 2));
    if (!width || gl.isContextLost()) return false;
    if (canvas.width !== width || canvas.height !== width) canvas.width = canvas.height = width;
    if (size !== width) { renderer.setSize(width, width, false); size = width; }
    die.quaternion.copy(rotation);
    renderer.render(scene, camera);
    context.clearRect(0, 0, width, width);
    context.drawImage(buffer, 0, 0);
    return true;
  };
}

// Share the scene, textures, and WebGL context across the home, lobby, and game dice.
let painter: ReturnType<typeof createPainter> | undefined;

export function attachDie(canvas: HTMLCanvasElement, initialValue: number, onPaint: (painted: boolean) => void) {
  if (painter === undefined) painter = createPainter();
  const context = canvas.getContext('2d');
  if (!painter || !context) return null;
  const paint = painter;
  const orientation = new Quaternion();
  let request = 0;
  let value = initialValue;
  let rolling = false;
  let yaw = 0;
  let x = 0;
  let y = 0;
  let painted = false;
  const settlePose = () => new Quaternion().setFromAxisAngle(up, yaw)
    .multiply(new Quaternion().setFromUnitVectors(faces.find((face) => face.value === value)!.normal, up));

  function draw() {
    canvas.style.transform = `translate(${x}%, ${y}%)`;
    const next = paint(canvas, context!, orientation);
    if (next !== painted) { painted = next; onPaint(next); }
  }

  function animate(duration: number, update: (progress: number) => void) {
    const started = performance.now();
    const step = (time: number) => {
      const progress = Math.min(1, Math.max(0, (time - started) / duration));
      update(progress);
      draw();
      request = progress < 1 ? requestAnimationFrame(step) : 0;
    };
    request = requestAnimationFrame(step);
  }

  function sync(nextValue: number, nextRolling: boolean, direction: -1 | 1) {
    const wasRolling = rolling;
    if (value === nextValue && nextRolling === rolling) return;
    value = nextValue;
    rolling = nextRolling;
    if (rolling && wasRolling) return;
    cancelAnimationFrame(request);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      x = y = 0;
      orientation.copy(settlePose());
      draw();
    } else if (rolling) {
      const axis = new Vector3(Math.random() - .5, .42 + Math.random() * .58, direction * (.4 + Math.random())).normalize();
      const spin = Math.PI * (2.25 + Math.random() * 1.45);
      const drift = direction * (13 + Math.random() * 16);
      const lift = 40 + Math.random() * 24;
      yaw = direction * (.09 + Math.random() * .25);
      const from = orientation.clone();
      animate(diceFlightDuration, (time) => {
        const flight = Math.min(time / .73, 1);
        const bounce = Math.max(0, (time - .73) / .27);
        x = drift * Math.sin(time * 2.3);
        y = -4 * lift * flight * (1 - flight) - 11 * Math.sin(Math.PI * bounce);
        orientation.setFromAxisAngle(axis, spin * (1 - (1 - time) ** 1.45)).multiply(from);
      });
    } else if (wasRolling) {
      const from = orientation.clone();
      const fromX = x;
      const fromY = y;
      const to = settlePose();
      animate(dieLandingTime, (time) => {
        const progress = 1 - (1 - time) ** 3;
        x = fromX * (1 - progress);
        y = fromY * (1 - progress);
        orientation.slerpQuaternions(from, to, progress);
      });
    } else {
      orientation.copy(settlePose());
      draw();
    }
  }

  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  orientation.copy(settlePose());
  draw();
  return { sync, dispose() { observer.disconnect(); cancelAnimationFrame(request); } };
}
