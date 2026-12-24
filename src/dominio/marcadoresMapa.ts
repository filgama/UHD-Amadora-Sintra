export interface PontoEcra {
  x: number;
  y: number;
}

/**
 * Afasta os marcadores que se tapam, em píxeis, mexendo o menos possível. O primeiro ponto (o hospital) não se mexe.
 * Só muda o desenho: a localização guardada fica igual.
 */
export function afastarMarcadores(pontos: PontoEcra[], distancia: number): PontoEcra[] {
  const r = pontos.map((p) => ({ ...p }));
  for (let volta = 0; volta < 200; volta++) {
    let mexeu = false;
    for (let i = 0; i < r.length; i++) {
      for (let j = i + 1; j < r.length; j++) {
        let dx = r[j].x - r[i].x;
        let dy = r[j].y - r[i].y;
        let d = Math.hypot(dx, dy);
        if (d >= distancia - 0.5) continue;
        if (d < 0.01) {
          // Mesma morada: cada um segue a sua direção, sempre a mesma.
          dx = Math.cos(j * 2.4);
          dy = Math.sin(j * 2.4);
          d = 1;
        }
        const falta = distancia - Math.hypot(r[j].x - r[i].x, r[j].y - r[i].y);
        const parteI = i === 0 ? 0 : falta / 2;
        const parteJ = falta - parteI;
        r[i].x -= (dx / d) * parteI;
        r[i].y -= (dy / d) * parteI;
        r[j].x += (dx / d) * parteJ;
        r[j].y += (dy / d) * parteJ;
        mexeu = true;
      }
    }
    if (!mexeu) break;
  }
  return r;
}
