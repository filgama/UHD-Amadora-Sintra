/**
 * UUID v4. `crypto.randomUUID` só existe em contextos seguros (https/localhost); o piloto corre em
 * `http://servidor:3000`, por isso fora disso gera-se a partir de `crypto.getRandomValues` (RFC 4122 v4).
 * Usado pelos comandos (que também correm no browser, na aplicação local) e pelo cliente da API.
 */
export function novoId(): string {
  if (typeof globalThis.crypto.randomUUID === 'function') return globalThis.crypto.randomUUID();
  const b = globalThis.crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
