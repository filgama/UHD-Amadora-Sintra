import { useEffect, useState } from 'react';

/** Hora atual, atualizada a cada meio minuto: os avisos por tempo têm de aparecer sem ninguém mexer no ecrã. */
export function useAgora(): Date {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setAgora(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return agora;
}
