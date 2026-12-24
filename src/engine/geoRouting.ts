import { naRota } from './rota';
import type {
  CandidatoSU,
  Coordenadas,
  EpisodioUHD,
  EquipaTurno,
  ParagemCalculada,
  RotaEquipaCalculada,
  SimulacaoWhatIf,
} from '../types/uhd';
import { contar } from '../../shared/texto';

// Hospital Prof. Doutor Fernando Fonseca (HFF) — IC19, Amadora
export const HFF_COORDS: Coordenadas = {
  lat: 38.7468,
  lon: -9.2478,
};

export const TEAM_COLORS: Record<string, string> = {
  'eq-a': '#096F35',
  'eq-b': '#1D5B8C',
  'eq-c': '#80171B',
};

// Realistic driving isochrone polygons around HFF (reflecting IC19, CRIL, A16, Sintra hills)
export const ISOCRONAS_HFF: {
  minutos: 20 | 30 | 45;
  label: string;
  cor: string;
  fillOpacity: number;
  poligono: [number, number][];
}[] = [
  {
    minutos: 20,
    label: 'Até 20 min de carro (Amadora / Queluz / Massamá)',
    cor: '#096F35',
    fillOpacity: 0.1,
    poligono: [
      [38.784, -9.235],
      [38.779, -9.205],
      [38.758, -9.198],
      [38.732, -9.205],
      [38.724, -9.248],
      [38.735, -9.295],
      [38.758, -9.312],
      [38.776, -9.294],
      [38.786, -9.266],
    ],
  },
  {
    minutos: 30,
    label: 'Até 30 min de carro (Cacém / Rio de Mouro / Mem Martins)',
    cor: '#1D5B8C',
    fillOpacity: 0.07,
    poligono: [
      [38.812, -9.245],
      [38.802, -9.19],
      [38.765, -9.182],
      [38.722, -9.192],
      [38.712, -9.255],
      [38.724, -9.338],
      [38.758, -9.365],
      [38.795, -9.358],
      [38.816, -9.312],
    ],
  },
  {
    minutos: 45,
    label: 'Até 45 min de carro (Sintra Vila / Colares / Periferia)',
    cor: '#B89100',
    fillOpacity: 0.05,
    poligono: [
      [38.855, -9.25],
      [38.832, -9.175],
      [38.768, -9.168],
      [38.705, -9.18],
      [38.698, -9.285],
      [38.742, -9.415],
      [38.798, -9.465],
      [38.842, -9.425],
      [38.865, -9.34],
    ],
  },
];

export function calcularDistanciaHaversineMetros(a: Coordenadas, b: Coordenadas): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function calcularDistanciaHaversineKm(a: Coordenadas, b: Coordenadas): number {
  return calcularDistanciaHaversineMetros(a, b) / 1000;
}

// Road network distance approximation (Amadora/Sintra road circuity factor ~1.34x)
export function calcularDistanciaViariaKm(a: Coordenadas, b: Coordenadas): number {
  return Number((calcularDistanciaHaversineKm(a, b) * 1.34).toFixed(2));
}

// Local offline GPS geofence verification (Edge Case #3: tolerant 180m radius for dense buildings)
export function verificarGeofenceOffline(
  gpsAtual: Coordenadas,
  moradaDoente: Coordenadas,
  raioToleranciaMetros = 180
): {
  dentroDoRaio: boolean;
  distanciaMetros: number;
  raioToleranciaMetros: number;
} {
  const distanciaMetros = Math.round(
    calcularDistanciaHaversineMetros(gpsAtual, moradaDoente)
  );
  return {
    dentroDoRaio: distanciaMetros <= raioToleranciaMetros,
    distanciaMetros,
    raioToleranciaMetros,
  };
}

// Realistic driving time from HFF considering IC19/urban Amadora vs Sintra Serra/Colares
export function estimarTempoConducaoHFF(
  destino: Coordenadas,
  freguesia?: string,
  fatorTransito = 1.0
): number {
  const kmViarios = calcularDistanciaViariaKm(HFF_COORDS, destino);
  let velocidadeMediaKmH = 34;

  const freg = (freguesia ?? '').toLowerCase();
  if (freg.includes('colares') || freg.includes('terrugem') || freg.includes('são joão das lampas')) {
    velocidadeMediaKmH = 40; // IC19 + A16/N247 até periferia de Sintra (~38-42 min)
  } else if (freg.includes('sintra') || freg.includes('mem martins') || freg.includes('rio de mouro')) {
    velocidadeMediaKmH = 36; // IC19 + acessos locais
  } else if (freg.includes('amadora') || freg.includes('venteira') || freg.includes('falagueira') || freg.includes('mina')) {
    velocidadeMediaKmH = 27; // Tráfego urbano denso e estacionamento
  }

  const baseMin = Math.round((kmViarios / velocidadeMediaKmH) * 60 + 3);
  return Math.max(6, Math.round(baseMin * fatorTransito));
}

export function estimarTempoViagemEntrePontosMin(
  a: Coordenadas,
  b: Coordenadas,
  fatorTransito = 1.0
): number {
  const kmViarios = calcularDistanciaViariaKm(a, b);
  if (kmViarios < 0.05) return 0;
  const velocidadeKmH = 30;
  return Math.max(4, Math.round(((kmViarios / velocidadeKmH) * 60 + 3) * fatorTransito));
}

export function horaParaMinutos(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutosParaHora(totalMin: number): string {
  const clamped = ((Math.round(totalMin) % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// Privacy-preserving deep links (ONLY latitude and longitude — zero PII/clinical data)
/** Com `morada`, navega pelo texto: usa-se quando a localização no mapa está por confirmar. */
export function gerarDeepLinksNavegacao(coords: Coordenadas, morada?: string): {
  wazeUrl: string;
  googleMapsUrl: string;
} {
  if (morada) {
    const q = encodeURIComponent(morada);
    return {
      wazeUrl: `https://waze.com/ul?q=${q}&navigate=yes`,
      googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${q}`,
    };
  }
  const lat = coords.lat.toFixed(6);
  const lon = coords.lon.toFixed(6);
  return {
    wazeUrl: `https://waze.com/ul?ll=${lat},${lon}&navigate=yes`,
    googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`,
  };
}

// Evaluate current assigned routes for every active team
export function calcularRotasAtuais(
  equipas: EquipaTurno[],
  episodios: EpisodioUHD[],
  fatorTransito = 1.0
): RotaEquipaCalculada[] {
  const ativos = episodios.filter(naRota);

  return equipas
    .filter((eq) => eq.ativa)
    .map((equipa) => {
      const stops = ativos
        .filter((e) => e.equipaId === equipa.id)
        .sort((a, b) => a.ordemNaRota - b.ordemNaRota);

      let cursorCoords = HFF_COORDS;
      let cursorMin = horaParaMinutos(equipa.horaSaida);
      let distanciaTotalKm = 0;
      let tempoViagemTotalMin = 0;
      let tempoClinicoTotalMin = 0;
      let violacoesJanela = 0;

      const paragens: ParagemCalculada[] = stops.map((ep, idx) => {
        const distKm = calcularDistanciaViariaKm(cursorCoords, ep.moradaInternamento.coords);
        const travelMin = estimarTempoViagemEntrePontosMin(
          cursorCoords,
          ep.moradaInternamento.coords,
          fatorTransito
        );
        const chegadaMin = cursorMin + travelMin + (idx === 0 ? 0 : 0);
        const janelaInicioMin = horaParaMinutos(ep.prescricao.janelaInicio);
        const janelaFimMin = horaParaMinutos(ep.prescricao.janelaFim);

        const inicioAtendimento = Math.max(chegadaMin, janelaInicioMin);
        const violacaoJanelaMin =
          chegadaMin > janelaFimMin ? chegadaMin - janelaFimMin : 0;
        if (violacaoJanelaMin > 0) violacoesJanela += 1;

        const duracaoEfetiva = ep.duracaoVisitaMin + ep.atrasoAcumuladoMin;
        const saidaMin = inicioAtendimento + duracaoEfetiva;

        distanciaTotalKm += distKm;
        tempoViagemTotalMin += travelMin;
        tempoClinicoTotalMin += duracaoEfetiva;
        cursorCoords = ep.moradaInternamento.coords;
        cursorMin = saidaMin;

        return {
          episodioId: ep.id,
          nomeDoente: ep.nome,
          freguesia: ep.moradaInternamento.freguesia,
          ordem: idx + 1,
          distanciaDesdeAnteriorKm: distKm,
          tempoViagemMin: travelMin,
          etaChegada: minutosParaHora(chegadaMin),
          etaSaida: minutosParaHora(saidaMin),
          janelaInicio: ep.prescricao.janelaInicio,
          janelaFim: ep.prescricao.janelaFim,
          duracaoVisitaMin: duracaoEfetiva,
          violacaoJanelaMin,
          coords: ep.moradaInternamento.coords,
          concluida: ep.visitaConcluidaHoje,
        };
      });

      // Return trip to HFF
      let regressoMin = cursorMin;
      if (stops.length > 0) {
        const returnDist = calcularDistanciaViariaKm(cursorCoords, HFF_COORDS);
        const returnTravel = estimarTempoViagemEntrePontosMin(
          cursorCoords,
          HFF_COORDS,
          fatorTransito
        );
        distanciaTotalKm += returnDist;
        tempoViagemTotalMin += returnTravel;
        regressoMin += returnTravel;
      }

      return {
        equipaId: equipa.id,
        equipaNome: equipa.nome,
        viatura: equipa.viatura,
        cor: TEAM_COLORS[equipa.id] ?? '#096F35',
        paragens,
        distanciaTotalKm: Number(distanciaTotalKm.toFixed(1)),
        tempoViagemTotalMin,
        tempoClinicoTotalMin,
        horaRegressoHospital: minutosParaHora(regressoMin),
        violacoesJanela,
      };
    });
}

// VRP Route Optimizer (VROOM + OSRM simulation: time-window-first + geographic clustering + 2-opt)
export function otimizarRotasVRP(
  equipas: EquipaTurno[],
  episodios: EpisodioUHD[],
  fatorTransito = 1.0,
  /** Hora atual (minutos do dia). Sem ela, planeia desde a saída do hospital. */
  agoraMin?: number
): {
  episodiosOtimizados: EpisodioUHD[];
  rotasAntes: RotaEquipaCalculada[];
  rotasDepois: RotaEquipaCalculada[];
  kmPoupados: number;
  minutosPoupados: number;
  violacoesResolvidas: number;
} {
  const rotasAntes = calcularRotasAtuais(equipas, episodios, fatorTransito);
  const equipasAtivas = equipas.filter((e) => e.ativa);

  if (equipasAtivas.length === 0) {
    return {
      episodiosOtimizados: episodios,
      rotasAntes,
      rotasDepois: rotasAntes,
      kmPoupados: 0,
      minutosPoupados: 0,
      violacoesResolvidas: 0,
    };
  }

  const doentesNaRota = episodios.filter(naRota);
  // Visitas feitas ou em curso não mudam de equipa nem de ordem: só se planeia o que falta.
  const fixa = (e: EpisodioUHD) => e.visitaConcluidaHoje || Boolean(e.checkInAt);
  const ativos = doentesNaRota.filter((e) => !fixa(e));

  // Track team cursor state during greedy time-window + nearest insertion
  const estadoEquipas = equipasAtivas.map((eq) => {
    const fixas = doentesNaRota
      .filter((e) => e.equipaId === eq.id && fixa(e))
      .sort((a, b) => a.ordemNaRota - b.ordemNaRota);
    const saida = horaParaMinutos(eq.horaSaida);
    const fimTurnoMin = horaParaMinutos(eq.horaFimTurno);
    const emCurso = fixas.find((e) => !e.visitaConcluidaHoje);
    const ultima = emCurso ?? fixas.reduce<EpisodioUHD | undefined>(
      (u, e) => (!u || (e.checkOutAt ?? '') >= (u.checkOutAt ?? '') ? e : u),
      undefined
    );
    const agoraNoTurno = agoraMin !== undefined && agoraMin < fimTurnoMin ? agoraMin : saida;
    const livreMin = emCurso?.checkInAt ? horaParaMinutos(emCurso.checkInAt) + emCurso.duracaoVisitaMin : 0;
    return {
      equipa: eq,
      fixas,
      cursorCoords: ultima?.moradaInternamento.coords ?? HFF_COORDS,
      cursorMin: Math.max(saida, agoraNoTurno, livreMin),
      fimTurnoMin,
      atribuidos: [] as EpisodioUHD[],
    };
  });

  // Sort jobs by earliest time window deadline first, then priority
  const fila = [...ativos].sort((a, b) => {
    const finA = horaParaMinutos(a.prescricao.janelaFim);
    const finB = horaParaMinutos(b.prescricao.janelaFim);
    if (finA !== finB) return finA - finB;
    return a.riscoPrioridade - b.riscoPrioridade;
  });

  for (const job of fila) {
    // Filter teams that have the required competency (fallback to all active if none)
    const candidatas = estadoEquipas.filter((st) =>
      st.equipa.competencias.includes(job.competenciaNecessaria)
    );
    const pool = candidatas.length > 0 ? candidatas : estadoEquipas;

    let melhor = pool[0];
    let melhorCusto = Number.POSITIVE_INFINITY;

    for (const st of pool) {
      const distKm = calcularDistanciaViariaKm(st.cursorCoords, job.moradaInternamento.coords);
      const travelMin = estimarTempoViagemEntrePontosMin(
        st.cursorCoords,
        job.moradaInternamento.coords,
        fatorTransito
      );
      const chegada = st.cursorMin + travelMin;
      const janelaIni = horaParaMinutos(job.prescricao.janelaInicio);
      const janelaFim = horaParaMinutos(job.prescricao.janelaFim);
      const espera = Math.max(0, janelaIni - chegada);
      const atraso = Math.max(0, chegada - janelaFim);
      const excessoTurno = Math.max(
        0,
        Math.max(chegada, janelaIni) + job.duracaoVisitaMin - st.fimTurnoMin
      );

      // Weighted objective: strongly penalize window breaches & shift overflow, then distance & wait
      const custo =
        atraso * 25 +
        excessoTurno * 18 +
        distKm * 3.5 +
        espera * 0.6 +
        st.atribuidos.length * 4;

      if (custo < melhorCusto) {
        melhorCusto = custo;
        melhor = st;
      }
    }

    const travelMin = estimarTempoViagemEntrePontosMin(
      melhor.cursorCoords,
      job.moradaInternamento.coords,
      fatorTransito
    );
    const chegada = melhor.cursorMin + travelMin;
    const inicioAtendimento = Math.max(chegada, horaParaMinutos(job.prescricao.janelaInicio));
    melhor.cursorMin = inicioAtendimento + job.duracaoVisitaMin + job.atrasoAcumuladoMin;
    melhor.cursorCoords = job.moradaInternamento.coords;
    melhor.atribuidos.push(job);
  }

  // Local ordering polish within each team by earliest feasible start & proximity
  const mapaAtribuicao = new Map<string, { equipaId: string; ordem: number }>();
  for (const st of estadoEquipas) {
    const ordenados = [...st.atribuidos].sort((a, b) => {
      const winA = horaParaMinutos(a.prescricao.janelaFim);
      const winB = horaParaMinutos(b.prescricao.janelaFim);
      if (Math.abs(winA - winB) > 45) return winA - winB;
      return (
        calcularDistanciaHaversineKm(HFF_COORDS, a.moradaInternamento.coords) -
        calcularDistanciaHaversineKm(HFF_COORDS, b.moradaInternamento.coords)
      );
    });
    [...st.fixas, ...ordenados].forEach((ep, index) => {
      mapaAtribuicao.set(ep.id, { equipaId: st.equipa.id, ordem: index + 1 });
    });
  }

  const episodiosOtimizados = episodios.map((ep) => {
    const novo = mapaAtribuicao.get(ep.id);
    if (!novo) return ep;
    return {
      ...ep,
      equipaId: novo.equipaId,
      ordemNaRota: novo.ordem,
    };
  });

  const rotasDepois = calcularRotasAtuais(equipas, episodiosOtimizados, fatorTransito);

  const kmAntes = rotasAntes.reduce((acc, r) => acc + r.distanciaTotalKm, 0);
  const kmDepois = rotasDepois.reduce((acc, r) => acc + r.distanciaTotalKm, 0);
  const minAntes = rotasAntes.reduce((acc, r) => acc + r.tempoViagemTotalMin, 0);
  const minDepois = rotasDepois.reduce((acc, r) => acc + r.tempoViagemTotalMin, 0);
  const violAntes = rotasAntes.reduce((acc, r) => acc + r.violacoesJanela, 0);
  const violDepois = rotasDepois.reduce((acc, r) => acc + r.violacoesJanela, 0);

  return {
    episodiosOtimizados,
    rotasAntes,
    rotasDepois,
    kmPoupados: Number(Math.max(0, kmAntes - kmDepois).toFixed(1)),
    minutosPoupados: Math.max(0, minAntes - minDepois),
    violacoesResolvidas: Math.max(0, violAntes - violDepois),
  };
}

// Add-on #1: What-If Simulator before admitting an SU candidate
export function simularImpactoWhatIf(
  candidato: CandidatoSU,
  equipas: EquipaTurno[],
  episodios: EpisodioUHD[],
  fatorTransito = 1.0
): SimulacaoWhatIf {
  // Compare against the optimized baseline so existing unoptimized routes don't mask marginal cost
  const baselineOtimizado = otimizarRotasVRP(equipas, episodios, fatorTransito).rotasDepois;

  const episodioSimulado: EpisodioUHD = {
    id: `sim-${candidato.id}`,
    processo: candidato.processo,
    nome: candidato.nome,
    idade: candidato.idade,
    sexo: candidato.sexo,
    diagnostico: candidato.diagnostico,
    diaInternamento: 1,
    previsaoAltaDias: null,
    altaHoje: false,
    estado: 'ativo',
    riscoPrioridade: 3,
    moradaFiscalHL7: candidato.moradaFiscalHL7,
    moradaInternamento: candidato.moradaInternamento,
    fichaSobrevivencia: {
      codigoPredio: 'A confirmar',
      andarElevador: 'A confirmar',
      estacionamento: 'Moderado',
      notaEstacionamento: '',
      campainha: 'Funcional',
      animais: 'Sem registo',
      cuidadorSecundario: candidato.validacao.telefoneContacto || 'A confirmar',
    },
    sinaisVitaisAtuais: candidato.sinaisVitais,
    procedimentos: candidato.procedimentosPrevistos,
    prescricao: {
      versao: 1,
      descricao: 'Terapêutica inicial UHD',
      janelaInicio: candidato.janelaHorariaSugerida.inicio,
      janelaFim: candidato.janelaHorariaSugerida.fim,
      atualizadoPor: 'Simulador VROOM',
      atualizadoEm: new Date().toISOString(),
    },
    competenciaNecessaria: candidato.competenciaNecessaria,
    duracaoVisitaMin: candidato.duracaoVisitaMin,
    equipaId: equipas.find((e) => e.ativa)?.id ?? 'eq-a',
    ordemNaRota: 99,
    visitaConcluidaHoje: false,
    tempoPrevistoMin: candidato.duracaoVisitaMin,
    atrasoAcumuladoMin: 0,
    notasEvolucao: [],
  };

  const resultado = otimizarRotasVRP(
    equipas,
    [...episodios, episodioSimulado],
    fatorTransito
  );

  const rotaComNovo = resultado.rotasDepois.find((r) =>
    r.paragens.some((p) => p.episodioId === episodioSimulado.id)
  );
  const rotaBaseEquipa = baselineOtimizado.find((r) => r.equipaId === rotaComNovo?.equipaId);

  const totalBaseTempo = baselineOtimizado.reduce(
    (acc, r) => acc + r.tempoViagemTotalMin + r.tempoClinicoTotalMin,
    0
  );
  const totalNovoTempo = resultado.rotasDepois.reduce(
    (acc, r) => acc + r.tempoViagemTotalMin + r.tempoClinicoTotalMin,
    0
  );
  const totalBaseKm = baselineOtimizado.reduce((acc, r) => acc + r.distanciaTotalKm, 0);
  const totalNovoKm = resultado.rotasDepois.reduce((acc, r) => acc + r.distanciaTotalKm, 0);

  const deltaMinutos = Math.max(
    candidato.duracaoVisitaMin,
    Math.round(totalNovoTempo - totalBaseTempo)
  );
  const deltaKm = Number(
    Math.max(
      0.5,
      (rotaComNovo?.distanciaTotalKm ?? 0) - (rotaBaseEquipa?.distanciaTotalKm ?? 0) ||
        totalNovoKm - totalBaseKm
    ).toFixed(1)
  );

  const impactoJanelas: string[] = [];
  if (rotaComNovo) {
    for (const p of rotaComNovo.paragens) {
      if (p.violacaoJanelaMin > 0) {
        impactoJanelas.push(
          `${p.nomeDoente}: atraso de +${p.violacaoJanelaMin} min na janela ${p.janelaInicio}-${p.janelaFim}`
        );
      }
    }
  }

  const equipaNome = rotaComNovo?.equipaNome ?? 'Equipa disponível';
  const viavel = impactoJanelas.length === 0 && deltaMinutos <= 75;

  const resumo =
    impactoJanelas.length > 0
      ? `Admitir este doente acrescenta +${deltaMinutos} min (+${deltaKm} km) à ${equipaNome} e provoca conflito em ${contar(impactoJanelas.length, 'janela horária', 'janelas horárias')}.`
      : `Admitir este doente acrescenta +${deltaMinutos} min (+${deltaKm} km) à ${equipaNome} sem atrasar janelas terapêuticas.`;

  return {
    candidatoId: candidato.id,
    equipaRecomendadaId: rotaComNovo?.equipaId ?? 'eq-a',
    equipaRecomendadaNome: equipaNome,
    deltaMinutos,
    deltaKm,
    impactoJanelas,
    viavel,
    resumo,
  };
}
