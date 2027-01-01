import {
  AmbientLight,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DirectionalLight,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Scene,
  ShadowMaterial,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from 'three';
import type { DieKind } from '../logic/types';
import { buildShape, d4Vertices, dieLabels, faceToCamera, splitPercentile, vertexUp, type Face } from './geometry';

const BODY = '#262B35';
const INK = '#F2F4F7';
const EDGE = '#C9CDD4';
const GOLD = '#D9B04A';
const GOLD_INK = '#4A3608';
const GOLD_RIM = '#A9832C';
const FONT = "'Space Grotesk', system-ui, sans-serif";

/** Duración de la tirada (ms). Con "reducir movimiento", una tirada corta y tranquila. */
export const ROLL_MS = 1300;
export const FLIP_MS = 1400;
const CALM_MS = 650;

type Kind = Exclude<DieKind, 'Moneda'> | 'd100u';

interface Body {
  object: Object3D;
  /** Giro final (apoyado en la mesa) para cada resultado posible. */
  rest: (label: string) => Quaternion;
  /** Altura del centro sobre la mesa cuando está apoyado, y radio máximo (para que al rodar no atraviese la mesa). */
  height: number;
  reach: number;
}

function canvas2d(size: number, bg: string) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, size, size);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  return { c, g };
}

function texture(c: HTMLCanvasElement) {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function underline(g: CanvasRenderingContext2D, label: string, px: number) {
  if (label !== '6' && label !== '9') return;
  const w = g.measureText(label).width;
  g.fillRect(-w / 2, px * 0.42, w, Math.max(3, px * 0.07));
}

/** Cara con un número al centro. El lienzo cubre 2·outradius; el número cabe en el círculo inscrito. */
function faceTexture(label: string, inradius: number, outradius: number, bg: string, ink: string, size = 256) {
  const { c, g } = canvas2d(size, bg);
  const room = (inradius / outradius) * size;
  g.font = `600 100px ${FONT}`;
  const px = Math.min(room * 0.62, (room * 0.8 * 100) / g.measureText(label).width);
  g.font = `600 ${px}px ${FONT}`;
  g.fillStyle = ink;
  g.translate(size / 2, size / 2);
  g.fillText(label, 0, px * 0.04);
  underline(g, label, px);
  return texture(c);
}

/** Cara del d4: un número junto a cada punta, con su parte de arriba hacia la punta. */
function d4Texture(face: Face, labelAt: (v: Vector3) => string, size = 256) {
  const { c, g } = canvas2d(size, BODY);
  const px = size * 0.2;
  g.font = `600 ${px}px ${FONT}`;
  g.fillStyle = INK;
  for (const v of face.verts) {
    const d = v.clone().sub(face.center);
    // Mismas coordenadas que las UV de la cara (el lienzo va con y hacia abajo).
    const x = (d.dot(face.right) / (2 * face.outradius)) * size;
    const y = -(d.dot(face.up) / (2 * face.outradius)) * size;
    g.save();
    g.translate(size / 2 + x * 0.6, size / 2 + y * 0.6);
    g.rotate(Math.atan2(x, -y));
    g.fillText(labelAt(v), 0, px * 0.04);
    g.restore();
  }
  return texture(c);
}

function makeDie(kind: Kind): Body {
  const shapeKind = kind === 'd100u' ? 'd10' : kind;
  const { geometry, faces } = buildShape(shapeKind, dieLabels(kind));
  const tips = kind === 'd4' ? d4Vertices(faces) : [];
  const labelAt = (v: Vector3) => tips.find((t) => t.at.distanceTo(v) < 1e-4)!.label;
  const materials: Material[] = faces.map((f) => new MeshStandardMaterial({
    map: kind === 'd4' ? d4Texture(f, labelAt) : faceTexture(f.label, f.inradius, f.outradius, BODY, INK),
    roughness: 0.6, metalness: 0.05, flatShading: true,
  }));
  const group = new Group();
  const mesh = new Mesh(geometry, materials);
  mesh.castShadow = true;
  group.add(mesh);
  group.add(new LineSegments(new EdgesGeometry(geometry, 10), new LineBasicMaterial({ color: EDGE, transparent: true, opacity: 0.45 })));
  const reach = Math.max(...faces.flatMap((f) => f.verts.map((v) => v.length())));
  if (kind === 'd4') {
    const byTip = new Map(tips.map((t) => [t.label, vertexUp(t.at, faces)]));
    return { object: group, rest: (l) => (byTip.get(l) ?? byTip.get('1')!).clone(), height: faces[0].dist, reach };
  }
  const byLabel = new Map(faces.map((f) => [f.label, faceToCamera(f)]));
  return { object: group, rest: (l) => (byLabel.get(l) ?? faceToCamera(faces[0])).clone(), height: faces[0].dist, reach };
}

function makeCoin(): Body {
  const r = 1.15;
  const h = 0.14;
  const group = new Group();
  const rim = new CylinderGeometry(r, r, h, 64, 1, true);
  rim.rotateX(Math.PI / 2);
  const rimMesh = new Mesh(rim, new MeshStandardMaterial({ color: GOLD_RIM, roughness: 0.35, metalness: 0.45 }));
  rimMesh.castShadow = true;
  group.add(rimMesh);
  const disc = (label: string, back: boolean) => {
    const m = new Mesh(new CircleGeometry(r, 64), new MeshStandardMaterial({
      map: faceTexture(label, r * 0.9, r, GOLD, GOLD_INK), roughness: 0.75, metalness: 0.1,
    }));
    m.castShadow = true;
    if (back) m.rotateX(Math.PI);
    m.position.z = back ? -h / 2 : h / 2;
    return m;
  };
  group.add(disc('Cara', false), disc('Cruz', true));
  const cara = new Quaternion();
  const cruz = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI);
  return { object: group, rest: (l) => (l === 'Cruz' ? cruz : cara).clone(), height: h / 2, reach: r };
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const Z = new Vector3(0, 0, 1);

interface Actor {
  body: Body;
  scale: number;
  from: Vector3;
  to: Vector3;
  axis: Vector3;
  turns: number;
  final: Quaternion;
}

/**
 * Escena de los dados: una mesa vista desde arriba, un poco inclinada. El dado rueda y rebota
 * hasta quedar apoyado con el resultado hacia arriba; la moneda gira en el aire y cae.
 * Solo dibuja mientras hay animación.
 */
export class DiceStage {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(32, 1, 0.1, 50);
  private cache = new Map<string, Body>();
  private actors: Actor[] = [];
  private raf = 0;
  private resize: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    // Cámara sobre la mesa, un poco desde quien tira: la cara de arriba se ve de frente y los costados, de lado.
    this.camera.position.set(0, -3.4, 8.8);
    this.camera.lookAt(0, 0.2, 0);

    this.scene.add(new AmbientLight('#ffffff', 0.9));
    // Luz desde arriba: la cara de arriba (el resultado) es la más clara.
    const top = new DirectionalLight('#ffffff', 2.6);
    top.position.set(-1.5, 1.5, 10);
    top.castShadow = true;
    top.shadow.mapSize.set(1024, 1024);
    top.shadow.radius = 6;
    Object.assign(top.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 25 });
    this.scene.add(top);
    const front = new DirectionalLight('#9fb4ff', 0.35);
    front.position.set(0, -6, 2);
    this.scene.add(front);
    const table = new Mesh(new PlaneGeometry(40, 40), new ShadowMaterial({ opacity: 0.45 }));
    table.receiveShadow = true;
    this.scene.add(table);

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

  /** Mitad del ancho visible sobre la mesa (aprox.). */
  private halfWidth() {
    return Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.position.length() * this.camera.aspect;
  }

  /** `copy`: con varios dados iguales, cada uno es una copia que comparte geometría y materiales. */
  private body(k: Kind | 'coin', copy = 0): Body {
    const key = `${k}:${copy}`;
    let b = this.cache.get(key);
    if (!b) {
      if (copy > 0) {
        const first = this.body(k);
        b = { ...first, object: first.object.clone() };
      } else b = k === 'coin' ? makeCoin() : makeDie(k);
      this.cache.set(key, b);
    }
    return b;
  }

  /** Qué piezas se ven y con qué resultado cada una (el d100 son dos d10). */
  private parts(kind: DieKind, result: string | undefined): { k: Kind | 'coin'; label: string | null }[] {
    if (kind === 'Moneda') return [{ k: 'coin', label: result ?? null }];
    if (kind === 'd100') {
      const v = result ? splitPercentile(Number(result)) : null;
      return [{ k: 'd100', label: v?.tens ?? null }, { k: 'd100u', label: v?.units ?? null }];
    }
    return [{ k: kind, label: result ?? null }];
  }

  private place(kind: DieKind, faces: string[]) {
    this.scene.remove(...this.actors.map((a) => a.body.object));
    const dice = Math.max(1, faces.length);
    const each = kind === 'd100' ? 2 : 1;
    const parts = Array.from({ length: dice }, (_, i) => this.parts(kind, faces[i])).flat();
    // Hasta 3 dados (o 2 d100) en una fila; más, en dos. Se achican hasta que quepan a lo ancho.
    const rows = dice * each > (each === 2 ? 4 : 3) ? 2 : 1;
    const perRow = Math.ceil(dice / rows) * each;
    const base = kind === 'Moneda' ? 1 : parts.length > 1 ? 0.95 : 1.15;
    const scale = Math.min(base, rows === 2 ? 0.72 : base, (this.halfWidth() * 2 * 0.9) / (perRow * 2.7));
    const step = 2.7 * scale;
    const used = new Map<string, number>();
    this.actors = parts.map(({ k, label }, i) => {
      const copy = used.get(k) ?? 0;
      used.set(k, copy + 1);
      const body = this.body(k, copy);
      const row = Math.floor(i / perRow);
      const inRow = Math.min(perRow, parts.length - row * perRow);
      const x = ((i % perRow) - (inRow - 1) / 2) * step;
      const y = rows === 2 ? (0.5 - row) * 2.9 * scale : 0;
      const to = new Vector3(x, y, body.height * scale);
      // Un pequeño giro sobre la mesa para que no quede perfectamente alineado.
      const yaw = k === 'd4' ? rand(-0.15, 0.15) : rand(-0.35, 0.35);
      const final = body.rest(label ?? '').premultiply(new Quaternion().setFromAxisAngle(Z, yaw));
      body.object.position.copy(to);
      body.object.quaternion.copy(final);
      body.object.scale.setScalar(scale);
      this.scene.add(body.object);
      return { body, scale, from: to.clone(), to, axis: new Vector3(1, 0, 0), turns: 0, final };
    });
  }

  /** Muestra el último resultado, quieto. */
  show(kind: DieKind, faces: string[]) {
    cancelAnimationFrame(this.raf);
    this.place(kind, faces);
    this.render();
  }

  /**
   * Lanza y resuelve cuando la pieza queda quieta mostrando `faces` (una cara por dado).
   * `calm`: tirada corta, sin rebotes ni grandes giros (para "reducir movimiento").
   */
  roll(kind: DieKind, faces: string[], calm = false): Promise<void> {
    cancelAnimationFrame(this.raf);
    this.place(kind, faces);
    const coin = kind === 'Moneda';
    const half = this.halfWidth();
    const side = Math.random() < 0.5 ? -1 : 1;
    for (const [i, a] of this.actors.entries()) {
      if (coin) {
        a.axis = new Vector3(1, rand(-0.15, 0.15), 0).normalize();
        a.turns = 2 * Math.PI * (calm ? 1 : 5 + Math.floor(rand(0, 2)));
      } else {
        // Entra rodando desde un costado (o, con calma, desde muy cerca).
        a.from = calm
          ? a.to.clone().add(new Vector3(side * 1.1, rand(-0.4, 0.4), 0))
          : new Vector3(side * (half + 1.6 + i * 0.5), a.to.y + rand(-1.4, 1.4), a.to.z);
        const dir = a.to.clone().sub(a.from).setZ(0).normalize();
        // Rodar sobre la mesa: el eje es perpendicular a la dirección y a la normal de la mesa.
        const wobble = calm ? 0 : 0.3;
        a.axis = Z.clone().cross(dir).add(new Vector3(rand(-wobble, wobble), rand(-wobble, wobble), rand(-wobble, wobble))).normalize();
        a.turns = calm ? Math.PI / 2 : a.to.distanceTo(a.from) / 0.9 + rand(1.5, 3);
      }
    }
    const ms = calm ? CALM_MS : coin ? FLIP_MS : ROLL_MS;
    const t0 = performance.now();
    return new Promise((resolve) => {
      const frame = (now: number) => {
        const t = Math.min(1, (now - t0) / ms);
        for (const a of this.actors) this.pose(a, t, coin, calm);
        this.render();
        if (t < 1) this.raf = requestAnimationFrame(frame);
        else resolve();
      };
      this.raf = requestAnimationFrame(frame);
    });
  }

  private pose(a: Actor, t: number, coin: boolean, calm: boolean) {
    const o = a.body.object;
    const rest = a.to.z;
    if (coin) {
      // Sube (se acerca a la cámara) y baja girando cada vez más lento; al caer da un saltito.
      const air = Math.min(1, t / 0.82);
      const land = t > 0.82 ? (t - 0.82) / 0.18 : 0;
      const up = calm ? 1.2 : 8.4;
      o.position.set(a.to.x, a.to.y, rest + up * air * (1 - air) + 0.2 * Math.sin(Math.PI * land) * (1 - land));
      const left = a.turns * (1 - air) ** 1.6;
      o.quaternion.copy(a.final).premultiply(new Quaternion().setFromAxisAngle(a.axis, -left));
      return;
    }
    const e = easeOut(t);
    o.position.lerpVectors(a.from, a.to, e);
    // Mientras gira, el centro va a la altura de su punta más larga, para no atravesar la mesa.
    const spinning = a.body.reach * a.scale - rest;
    const bounce = calm ? 0 : 1.5 * (1 - t) ** 2 * Math.abs(Math.cos(3 * Math.PI * t));
    o.position.z = rest + spinning * (1 - e) + bounce;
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
