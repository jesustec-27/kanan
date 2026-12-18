/**
 * Cuenta regresiva de la ficha: días hábiles que quedan, contando hoy.
 *
 *   npx tsx scripts/prueba-datos/prueba-plazo.ts
 */
import assert from 'node:assert/strict';
import { diasRestantes, urgencia } from '../../src/plazo';

// Aviso del viernes 9 de enero de 2026, vence el viernes 16.
const pub = '2026-01-09';
const lim = '2026-01-16';
const casos: [string, number][] = [
  ['2026-01-09', 5], // día de publicación: aún no corre, quedan los 5
  ['2026-01-10', 5], // sábado
  ['2026-01-12', 5], // lunes, primer día
  ['2026-01-15', 2],
  ['2026-01-16', 1], // último día
  ['2026-01-17', 0], // cerrado
];
for (const [hoy, esperado] of casos) {
  assert.equal(diasRestantes(pub, lim, hoy), esperado, hoy);
}

// Cruza el Viernes Santo de 2026 (3 de abril, inhábil por el calendario SAF).
assert.equal(diasRestantes('2026-03-31', '2026-04-08', '2026-04-02'), 4);

assert.equal(urgencia(0), 'cerrado');
assert.equal(urgencia(1), 'ultimo');
assert.equal(urgencia(2), 'pronto');
assert.equal(urgencia(5), 'holgado');
console.log('prueba-plazo: 11 de 11 casos bien');
