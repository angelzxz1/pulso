import { expect, it } from 'vitest';
import { linkPath } from './links';

it('solo abre enlaces de Pulso', () => {
  expect(linkPath('https://pulsotracker.com/entrar/K7MQ2XRD#ABC234')).toBe('/entrar/K7MQ2XRD#ABC234');
  expect(linkPath('https://pulsotracker.com/liga/K7MQ-2XRD')).toBe('/liga/K7MQ2XRD');
  for (const v of ['https://otra.com/entrar/K7MQ2XRD#ABC234', 'https://pulsotracker.com/', 'https://pulsotracker.com/privacidad', 'nada']) expect(linkPath(v)).toBeNull();
});
