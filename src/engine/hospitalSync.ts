import type {
  ConfiguracaoIntegracaoIT,
  Coordenadas,
  DecisaoSyncHibrida,
  EstadoRedeTerreno,
} from '../types/uhd';
import { calcularDistanciaHaversineMetros, HFF_COORDS } from './geoRouting';

export const DEFAULTS_SYNC_HOSPITALAR = {
  endpointHealthRedeHFF: 'https://uhd-api.ulsas.local/api/health',
  raioGeofenceHospitalMetros: 250,
  intervaloCheckRedeSegundos: 30,
  sincronizacaoAutomaticaRedeHFF: true,
} as const;

export const LIMITES_SYNC_HOSPITALAR = {
  raioHospitalMetros: { min: 100, max: 1000 },
  intervaloCheckSeg: { min: 10, max: 300 },
} as const;

// Realistic Amadora/Sintra field coordinates for pilot testing alongside real browser GPS
export const COORDS_CENARIOS_TERRENO: Record<
  'em_rota_amadora' | 'parque_hff' | 'interior_hff',
  Coordenadas
> = {
  em_rota_amadora: { lat: 38.7615, lon: -9.2995 }, // ~4.8 km do HFF (Cacém / Amadora)
  parque_hff: { lat: 38.7476, lon: -9.2486 }, // ~113 m do HFF (Parque / Entrada Urgência)
  interior_hff: { lat: 38.7469, lon: -9.2479 }, // ~14 m do HFF (Unidade UHD)
};

export function formatarDistanciaHospital(metros: number): string {
  if (metros < 1000) {
    return `${Math.round(metros)} m`;
  }
  return `${(metros / 1000).toFixed(1).replace('.', ',')} km`;
}

export function avaliarProximidadeHospitalHFF(
  coordsDispositivo: Coordenadas,
  raioGeofenceHospitalMetros: number = DEFAULTS_SYNC_HOSPITALAR.raioGeofenceHospitalMetros
): {
  dentroPerimetroHFF: boolean;
  distanciaMetros: number;
  raioMetros: number;
  distanciaFormatada: string;
} {
  const distanciaMetros = Math.round(
    calcularDistanciaHaversineMetros(coordsDispositivo, HFF_COORDS)
  );
  return {
    dentroPerimetroHFF: distanciaMetros <= raioGeofenceHospitalMetros,
    distanciaMetros,
    raioMetros: raioGeofenceHospitalMetros,
    distanciaFormatada: formatarDistanciaHospital(distanciaMetros),
  };
}

export function avaliarDecisaoSincronizacaoHibrida(params: {
  estadoRede: EstadoRedeTerreno;
  coordsDispositivo: Coordenadas;
  pendentesCount: number;
  sessaoBloqueada: boolean;
  config: Pick<
    ConfiguracaoIntegracaoIT,
    | 'raioGeofenceHospitalMetros'
    | 'sincronizacaoAutomaticaRedeHFF'
    | 'endpointHealthRedeHFF'
  >;
}): {
  decisao: DecisaoSyncHibrida;
  proximidade: ReturnType<typeof avaliarProximidadeHospitalHFF>;
  deveDispararAutoSync: boolean;
  deveMostrarAvisoGeofence: boolean;
} {
  const { estadoRede, coordsDispositivo, pendentesCount, sessaoBloqueada, config } = params;
  const proximidade = avaliarProximidadeHospitalHFF(
    coordsDispositivo,
    config.raioGeofenceHospitalMetros
  );

  if (pendentesCount <= 0) {
    return {
      decisao: 'sincronizado',
      proximidade,
      deveDispararAutoSync: false,
      deveMostrarAvisoGeofence: false,
    };
  }

  if (estadoRede === 'rede_hospital_hff') {
    if (config.sincronizacaoAutomaticaRedeHFF && !sessaoBloqueada) {
      return {
        decisao: 'auto_sync_rede_hff',
        proximidade,
        deveDispararAutoSync: true,
        deveMostrarAvisoGeofence: false,
      };
    }
    return {
      decisao: 'rede_hff_manual',
      proximidade,
      deveDispararAutoSync: false,
      deveMostrarAvisoGeofence: false,
    };
  }

  if (proximidade.dentroPerimetroHFF) {
    return {
      decisao: 'aviso_geofence_hff',
      proximidade,
      deveDispararAutoSync: false,
      deveMostrarAvisoGeofence: true,
    };
  }

  return {
    decisao: 'aguardar_rede_hff',
    proximidade,
    deveDispararAutoSync: false,
    deveMostrarAvisoGeofence: false,
  };
}

export function validarConfiguracaoSyncHFF(
  config: Partial<ConfiguracaoIntegracaoIT>
): string | null {
  const { raioHospitalMetros, intervaloCheckSeg } = LIMITES_SYNC_HOSPITALAR;

  if (!config.endpointHealthRedeHFF || !config.endpointHealthRedeHFF.trim()) {
    return 'Indique o endpoint HTTPS/HTTP de verificação da rede interna do hospital.';
  }

  try {
    const parsed = new URL(config.endpointHealthRedeHFF.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'O endpoint de deteção da rede HFF deve utilizar o protocolo https:// ou http://.';
    }
  } catch {
    return 'O endpoint de deteção da rede HFF não é um endereço URL válido (ex: https://uhd-api.ulsas.local/api/health).';
  }

  if (
    config.raioGeofenceHospitalMetros === undefined ||
    !Number.isFinite(config.raioGeofenceHospitalMetros) ||
    config.raioGeofenceHospitalMetros < raioHospitalMetros.min ||
    config.raioGeofenceHospitalMetros > raioHospitalMetros.max
  ) {
    return `O raio de geofence do Hospital HFF deve situar-se entre ${raioHospitalMetros.min} m e ${raioHospitalMetros.max} m.`;
  }

  if (
    config.intervaloCheckRedeSegundos === undefined ||
    !Number.isFinite(config.intervaloCheckRedeSegundos) ||
    config.intervaloCheckRedeSegundos < intervaloCheckSeg.min ||
    config.intervaloCheckRedeSegundos > intervaloCheckSeg.max
  ) {
    return `O intervalo de verificação da rede interna deve situar-se entre ${intervaloCheckSeg.min} s e ${intervaloCheckSeg.max} s.`;
  }

  return null;
}
