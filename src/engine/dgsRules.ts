import type {
  CandidatoSU,
  Coordenadas,
  CriterioElegibilidade,
  EpisodioUHD,
  PoliticaElegibilidade,
  RegraAvaliada,
  ResultadoDecisaoDGS,
  SemaforoDGS,
} from '../types/uhd';
import { calcularDistanciaHaversineKm, estimarTempoConducaoHFF } from './geoRouting';
import { contar } from '../../shared/texto';

export const POLITICA_DGS_BASE: PoliticaElegibilidade = {
  policyId: 'DGS-HD-2025.1',
  nome: 'Norma Base DGS · Hospitalização Domiciliária Adultos',
  normaReferencia: 'Norma DGS Hospitalização Domiciliária em Idade Adulta (ULS Amadora/Sintra)',
  atualizadoPor: 'Norma DGS / Comissão Clínica UHD',
  atualizadoEm: 'Base v1.0',
  diagnosticosElegiveis: [
    { codigo: 'N10', nome: 'Pielonefrite aguda' },
    { codigo: 'L03', nome: 'Celulite / Erisipela' },
    { codigo: 'J18', nome: 'Pneumonia adquirida na comunidade (CURB-65 <= 2)' },
    { codigo: 'J44', nome: 'Exacerbação aguda DPOC moderada' },
    { codigo: 'I50', nome: 'Insuficiência cardíaca descompensada ligeira/moderada' },
    { codigo: 'T81', nome: 'Infeção de local cirúrgico controlada' },
    { codigo: 'A49', nome: 'Bacteriemia controlada com foco identificado' },
  ],
  criterios: [
    {
      id: 'dgs-idade',
      categoria: 'idade',
      label: 'Idade mínima adulta (UHD Adultos)',
      descricao: 'Aplica-se a utentes em idade adulta.',
      parametro: 'idade',
      operador: '>=',
      valorMin: 18,
      unidade: 'anos',
      severidadeFalha: 'exclusao',
      ativo: true,
      origem: 'dgs',
    },
    {
      id: 'dgs-exclusao-absoluta',
      categoria: 'diagnostico',
      label: 'Ausência de exclusão clínica absoluta',
      descricao: 'Exclui sépsis grave, choque, hemorragia ativa ou necessidade de UCI.',
      parametro: 'exclusao_absoluta',
      operador: 'obrigatorio',
      severidadeFalha: 'exclusao',
      ativo: true,
      origem: 'dgs',
    },
    {
      id: 'dgs-diagnostico',
      categoria: 'diagnostico',
      label: 'Diagnóstico-alvo UHD (lista ICD-10)',
      descricao: 'Diagnósticos fora da lista exigem validação médica direta.',
      parametro: 'diagnostico_lista',
      operador: 'pertence',
      severidadeFalha: 'validacao',
      ativo: true,
      origem: 'dgs',
    },
    {
      id: 'dgs-pas',
      categoria: 'estabilidade',
      label: 'Pressão arterial sistólica mínima (PAS)',
      descricao: 'Garante estabilidade hemodinâmica na admissão domiciliária.',
      parametro: 'pas',
      operador: '>=',
      valorMin: 90,
      unidade: 'mmHg',
      severidadeFalha: 'exclusao',
      ativo: true,
      origem: 'dgs',
    },
    {
      id: 'dgs-fc',
      categoria: 'estabilidade',
      label: 'Frequência cardíaca dentro do intervalo seguro',
      descricao: 'Intervalo basal aceite para internamento domiciliário.',
      parametro: 'fc',
      operador: 'entre',
      valorMin: 50,
      valorMax: 115,
      unidade: 'bpm',
      severidadeFalha: 'exclusao',
      ativo: true,
      origem: 'dgs',
    },
    {
      id: 'dgs-spo2',
      categoria: 'estabilidade',
      label: 'Saturação periférica de oxigénio mínima (SpO2)',
      descricao: 'SpO2 basal em ar ambiente ou O2 domiciliário habitual.',
      parametro: 'spo2',
      operador: '>=',
      valorMin: 92,
      unidade: '%',
      severidadeFalha: 'exclusao',
      ativo: true,
      origem: 'dgs',
    },
    {
      id: 'dgs-temp',
      categoria: 'estabilidade',
      label: 'Temperatura corporal máxima',
      descricao: 'Febre elevada persistente requer estabilização prévia no SU.',
      parametro: 'temp',
      operador: '<=',
      valorMin: 39.0,
      unidade: '°C',
      severidadeFalha: 'exclusao',
      ativo: true,
      origem: 'dgs',
    },
    {
      id: 'dgs-lactato',
      categoria: 'estabilidade',
      label: 'Lactato sérico máximo',
      descricao: 'Rastreio laboratorial de hipoperfusão tecidular.',
      parametro: 'lactato',
      operador: '<=',
      valorMin: 2.4,
      unidade: 'mmol/L',
      severidadeFalha: 'exclusao',
      ativo: true,
      origem: 'dgs',
    },
    {
      id: 'dgs-concelho',
      categoria: 'geografia',
      label: 'Concelhos da área de influência ULS',
      descricao: 'Morada de internamento real dentro dos concelhos cobertos.',
      parametro: 'concelho',
      operador: 'pertence',
      valoresPermitidos: ['Amadora', 'Sintra'],
      severidadeFalha: 'exclusao',
      ativo: true,
      origem: 'dgs',
    },
    {
      id: 'dgs-isocrona-verde',
      categoria: 'geografia',
      label: 'Tempo de carro preferencial (a partir do HFF)',
      descricao: 'Acima deste limite o candidato precisa de se ver o impacto na rota.',
      parametro: 'tempo_conducao',
      operador: '<=',
      valorMin: 30,
      unidade: 'min',
      severidadeFalha: 'validacao',
      ativo: true,
      origem: 'dgs',
    },
    {
      id: 'dgs-isocrona-max',
      categoria: 'geografia',
      label: 'Tempo de carro máximo (fora da área)',
      descricao: 'Tempo máximo de carro a partir do HFF.',
      parametro: 'tempo_conducao',
      operador: '<=',
      valorMin: 45,
      unidade: 'min',
      severidadeFalha: 'exclusao',
      ativo: true,
      origem: 'dgs',
    },
    {
      id: 'dgs-geocoder-pin',
      categoria: 'geografia',
      label: 'Localização da casa confirmada no mapa',
      descricao: 'Se a morada não foi encontrada com certeza, alguém tem de a confirmar no mapa.',
      parametro: 'geocoder_pin',
      operador: 'obrigatorio',
      severidadeFalha: 'validacao',
      ativo: true,
      origem: 'dgs',
    },
    {
      id: 'dgs-social',
      categoria: 'social',
      label: 'Checklist clínica e social (cuidador 24h, habitação, consentimento)',
      descricao: 'Validação humana estruturada obrigatória antes da admissão.',
      parametro: 'validacao_social',
      operador: 'obrigatorio',
      severidadeFalha: 'validacao',
      ativo: true,
      origem: 'dgs',
    },
  ],
};

// Backwards-compatible alias for any external exports
export const DGS_POLICY_JSON = POLITICA_DGS_BASE;

function extrairValorNumerico(
  candidato: CandidatoSU,
  parametro: CriterioElegibilidade['parametro'],
  tempoConducaoMin: number
): number | undefined {
  switch (parametro) {
    case 'idade':
      return candidato.idade;
    case 'pas':
      return candidato.sinaisVitais?.pas;
    case 'fc':
      return candidato.sinaisVitais?.fc;
    case 'spo2':
      return candidato.sinaisVitais?.spo2;
    case 'temp':
      return candidato.sinaisVitais?.temp;
    case 'lactato':
      return candidato.sinaisVitais?.lactato;
    case 'pcr':
      return candidato.sinaisVitais?.pcr;
    case 'tempo_conducao':
      return tempoConducaoMin;
    default:
      return undefined;
  }
}

/**
 * Na reavaliação de um doente internado contam os sinais medidos no episódio, não os da urgência. Uma análise
 * que não tenha sido repetida fica por validar. Só serve para avaliar: não gravar o resultado no candidato.
 */
export function comSinaisDoEpisodio(
  candidato: CandidatoSU,
  episodio: Pick<EpisodioUHD, 'sinaisVitaisAtuais'> | undefined
): CandidatoSU {
  return episodio ? { ...candidato, sinaisVitais: episodio.sinaisVitaisAtuais } : candidato;
}

/** Episódio em curso que nasceu deste candidato, se houver. */
export function episodioAtivoDe(episodios: EpisodioUHD[], candidatoId: string): EpisodioUHD | undefined {
  return episodios.find((e) => e.candidatoOrigemId === candidatoId && e.estado !== 'alta_concluida');
}

export function avaliarCandidatoDGS(
  candidato: CandidatoSU,
  politica: PoliticaElegibilidade = POLITICA_DGS_BASE,
  hospitalCoords?: Coordenadas
): ResultadoDecisaoDGS {
  const passedRules: RegraAvaliada[] = [];
  const pendingRules: RegraAvaliada[] = [];
  const failedRules: RegraAvaliada[] = [];

  const morada = candidato.moradaInternamento;
  const distanciaKm = calcularDistanciaHaversineKm(
    hospitalCoords ?? { lat: 38.7468, lon: -9.2478 },
    morada.coords
  );
  const tempoConducaoMin = estimarTempoConducaoHFF(morada.coords, morada.freguesia);

  const pushResultado = (
    criterio: CriterioElegibilidade,
    passou: boolean,
    detalhe: string
  ) => {
    if (passou) {
      passedRules.push({
        id: criterio.id,
        categoria: criterio.categoria,
        label: criterio.label,
        detalhe,
        estado: 'passou',
      });
    } else if (criterio.severidadeFalha === 'exclusao') {
      failedRules.push({
        id: criterio.id,
        categoria: criterio.categoria,
        label: criterio.label,
        detalhe,
        estado: 'falhou',
      });
    } else {
      pendingRules.push({
        id: criterio.id,
        categoria: criterio.categoria,
        label: criterio.label,
        detalhe,
        estado: 'pendente',
      });
    }
  };

  for (const criterio of politica.criterios) {
    if (!criterio.ativo) continue;

    switch (criterio.parametro) {
      case 'exclusao_absoluta': {
        const temExclusao = Boolean(candidato.criterioExclusaoAbsoluta);
        pushResultado(
          criterio,
          !temExclusao,
          temExclusao
            ? candidato.criterioExclusaoAbsoluta!
            : 'Sem critérios de exclusão absoluta sinalizados no SU'
        );
        break;
      }

      case 'diagnostico_lista': {
        const codigos = politica.diagnosticosElegiveis.map((d) => d.codigo.toUpperCase());
        const ok = codigos.includes(candidato.codigoDiagnostico.toUpperCase());
        pushResultado(
          criterio,
          ok,
          ok
            ? `${candidato.codigoDiagnostico} · ${candidato.diagnostico}`
            : `${candidato.codigoDiagnostico} · ${candidato.diagnostico} não consta na lista aprovada (${codigos.join(', ')})`
        );
        break;
      }

      case 'concelho': {
        const permitidos = criterio.valoresPermitidos ?? ['Amadora', 'Sintra'];
        const ok = permitidos.some(
          (c) => c.toLowerCase() === morada.concelho.toLowerCase()
        );
        pushResultado(
          criterio,
          ok,
          `${morada.freguesia}, ${morada.concelho} (permitidos: ${permitidos.join(', ')})`
        );
        break;
      }

      case 'geocoder_pin': {
        const ok =
          morada.confiancaGeocoder !== 'baixa' || morada.pinConfirmadoManualmente;
        pushResultado(
          criterio,
          ok,
          ok
            ? morada.pinConfirmadoManualmente
              ? 'Pin ajustado manualmente na admissão'
              : 'Morada encontrada com segurança'
            : 'Morada por confirmar no mapa antes da rota'
        );
        break;
      }

      case 'validacao_social': {
        const v = candidato.validacao;
        const faltas: string[] = [];
        if (!v.cuidador24h) faltas.push('Cuidador 24h');
        if (!v.condicoesHabitacao) faltas.push('Habitação');
        if (!v.consentimentoInformado) faltas.push('Consentimento');
        if (!v.contactoValidado) faltas.push('Telefone');
        pushResultado(
          criterio,
          faltas.length === 0,
          faltas.length === 0
            ? 'Cuidador 24h, habitação, consentimento e contacto confirmados'
            : `Faltam confirmar: ${faltas.join(', ')}`
        );
        break;
      }

      case 'checklist_personalizado': {
        const confirmado = Boolean(
          candidato.validacao.validacoesPersonalizadas?.[criterio.id]
        );
        pushResultado(
          criterio,
          confirmado,
          confirmado
            ? 'Critério institucional confirmado na validação humana'
            : `${criterio.descricao || 'Requer confirmação na validação humana UHD'}`
        );
        break;
      }

      default: {
        // Numeric clinical / geographic threshold evaluation
        const valor = extrairValorNumerico(candidato, criterio.parametro, tempoConducaoMin);
        const unidade = criterio.unidade ? ` ${criterio.unidade}` : '';

        // Sem valor registado o critério não pode ser dado como cumprido nem como falhado
        if (valor === undefined || valor === null || !Number.isFinite(valor)) {
          pendingRules.push({
            id: criterio.id,
            categoria: criterio.categoria,
            label: criterio.label,
            detalhe: 'Sem valor registado no episódio — medir e confirmar antes da admissão',
            estado: 'pendente',
            semDados: true,
          });
          break;
        }

        let passou: boolean | undefined;
        let regraTexto = '';

        if (criterio.operador === '>=' && criterio.valorMin !== undefined) {
          passou = valor >= criterio.valorMin;
          regraTexto = `mínimo ${criterio.valorMin}${unidade}`;
        } else if (criterio.operador === '<=' && criterio.valorMin !== undefined) {
          passou = valor <= criterio.valorMin;
          regraTexto = `máximo ${criterio.valorMin}${unidade}`;
        } else if (
          criterio.operador === 'entre' &&
          criterio.valorMin !== undefined &&
          criterio.valorMax !== undefined
        ) {
          passou = valor >= criterio.valorMin && valor <= criterio.valorMax;
          regraTexto = `alvo ${criterio.valorMin}–${criterio.valorMax}${unidade}`;
        }

        // Operador ou limites em falta: não há regra para aplicar, por isso não se dá como cumprido
        if (passou === undefined) {
          pendingRules.push({
            id: criterio.id,
            categoria: criterio.categoria,
            label: criterio.label,
            detalhe: 'Critério mal configurado (faltam limites) — corrigir na política de critérios',
            estado: 'pendente',
            semDados: true,
          });
          break;
        }

        const valorFormatado =
          criterio.parametro === 'temp' ||
          criterio.parametro === 'lactato' ||
          criterio.parametro === 'pcr'
            ? valor.toFixed(1)
            : String(valor);

        const detalheExtra =
          criterio.parametro === 'tempo_conducao'
            ? ` (${morada.freguesia}, ${distanciaKm.toFixed(1)} km)`
            : '';

        pushResultado(
          criterio,
          passou,
          `Valor: ${valorFormatado}${unidade}${detalheExtra} · regra ${regraTexto}`
        );
        break;
      }
    }
  }

  let semaforo: SemaforoDGS = 'verde';
  if (failedRules.length > 0) {
    semaforo = 'vermelho';
  } else if (pendingRules.length > 0) {
    semaforo = 'amarelo';
  }

  const resumo =
    semaforo === 'verde'
      ? `Elegível pela política ${politica.policyId} (${passedRules.length} critérios cumpridos)`
      : semaforo === 'amarelo'
        ? `Elegível clinicamente — ${contar(pendingRules.length, 'validação pendente', 'validações pendentes')}`
        : `Excluído (${politica.policyId}) — ${failedRules.map((r) => r.label).join('; ')}`;

  return {
    semaforo,
    policyVersion: politica.policyId,
    tempoConducaoMin,
    distanciaKm,
    passedRules,
    pendingRules,
    failedRules,
    resumo,
  };
}
