import { describe, expect, it } from 'vitest';
// @ts-expect-error: script de Node sin tipos
import { decidir } from '../../scripts/vigilancia.mjs';

describe('vigilancia: qué hacer según el estado de las webs', () => {
  it('todo bien: nada que cambiar, cierra el aviso si había', () => {
    expect(decidir({ principal: true, respaldo: true, dns: 'principal' })).toEqual({ aviso: 'cerrar', dns: null });
  });
  it('se cae la principal: avisa y pasa el dominio a la de respaldo', () => {
    expect(decidir({ principal: false, respaldo: true, dns: 'principal' })).toEqual({ aviso: 'caida', dns: 'respaldo' });
    expect(decidir({ principal: false, respaldo: true, dns: null })).toEqual({ aviso: 'caida', dns: null });
  });
  it('vuelve la principal: regresa el dominio', () => {
    expect(decidir({ principal: true, respaldo: true, dns: 'respaldo' })).toEqual({ aviso: 'cerrar', dns: 'principal' });
  });
  it('las dos caídas: avisa sin tocar el dominio', () => {
    expect(decidir({ principal: false, respaldo: false, dns: 'principal' })).toEqual({ aviso: 'ambas', dns: null });
  });
});
