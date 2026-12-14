import {
  AmbientLight,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DirectionalLight,
  EdgesGeometry,
  Euler,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Quaternion,
  SRGBColorSpace,
  Scene,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from 'three';
import type { DieKind } from '../logic/types';
import { buildShape, dieLabels, faceToCamera, splitPercentile, type Face } from './geometry';

const BODY = '#262B35';
const INK = '#F2F4F7';
const EDGE = '#C9CDD4';
const GOLD = '#D9B04A';
const GOLD_INK = '#4A3608';
const GOLD_RIM = '#A9832C';

/** Duración de la tirada (ms). */
export const ROLL_MS = 1300;
export const FLIP_MS = 1400;

/** Inclinación con la que el dado queda en reposo, para que se vea en 3D sin dejar de leerse. */
const REST_TILT = new Quaternion().setFromEuler(new Euler(0.26, -0.3, 0));

type Kind = Exclude<DieKind, 'Moneda'> | 'd100u';

interface Body {
  object: Object3D;
  /** Giro final para cada resultado posible. */
  rest: (label: string) => Quaternion;
}

function faceTexture(label: string, face: Face, bg: string, ink: string, size = 256): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, size, size);
  // El lienzo cubre 2·outradius; el texto cabe en el círculo inscrito de la cara.
  const room = (face.inradius / face.outradius) * size;
  g.font = `600 100px 'Space Grotesk', system-ui, sans-serif`;
  const w = g.measureText(label).width;
  const px = Math.min(room * 0.62, (room * 0.8 * 100) / w);
  g.font = `600 ${px}px 'Space Grotesk', system-ui, sans-serif`;
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, size / 2, size / 2 + px * 0.04);
  if (label === '6' || label === '9') {
    const uw = g.measureText(label).width;
    g.fillRect(size / 2 - uw / 2, size / 2 + px * 0.42, uw, Math.max(3, px * 0.07));
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeDie(kind: Kind): Body {
  const shapeKind = kind === 'd100u' ? 'd10' : kind;
  const { geometry, faces } = buildShape(shapeKind, dieLabels(kind));
  const materials: Material[] = faces.map(
    (f) => new MeshStandardMaterial({ map: faceTexture(f.label, f, BODY, INK), roughness: 0.55, metalness: 0.05, flatShading: true }),
  );
  const group = new Group();
  group.add(new Mesh(geometry, materials));
  group.add(new LineSegments(new EdgesGeometry(geometry, 10), new LineBasicMaterial({ color: EDGE, transparent: true, opacity: 0.55 })));
  const byLabel = new Map(faces.map((f) => [f.label, faceToCamera(f)]));
  return { object: group, rest: (label) => byLabel.get(label) ?? byLabel.values().next().value! };
}

function makeCoin(): Body {
  const r = 1.15;
  const h = 0.14;
  const group = new Group();
  const rim = new CylinderGeometry(r, r, h, 64, 1, true);
  rim.rotateX(Math.PI / 2);
  group.add(new Mesh(rim, new MeshStandardMaterial({ color: GOLD_RIM, roughness: 0.35, metalness: 0.45 })));
  const disc = (label: string, back: boolean) => {
    const g = new CircleGeometry(r, 64);
    const face: Face = { label, normal: new Vector3(0, 0, 1), up: new Vector3(0, 1, 0), inradius: r * 0.9, outradius: r };
    const m = new Mesh(g, new MeshStandardMaterial({ map: faceTexture(label, face, GOLD, GOLD_INK), roughness: 0.4, metalness: 0.3 }));
    if (back) m.rotateX(Math.PI);
    m.position.z = back ? -h / 2 : h / 2;
    return m;
  };
  group.add(disc('Cara', false), disc('Cruz', true));
  const cara = new Quaternion();
  const cruz = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI);
  return { object: group, rest: (label) => (label === 'Cruz' ? cruz : cara).clone() };
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const Z = new Vector3(0, 0, 1);

interface Actor {
  body: Body;
  from: Vector3;
  to: Vector3;
  axis: Vector3;
  turns: number;
  final: Quaternion;
}

/**
 * Escena de los dados: un lienzo WebGL donde el dado rueda por la mesa (vista desde arriba)
 * y la moneda gira en el aire. Solo dibuja mientras hay animación.
 */
export class DiceStage {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(30, 1, 0.1, 50);
  private cache = new Map<Kind | 'coin', Body>();
  private actors: Actor[] = [];
  private raf = 0;
  private resize: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.camera.position.set(0, 0, 9);
    this.scene.add(new AmbientLight('#ffffff', 1.5));
    const key = new DirectionalLight('#ffffff', 2.2);
    key.position.set(-3, 4, 6);
    this.scene.add(key);
    const fill = new DirectionalLight('#9fb4ff', 0.6);
    fill.position.set(4, -3, 3);
    this.scene.add(fill);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(canvas);
    this.fit();
  }

  private fit() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.render();
  }

  /** Mitad del ancho visible sobre la mesa (z = 0). */
  private halfWidth() {
    return Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.position.z * this.camera.aspect;
  }

  private body(k: Kind | 'coin'): Body {
    let b = this.cache.get(k);
    if (!b) {
      b = k === 'coin' ? makeCoin() : makeDie(k);
      this.cache.set(k, b);
    }
    return b;
  }

  /** Qué dados se ven y con qué resultado cada uno. */
  private parts(kind: DieKind, result: string | null): { k: Kind | 'coin'; label: string | null }[] {
    if (kind === 'Moneda') return [{ k: 'coin', label: result }];
    if (kind === 'd100') {
      const v = result ? splitPercentile(Number(result)) : null;
      return [{ k: 'd100', label: v?.tens ?? null }, { k: 'd100u', label: v?.units ?? null }];
    }
    return [{ k: kind, label: result }];
  }

  private place(kind: DieKind, result: string | null) {
    this.scene.remove(...this.actors.map((a) => a.body.object));
    const parts = this.parts(kind, result);
    const gap = parts.length > 1 ? 1.35 : 0;
    this.actors = parts.map(({ k, label }, i) => {
      const body = this.body(k);
      const to = new Vector3((i - (parts.length - 1) / 2) * gap * 2, 0, 0);
      const base = label ? body.rest(label) : body.rest('');
      const final = kind === 'Moneda' ? REST_TILT.clone().multiply(base) : new Quaternion().setFromAxisAngle(Z, rand(-0.25, 0.25)).premultiply(REST_TILT).multiply(base);
      body.object.position.copy(to);
      body.object.quaternion.copy(final);
      body.object.scale.setScalar(kind === 'Moneda' ? 1 : parts.length > 1 ? 0.95 : 1.2);
      this.scene.add(body.object);
      return { body, from: to.clone(), to, axis: new Vector3(1, 0, 0), turns: 0, final };
    });
  }

  /** Muestra el último resultado, quieto. */
  show(kind: DieKind, result: string | null) {
    cancelAnimationFrame(this.raf);
    this.place(kind, result);
    this.render();
  }

  /** Lanza y resuelve cuando el dado (o la moneda) queda quieto mostrando `result`. */
  roll(kind: DieKind, result: string): Promise<void> {
    cancelAnimationFrame(this.raf);
    this.place(kind, result);
    const coin = kind === 'Moneda';
    const half = this.halfWidth();
    // Los dados entran rodando desde un costado; la moneda se lanza hacia arriba desde su lugar.
    const side = Math.random() < 0.5 ? -1 : 1;
    for (const [i, a] of this.actors.entries()) {
      if (coin) {
        a.axis = new Vector3(1, rand(-0.15, 0.15), 0).normalize();
        a.turns = 2 * Math.PI * (5 + Math.floor(rand(0, 2)));
      } else {
        a.from = new Vector3(side * (half + 1.6 + i * 0.8), rand(-1.2, 1.2), 0);
        const dir = a.to.clone().sub(a.from).normalize();
        // Rodar sobre la mesa: el eje es perpendicular a la dirección y a la normal de la mesa.
        a.axis = Z.clone().cross(dir).add(new Vector3(rand(-0.3, 0.3), rand(-0.3, 0.3), rand(-0.3, 0.3))).normalize();
        a.turns = a.to.distanceTo(a.from) / 0.9 + rand(1.5, 3);
      }
    }
    const ms = coin ? FLIP_MS : ROLL_MS;
    const t0 = performance.now();
    return new Promise((resolve) => {
      const frame = (now: number) => {
        const t = Math.min(1, (now - t0) / ms);
        for (const a of this.actors) this.pose(a, t, coin);
        this.render();
        if (t < 1) this.raf = requestAnimationFrame(frame);
        else resolve();
      };
      this.raf = requestAnimationFrame(frame);
    });
  }

  private pose(a: Actor, t: number, coin: boolean) {
    const o = a.body.object;
    if (coin) {
      // Sube y baja (se acerca a la cámara), girando cada vez más lento hasta caer.
      const air = Math.min(1, t / 0.82);
      const land = t > 0.82 ? (t - 0.82) / 0.18 : 0;
      o.position.set(a.to.x, a.to.y, 8.4 * air * (1 - air) + 0.25 * Math.sin(Math.PI * land) * (1 - land));
      const left = a.turns * (1 - air) ** 1.6;
      o.quaternion.copy(a.final).premultiply(new Quaternion().setFromAxisAngle(a.axis, -left));
      return;
    }
    const e = easeOut(t);
    o.position.lerpVectors(a.from, a.to, e);
    // Rebotes cada vez más bajos.
    o.position.z = 1.6 * (1 - t) ** 2 * Math.abs(Math.cos(3 * Math.PI * t));
    o.quaternion.copy(a.final).premultiply(new Quaternion().setFromAxisAngle(a.axis, -a.turns * (1 - e)));
  }

  private render() {
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.resize.disconnect();
    for (const b of this.cache.values()) {
      b.object.traverse((o) => {
        if (o instanceof Mesh || o instanceof LineSegments) {
          o.geometry.dispose();
          for (const m of [o.material].flat()) {
            (m as MeshStandardMaterial).map?.dispose();
            m.dispose();
          }
        }
      });
    }
    this.renderer.dispose();
  }
}

/** ¿Hay WebGL? Si no, el menú usa los dados planos. */
export function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}
