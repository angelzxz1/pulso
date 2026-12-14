import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { buildShape, d4Vertices, dieLabels, faceToCamera, splitPercentile, vertexUp } from './geometry';

const KINDS = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'] as const;

describe('dados 3D', () => {
  it('cada dado tiene una cara por resultado, todas distintas', () => {
    for (const k of KINDS) {
      const { faces, geometry } = buildShape(k, dieLabels(k));
      const n = k === 'd100' ? 10 : Number(k.slice(1));
      expect(faces).toHaveLength(n);
      expect(new Set(faces.map((f) => f.label)).size).toBe(n);
      expect(geometry.groups).toHaveLength(n);
    }
  });

  it('las caras opuestas suman lo mismo (d6: 7, d20: 21)', () => {
    for (const [k, sum] of [['d6', 7], ['d8', 9], ['d12', 13], ['d20', 21]] as const) {
      const { faces } = buildShape(k, dieLabels(k));
      for (const f of faces) {
        const o = faces.find((g) => g.normal.dot(f.normal) < -0.999)!;
        expect(Number(f.label) + Number(o.label)).toBe(sum);
      }
    }
  });

  it('el giro final deja la cara del resultado mirando a la cámara y derecha', () => {
    for (const k of KINDS) {
      for (const f of buildShape(k, dieLabels(k)).faces) {
        const q = faceToCamera(f);
        const n = f.normal.clone().applyQuaternion(q);
        const up = f.up.clone().applyQuaternion(q);
        expect(n.distanceTo(new Vector3(0, 0, 1))).toBeLessThan(1e-6);
        expect(up.distanceTo(new Vector3(0, 1, 0))).toBeLessThan(1e-6);
      }
    }
  });

  it('d4: el resultado es la punta de arriba, apoyado en la cara opuesta', () => {
    const { faces } = buildShape('d4', dieLabels('d4'));
    const tips = d4Vertices(faces);
    expect(tips.map((t) => t.label)).toEqual(['1', '2', '3', '4']);
    for (const tip of tips) {
      const q = vertexUp(tip.at, faces);
      const up = tip.at.clone().applyQuaternion(q);
      // La punta queda justo arriba del centro.
      expect(up.x ** 2 + up.y ** 2).toBeLessThan(1e-9);
      expect(up.z).toBeGreaterThan(0);
      // La cara opuesta queda apoyada (normal hacia abajo).
      const base = faces.find((f) => !f.verts.some((v) => v.distanceTo(tip.at) < 1e-4))!;
      expect(base.normal.clone().applyQuaternion(q).z).toBeCloseTo(-1, 6);
      // Una de las caras de la punta mira hacia quien tira (−y).
      const front = faces.map((f) => f.normal.clone().applyQuaternion(q)).find((n) => Math.abs(n.x) < 1e-6 && n.y < 0);
      expect(front).toBeDefined();
    }
  });

  it('d100 se lee como decenas + unidades', () => {
    expect(splitPercentile(57)).toEqual({ tens: '50', units: '7' });
    expect(splitPercentile(7)).toEqual({ tens: '00', units: '7' });
    expect(splitPercentile(100)).toEqual({ tens: '00', units: '0' });
    expect(splitPercentile(30)).toEqual({ tens: '30', units: '0' });
  });
});
