import { useEffect, useState } from 'react';

/** Relógio local atualizado a cada segundo (horário do dispositivo). */
export function useRelogioLocal(): Date {
  const [agora, setAgora] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setAgora(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  return agora;
}

export function formatarHoraLocal(data: Date): string {
  return data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatarDataCurta(data: Date): string {
  return data.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' });
}
