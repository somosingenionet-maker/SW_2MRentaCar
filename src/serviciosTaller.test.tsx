import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { SelectorServicio } from './components/SelectorServicio';
import ServiciosPanel from './components/ServiciosPanel';
import { cambiarTipoLinea, nombreServicioRepetido, ordenarServicios, precioManoDeObra, puedeGuardarComoServicio, servicioPorNombre, serviciosDisponibles } from './utils/serviciosTaller';
import type { ServicioTaller } from './types';

const servicios: ServicioTaller[] = [
  { id: 's3', nombre: 'Revisión pre-ITV', precio: 80, activo: true, orden: 3 },
  { id: 's1', nombre: 'Mano de obra', precio: 45, activo: true, orden: 1 },
  { id: 's2', nombre: 'Cambio de aceite', precio: 120, activo: true, orden: 2 },
  { id: 's4', nombre: 'Lavado', precio: 15, activo: false, orden: 4 },
];
const texto = (h: string) => h.replace(/<[^>]*>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');
const nop = () => undefined;

describe('servicios del taller: reglas', () => {
  it('se ordenan por el orden elegido y solo se ofrecen los disponibles', () => {
    expect(ordenarServicios(servicios).map(s => s.id)).toEqual(['s1', 's2', 's3', 's4']);
    expect(serviciosDisponibles(servicios).map(s => s.nombre)).toEqual(['Mano de obra', 'Cambio de aceite', 'Revisión pre-ITV']);
  });
  it('el nombre no se repite (sin distinguir mayúsculas ni espacios); al editar, el propio no cuenta', () => {
    expect(nombreServicioRepetido(servicios, '  cambio  de ACEITE ')).toBe(true);
    expect(nombreServicioRepetido(servicios, 'Cambio de aceite', 's2')).toBe(false);
    expect(nombreServicioRepetido(servicios, 'Alineación')).toBe(false);
  });
  it('reconoce un servicio por lo escrito en la descripción', () => {
    expect(servicioPorNombre(servicios, 'mano de obra')?.id).toBe('s1');
    expect(servicioPorNombre(servicios, 'Mano de obra extra')).toBeUndefined();
  });
  it('se puede guardar como servicio una mano de obra nueva con precio, no un producto ni un nombre que ya existe', () => {
    expect(puedeGuardarComoServicio(servicios, { tipo: 'mano_de_obra', descripcion: 'Alineación', precioUnitario: 35 })).toBe(true);
    expect(puedeGuardarComoServicio(servicios, { tipo: 'mano_de_obra', descripcion: 'Alineación', precioUnitario: 0 })).toBe(true);
    expect(puedeGuardarComoServicio(servicios, { tipo: 'producto', descripcion: 'Filtro', precioUnitario: 10 })).toBe(false);
    expect(puedeGuardarComoServicio(servicios, { tipo: 'mano_de_obra', descripcion: 'Alineación', precioUnitario: '' })).toBe(false);
    expect(puedeGuardarComoServicio(servicios, { tipo: 'mano_de_obra', descripcion: '  ', precioUnitario: 35 })).toBe(false);
    expect(puedeGuardarComoServicio(servicios, { tipo: 'mano_de_obra', descripcion: 'cambio de aceite', precioUnitario: 99 })).toBe(false);
  });
});

describe('precio de mano de obra por defecto', () => {
  it('es el del servicio «Mano de obra», aunque se haya renombrado el original o esté oculto', () => {
    expect(precioManoDeObra([{ id: 'x', nombre: 'mano de obra', precio: 50, activo: true, orden: 1 }])).toBe(50);
    expect(precioManoDeObra([{ id: 'serv-mano-de-obra', nombre: 'Hora de taller', precio: 48, activo: false, orden: 1 }])).toBe(48);
  });
  it('si no existe ese servicio, son 45 €', () => {
    expect(precioManoDeObra([])).toBe(45);
    expect(precioManoDeObra(servicios.filter(x => x.id !== 's1'))).toBe(45);
  });
  it('al pasar a producto se quita el precio por defecto, pero no uno escrito a mano; al volver se repone', () => {
    const mano = { tipo: 'mano_de_obra', precioUnitario: 45 as number | '' };
    expect(cambiarTipoLinea(mano, 'producto', 45).precioUnitario).toBe('');
    expect(cambiarTipoLinea({ ...mano, precioUnitario: 60 }, 'producto', 45).precioUnitario).toBe(60);
    expect(cambiarTipoLinea({ tipo: 'producto', precioUnitario: '' as number | '' }, 'mano_de_obra', 45).precioUnitario).toBe(45);
    expect(cambiarTipoLinea({ tipo: 'producto', precioUnitario: 12 as number | '' }, 'mano_de_obra', 45).precioUnitario).toBe(12);
  });
});

describe('selector de servicio en la línea de la orden', () => {
  const pinta = (o: Partial<Parameters<typeof SelectorServicio>[0]> = {}) => renderToString(
    <SelectorServicio tipo="mano_de_obra" descripcion="" precioUnitario="" servicios={servicios} esFlota={false} guardar={false} onElegir={nop} onGuardar={nop} {...o} />,
  );
  it('con mano de obra ofrece los servicios disponibles con su precio, en orden', () => {
    const t = texto(pinta());
    expect(t).toContain('Elegir un servicio del taller');
    expect(t).toMatch(/Mano de obra — 45,00 €.*Cambio de aceite — 120,00 €.*Revisión pre-ITV — 80,00 €/);
    expect(t).not.toContain('Lavado');
  });
  it('con producto no aparece', () => {
    expect(pinta({ tipo: 'producto' })).toBe('');
  });
  it('si la descripción es la de un servicio, sale elegido', () => {
    expect(pinta({ descripcion: 'Cambio de aceite', precioUnitario: 120 })).toMatch(/<option value="s2" selected="">/);
  });
  it('una descripción nueva con precio ofrece guardarla; en la flota propia no', () => {
    expect(texto(pinta({ descripcion: 'Alineación', precioUnitario: 35 }))).toMatch(/Guardar « ?Alineación ?» \( ?35,00 €\) en Servicios del taller/);
    expect(pinta({ descripcion: 'Alineación', precioUnitario: 35, esFlota: true })).not.toContain('guardar-servicio');
  });
  it('sin servicios y sin nada que guardar no pinta nada', () => {
    expect(pinta({ servicios: [] })).toBe('');
  });
});

describe('panel de servicios en Empresa', () => {
  it('lista los servicios con su precio, marca los no disponibles y explica cómo se usan', () => {
    const t = texto(renderToString(<ServiciosPanel servicios={servicios} onAdd={nop} onUpdate={nop} onDelete={nop} />));
    expect(t).toContain('Servicios del taller');
    expect(t).toMatch(/Mano de obra 45,00 €.*Cambio de aceite 120,00 €.*Revisión pre-ITV 80,00 €/);
    expect(t).toContain('Lavado No disponible');
    expect(t).toMatch(/Mano de obra 45,00 € ?Precio por hora por defecto/);
    expect(t).toContain('Cambiar o eliminar un servicio no toca las órdenes');
  });
});
