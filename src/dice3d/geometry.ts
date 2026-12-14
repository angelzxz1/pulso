import {
  BufferGeometry,
  BoxGeometry,
  DodecahedronGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  Matrix4,
  OctahedronGeometry,
  Quaternion,
  TetrahedronGeometry,
  Vector3,
} from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import type { DieKind } from '../logic/types';

/** Una cara del dado, en coordenadas del propio dado. */
export interface Face {
  label: string;
  normal: Vector3;
  /** Hacia dónde queda "arriba" el número, dentro del plano de la cara. */
  up: Vector3;
  /** Distancia del centro de la cara a su borde más cercano y a su vértice más lejano. */
  inradius: number;
  outradius: number;
}

export interface DieShape {
  /** Geometría con un grupo por cara (materialIndex = índice de la cara) y UV planas por cara. */
  geometry: BufferGeometry;
  faces: Face[];
}

/** Trapezoedro pentagonal (d10), con caras planas. */
function d10Geometry(): BufferGeometry {
  const cos36 = Math.cos(Math.PI / 5);
  const a = 0.12;
  const h = (a * (1 + cos36)) / (1 - cos36);
  const pts = [new Vector3(0, 0, h), new Vector3(0, 0, -h)];
  for (let i = 0; i < 10; i++) {
    const t = (i * Math.PI) / 5;
    pts.push(new Vector3(Math.cos(t), Math.sin(t), i % 2 ? -a : a));
  }
  const g = new ConvexGeometry(pts);
  g.scale(1.05, 1.05, 1.05);
  return g;
}

function baseGeometry(kind: Exclude<DieKind, 'Moneda'>): BufferGeometry {
  switch (kind) {
    case 'd4': return new TetrahedronGeometry(1.25);
    case 'd6': return new BoxGeometry(1.45, 1.45, 1.45);
    case 'd8': return new OctahedronGeometry(1.2);
    case 'd10': case 'd100': return d10Geometry();
    case 'd12': return new DodecahedronGeometry(1.15);
    case 'd20': return new IcosahedronGeometry(1.2);
  }
}

/**
 * Agrupa los triángulos de la geometría por cara plana y le pone a cada cara su etiqueta.
 * Si las caras tienen opuesta (todos menos el d4), las opuestas suman lo mismo, como en un dado real.
 */
export function buildShape(kind: Exclude<DieKind, 'Moneda'>, labels: string[]): DieShape {
  const src = baseGeometry(kind).toNonIndexed();
  const pos = src.getAttribute('position');
  const list: { normal: Vector3; tris: Vector3[][] }[] = [];
  const ab = new Vector3();
  const ac = new Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    const tri = [0, 1, 2].map((j) => new Vector3().fromBufferAttribute(pos, i + j));
    const n = ab.subVectors(tri[1], tri[0]).clone().cross(ac.subVectors(tri[2], tri[0])).normalize();
    let c = list.find((x) => x.normal.dot(n) > 0.9999);
    if (!c) list.push((c = { normal: n, tris: [] }));
    c.tris.push(tri);
  }
  if (list.length !== labels.length) throw new Error(`${kind}: ${list.length} caras, ${labels.length} etiquetas`);

  // Orden de etiquetas: si hay caras opuestas, la i-ésima va frente a la (n-1-i)-ésima.
  const order: number[] = new Array(list.length).fill(-1);
  const opposite = (i: number) => list.findIndex((c) => c.normal.dot(list[i].normal) < -0.999);
  if (list.every((_, i) => opposite(i) >= 0)) {
    let next = 0;
    for (let i = 0; i < list.length; i++) {
      if (order[i] >= 0) continue;
      order[i] = next;
      order[opposite(i)] = list.length - 1 - next;
      next++;
    }
  } else {
    list.forEach((_, i) => (order[i] = i));
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const geometry = new BufferGeometry();
  const faces: Face[] = new Array(list.length);
  let start = 0;
  list.forEach((c, i) => {
    const verts: Vector3[] = [];
    for (const t of c.tris) for (const v of t) if (!verts.some((w) => w.distanceTo(v) < 1e-4)) verts.push(v);
    // Centro por área (en una cometa del d10 queda hacia la parte ancha, donde cabe el número).
    const center = new Vector3();
    let area = 0;
    for (const [p, q, r] of c.tris) {
      const w = q.clone().sub(p).cross(r.clone().sub(p)).length() / 2;
      center.addScaledVector(p.clone().add(q).add(r).divideScalar(3), w);
      area += w;
    }
    center.divideScalar(area);
    const dists = verts.map((v) => v.distanceTo(center));
    const outradius = Math.max(...dists);
    const regular = Math.max(...dists) - Math.min(...dists) < 1e-3;
    // Polígono regular con lados pares (cuadrado): arriba hacia el medio de un lado; si no, hacia el vértice más lejano.
    let up: Vector3;
    if (regular && verts.length % 2 === 0) {
      const ordered = sortAround(verts, center, c.normal);
      up = ordered[0].clone().add(ordered[1]).multiplyScalar(0.5).sub(center);
    } else {
      up = verts[dists.indexOf(outradius)].clone().sub(center);
    }
    up.projectOnPlane(c.normal).normalize();
    const right = up.clone().cross(c.normal).normalize();
    const ordered = sortAround(verts, center, c.normal);
    let inradius = Infinity;
    for (let j = 0; j < ordered.length; j++) {
      const p = ordered[j];
      const q = ordered[(j + 1) % ordered.length];
      const mid = p.clone().add(q).multiplyScalar(0.5);
      const edge = q.clone().sub(p).normalize();
      const toC = center.clone().sub(p);
      inradius = Math.min(inradius, toC.sub(edge.multiplyScalar(toC.dot(edge))).length(), mid.distanceTo(center));
    }
    for (const t of c.tris) {
      for (const v of t) {
        positions.push(v.x, v.y, v.z);
        normals.push(c.normal.x, c.normal.y, c.normal.z);
        const d = v.clone().sub(center);
        uvs.push(0.5 + d.dot(right) / (2 * outradius), 0.5 + d.dot(up) / (2 * outradius));
      }
    }
    geometry.addGroup(start, c.tris.length * 3, i);
    start += c.tris.length * 3;
    faces[i] = { label: labels[order[i]], normal: c.normal.clone(), up, inradius, outradius };
  });
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  src.dispose();
  return { geometry, faces };
}

function sortAround(verts: Vector3[], center: Vector3, normal: Vector3): Vector3[] {
  const u = verts[0].clone().sub(center).normalize();
  const w = normal.clone().cross(u);
  return [...verts].sort((p, q) => {
    const dp = p.clone().sub(center);
    const dq = q.clone().sub(center);
    return Math.atan2(dp.dot(w), dp.dot(u)) - Math.atan2(dq.dot(w), dq.dot(u));
  });
}

/** Giro que deja la cara mirando a la cámara (+z), con su número derecho (+y). */
export function faceToCamera(face: Face): Quaternion {
  const right = face.up.clone().cross(face.normal).normalize();
  const basis = new Matrix4().makeBasis(right, face.up, face.normal);
  return new Quaternion().setFromRotationMatrix(basis).invert();
}

/** Etiquetas de las caras. El d100 son dos d10: decenas (00–90) y unidades (0–9). */
export function dieLabels(kind: Exclude<DieKind, 'Moneda'> | 'd100u'): string[] {
  if (kind === 'd100') return Array.from({ length: 10 }, (_, i) => `${i}0`);
  if (kind === 'd100u') return Array.from({ length: 10 }, (_, i) => String(i));
  if (kind === 'd10') return Array.from({ length: 10 }, (_, i) => String(i + 1));
  const n = { d4: 4, d6: 6, d8: 8, d12: 12, d20: 20 }[kind];
  return Array.from({ length: n }, (_, i) => String(i + 1));
}

/** d100 = decenas (00–90) + unidades (0–9); 00 + 0 es 100. */
export function splitPercentile(value: number): { tens: string; units: string } {
  return { tens: `${Math.floor(value / 10) % 10}0`, units: String(value % 10) };
}
