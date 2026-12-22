const ENTIDADES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Para texto de utilizadores ou de outros sistemas metido em HTML (os balões do Leaflet não o protegem). */
export const escaparHtml = (texto: string): string => texto.replace(/[&<>"']/g, (c) => ENTIDADES[c]!);
