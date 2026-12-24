import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Layers,
  MapPin,
  Route,
  Sparkles,
} from 'lucide-react';
import type {
  CandidatoSU,
  Coordenadas,
  EpisodioUHD,
  EquipaTurno,
} from '../types/uhd';
import {
  calcularRotasAtuais,
  HFF_COORDS,
  ISOCRONAS_HFF,
  TEAM_COLORS,
} from '../engine/geoRouting';
import { semVisitaHoje } from '../engine/rota';
import { EdsBadge, EdsButton, EdsSystemNotification } from './eds/EdsPrimitives';

interface MapaRotasViewProps {
  episodios: EpisodioUHD[];
  candidatos: CandidatoSU[];
  equipas: EquipaTurno[];
  fatorTransito: number;
  ultimoResultadoOtimizacao: { kmPoupados: number; minutosPoupados: number } | null;
  candidatoAjustePinId: string | null;
  onChangeFatorTransito: (fator: number) => void;
  onOtimizarRotas: () => void;
  onTransferirDoenteEquipa: (episodioId: string, novaEquipaId: string) => void;
  onReordenarParagem: (episodioId: string, direcao: 'up' | 'down') => void;
  onConfirmarPinCandidato: (candidatoId: string, coords: Coordenadas) => void;
  onCancelarAjustePin: () => void;
}

export function MapaRotasView({
  episodios,
  candidatos,
  equipas,
  fatorTransito,
  ultimoResultadoOtimizacao,
  candidatoAjustePinId,
  onChangeFatorTransito,
  onOtimizarRotas,
  onTransferirDoenteEquipa,
  onReordenarParagem,
  onConfirmarPinCandidato,
  onCancelarAjustePin,
}: MapaRotasViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const pinHandlerRef = useRef<((e: L.LeafletMouseEvent) => void) | null>(null);

  const [mostrarIsocronas, setMostrarIsocronas] = useState(true);
  const [mostrarCandidatosSU, setMostrarCandidatosSU] = useState(true);

  const rotas = useMemo(
    () => calcularRotasAtuais(equipas, episodios, fatorTransito),
    [equipas, episodios, fatorTransito]
  );

  const candidatoEmAjuste = useMemo(
    () => candidatos.find((c) => c.id === candidatoAjustePinId) ?? null,
    [candidatos, candidatoAjustePinId]
  );

  const equipasAtivas = useMemo(() => equipas.filter((e) => e.ativa), [equipas]);

  const kmTotal = useMemo(
    () => Number(rotas.reduce((acc, r) => acc + r.distanciaTotalKm, 0).toFixed(1)),
    [rotas]
  );

  const totalViolacoes = useMemo(
    () => rotas.reduce((acc, r) => acc + r.violacoesJanela, 0),
    [rotas]
  );

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [38.768, -9.295],
      zoom: 12,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (pinHandlerRef.current) {
      map.off('click', pinHandlerRef.current);
      pinHandlerRef.current = null;
    }

    if (candidatoEmAjuste) {
      map.setView(
        [
          candidatoEmAjuste.moradaInternamento.coords.lat,
          candidatoEmAjuste.moradaInternamento.coords.lon,
        ],
        14
      );
      const handler = (e: L.LeafletMouseEvent) => {
        onConfirmarPinCandidato(candidatoEmAjuste.id, {
          lat: Number(e.latlng.lat.toFixed(6)),
          lon: Number(e.latlng.lng.toFixed(6)),
        });
      };
      pinHandlerRef.current = handler;
      map.on('click', handler);
    }
  }, [candidatoEmAjuste, onConfirmarPinCandidato]);

  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (mostrarIsocronas) {
      [...ISOCRONAS_HFF].reverse().forEach((iso) => {
        L.polygon(iso.poligono, {
          color: iso.cor,
          weight: 1.5,
          dashArray: iso.minutos === 45 ? '5, 5' : undefined,
          fillColor: iso.cor,
          fillOpacity: iso.fillOpacity,
        })
          .bindTooltip(iso.label, { sticky: true })
          .addTo(group);
      });
    }

    const hffIcon = L.divIcon({
      className: '',
      html: `<div style="width:32px;height:32px;border-radius:6px;background:#1f2022;color:#ffffff;border:2px solid #ffffff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;box-shadow:0 3px 8px rgba(31,32,34,0.35);">HFF</div>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });
    L.marker([HFF_COORDS.lat, HFF_COORDS.lon], { icon: hffIcon })
      .bindPopup(
        `<strong>Hospital Prof. Doutor Fernando Fonseca</strong><br/>Base Operacional UHD · IC19, Amadora`
      )
      .addTo(group);

    for (const rota of rotas) {
      if (rota.paragens.length > 0) {
        const pontos: [number, number][] = [
          [HFF_COORDS.lat, HFF_COORDS.lon],
          ...rota.paragens.map((p): [number, number] => [p.coords.lat, p.coords.lon]),
          [HFF_COORDS.lat, HFF_COORDS.lon],
        ];
        L.polyline(pontos, {
          color: rota.cor,
          weight: 3,
          opacity: 0.88,
        }).addTo(group);
      }

      for (const paragem of rota.paragens) {
        const ep = episodios.find((e) => e.id === paragem.episodioId);
        const isAlert =
          ep?.estado === 'alerta_clinico' ||
          ep?.estado === 'reavaliacao_60m' ||
          paragem.violacaoJanelaMin > 0;
        const bg = isAlert ? '#CC0000' : rota.cor;

        const stopIcon = L.divIcon({
          className: '',
          html: `<div style="width:28px;height:28px;border-radius:999px;background:${bg};color:#ffffff;border:2.5px solid #ffffff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;font-family:'Source Sans 3',sans-serif;box-shadow:0 2px 8px rgba(31,32,34,0.35);">${paragem.ordem}</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });

        L.marker([paragem.coords.lat, paragem.coords.lon], { icon: stopIcon })
          .bindPopup(
            `<div>
              <strong>#${paragem.ordem} · ${paragem.nomeDoente}</strong><br/>
              <span style="color:var(--eds-text-icon-label)">${rota.equipaNome}</span><br/>
              <span>${paragem.freguesia}</span><br/>
              <span style="font-variant-numeric:tabular-nums;font-size:12px;">ETA ${paragem.etaChegada} · Janela ${paragem.janelaInicio}-${paragem.janelaFim}</span>
            </div>`
          )
          .addTo(group);
      }
    }

    if (mostrarCandidatosSU) {
      candidatos
        .filter((c) => c.estadoTriagem === 'pendente')
        .forEach((c) => {
          const isEditing = c.id === candidatoAjustePinId;
          const candIcon = L.divIcon({
            className: '',
            html: `<div style="width:24px;height:24px;border-radius:4px;background:${isEditing ? '#E9B903' : '#FDF6DC'};color:${isEditing ? '#1F2022' : '#B89100'};border:2px solid #E9B903;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;box-shadow:0 2px 6px rgba(31,32,34,0.22);">SU</div>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          });

          L.marker([c.moradaInternamento.coords.lat, c.moradaInternamento.coords.lon], {
            icon: candIcon,
          })
            .bindPopup(
              `<div>
                <strong>Candidato SU: ${c.nome}</strong><br/>
                <span>${c.moradaInternamento.texto} (${c.moradaInternamento.freguesia})</span><br/>
                <span style="color:var(--eds-text-icon-orange);">${
                  c.moradaInternamento.confiancaGeocoder === 'baixa' &&
                  !c.moradaInternamento.pinConfirmadoManualmente
                    ? 'Localização por confirmar — ajustar no mapa'
                    : 'Localização validada'
                }</span>
              </div>`
            )
            .addTo(group);
        });
    }
  }, [rotas, episodios, candidatos, mostrarIsocronas, mostrarCandidatosSU, candidatoAjustePinId]);

  return (
    <div className="space-y-5">
      {/* Pin Adjustment Banner */}
      {candidatoEmAjuste && (
        <EdsSystemNotification
          severity="warning"
          title={`Ajustar Localização no Mapa · ${candidatoEmAjuste.nome}`}
          action={
            <EdsButton variant="neutral" size="sm" onClick={onCancelarAjustePin}>
              Cancelar Ajuste
            </EdsButton>
          }
        >
          <span className="text-xs">
            {candidatoEmAjuste.moradaInternamento.texto},{' '}
            {candidatoEmAjuste.moradaInternamento.freguesia} — clique no edifício exato para
            confirmar a morada.
          </span>
        </EdsSystemNotification>
      )}

      {episodios.some(semVisitaHoje) && (
        <EdsSystemNotification severity="info" title="Sem visita hoje, por decisão da reunião">
          <ul className="text-xs">
            {episodios.filter(semVisitaHoje).map((e) => (
              <li key={e.id}>
                {e.nome}: {e.decisaoHoje!.motivo} ({e.decisaoHoje!.autorNome})
              </li>
            ))}
          </ul>
        </EdsSystemNotification>
      )}

      {/* Top Controls Bar */}
      <div className="eds-card p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h2 className="eds-h3 font-bold text-[var(--eds-text-icon-default)]">
            Mapa Amadora-Sintra &amp; Otimização de Rotas
          </h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--eds-text-icon-label)]">
            <span>Rede viária Amadora e Sintra</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular font-semibold text-[var(--eds-text-icon-default)]">
              {kmTotal} km totais hoje
            </span>
            <EdsBadge severity={totalViolacoes === 0 ? 'success' : 'high'}>
              {totalViolacoes === 0
                ? 'Todas as janelas terapêuticas cumpridas'
                : `${totalViolacoes} janela(s) em risco`}
            </EdsBadge>
            {ultimoResultadoOtimizacao && (
              <EdsBadge severity="info" className="font-mono-tabular">
                Última otimização: -{ultimoResultadoOtimizacao.kmPoupados} km / -
                {ultimoResultadoOtimizacao.minutosPoupados} min
              </EdsBadge>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center xl:justify-end gap-2 shrink-0">
          <label className="flex items-center gap-2 text-xs text-[var(--eds-text-icon-default)] bg-[var(--eds-background-fill-03)] border border-[var(--eds-border-default)] rounded-[var(--eds-shape-small)] px-3 py-1.5">
            <span className="whitespace-nowrap font-semibold">Trânsito IC19/CRIL:</span>
            <input
              type="range"
              min={1.0}
              max={1.45}
              step={0.05}
              value={fatorTransito}
              onChange={(e) => onChangeFatorTransito(Number(e.target.value))}
              className="w-20 accent-[var(--eds-button-primary)]"
            />
            <span className="font-mono-tabular font-semibold w-9 text-right">
              {fatorTransito.toFixed(2)}x
            </span>
          </label>

          <EdsButton
            variant={mostrarIsocronas ? 'secondary' : 'neutral'}
            size="sm"
            aria-pressed={mostrarIsocronas}
            onClick={() => setMostrarIsocronas((v) => !v)}
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            Isócronas 20/30/45m
          </EdsButton>

          <EdsButton
            variant={mostrarCandidatosSU ? 'secondary' : 'neutral'}
            size="sm"
            aria-pressed={mostrarCandidatosSU}
            onClick={() => setMostrarCandidatosSU((v) => !v)}
          >
            <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
            Candidatos SU
          </EdsButton>

          <EdsButton variant="primary" size="sm" onClick={onOtimizarRotas}>
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Otimizar Rotas do Dia
          </EdsButton>
        </div>
      </div>

      {/* Map + Interactive Route Sequence Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 eds-card overflow-hidden">
          <div
            ref={mapContainerRef}
            data-testid="leaflet-map"
            className="w-full h-[540px]"
          />
          <div className="px-4 py-2.5 border-t border-[var(--eds-border-subtle-divider)] bg-[var(--eds-background-fill-03)] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--eds-text-icon-label)]">
            <span className="font-semibold text-[var(--eds-text-icon-default)]">
              HFF (Base IC19)
            </span>
            <span className="font-semibold text-[var(--eds-data-viz-green)]">Equipa A</span>
            <span className="font-semibold text-[var(--eds-data-viz-blue)]">Equipa B</span>
            <span className="font-semibold text-[var(--eds-text-icon-red)]">Alerta / Atraso</span>
            <span className="font-semibold text-[var(--eds-text-icon-orange)]">Candidato SU</span>
          </div>
        </div>

        {/* Route Planner & Manual Transfer Panel */}
        <div className="xl:col-span-5 space-y-4">
          {rotas.map((rota) => (
            <section key={rota.equipaId} className="eds-card overflow-hidden">
              <div className="px-4 py-3.5 border-b border-[var(--eds-border-subtle-divider)] flex items-center justify-between gap-3 bg-[var(--eds-background-fill-03)]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Route
                      className="w-4 h-4 shrink-0"
                      style={{ color: TEAM_COLORS[rota.equipaId] ?? 'var(--eds-navigation-active)' }}
                      aria-hidden="true"
                    />
                    <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)] truncate">
                      {rota.equipaNome}
                    </h3>
                  </div>
                  <div className="text-xs text-[var(--eds-text-icon-label)] mt-0.5 font-mono-tabular">
                    {rota.distanciaTotalKm} km · Viagem {rota.tempoViagemTotalMin} min · Regresso{' '}
                    {rota.horaRegressoHospital}
                  </div>
                </div>
                <EdsBadge severity="neutral" className="font-mono-tabular">
                  {rota.paragens.length} visita(s)
                </EdsBadge>
              </div>

              {rota.paragens.length === 0 ? (
                <div className="p-4 text-xs text-[var(--eds-text-icon-label)]">
                  Sem visitas atribuídas a esta viatura.
                </div>
              ) : (
                <ul className="divide-y divide-[var(--eds-border-subtle-divider)]">
                  {rota.paragens.map((paragem, idx) => (
                    <li key={paragem.episodioId} className="p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--eds-text-icon-default)]">
                            <span className="font-mono-tabular text-[var(--eds-navigation-active)] mr-1.5">
                              #{paragem.ordem}
                            </span>
                            {paragem.nomeDoente}
                          </div>
                          <div className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                            {paragem.freguesia} ·{' '}
                            <span className="font-mono-tabular">
                              +{paragem.distanciaDesdeAnteriorKm} km ({paragem.tempoViagemMin} min)
                            </span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono-tabular font-semibold text-[var(--eds-text-icon-default)]">
                            Prev. {paragem.etaChegada}
                          </div>
                          <div className="text-[11px] font-mono-tabular text-[var(--eds-text-icon-label)]">
                            Janela {paragem.janelaInicio}–{paragem.janelaFim}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="text-[11px]">
                          {paragem.violacaoJanelaMin > 0 ? (
                            <EdsBadge severity="high">
                              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                              Atraso +{paragem.violacaoJanelaMin} min
                            </EdsBadge>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-[var(--eds-text-icon-green)]">
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Dentro da janela ({paragem.duracaoVisitaMin} min visita)
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onReordenarParagem(paragem.episodioId, 'up')}
                            aria-label={`Subir ordem de ${paragem.nomeDoente}`}
                            className="p-1.5 text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)] disabled:opacity-30 rounded-[var(--eds-shape-small)] border border-[var(--eds-border-default)] cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === rota.paragens.length - 1}
                            onClick={() => onReordenarParagem(paragem.episodioId, 'down')}
                            aria-label={`Descer ordem de ${paragem.nomeDoente}`}
                            className="p-1.5 text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)] disabled:opacity-30 rounded-[var(--eds-shape-small)] border border-[var(--eds-border-default)] cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          {equipasAtivas.length > 1 && (
                            <select
                              aria-label={`Transferir ${paragem.nomeDoente} para outra equipa`}
                              value={rota.equipaId}
                              onChange={(e) =>
                                onTransferirDoenteEquipa(paragem.episodioId, e.target.value)
                              }
                              className="eds-input text-[11px] px-2 py-1"
                            >
                              {equipasAtivas.map((eq) => (
                                <option key={eq.id} value={eq.id}>
                                  {eq.nome.split('·')[0].trim()}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
