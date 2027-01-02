import test from 'node:test';
import assert from 'node:assert/strict';
import type { RegistoAlta } from '../../shared/alta';
import { dataLisboa, somarDias } from '../../shared/datas';
import { ErroComando } from '../../shared/estado';
import type { EpisodioUHD } from '../types/uhd';
import {
  altasAnulaveis,
  dataAdmissaoEpisodio,
  entradaAlta,
  erroFormularioAlta,
  foraDoNormal,
  formatarDataAlta,
  type FormularioAlta,
  destinoDoTab,
  idComandoParaEnvio,
  visitaEmCurso,
} from './altaUi';
import { registarAlta } from './comandos/alta';
import { AGORA_COMANDOS_TESTE, ctxTeste } from './comandos/testeUtil';
import { construirEstadoSeed } from './estadoInicial';

const HOJE = dataLisboa(AGORA_COMANDOS_TESTE);
const ADMISSAO = somarDias(HOJE, -3);
const form = (over: Partial<FormularioAlta> = {}): FormularioAlta => ({
  data: HOJE,
  tipoFecho: 'alta_clinica',
  destino: 'csp',
  observacao: '',
  ...over,
});
const validar = (over: Partial<FormularioAlta> = {}) => erroFormularioAlta(form(over), ADMISSAO, HOJE);

test('dataAdmissaoEpisodio: o primeiro dia de internamento é a admissão', () => {
  assert.equal(dataAdmissaoEpisodio(1, HOJE), HOJE);
  assert.equal(dataAdmissaoEpisodio(4, HOJE), ADMISSAO);
});

test('erroFormularioAlta: formulários válidos', () => {
  assert.equal(validar(), null);
  assert.equal(validar({ data: ADMISSAO }), null);
  assert.equal(validar({ tipoFecho: 'obito', destino: '' }), null);
  assert.equal(validar({ observacao: 'x'.repeat(300) }), null);
});

test('erroFormularioAlta: tipo de fecho por escolher e observação longa', () => {
  assert.equal(validar({ tipoFecho: '', destino: '' }), 'Indique o tipo de fecho.');
  assert.equal(validar({ observacao: 'x'.repeat(301) }), 'A observação tem no máximo 300 caracteres.');
});

test('erroFormularioAlta: recusa o mesmo que o comando, com a mesma mensagem', () => {
  const seed = construirEstadoSeed();
  const ep: EpisodioUHD = { ...seed.episodios[0], diaInternamento: 4, estado: 'ativo' };
  const estado = { ...seed, episodios: [ep] };
  const casos: Partial<FormularioAlta>[] = [
    { data: '' },
    { data: '2026-02-30' },
    { data: somarDias(HOJE, 1) },
    { data: somarDias(ADMISSAO, -1) },
    { destino: '' },
    { tipoFecho: 'obito', destino: 'csp' },
  ];
  for (const over of casos) {
    let mensagem = 'Data de alta inválida.'; // o formato é recusado pelo zod, sem mensagem própria
    try {
      const entrada = registarAlta.entrada.safeParse({ episodioId: ep.id, ...form(over), destino: form(over).destino || undefined });
      if (entrada.success) {
        registarAlta.executar(estado, entrada.data, ctxTeste('enfermeiro_uhd'));
        mensagem = 'o comando aceitou';
      }
    } catch (e) {
      assert.ok(e instanceof ErroComando, String(e));
      mensagem = e.message;
    }
    assert.equal(validar(over), mensagem, JSON.stringify(over));
  }
});

test('entradaAlta: só leva destino na alta clínica e observação se houver texto', () => {
  assert.deepEqual(entradaAlta('ep-1', form({ observacao: '  Sem intercorrências. ' })), {
    episodioId: 'ep-1',
    data: HOJE,
    tipoFecho: 'alta_clinica',
    destino: 'csp',
    observacao: 'Sem intercorrências.',
  });
  assert.deepEqual(entradaAlta('ep-1', form({ tipoFecho: 'obito', destino: 'csp', observacao: '  ' })), {
    episodioId: 'ep-1',
    data: HOJE,
    tipoFecho: 'obito',
  });
});

test('foraDoNormal: limiares', () => {
  const casos: [Parameters<typeof foraDoNormal>[0], number[], number[]][] = [
    // campo, normais, fora do normal
    ['pas', [100, 155], [99, 156]],
    ['pad', [60, 100], [59, 101]],
    ['fc', [55, 105], [54, 106]],
    ['spo2', [94, 100], [93]],
    ['temp', [35.5, 37.7], [35.4, 37.8]],
    ['lactato', [1, 2.4], [2.5]],
    ['pcr', [0, 0.5], [0.6]],
  ];
  for (const [campo, normais, fora] of casos) {
    for (const v of normais) assert.equal(foraDoNormal(campo, v), false, `${campo} ${v}`);
    for (const v of fora) assert.equal(foraDoNormal(campo, v), true, `${campo} ${v}`);
  }
});

test('altasAnulaveis: só as manuais de hoje e de ontem, da mais recente para a mais antiga', () => {
  const base = construirEstadoSeed().episodios[0];
  const ep = (id: string, diasAtras: number, over: Partial<RegistoAlta> = {}): EpisodioUHD => ({
    ...base,
    id,
    estado: 'alta_concluida',
    alta: {
      data: somarDias(HOJE, -diasAtras),
      tipoFecho: 'obito',
      origem: 'manual',
      registadaPor: 'Enf.ª',
      registadaEm: new Date(AGORA_COMANDOS_TESTE.getTime() - diasAtras * 86_400_000).toISOString(),
      ...over,
    },
  });
  const lista = [
    ep('ontem', 1),
    ep('anteontem', 2),
    ep('hoje', 0),
    ep('hospital', 0, { origem: 'hospital' }),
    { ...ep('antiga', 0), alta: undefined },
    { ...ep('ativo', 0), estado: 'ativo' as const },
  ];
  assert.deepEqual(altasAnulaveis(lista, AGORA_COMANDOS_TESTE).map((e) => e.id), ['hoje', 'ontem']);
});

test('formatarDataAlta', () => {
  assert.equal(formatarDataAlta('2026-07-11'), '11/07/2026');
});

test('visitaEmCurso: há check-in sem check-out', () => {
  assert.equal(visitaEmCurso({}), false);
  assert.equal(visitaEmCurso({ checkInAt: '09:00' }), true);
  assert.equal(visitaEmCurso({ checkInAt: '09:00', checkOutAt: '09:40' }), false);
  // Segunda visita do dia: chegada depois da saída anterior.
  assert.equal(visitaEmCurso({ checkInAt: '15:00', checkOutAt: '09:40' }), true);
});

test('idComandoParaEnvio: repete o id enquanto o formulário não mudar', () => {
  let n = 0;
  const gerar = () => `id-${++n}`;
  const entrada = { episodioId: 'ep-1', data: '2026-12-11', tipoFecho: 'obito' as const };
  const primeiro = idComandoParaEnvio(null, entrada, gerar);
  assert.equal(primeiro.idComando, 'id-1');
  assert.equal(idComandoParaEnvio(primeiro, { ...entrada }, gerar).idComando, 'id-1');
  assert.equal(idComandoParaEnvio(primeiro, { ...entrada, data: '2026-12-10' }, gerar).idComando, 'id-2');
});

test('destinoDoTab: o Tab dá a volta dentro da janela', () => {
  assert.equal(destinoDoTab(0, 4, false), null); // o browser avança sozinho
  assert.equal(destinoDoTab(3, 4, false), 0);
  assert.equal(destinoDoTab(0, 4, true), 3);
  assert.equal(destinoDoTab(2, 4, true), null);
  // Foco fora dos campos (perdido ou na própria janela).
  assert.equal(destinoDoTab(-1, 4, false), 0);
  assert.equal(destinoDoTab(-1, 4, true), 3);
  assert.equal(destinoDoTab(-1, 0, false), null);
});

test('destinoDoTab: com um aviso por cima, o Tab passa da janela para ele e volta', () => {
  // 1 botão do aviso + 3 da janela.
  assert.equal(destinoDoTab(0, 4, false, 1), 1);
  assert.equal(destinoDoTab(1, 4, true, 1), 0);
  assert.equal(destinoDoTab(3, 4, false, 1), 0);
  assert.equal(destinoDoTab(0, 4, true, 1), 3);
  assert.equal(destinoDoTab(2, 4, false, 1), null);
});
