import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import TarjetaReserva from './components/TarjetaReserva';
import type { Cliente } from './types';

const cliente = (extra: Partial<Cliente> = {}): Cliente => ({
  id: 'c1', nombre: 'Ana', apellidos: 'Pérez', nifNiePasaporte: 'X1', correo: '', telefono: '', direccion: '', interacciones: [], fechaRegistro: '2026-01-01', ...extra,
});
const html = (c: Cliente) => renderToString(<TarjetaReserva cliente={c} edicion={null} onEdicion={() => {}} onGuardar={() => {}} />);

describe('tarjeta en la reserva', () => {
  it('sin tarjeta ofrece añadirla', () => {
    const t = html(cliente());
    expect(t).toContain('Sin informar');
    expect(t).toContain('Añadir');
  });

  it('con tarjeta la enseña oculta salvo los 4 últimos dígitos', () => {
    const t = html(cliente({ tarjetaNumero: '4111111111111111', tarjetaCaducidad: '08/99' }));
    expect(t).toContain('•••• •••• •••• 1111');
    expect(t).not.toContain('4111 1111');
    expect(t).toContain('Editar');
  });
});
