/** «1 visita», «3 visitas». Em português o zero leva plural: «0 visitas». */
export function contar(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

/** 54.3 → «54,3». */
export function numeroPt(n: number): string {
  return String(n).replace('.', ',');
}
