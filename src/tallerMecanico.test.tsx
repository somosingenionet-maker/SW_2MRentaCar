import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { Tarjeta } from './components/TallerMecanico';
import { faltaKmEntrada, revisarKmSalida, type OrdenMecanico } from './utils/tallerMecanico';

const base: OrdenMecanico = {
  id: 'ot1', numero: 'OT-2026-001', estado: 'recibido', recepcion: '2026-10-30', fechaEstimadaEntrega: '2026-11-02', kilometraje: 120500,
  problema: 'Frena mal', diagnostico: 'Pastillas gastadas', notas: 'Ojo con el tornillo', actualizada: '2026-10-30T10:00:00.000Z',
  vehiculo: { matricula: '0069LJX', marca: 'Peugeot', modelo: '3008', anio: 2020, color: 'blanco' },
  tareas: [{ id: 'l1', descripcion: 'Cambiar pastillas', hecha: true, hechaPor: 'Pedro', hechaEn: '2026-10-30T11:00:00.000Z' }, { id: 'l2', descripcion: 'Purgar frenos', hecha: false }],
  piezas: [{ descripcion: 'Pastillas Brembo', cantidad: 2 }],
};

const pinta = (o: Partial<OrdenMecanico> = {}, p: Partial<Parameters<typeof Tarjeta>[0]> = {}) =>
  renderToString(
    <Tarjeta orden={{ ...base, ...o }} color="#C38DD6" ahora={Date.parse('2026-10-30T12:00:00Z')} abierta nueva={false} ocupado={null} nota="" confirmandoListo={false}
      onAbrir={() => undefined} onTarea={() => undefined} onEmpezar={() => undefined} onListo={() => undefined} onCancelarListo={() => undefined}
      onReabrir={() => undefined} onNota={() => undefined} onEnviarNota={() => undefined} {...p} />,
  );
const texto = (h: string) => h.replace(/<[^>]*>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');

describe('tarjeta del mecánico', () => {
  it('cerrada solo enseña matrícula, coche, estado y avance', () => {
    const t = texto(pinta({}, { abierta: false }));
    expect(t).toContain('0069LJX');
    expect(t).toContain('Peugeot 3008 (2020, blanco)');
    expect(t).toContain('Por empezar');
    expect(t).toContain('1 de 2 tareas');
    expect(t).not.toContain('Pastillas gastadas');
  });

  it('enseña la fecha y la hora de ingreso del coche, también con la tarjeta cerrada', () => {
    const ingreso = new Date(2026, 9, 29, 8, 5).toISOString();
    expect(texto(pinta({ ingreso }, { abierta: false }))).toContain('Ingreso: 29 oct. 2026 · 08:05');
    expect(texto(pinta({ ingreso }))).toContain('Ingreso al taller 29 oct. 2026 · 08:05');
  });

  it('sin hora de ingreso (órdenes antiguas) enseña la fecha de recepción', () => {
    expect(texto(pinta({ ingreso: null }, { abierta: false }))).toContain('Ingreso: 30 oct. 2026');
    expect(texto(pinta({ ingreso: undefined, recepcion: null }, { abierta: false }))).toContain('Ingreso: —');
  });

  it('abierta enseña los datos de trabajo, las tareas con su estado y las piezas', () => {
    const t = texto(pinta());
    for (const x of ['OT-2026-001', '120.500 km', 'Frena mal', 'Pastillas gastadas', 'Ojo con el tornillo', 'Cambiar pastillas', 'Purgar frenos', 'Pastillas Brembo', 'Pedro']) expect(t).toContain(x);
    expect(pinta()).toContain('aria-checked="true"');
    expect(pinta()).toContain('aria-checked="false"');
  });

  it('con todas las tareas hechas avisa y resalta «marcar como listo»; con tareas pendientes o ya listo, no', () => {
    const hecha = (id: string) => ({ id, descripcion: `t${id}`, hecha: true, hechaPor: 'Pedro', hechaEn: '2026-10-30T11:00:00.000Z' });
    const todo = texto(pinta({ estado: 'en_reparacion', tareas: [hecha('1'), hecha('2')] }));
    expect(todo).toContain('Todas las tareas están hechas');
    expect(todo).toContain('Todo hecho: marcar como listo');
    const pendiente = texto(pinta({ estado: 'en_reparacion' }));
    expect(pendiente).not.toContain('Todas las tareas están hechas');
    expect(pendiente).toContain('Marcar como listo');
    const listo = texto(pinta({ estado: 'listo', tareas: [hecha('1'), hecha('2')] }));
    expect(listo).not.toContain('Todas las tareas están hechas');
    expect(texto(pinta({ estado: 'en_reparacion', tareas: [] }))).not.toContain('Todas las tareas están hechas');
  });

  it('las tareas hechas enseñan cuánto tiempo llevaron, o piden indicarlo si no consta; las pendientes no enseñan botón de tiempo', () => {
    const conTiempo = pinta({ tareas: [{ id: 'l1', descripcion: 'Cambiar pastillas', hecha: true, hechaPor: 'Pedro', hechaEn: '2026-10-30T11:00:00.000Z', duracionMin: 75 }, { id: 'l2', descripcion: 'Purgar frenos', hecha: false }] });
    expect(texto(conTiempo)).toContain('1 h 15 min · cambiar');
    expect((conTiempo.match(/data-testid="duracion-tarea"/g) ?? []).length).toBe(1);
    expect(conTiempo).not.toContain('selector-duracion');
    expect(texto(pinta())).toContain('Indicar cuánto tiempo te llevó');
  });

  it('por empezar: ofrece Empezar y Marcar como listo, no Reabrir', () => {
    const t = texto(pinta({ estado: 'recibido' }));
    expect(t).toContain('Empezar reparación');
    expect(t).toContain('Marcar como listo');
    expect(t).not.toContain('Reabrir');
  });

  it('en reparación: solo Marcar como listo', () => {
    const t = texto(pinta({ estado: 'en_reparacion' }));
    expect(t).toContain('Marcar como listo');
    expect(t).not.toContain('Empezar reparación');
    expect(t).not.toContain('Reabrir');
  });

  it('listo: solo Reabrir', () => {
    const t = texto(pinta({ estado: 'listo' }));
    expect(t).toContain('Reabrir');
    expect(t).not.toContain('Marcar como listo');
    expect(t).not.toContain('Empezar reparación');
  });

  it('al marcar listo pide los kilómetros de ahora y, si quedan tareas, lo dice', () => {
    const h = pinta({ estado: 'en_reparacion' }, { confirmandoListo: true });
    const t = texto(h);
    expect(t).toContain('¿Cuántos kilómetros tiene ahora?');
    expect(t).toContain('Al entrar tenía 120.500 km.');
    expect(t).toContain('Falta 1 tarea por marcar');
    expect(h).toContain('data-testid="km-final"');
    // Sin escribirlos no se puede confirmar.
    expect(h).toMatch(/data-testid="confirmar-listo" disabled=""/);
  });

  it('una orden sin tareas lo dice y no enseña barra de avance', () => {
    const h = pinta({ tareas: [] }, { abierta: false });
    expect(texto(h)).not.toContain('tareas');
    expect(texto(pinta({ tareas: [] }))).toContain('no tiene tareas detalladas');
  });

  it('marca «Nuevo» las que acaban de asignar y bloquea los botones mientras se guarda', () => {
    expect(texto(pinta({}, { nueva: true }))).toContain('Nuevo');
    const h = pinta({ estado: 'recibido' }, { ocupado: 't-l2' });
    expect((h.match(/disabled=""/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it('no enseña precios ni datos del cliente (la función ya no los envía, y la pantalla tampoco los pinta)', () => {
    const t = texto(pinta());
    expect(t).not.toMatch(/€|precio|importe|total|cliente|teléfono|correo/i);
  });
});

describe('kilómetros al terminar', () => {
  it('admite el número con o sin puntos de millar', () => {
    expect(revisarKmSalida('120600', 120500)).toEqual({ km: 120600, error: '', aviso: '' });
    expect(revisarKmSalida(' 120.600 ', 120500).km).toBe(120600);
    expect(revisarKmSalida('120500', 120500).km).toBe(120500);
    expect(revisarKmSalida('', 120500)).toEqual({ km: null, error: '', aviso: '' });
  });
  it('rechaza decimales, letras, cero y menos km que al entrar', () => {
    for (const t of ['120,5', 'abc', '0', '-3', '1.20', '3000000']) expect(revisarKmSalida(t, null).km).toBeNull();
    expect(revisarKmSalida('1.20', null).error).toContain('sin decimales');
    expect(revisarKmSalida('120499', 120500).error).toContain('no puede ser menos');
  });
  it('si son muchos más que al entrar avisa pero deja guardar; sin km de entrada no compara', () => {
    const r = revisarKmSalida('1205000', 120500);
    expect(r.km).toBe(1205000);
    expect(r.aviso).toContain('más que al entrar');
    expect(revisarKmSalida('50', 0)).toEqual({ km: 50, error: '', aviso: '' });
  });
});

describe('km de entrada que faltan', () => {
  it('se piden si la orden no los tiene (0 o vacío) y el coche sigue en trabajo', () => {
    for (const kilometraje of [0, null, undefined]) {
      expect(faltaKmEntrada({ estado: 'recibido', kilometraje })).toBe(true);
      expect(faltaKmEntrada({ estado: 'en_reparacion', kilometraje })).toBe(true);
      expect(faltaKmEntrada({ estado: 'listo', kilometraje })).toBe(false);
    }
    expect(faltaKmEntrada({ estado: 'recibido', kilometraje: 120500 })).toBe(false);
  });
  it('la tarjeta avisa cerrada y abierta; con km anotados no', () => {
    expect(texto(pinta({ kilometraje: 0 }, { abierta: false }))).toContain('Falta el km');
    const h = pinta({ kilometraje: 0 });
    expect(texto(h)).toContain('Anota los km con los que llegó');
    expect(texto(h)).not.toContain('0 km');
    expect(h).toContain('data-testid="km-llegada"');
    expect(pinta()).not.toContain('paso-km-entrada');
    expect(pinta()).not.toContain('chip-falta-km');
  });
});
