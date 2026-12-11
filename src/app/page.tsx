'use client';

import { useEffect, useState, useMemo, useRef } from 'react';
import axios from 'axios';
import * as xlsx from 'xlsx';
import { ConsultorLocal, Loja } from '@/lib/dataParser';
import { RoteiroDia, LojaVisita } from '@/lib/types';
import dynamic from 'next/dynamic';
import {
  Calendar, Map as MapLucide, CheckCircle, Users, Loader2, AlertCircle,
  Clock, MapPin, Building2, Tag, Plane, ArrowLeft, Navigation, Save, Download,
  Activity, TrendingUp, TrendingDown, CheckSquare, Trash2, PlusCircle, Search, Globe, Hotel, Car, Send, FileSpreadsheet
} from 'lucide-react';
import SugestaoJourney from '@/components/SugestaoJourney';
import RoteirosSalvos from '@/components/RoteirosSalvos';
import SpreadsheetEditor from '@/components/SpreadsheetEditor';
import DashboardIntel from '@/components/DashboardIntel';
import EfficiencyAnalysis from '@/components/EfficiencyAnalysis';
import ConsolidatedDashboard from '@/components/ConsolidatedDashboard';
import FlightSelector from '@/components/FlightSelector';
import DateRangePicker from '@/components/DateRangePicker';
import SaveVersionModal from '@/components/SaveVersionModal';
import HotelSelector from '@/components/HotelSelector';
import cityCoords from '@/lib/city_coords.json';
import despesasHistoricas from '@/lib/despesas_historicas.json';
import despesasHistoricasMeses from '@/lib/despesas_historicas_meses.json';
import auditKM from '@/lib/audit_km.json';
import { supabase } from '@/lib/supabase';
import { getFeriadoNome, isDiaFeriado } from '@/lib/feriados';

import { normalize, computeDistance } from '@/lib/utils';
import { getTempoEstimadoFallback } from '@/lib/deslocamento';
import { getNomePdvAntigo } from '@/lib/lojasDePara';
import { calcularCustoRealEstimado } from '@/lib/calculoCustoReal';

// Carregamento dinâmico para evitar SSR do Google Maps
const MapPreview = dynamic(() => import('@/components/MapPreview'), { ssr: false });

// ─────────────────────────────────────────────────────────
// Componente auxiliar: checkbox list com "Selecionar Todos"
// ─────────────────────────────────────────────────────────
function CheckboxList({ title, options, selected, onChange }: {
  title: string;
  options: string[];
  selected: Set<string>;
  onChange: (val: Set<string>) => void;
}) {
  const allSelected = options.length > 0 && options.every(o => selected.has(o));
  const someSelected = options.some(o => selected.has(o));
  const checkAllRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (checkAllRef.current) checkAllRef.current.indeterminate = someSelected && !allSelected;
  }, [someSelected, allSelected]);

  const toggleAll = () => onChange(allSelected ? new Set() : new Set(options));
  const toggleOne = (val: string) => {
    const next = new Set(selected);
    next.has(val) ? next.delete(val) : next.add(val);
    onChange(next);
  };

  return (
    <div className="space-y-2">
      <label className="text-sm font-medium text-gray-700">{title}</label>
      <div className="border border-gray-300 rounded-lg bg-gray-50 overflow-hidden">
        <div className="flex items-center gap-2 px-3 py-2 bg-gray-100 border-b border-gray-300 cursor-pointer hover:bg-gray-200 transition-colors" onClick={toggleAll}>
          <input ref={checkAllRef} type="checkbox" readOnly checked={allSelected} className="rounded text-blue-600 pointer-events-none" />
          <span className="text-sm font-semibold text-gray-700">{allSelected ? 'Desmarcar Todos' : 'Selecionar Todos'}</span>
          <span className="ml-auto text-xs text-gray-500">{selected.size}/{options.length}</span>
        </div>
        <div className="max-h-44 overflow-y-auto p-2 space-y-1">
          {options.map(opt => (
            <label key={opt} className="flex items-center gap-2 cursor-pointer hover:bg-gray-100 rounded px-1 py-0.5">
              <input type="checkbox" checked={selected.has(opt)} onChange={() => toggleOne(opt)} className="rounded text-blue-600 focus:ring-blue-500" />
              <span className="text-sm truncate" title={opt}>{opt || '(vazio)'}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────
// Card de loja individual
// ─────────────────────────────────────────────────────────
function LojaCard({ loja, index, onBuscarVoo, chosenFlight, onRemove, onTimeChange, flightRole, onBuscarHotel, chosenHotel }: { 
  loja: LojaVisita; 
  index: number; 
  onBuscarVoo?: () => void;
  chosenFlight?: any;
  onRemove?: () => void;
  onTimeChange?: (checkIn: string, checkOut: string) => void;
  flightRole?: 'ida' | 'volta';
  onBuscarHotel?: () => void;
  chosenHotel?: any;
}) {
  const isViagem = loja.tipo === 'viagem';
  return (
    <div className={`group rounded-lg border p-3 text-sm transition-all ${isViagem ? 'bg-orange-50 border-orange-200' : 'bg-blue-50 border-blue-200'}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-gray-800 flex-1 min-w-0">
          <span className={`shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold text-white ${isViagem ? 'bg-orange-500' : 'bg-blue-600'}`}>{index + 1}</span>
          <span className="truncate" title={loja.nome_pdv}>{loja.nome_pdv}</span>
        </div>
        <div className="flex items-center gap-1">
          {onRemove && (
            <button 
              onClick={(e) => { e.stopPropagation(); onRemove(); }}
              className="opacity-0 group-hover:opacity-100 p-1 hover:bg-red-100 rounded text-red-400 hover:text-red-600 transition-all"
              title="Remover esta visita"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          {isViagem && (
            <span className="shrink-0 flex items-center gap-1 text-xs text-orange-700 bg-orange-100 px-2 py-0.5 rounded-full">
              <Plane className="w-3 h-3" /> Viagem
            </span>
          )}
        </div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-xs text-gray-600">
        <span className="flex items-center gap-1"><Building2 className="w-3 h-3 shrink-0" />{loja.cliente}</span>
        <span className="flex items-center gap-1"><Tag className="w-3 h-3 shrink-0" />Cluster: {loja.cluster}</span>
        <span className="flex items-center gap-1 col-span-2"><MapPin className="w-3 h-3 shrink-0" />{loja.cidade} - {loja.uf}</span>
        
        <div className="flex flex-wrap items-center gap-2 col-span-2 mt-0.5">
          <div className="flex items-center gap-1">
            <Clock className="w-3 h-3 shrink-0" />
            <div 
              onClick={(e) => e.stopPropagation()}
              className="flex items-center gap-0.5 bg-white/50 border border-gray-200 rounded px-1.5 py-0.5"
            >
              <input 
                type="text" 
                value={loja.checkIn} 
                onChange={(e) => onTimeChange?.(e.target.value, loja.checkOut)}
                className="w-9 bg-transparent border-none outline-none text-[11px] font-bold text-gray-700 text-center focus:ring-0 p-0"
                maxLength={5}
              />
              <span className="text-gray-400">→</span>
              <input 
                type="text" 
                value={loja.checkOut} 
                onChange={(e) => onTimeChange?.(loja.checkIn, e.target.value)}
                className="w-9 bg-transparent border-none outline-none text-[11px] font-bold text-gray-700 text-center focus:ring-0 p-0"
                maxLength={5}
              />
            </div>
          </div>
          {(() => {
            const trajeto = (loja.tempoDeslocamento && loja.tempoDeslocamento !== '—') 
              ? loja.tempoDeslocamento 
              : getTempoEstimadoFallback(loja, index);
            return (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 bg-blue-100/90 border border-blue-200 px-2 py-0.5 rounded-full" title="Tempo e distância estimados de deslocamento">
                <Car className="w-3 h-3 text-blue-600 shrink-0" />
                Trajeto: {trajeto}
              </span>
            );
          })()}
        </div>
      </div>

      {isViagem && onBuscarVoo && flightRole && (
        <div className={`mt-3 pt-2 flex items-center justify-between border-t ${
          flightRole === 'ida' ? 'border-blue-200/50' : 'border-green-200/50'
        }`}>
          <div className="flex items-center gap-1.5">
            {flightRole === 'ida' ? (
              <span className="text-[9px] font-black uppercase tracking-wider text-blue-600 bg-blue-100 px-1.5 py-0.5 rounded flex items-center gap-1">
                <Plane className="w-2.5 h-2.5" /> IDA
              </span>
            ) : (
              <span className="text-[9px] font-black uppercase tracking-wider text-green-700 bg-green-100 px-1.5 py-0.5 rounded flex items-center gap-1">
                <Plane className="w-2.5 h-2.5 scale-x-[-1]" /> VOLTA
              </span>
            )}
            {chosenFlight ? (
              <span className="text-[10px] text-gray-700 font-bold">
                {chosenFlight.airline} ({chosenFlight.departureTime}) · {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(chosenFlight.price)}
              </span>
            ) : (
              <span className="text-[10px] text-gray-400 font-medium italic">Nenhum voo vinculado</span>
            )}
          </div>
          <button 
            onClick={onBuscarVoo} 
            className={`text-[10px] font-bold px-2.5 py-1 rounded-md transition-all flex items-center gap-1 ${
              flightRole === 'ida'
                ? 'text-blue-700 hover:text-blue-900 bg-blue-100 hover:bg-blue-200'
                : 'text-green-700 hover:text-green-900 bg-green-100 hover:bg-green-200'
            }`}
          >
            <Plane className="w-3 h-3" /> {chosenFlight ? 'Alterar' : `Buscar Voo`}
          </button>
        </div>
      )}

      {onBuscarHotel && (
        <div className="mt-3 pt-2 flex items-center justify-between border-t border-indigo-100">
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] font-black uppercase tracking-wider text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded flex items-center gap-1">
              <Hotel className="w-2.5 h-2.5" /> HOTEL
            </span>
            {chosenHotel ? (
              <span className="text-[10px] text-gray-700 font-bold truncate max-w-[150px]">
                {chosenHotel.name} · {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(chosenHotel.price)}
              </span>
            ) : (
              <span className="text-[10px] text-gray-400 font-medium italic">Nenhuma hospedagem</span>
            )}
          </div>
          <button 
            onClick={onBuscarHotel} 
            className="text-[10px] font-bold px-2.5 py-1 rounded-md transition-all flex items-center gap-1 text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100"
          >
            <Hotel className="w-3 h-3" /> {chosenHotel ? 'Alterar' : `Buscar Hotel`}
          </button>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────
// Constantes Injetadas
// ─────────────────────────────────────────────────────────
const ROTA_MAP: Record<string, string> = {
  "LIEDY AQUINO GOMES DOS SANTOS": "SPC1",
  "MARCIO JOSE FLORES PEREIRA": "SUL_1",
  "DIOGO DO NASCIMENTO SANTOS": "RJ",
  "TATIANE SOUZA DOS SANTOS": "NE_1",
  "LUIZ FALCAO DE SOUZA NETO": "NE_2",
  "GIOVANNA MENDES": "SPI_1",
  "GIOVANNA OLIVEIRA MENDES": "SPI_1",
  "GIOVANA MENDES": "SPI_1",
  "GIOVANA": "SPI_1"
};

// ─────────────────────────────────────────────────────────
// Card do dia (com suporte a seleção para o mapa)
// ─────────────────────────────────────────────────────────
function DiaCard({ 
  dia, 
  selected, 
  onClick, 
  distancia, 
  onBuscarVoo, 
  chosenFlights,
  onSwapDays,
  outrosDias,
  onRemoveLoja,
  onAddStore,
  onTimeChange,
  flightPoints,
  hotelPoints,
  onBuscarHotel,
  chosenHotels,
  isManualFlight,
  onToggleManualFlight
}: {
  dia: RoteiroDia;
  selected: boolean;
  onClick: () => void;
  distancia?: number;
  onBuscarVoo?: (loja: LojaVisita, dia: RoteiroDia) => void;
  chosenFlights?: Record<string, any>;
  onSwapDays?: (dataA: string, dataB: string) => void;
  outrosDias?: { data: string; diaSemana: string }[];
  onRemoveLoja?: (data: string, lojaNome: string) => void;
  onAddStore?: (dia: RoteiroDia) => void;
  onTimeChange?: (data: string, lojaNome: string, checkIn: string, checkOut: string) => void;
  flightPoints?: Record<string, 'ida' | 'volta'>;
  hotelPoints?: Record<string, { checkout: string }>;
  onBuscarHotel?: (loja: LojaVisita, dia: RoteiroDia, checkout: string) => void;
  chosenHotels?: Record<string, any>;
  isManualFlight?: boolean;
  onToggleManualFlight?: () => void;
}) {
  const [dataObj] = useState(() => {
    const [y, m, d] = dia.data.split('-').map(Number);
    return new Date(y, m - 1, d);
  });
  const feriadoNome = getFeriadoNome(dia.data, dia.feriado);
  const isFeriado = !!feriadoNome;
  const semLojas = dia.lojas.length === 0;
  const clickable = !isFeriado && dia.lojas.length > 0;

  return (
    <div
      id={`dia-${dia.data}`}
      onClick={clickable ? onClick : undefined}
      className={`rounded-xl border p-3 transition-all ${
        selected
          ? 'border-[#1428A0] bg-blue-50 shadow-md ring-2 ring-[#1428A0]/30'
          : isFeriado
          ? 'bg-red-50 border-red-200 opacity-70'
          : semLojas
          ? 'bg-gray-50 border-dashed border-gray-300 opacity-50'
          : 'bg-white border-gray-200 hover:border-blue-300 hover:shadow-sm cursor-pointer'
      }`}
    >
      <div className="flex items-center justify-between mb-2">
        <div>
          <p className="text-[10px] font-medium text-gray-500 uppercase tracking-wider">{dia.diaSemana}</p>
          <div className="flex items-center gap-2 mt-0.5">
            <p className="text-base font-bold text-gray-900">
              {dataObj.getDate().toString().padStart(2, '0')}/{(dataObj.getMonth() + 1).toString().padStart(2, '0')}
            </p>
            {!isFeriado && onSwapDays && outrosDias && (
              <select
                value={dia.data}
                onChange={(e) => {
                  const targetData = e.target.value;
                  if (targetData !== dia.data) {
                    onSwapDays(dia.data, targetData);
                  }
                }}
                onClick={(e) => e.stopPropagation()} // Impede disparar o select do mapa
                className="text-[10px] bg-gray-100 border border-gray-200 rounded px-1.5 py-0.5 font-bold text-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer hover:bg-blue-50 transition-colors"
                title="Trocar visitas com outro dia"
              >
                <option value={dia.data}>Trocar...</option>
                {outrosDias
                  .filter(o => o.data !== dia.data)
                  .map(o => {
                    const [oy, om, od] = o.data.split('-').map(Number);
                    const oDateStr = `${od.toString().padStart(2, '0')}/${om.toString().padStart(2, '0')}`;
                    return (
                      <option key={o.data} value={o.data}>
                        com {oDateStr} ({o.diaSemana.substring(0, 3)})
                      </option>
                    );
                  })}
              </select>
            )}
          </div>
        </div>
        {isFeriado && (
          <span className="text-[10px] text-red-600 bg-red-100 px-2 py-0.5 rounded-full font-medium max-w-[130px] text-right leading-tight">{feriadoNome}</span>
        )}
        {!isFeriado && (
          <div className="flex items-center gap-1.5">
            {onToggleManualFlight && (
              <button
                onClick={(e) => { e.stopPropagation(); onToggleManualFlight(); }}
                className={`p-1.5 rounded-lg transition-all flex items-center gap-1 text-[10px] font-bold shadow-sm ${
                  isManualFlight ? 'bg-red-100 text-red-600 hover:bg-red-200' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                }`}
                title={isManualFlight ? "Modo Viagem/Hotel ATIVADO (Calcula distância a partir do Hotel)" : "Ativar Modo Viagem/Hotel (Calcula distância a partir do Hotel)"}
              >
                ✈️
              </button>
            )}
            {onAddStore && dia.lojas.length < 3 && (
              <button 
                onClick={(e) => { e.stopPropagation(); onAddStore(dia); }}
                className="p-1.5 bg-blue-100 text-blue-600 rounded-lg hover:bg-blue-200 transition-all flex items-center gap-1 text-[10px] font-bold shadow-sm"
                title="Adicionar Loja Extra"
              >
                <PlusCircle className="w-3 h-3" /> Add Loja
              </button>
            )}
            {!semLojas && distancia !== undefined && (
              <span className="text-[10px] text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full font-semibold flex items-center gap-1">
                <Navigation className="w-2.5 h-2.5" /> {Math.round(distancia)} km
              </span>
            )}
            {!semLojas && (
              <span className="text-xs text-blue-600 bg-blue-100 px-2 py-0.5 rounded-full font-medium">
                {dia.lojas.length} loja{dia.lojas.length > 1 ? 's' : ''}
              </span>
            )}
          </div>
        )}
        {semLojas && !isFeriado && (
          <div className="flex flex-col items-end gap-1">
            <span className="text-xs text-gray-400">Sem visitas</span>
            {dia.aviso && (
              <span className="text-[9px] text-gray-500 italic text-right leading-tight max-w-[150px]">
                {dia.aviso}
              </span>
            )}
          </div>
        )}
      </div>

      {dia.aviso && dia.lojas.length > 0 && (
        <div className="mb-2 p-2 bg-yellow-50 border border-yellow-200 rounded text-[10px] text-yellow-700 flex items-start gap-1.5">
          <AlertCircle className="w-3 h-3 shrink-0 mt-0.5" />
          <span>{dia.aviso}</span>
        </div>
      )}

      {dia.lojas.length > 0 && (
        <div className="space-y-1.5">
          {dia.lojas.map((loja, i) => {
            const flightKey = `${dia.data}-${loja.nome_pdv}`;
            const role = flightPoints?.[flightKey];
            return (
              <LojaCard 
                key={i} 
                loja={loja} 
                index={i} 
                // Só passa onBuscarVoo se esta loja for ponto de ida ou volta
                onBuscarVoo={(onBuscarVoo && role) ? () => onBuscarVoo(loja, dia) : undefined}
                chosenFlight={chosenFlights?.[flightKey]}
                onBuscarHotel={(onBuscarHotel && hotelPoints?.[flightKey]) ? () => onBuscarHotel(loja, dia, hotelPoints![flightKey].checkout) : undefined}
                chosenHotel={chosenHotels?.[flightKey]}
                onRemove={onRemoveLoja ? () => onRemoveLoja(dia.data, loja.nome_pdv) : undefined}
                onTimeChange={onTimeChange ? (cin, cout) => onTimeChange(dia.data, loja.nome_pdv, cin, cout) : undefined}
                flightRole={role}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────
// Modal para adicionar loja extra
// ─────────────────────────────────────────────────────────
function AddStoreModal({ 
  dia, 
  lojasBase, 
  consultorNome,
  alreadyVisitedNames,
  onSelect, 
  onClose 
}: { 
  dia: RoteiroDia; 
  lojasBase: Loja[]; 
  consultorNome: string;
  alreadyVisitedNames: Set<string>;
  onSelect: (loja: Loja) => void; 
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const [searchAll, setSearchAll] = useState(false);
  const [supabaseLojas, setSupabaseLojas] = useState<Loja[]>([]);
  const [loadingSupabase, setLoadingSupabase] = useState(false);
  
  // Coordenadas de referência do dia (primeira loja)
  const refStore = dia.lojas[0];
  const refCoords = useMemo(() => {
    if (!refStore) return null;
    let lat = (refStore as any).lat;
    let lng = (refStore as any).lng;
    if (!lat || !lng) {
      const baseMatch = lojasBase.find(b => normalize(b.nome_pdv_novo) === normalize(refStore.nome_pdv));
      if (baseMatch && baseMatch.lat && baseMatch.lng) {
        lat = baseMatch.lat;
        lng = baseMatch.lng;
      }
    }
    if (lat && lng) return { lat: Number(lat), lng: Number(lng) };
    const key = normalize(`${refStore.cidade}-${refStore.uf}`);
    return (cityCoords as Record<string, any>)[key] || null;
  }, [refStore, lojasBase]);

  // Efeito de busca dinâmica na tabela geral 'lojas' do Supabase com debounce de 400ms
  useEffect(() => {
    if (!searchAll) {
      setSupabaseLojas([]);
      return;
    }

    const trimmed = search.trim();
    if (trimmed.length < 2) {
      setSupabaseLojas([]);
      return;
    }

    const delayDebounce = setTimeout(async () => {
      setLoadingSupabase(true);
      try {
        const { data, error } = await supabase
          .from('lojas')
          .select('*')
          .or(`nome_pdv.ilike.%${trimmed}%,cidade.ilike.%${trimmed}%,cliente.ilike.%${trimmed}%`)
          .limit(50);

        if (error) throw error;

        const mapped: Loja[] = (data || []).map(l => ({
          trader: '',
          cliente: l.cliente,
          bandeira: '',
          nome_pdv_novo: l.nome_pdv,
          cnpj: l.codigo_sap || '',
          endereco: l.endereco,
          cidade: l.cidade,
          uf: l.uf,
          cluster: l.cluster,
          canal: l.canal,
          periodo: l.periodo || '1',
          status: l.status,
          consultor: l.consultor_vinculado,
          lat: l.lat,
          lng: l.lng
        }));

        setSupabaseLojas(mapped);
      } catch (err) {
        console.error('Erro na busca dinamica do Supabase:', err);
      } finally {
        setLoadingSupabase(false);
      }
    }, 400);

    return () => clearTimeout(delayDebounce);
  }, [search, searchAll]);

  const alreadyVisitedInDayNames = useMemo(() => {
    return new Set(dia.lojas.map(l => l.nome_pdv));
  }, [dia.lojas]);

  const candidates = useMemo(() => {
    // Escolhe a lista ativa: se estiver buscando na base geral e tiver resultados do banco, usa eles
    const activeList = (searchAll && supabaseLojas.length > 0) ? supabaseLojas : lojasBase;

    return activeList
      .filter(l => !alreadyVisitedInDayNames.has(l.nome_pdv_novo)) // Nunca permite duplicar no mesmo dia
      .filter(l => searchAll ? true : normalize(l.consultor) === normalize(consultorNome)) // Permite buscar de outros consultores se searchAll for true
      .map(l => {
        let lat = l.lat;
        let lng = l.lng;
        if (!lat || !lng) {
          const baseMatch = lojasBase.find(b => normalize(b.nome_pdv_novo) === normalize(l.nome_pdv_novo));
          if (baseMatch && baseMatch.lat && baseMatch.lng) {
            lat = baseMatch.lat;
            lng = baseMatch.lng;
          }
        }
        if (!lat || !lng) {
          const key = normalize(`${l.cidade}-${l.uf}`);
          const coords = (cityCoords as Record<string, any>)[key];
          if (coords) { lat = coords.lat; lng = coords.lng; }
        }
        
        let dist = 9999;
        if (refCoords && lat && lng) {
          dist = computeDistance(refCoords, { lat: Number(lat), lng: Number(lng) });
        }

        return { ...l, dist };
      })
      .filter(l => {
        const s = normalize(search);
        if (!s) {
          if (searchAll) return true; // No modo 'searchAll' sem busca, mostra o conteúdo
          const mesmaCidade = refStore && normalize(l.cidade) === normalize(refStore.cidade);
          return mesmaCidade || l.dist < 100;
        }
        if (searchAll && supabaseLojas.length > 0) return true;
        return normalize(l.nome_pdv_novo).includes(s) || normalize(l.cidade).includes(s) || normalize(l.cliente || '').includes(s);
      })
      .sort((a, b) => a.dist - b.dist)
      .slice(0, searchAll && !search ? 50 : 25);
  }, [lojasBase, supabaseLojas, alreadyVisitedInDayNames, refCoords, refStore, search, consultorNome, searchAll]);

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[10000] flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-2xl flex flex-col shadow-2xl overflow-hidden border border-gray-200 animate-in zoom-in-95 duration-200">
        <div className={`p-6 border-b border-gray-100 flex items-center justify-between transition-colors ${searchAll ? 'bg-purple-50/50' : 'bg-blue-50/50'}`}>
          <div>
            <h3 className={`text-xl font-bold flex items-center gap-2 ${searchAll ? 'text-purple-900' : 'text-blue-900'}`}>
              <PlusCircle className={`w-6 h-6 ${searchAll ? 'text-purple-600' : 'text-blue-600'}`} /> {searchAll ? 'Buscar em Toda a Base' : 'Adicionar Loja Extra'}
            </h3>
            <p className={`text-sm mt-1 ${searchAll ? 'text-purple-600/70' : 'text-blue-600/70'}`}>
              {searchAll 
                ? 'Pesquisando em todas as lojas cadastradas no sistema'
                : `Dia ${dia.data.split('-').reverse().slice(0,2).join('/')} · Sugerindo lojas próximas a ${refStore?.cidade || 'Base'}`
              }
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button 
              onClick={() => {
                setSearchAll(!searchAll);
                setSupabaseLojas([]);
              }}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all shadow-sm ${searchAll ? 'bg-blue-600 text-white shadow-blue-200' : 'bg-purple-600 text-white shadow-purple-200'}`}
            >
              {searchAll ? (
                <> <Navigation className="w-3 h-3" /> Ver Sugestões Próximas </>
              ) : (
                <> <Globe className="w-3 h-3" /> Buscar Toda a Base </>
              )}
            </button>
            <button onClick={onClose} className="p-2 hover:bg-white rounded-full transition-colors text-gray-400 hover:text-gray-600">
              <Activity className="w-6 h-6 rotate-90" />
            </button>
          </div>
        </div>

        <div className="p-4 border-b border-gray-50 bg-white">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input 
              type="text" 
              placeholder="Buscar por nome, cidade ou rede..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-3 bg-gray-50 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 transition-all text-sm"
              autoFocus
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 custom-scrollbar min-h-[300px] max-h-[500px]">
          {loadingSupabase ? (
            <div className="py-12 text-center text-gray-400">
              <Loader2 className="w-8 h-8 mx-auto mb-3 animate-spin text-purple-600" />
              <p className="text-sm font-medium">Buscando na base geral do Supabase...</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2">
              {candidates.map((l, idx) => (
                <button 
                  key={idx}
                  onClick={() => onSelect(l)}
                  className="flex items-center gap-4 p-4 rounded-2xl border border-gray-100 bg-white hover:border-blue-300 hover:bg-blue-50/50 transition-all text-left group"
                >
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-gray-800 text-sm group-hover:text-blue-700 transition-colors">{l.nome_pdv_novo}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{l.cliente} · {l.cidade} - {l.uf}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className={`text-[10px] font-black px-2 py-1 rounded-lg uppercase ${l.dist < 20 ? 'bg-green-100 text-green-700' : l.dist < 50 ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-500'}`}>
                      {l.dist >= 9999 ? '-- km' : `${Math.round(l.dist)} km`}
                    </span>
                    <p className="text-[9px] text-gray-400 mt-1 font-bold">CLUSTER {l.cluster}</p>
                  </div>
                </button>
              ))}
              {candidates.length === 0 && (
                <div className="py-12 text-center text-gray-400">
                  <Search className="w-8 h-8 mx-auto mb-3 opacity-20" />
                  <p className="text-sm">Nenhuma loja disponível encontrada.</p>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end">
          <button onClick={onClose} className="px-8 py-2.5 bg-white text-gray-600 font-bold border border-gray-200 rounded-xl hover:bg-gray-100 transition-all active:scale-95">
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────
// Tela de Prévia do Roteiro (com mapa integrado)
// ─────────────────────────────────────────────────────────
function PreviewRoteiro({ resultado, consultorInfo, lojasBase, initialCenario, onVoltar }: {
  resultado: any;
  consultorInfo: ConsultorLocal | undefined;
  lojasBase: Loja[];
  initialCenario?: string;
  onVoltar: () => void;
}) {
  const [roteiroState, setRoteiroState] = useState<RoteiroDia[]>(resultado.roteiro);

  // Estados para Auditoria de Frequência de Visitas
  const [showAuditPanel, setShowAuditPanel] = useState(true);
  const [auditSearch, setAuditSearch] = useState('');

  // Traduz frequências textuais ou numéricas para número de visitas esperadas
  const parsePeriodoToEsperado = (periodo: string): number => {
    if (!periodo) return 1;
    const clean = normalize(periodo);
    
    const num = parseInt(clean, 10);
    if (!isNaN(num)) return num;
    
    if (clean.includes('semanal') && clean.includes('quinzenal')) return 2;
    if (clean.includes('quinzenal')) return 2;
    if (clean.includes('semanal')) return 4;
    if (clean.includes('mensal')) return 1;
    
    return 1;
  };

  const lojasConsultor = useMemo(() => {
    return lojasBase.filter(l => normalize(l.consultor) === normalize(resultado.consultor));
  }, [lojasBase, resultado.consultor]);

  const frequencyAudit = useMemo(() => {
    const counts: Record<string, number> = {};
    roteiroState.forEach(dia => {
      if (isDiaFeriado(dia.data, dia.feriado)) return;
      dia.lojas.forEach(loja => {
        counts[loja.nome_pdv] = (counts[loja.nome_pdv] || 0) + 1;
      });
    });

    const auditMap = new Map<string, { 
      nome_pdv: string;
      cliente: string;
      cidade: string;
      uf: string;
      cluster: string;
      atual: number; 
      esperado: number; 
      status: 'ok' | 'excesso' | 'falta';
      dias: { data: string; diaSemana: string }[];
    }>();

    // Lojas da base do consultor
    lojasConsultor.forEach(l => {
      const esperado = parsePeriodoToEsperado(l.periodo);
      auditMap.set(l.nome_pdv_novo, {
        nome_pdv: l.nome_pdv_novo,
        cliente: l.cliente,
        cidade: l.cidade,
        uf: l.uf,
        cluster: l.cluster,
        atual: 0,
        esperado,
        status: 'falta',
        dias: []
      });
    });

    // Lojas no roteiro ativo
    roteiroState.forEach(dia => {
      if (isDiaFeriado(dia.data, dia.feriado)) return;
      dia.lojas.forEach(loja => {
        let entry = auditMap.get(loja.nome_pdv);
        if (!entry) {
          const matchingBase = lojasBase.find(lb => lb.nome_pdv_novo === loja.nome_pdv);
          const esperado = matchingBase ? parsePeriodoToEsperado(matchingBase.periodo) : 0;
          entry = {
            nome_pdv: loja.nome_pdv,
            cliente: loja.cliente || matchingBase?.cliente || 'Loja Externa',
            cidade: loja.cidade || matchingBase?.cidade || 'Outra',
            uf: loja.uf || matchingBase?.uf || '',
            cluster: loja.cluster || matchingBase?.cluster || '',
            atual: 0,
            esperado,
            status: 'falta',
            dias: []
          };
          auditMap.set(loja.nome_pdv, entry);
        }
        
        entry.atual += 1;
        // Evita duplicar o mesmo dia no array de dias (embora agora tenhamos impedido isso no mesmo dia, é seguro)
        if (!entry.dias.some(d => d.data === dia.data)) {
          entry.dias.push({ data: dia.data, diaSemana: dia.diaSemana });
        }
      });
    });

    const list = Array.from(auditMap.values()).map(item => {
      let status: 'ok' | 'excesso' | 'falta' = 'ok';
      if (item.atual > item.esperado) status = 'excesso';
      else if (item.atual < item.esperado) status = 'falta';

      return {
        ...item,
        status
      };
    });

    return list.sort((a, b) => {
      const order = { excesso: 0, falta: 1, ok: 2 };
      return order[a.status] - order[b.status];
    });
  }, [lojasConsultor, lojasBase, roteiroState]);

  const alertCount = useMemo(() => {
    return frequencyAudit.filter(item => item.status !== 'ok').length;
  }, [frequencyAudit]);

  const totalVisitas = roteiroState.reduce((acc: number, d: RoteiroDia) => acc + (d.lojas?.length || 0), 0);
  const diasComVisitas = roteiroState.filter((d: RoteiroDia) => d.lojas && d.lojas.length > 0);
  const feriadosDias = roteiroState.filter((d: RoteiroDia) => isDiaFeriado(d.data, d.feriado));
  const rAno = resultado?.ano || 2026;
  const rMes = resultado?.mes || 11;
  const mesNome = new Date(rAno, rMes - 1, 1).toLocaleString('pt-BR', { month: 'long', year: 'numeric' });

  // Dia selecionado para o mapa — inicializa no primeiro dia com visitas
  const [diaSelecionado, setDiaSelecionado] = useState<RoteiroDia | null>(
    () => roteiroState.find((d: RoteiroDia) => d.lojas.length > 0) ?? null
  );

  const consultorCoords = useMemo(() => 
    consultorInfo ? { lat: consultorInfo.lat, lng: consultorInfo.lng } : { lat: -15.77, lng: -47.92 },
    [consultorInfo]
  );
  const consultorEndereco = consultorInfo?.endereco ?? '';

  // Estado para armazenar as distâncias calculadas por dia (cache)
  const [distancias, setDistancias] = useState<Record<string, number>>(() => resultado.distancias || {});
  const [manualFlights, setManualFlights] = useState<Record<string, boolean>>(() => resultado.manualFlights || {});

  useEffect(() => {
    if (resultado) {
      setDistancias(resultado.distancias || {});
      setManualFlights(resultado.manualFlights || {});
    }
  }, [resultado]);

  const [viewMode, setViewMode] = useState<'visualizacao' | 'eficiencia'>('visualizacao');
  const [mesComparacao, setMesComparacao] = useState<string>('11');
  const [isSaving, setIsSaving] = useState(false);
  const [showVersionModal, setShowVersionModal] = useState(false);

  // Estados para integração de busca de voos
  const [flightModalOpen, setFlightModalOpen] = useState(false);
  const [flightTargetLoja, setFlightTargetLoja] = useState<any | null>(null);
  const [flightTargetDia, setFlightTargetDia] = useState<any | null>(null);
  const [flightTargetRole, setFlightTargetRole] = useState<'ida' | 'volta'>('ida');
  const [chosenFlights, setChosenFlights] = useState<Record<string, any>>({});

  // Estados para integração de busca de hotéis
  const [hotelModalOpen, setHotelModalOpen] = useState(false);
  const [hotelTargetLoja, setHotelTargetLoja] = useState<any | null>(null);
  const [hotelTargetDia, setHotelTargetDia] = useState<any | null>(null);
  const [hotelTargetCheckout, setHotelTargetCheckout] = useState<string>('');
  const [chosenHotels, setChosenHotels] = useState<Record<string, any>>({});

  // ─── Blocos de viagem: identifica IDA e VOLTA por bloco (>500km da base) ───
  // Retorna mapa: "data-nomePdv" => 'ida' | 'volta'
  // Retorna mapa: "data-nomePdv" => 'ida' | 'volta'
  const travelLogistics = useMemo(() => {
    const flightPts: Record<string, 'ida' | 'volta'> = {};
    const hotelPts: Record<string, { checkout: string }> = {};
    
    // Agrupa dias consecutivos com lojas do tipo 'viagem' na mesma cidade-UF
    // e calcula distância para confirmar >500km
    const diasComViagem = roteiroState.filter(d =>
      d.lojas.some(l => l.tipo === 'viagem')
    );

    if (diasComViagem.length === 0) return { flightPts: {}, hotelPts: {} };

    // Agrupa em blocos por cidade-UF contínuos
    const blocos: RoteiroDia[][] = [];
    let blocoAtual: RoteiroDia[] = [];
    let cidadeAtual = '';

    roteiroState.forEach(dia => {
      const lojasViagem = dia.lojas.filter(l => l.tipo === 'viagem');
      if (lojasViagem.length === 0) {
        // Dia sem viagem — fecha bloco se estiver aberto
        if (blocoAtual.length > 0) {
          blocos.push(blocoAtual);
          blocoAtual = [];
          cidadeAtual = '';
        }
        return;
      }
      const cidadeDia = `${lojasViagem[0].cidade}-${lojasViagem[0].uf}`;
      if (cidadeDia !== cidadeAtual && blocoAtual.length > 0) {
        // Mudou a cidade destino — fecha bloco anterior
        blocos.push(blocoAtual);
        blocoAtual = [];
      }
      cidadeAtual = cidadeDia;
      blocoAtual.push(dia);
    });
    if (blocoAtual.length > 0) blocos.push(blocoAtual);

    // Para cada bloco, confirma distância >500km e marca ida/volta
    blocos.forEach(bloco => {
      const primeiroDia = bloco[0];
      const ultimoDia = bloco[bloco.length - 1];
      const primeiraLoja = primeiroDia.lojas.find(l => l.tipo === 'viagem');
      const ultimaLoja = [...ultimoDia.lojas].reverse().find(l => l.tipo === 'viagem');

      if (!primeiraLoja || !ultimaLoja) return;

      // Verificar distância Haversine
      const destKey = Object.keys(cityCoords as Record<string, any>).find(k =>
        k.includes(primeiraLoja.cidade.toUpperCase())
      );
      const destCoords = destKey ? (cityCoords as Record<string, any>)[destKey] : null;
      const dist = destCoords ? computeDistance(consultorCoords, destCoords) : 999;

      if (dist < 500) return; // Não é viagem aérea — ignora

      flightPts[`${primeiroDia.data}-${primeiraLoja.nome_pdv}`] = 'ida';
      flightPts[`${ultimoDia.data}-${ultimaLoja.nome_pdv}`] = 'volta';

      // Hotel: sugerido apenas na primeira loja do primeiro dia do bloco
      // Checkout é o dia da volta (último dia do bloco)
      hotelPts[`${primeiroDia.data}-${primeiraLoja.nome_pdv}`] = { 
        checkout: ultimoDia.data 
      };
    });

    return { flightPts, hotelPts };
  }, [roteiroState, consultorCoords]);

  const flightPoints = travelLogistics.flightPts;
  const hotelPoints = travelLogistics.hotelPts;

  // Nome do Cenário
  const [cenarioNome, setCenarioNome] = useState(() => resultado.cenario || initialCenario || 'Cenário Principal');

  // Estado para modal de adicionar loja
  const [addStoreDia, setAddStoreDia] = useState<RoteiroDia | null>(null);
  const [enviandoValidacaoPreview, setEnviandoValidacaoPreview] = useState(false);

  const handleEnviarParaValidacaoPreview = async () => {
    if (!resultado.versao_id) {
      alert('Por favor, salve o roteiro em uma versão antes de enviar para validação no Alteraai.');
      return;
    }
    if (!window.confirm(`Enviar o roteiro de ${resultado.consultor} para validação prévia no aplicativo Alteraai?`)) return;
    setEnviandoValidacaoPreview(true);
    try {
      const res = await fetch('/api/validacao', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          versao_id: resultado.versao_id,
          versao_nome: resultado.versao_nome || resultado.versao_id,
          consultor: resultado.consultor
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (data.tableNotFound) {
          alert('⚠️ ATENÇÃO: A tabela de validações ainda precisa ser criada no Supabase do Alteraai.\n\nExecute o script "criar_tabela_validacao_alteraai.sql" no SQL Editor do Supabase.');
        } else {
          alert(`Erro ao enviar: ${data.error || 'Falha ao processar'}`);
        }
        return;
      }
      alert(`✅ Roteiro de ${resultado.consultor} enviado com sucesso para validação no Alteraai!`);
    } catch (err: any) {
      alert(`Erro ao enviar: ${err.message}`);
    } finally {
      setEnviandoValidacaoPreview(false);
    }
  };

  const handleRemoveLoja = (data: string, lojaNome: string) => {
    if (!window.confirm(`Deseja remover a visita à loja "${lojaNome}"?`)) return;
    
    setRoteiroState(prev => prev.map(dia => {
      if (dia.data === data) {
        return { ...dia, lojas: dia.lojas.filter(l => l.nome_pdv !== lojaNome) };
      }
      return dia;
    }));
    
    setDistancias(prev => {
      const next = { ...prev };
      delete next[data];
      return next;
    });

    if (diaSelecionado?.data === data) {
      setTimeout(() => {
        setDiaSelecionado(prev => prev ? { ...prev, lojas: prev.lojas.filter(l => l.nome_pdv !== lojaNome) } : null);
      }, 0);
    }
  };

  const handleAddLojaToDia = (loja: Loja) => {
    if (!addStoreDia) return;
    
    const count = addStoreDia.lojas.length;
    const times = [
      { in: "09:00", out: "12:00" },
      { in: "13:30", out: "16:00" },
      { in: "16:30", out: "18:30" }
    ];
    const t = times[count] || times[2];

    const consultorUF = consultorInfo?.uf_base || (consultorInfo as any)?.uf || '';
    const isViagem = consultorUF && loja.uf ? normalize(loja.uf) !== normalize(consultorUF) : false;

    const novaVisita: LojaVisita = {
      nome_pdv: loja.nome_pdv_novo,
      cliente: loja.cliente,
      endereco: loja.endereco || '',
      cidade: loja.cidade,
      uf: loja.uf,
      cluster: loja.cluster,
      tipo: isViagem ? 'viagem' : 'local',
      checkIn: t.in,
      checkOut: t.out,
      lat: loja.lat,
      lng: loja.lng,
      estadoViagem: isViagem ? 'EXTERNO' : undefined
    };

    setRoteiroState(prev => prev.map(dia => {
      if (dia.data === addStoreDia.data) {
        return { ...dia, lojas: [...dia.lojas, novaVisita] };
      }
      return dia;
    }));
    
    setDistancias(prev => {
      const next = { ...prev };
      delete next[addStoreDia.data];
      return next;
    });
    
    if (diaSelecionado?.data === addStoreDia.data) {
       setTimeout(() => {
         setDiaSelecionado(prev => prev ? { ...prev, lojas: [...prev.lojas, novaVisita] } : null);
       }, 0);
    }

    setAddStoreDia(null);
  };

  const handleTimeChange = (data: string, lojaNome: string, checkIn: string, checkOut: string) => {
    const sortByCheckIn = (lojas: any[]) =>
      [...lojas].sort((a, b) => {
        const tA = a.checkIn || '00:00';
        const tB = b.checkIn || '00:00';
        return tA.localeCompare(tB);
      });

    setRoteiroState(prev => prev.map(dia => {
      if (dia.data === data) {
        const updated = dia.lojas.map(l => {
          if (l.nome_pdv === lojaNome) {
            return { ...l, checkIn, checkOut };
          }
          return l;
        });
        return {
          ...dia,
          lojas: sortByCheckIn(updated)
        };
      }
      return dia;
    }));

    if (diaSelecionado?.data === data) {
       setTimeout(() => {
         setDiaSelecionado(prev => {
           if (!prev) return null;
           const updated = prev.lojas.map(l => l.nome_pdv === lojaNome ? { ...l, checkIn, checkOut } : l);
           return { ...prev, lojas: sortByCheckIn(updated) };
         });
       }, 0);
    }
  };

  const alreadyVisitedNames = useMemo(() => {
    const names = new Set<string>();
    roteiroState.forEach(d => d.lojas.forEach(l => names.add(l.nome_pdv)));
    return names;
  }, [roteiroState]);

  const handleSwapDays = (dataA: string, dataB: string) => {
    setRoteiroState(prev => {
      const next = [...prev];
      const indexA = next.findIndex(d => d.data === dataA);
      const indexB = next.findIndex(d => d.data === dataB);
      
      if (indexA !== -1 && indexB !== -1) {
        const tempLojas = next[indexA].lojas;
        const tempFeriado = next[indexA].feriado;
        const tempAviso = next[indexA].aviso;
        
        next[indexA] = {
          ...next[indexA],
          lojas: next[indexB].lojas,
          feriado: next[indexB].feriado,
          aviso: next[indexB].aviso
        };
        
        next[indexB] = {
          ...next[indexB],
          lojas: tempLojas,
          feriado: tempFeriado,
          aviso: tempAviso
        };
        
        if (diaSelecionado && (diaSelecionado.data === dataA || diaSelecionado.data === dataB)) {
          setTimeout(() => {
            setDiaSelecionado(next.find(d => d.data === diaSelecionado.data) || null);
          }, 0);
        }
      }
      return next;
    });

    setDistancias(prev => {
      const next = { ...prev };
      delete next[dataA];
      delete next[dataB];
      return next;
    });
  };

  // Calcula KM total aproximado do roteiro
  const totalEstimatedKM = useMemo(() => {
    let total = 0;
    roteiroState.forEach((dia: RoteiroDia) => {
      if (dia.lojas.length === 0) return;

      // Se o Google Maps já calculou a distância real para este dia, usamos ela com precisão máxima!
      if (distancias[dia.data] !== undefined) {
        total += distancias[dia.data];
        return;
      }

      // Estimativa inteligente usando as coordenadas das cidades
      let firstStore = dia.lojas[0];
      let firstCoords = { lat: firstStore.lat, lng: firstStore.lng };
      if (!firstCoords.lat || !firstCoords.lng) {
        const key = normalize(`${firstStore.cidade}-${firstStore.uf}`);
        const coords = (cityCoords as Record<string, any>)[key];
        if (coords) firstCoords = coords;
      }

      const distToHub = (firstCoords.lat && firstCoords.lng) 
        ? computeDistance(consultorCoords, firstCoords as { lat: number; lng: number }) 
        : 0;
      
      // Limite de 350km (Haversine) para considerar voo, já que a distância de estrada costuma ser 30% maior.
      const goesByPlane = distToHub > 350 || manualFlights[dia.data] === true;
      
      let curr = goesByPlane ? firstCoords : consultorCoords;
      let diaEstimado = 0;
      
      dia.lojas.forEach((loja: any, idx: number) => {
        let lat = loja.lat;
        let lng = loja.lng;

        if (!lat || !lng) {
          const key = normalize(`${loja.cidade}-${loja.uf}`);
          const coords = (cityCoords as Record<string, any>)[key];
          if (coords) {
            lat = coords.lat;
            lng = coords.lng;
          }
        }

        if (lat && lng) {
          // Se for avião, assumimos 5km do hotel até a primeira loja
          if (idx === 0 && goesByPlane) {
            diaEstimado += 5; 
            curr = { lat, lng };
          } else {
            diaEstimado += computeDistance(curr as { lat: number; lng: number }, { lat, lng } as { lat: number; lng: number });
            curr = { lat, lng };
          }
        }
      });

      // Volta para casa apenas se não for avião. Se for avião, volta para o hotel (5km)
      if (!goesByPlane) {
        diaEstimado += computeDistance(curr as { lat: number; lng: number }, consultorCoords);
      } else {
        diaEstimado += 5;
      }
      
      total += (diaEstimado * 1.3); // Fator de correção de ruas (30%)
    });
    return total;
  }, [roteiroState, consultorCoords, distancias, manualFlights]);

  // Totalizar custos extras (voos, hotéis, estacionamento/eventos como Febrava)
  const flightCosts = Object.values(chosenFlights).reduce((acc: number, f: any) => acc + (f?.price || 0), 0);
  const hotelCosts = Object.values(chosenHotels).reduce((acc: number, h: any) => acc + (h?.price || 0), 0);
  const otherCosts = resultado?.extraCosts?.parking || resultado?.extraCosts?.other || 0;
  const extraCostsTotal = flightCosts + hotelCosts + (typeof otherCosts === 'number' ? otherCosts : 0);

  // Inteligência Financeira e de Desempenho
  const despesasMes = (despesasHistoricasMeses as any)[mesComparacao] || {};
  const hist = Object.entries(despesasMes as Record<string, any>).find(
    ([key]) => {
      const kNorm = normalize(key);
      const cNorm = normalize(resultado.consultor);
      if (kNorm === cNorm) return true;
      
      const kWords = kNorm.split(/\s+/).filter(Boolean);
      const cWords = cNorm.split(/\s+/).filter(Boolean);
      
      if (kWords.length === 0 || cWords.length === 0) return false;
      
      if (kWords.length <= cWords.length) {
        return kWords.every(w => cWords.includes(w));
      } else {
        return cWords.every(w => kWords.includes(w));
      }
    }
  )?.[1] || null;
  const histKM = hist ? hist.km : null;
  const histValor = hist ? hist.valor : null;
  
  const variacaoKM = histKM ? totalEstimatedKM - histKM : null;
  const economizouKM = variacaoKM ? variacaoKM < 0 : false;
  
  // Inteligência de Custos Reais 360° (KM + Pedágios + Estacionamentos + Refeições Viagem + Hotéis + Passagens)
  const custoRealBreakdown = useMemo(() => {
    return calcularCustoRealEstimado(
      resultado.consultor,
      roteiroState,
      totalEstimatedKM,
      chosenFlights,
      chosenHotels,
      manualFlights
    );
  }, [resultado.consultor, roteiroState, totalEstimatedKM, chosenFlights, chosenHotels, manualFlights]);

  const costPerKm = 0.80; // Reembolso fixado em R$ 0,80 por KM rodado
  const estimatedCost = custoRealBreakdown.totalEstimadoReal;
  const variacaoCusto = histValor ? estimatedCost - histValor : null;
  const economizouCusto = variacaoCusto ? variacaoCusto < 0 : false;

  const handleExport = () => {
    const consultorNome = resultado?.consultor || '';
    const rotaPadrao = ROTA_MAP[consultorNome] || (consultorNome.toUpperCase().includes('GIOVAN') ? 'SPI_1' : '');

    const dataToExport = roteiroState.flatMap((dia: any) => {
      const feriadoNome = getFeriadoNome(dia.data, dia.feriado);
      const diaSemana = dia.diaSemana || dia.dia_semana || '';
      if (feriadoNome) {
        return [{
          Data: dia.data,
          'Dia da Semana': diaSemana,
          Consultor: consultorNome,
          Rota: rotaPadrao,
          'Cenário': cenarioNome,
          'Nome PDV': feriadoNome,
          'Status': 'FERIADO/FOLGA'
        }];
      }

      return dia.lojas.map((loja: any, idx: number) => {
        const tempo = (loja.tempoDeslocamento && loja.tempoDeslocamento !== '—')
          ? loja.tempoDeslocamento
          : (loja.tempo_deslocamento || getTempoEstimadoFallback(loja, idx, dia));

        return {
          Data: dia.data,
          'Dia da Semana': diaSemana,
          Consultor: consultorNome,
          Rota: loja.rota || rotaPadrao,
          'Cenário': cenarioNome,
          'Nome PDV': getNomePdvAntigo(loja),
          Cliente: loja.cliente,
          Cidade: loja.cidade,
          UF: loja.uf,
          Cluster: loja.cluster,
          'Tempo Médio de Deslocamento': tempo,
          'Tempo de Deslocamento': tempo,
          'Check-in': loja.checkIn,
          'Check-out': loja.checkOut,
          Tipo: loja.tipo === 'viagem' ? `Viagem (${loja.estadoViagem})` : 'Local'
        };
      });
    });

    const worksheet = xlsx.utils.json_to_sheet(dataToExport);
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, worksheet, "Roteiro");

    const resumoData = [{
      'Consultor': resultado.consultor,
      'Mês/Ano': `${resultado.mes}/${resultado.ano}`,
      'Total Dias Úteis': diasComVisitas.length,
      'Total Visitas': totalVisitas,
      'Total KM Estimado': Math.round(totalEstimatedKM),
      'Custo Total Estimado Real (R$)': Number(estimatedCost.toFixed(2)),
      'KM Reembolsável (R$)': custoRealBreakdown.kmCost,
      'Pedágios Projetados (R$)': custoRealBreakdown.pedagioCost,
      'Estacionamento Projetado (R$)': custoRealBreakdown.estacionamentoCost,
      'Refeições em Viagem (R$)': custoRealBreakdown.refeicoesCost,
      'Hospedagem / Passagens (R$)': Number((custoRealBreakdown.hospedagemCost + custoRealBreakdown.passagensCost).toFixed(2)),
      'Custo Médio / Visita Real (R$)': custoRealBreakdown.custoMedioPorVisita,
      'Tempo Médio de Deslocamento / Visita': '35 min',
      'Tempo Médio de Deslocamento Diário': '1h 15m'
    }];
    const wsResumo = xlsx.utils.json_to_sheet(resumoData);
    xlsx.utils.book_append_sheet(workbook, wsResumo, "Resumo e Custos");
    const cNomeClean = (resultado?.consultor || 'Consultor').toString().replace(/ /g, '_');
    const fileName = `Roteiro_${cNomeClean}_${resultado?.mes || 11}_${resultado?.ano || 2026}.xlsx`;
    xlsx.writeFile(workbook, fileName);
  };

  // Abre o modal de versão antes de salvar
  const handleAprovar = () => {
    setShowVersionModal(true);
  };

  // Chamado quando o usuário confirma a versão no modal
  const handleConfirmSave = async (versaoId: string, versaoNome: string) => {
    setShowVersionModal(false);
    setIsSaving(true);
    try {
      const finalResultado = {
        ...resultado,
        totalEstimatedKM: totalEstimatedKM,
        estimatedCost: estimatedCost,
        extraCosts: { 
          flights: chosenFlights, 
          hotels: chosenHotels,
          parking: resultado?.extraCosts?.parking || 0,
          other: resultado?.extraCosts?.other || 0,
          otherDetails: resultado?.extraCosts?.otherDetails || []
        },
        manualFlights: manualFlights,
        distancias: distancias,
        totalLojas: resultado.totalLojas || roteiroState.reduce((acc: number, dia: any) => acc + (dia.lojas?.length || 0), 0),
        roteiro: roteiroState
      };

      const { error } = await supabase
        .from('roteiros')
        .upsert({
          consultor: resultado.consultor,
          mes: resultado.mes,
          ano: resultado.ano,
          cenario: resultado.cenario || cenarioNome,
          versao_id: versaoId,
          versao_nome: versaoNome,
          dados_roteiro: finalResultado,
          status: 'APROVADO'
        }, {
          onConflict: 'consultor, mes, ano, cenario'
        });

      if (error) throw error;

      alert(`Roteiro salvo com sucesso na versão "${versaoNome}"!`);
      onVoltar();
    } catch (e: any) {
      console.error(e);
      alert('Erro ao salvar roteiro: ' + e.message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 flex flex-col bg-white z-50">
      {/* ── HEADER FIXO ── */}
      <div className="px-6 py-4 bg-white border-b border-gray-200 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-4">
          <button onClick={onVoltar} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800 transition-colors">
            <ArrowLeft className="w-4 h-4" /> Voltar
          </button>
          <div>
            <h1 className="text-xl font-bold text-gray-900 leading-tight">Prévia do Roteiro</h1>
            <p className="text-sm text-gray-500 capitalize">{resultado.consultor} · {mesNome}</p>
          </div>
        </div>

        {/* Input para Nome do Cenário */}
        <div className="flex-1 max-w-sm mx-4">
          <input 
            type="text" 
            value={cenarioNome} 
            onChange={(e) => setCenarioNome(e.target.value)}
            placeholder="Nome do Cenário (ex: Cenário B - Viagens)"
            className="w-full text-sm font-medium p-2 border border-gray-300 rounded-lg outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all"
          />
        </div>

        {/* SELETOR DE MÊS PARA COMPARAÇÃO */}
        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold text-gray-500 uppercase tracking-widest">Base Despesas:</label>
          <select 
            value={mesComparacao} 
            onChange={(e) => setMesComparacao(e.target.value)}
            className="px-3 py-1.5 bg-white border border-gray-300 rounded-xl text-xs font-bold text-gray-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="11">Novembro/2026 (Vexpenses Aprovado)</option>
            <option value="10">Outubro/2026 (Vexpenses Aprovado)</option>
            <option value="09">Setembro/2026 (Vexpenses + QT380)</option>
            <option value="08">Agosto/2026 (Vexpenses)</option>
            <option value="07">Julho/2026 (Vexpenses)</option>
            <option value="06">Junho/2026 (Vexpenses)</option>
            <option value="05">Maio/2026 (Vexpenses)</option>
            <option value="04">Abril/2026</option>
            <option value="03">Março/2026</option>
          </select>

          {/* PILL TOGGLE */}
          <div className="flex bg-gray-100 p-1 rounded-xl border border-gray-200 shadow-inner">
            <button 
              onClick={() => setViewMode('visualizacao')}
              className={`flex items-center gap-2 px-6 py-1.5 rounded-lg text-xs font-bold transition-all ${viewMode === 'visualizacao' ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
            >
              <MapLucide className="w-4 h-4" /> Visualização
            </button>
            <button 
              onClick={() => setViewMode('eficiencia')}
              className={`flex items-center gap-2 px-6 py-1.5 rounded-lg text-xs font-bold transition-all ${viewMode === 'eficiencia' ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
            >
              <Activity className="w-4 h-4" /> Análise de Eficiência
            </button>
          </div>
        </div>

        {/* Resumo inline */}
        <div className="hidden md:flex items-center gap-6 text-center">
          {[
            { label: 'Lojas', value: resultado.totalLojas, color: 'text-blue-600' },
            { label: 'Visitas', value: totalVisitas, color: 'text-green-600' },
            { label: 'Dias úteis', value: diasComVisitas.length, color: 'text-gray-700' },
            { label: 'Feriados', value: feriadosDias.length, color: 'text-red-600' },
          ].map(item => (
            <div key={item.label}>
              <p className={`text-2xl font-bold ${item.color}`}>{item.value}</p>
              <p className="text-[10px] text-gray-500 uppercase tracking-wider">{item.label}</p>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-3">
          {viewMode === 'visualizacao' && (
            <button
              onClick={() => setShowAuditPanel(!showAuditPanel)}
              className={`flex items-center gap-2 px-4 py-2 font-semibold rounded-xl transition-all shadow-sm active:scale-95 border ${
                showAuditPanel
                  ? 'bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-200'
                  : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
              }`}
            >
              <CheckSquare className="w-5 h-5" />
              {showAuditPanel ? 'Ocultar Auditoria' : 'Auditar Frequências'}
              {alertCount > 0 && (
                <span className="flex items-center justify-center w-5 h-5 text-[10px] font-black bg-red-600 text-white rounded-full animate-pulse">
                  {alertCount}
                </span>
              )}
            </button>
          )}

          <button 
            onClick={handleExport}
            className="flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 font-semibold rounded-xl hover:bg-gray-200 transition-all shadow-sm active:scale-95"
          >
            <Download className="w-5 h-5" /> Baixar Preview (Excel)
          </button>

          {resultado.versao_id ? (
            <>
              <button 
                onClick={() => handleConfirmSave(resultado.versao_id, resultado.versao_nome)}
                disabled={isSaving}
                className="flex items-center gap-2 px-5 py-2.5 bg-green-600 text-white font-semibold rounded-xl hover:bg-green-700 transition-all shadow-md shrink-0 active:scale-95 disabled:opacity-50"
              >
                {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
                {isSaving ? 'Salvando...' : `Salvar na Versão "${resultado.versao_nome}"`}
              </button>
              
              <button 
                onClick={handleAprovar}
                disabled={isSaving}
                className="flex items-center gap-2 px-4 py-2.5 bg-white border border-gray-300 text-gray-700 font-semibold rounded-xl hover:bg-gray-50 transition-all shadow-sm active:scale-95 disabled:opacity-50"
              >
                Salvar como Nova Versão...
              </button>

              <button 
                onClick={handleEnviarParaValidacaoPreview}
                disabled={enviandoValidacaoPreview}
                className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl transition-all shadow-md shrink-0 active:scale-95 disabled:opacity-50"
                title="Enviar roteiro para validação prévia deste consultor no Alteraai"
              >
                {enviandoValidacaoPreview ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                Enviar p/ Validação (Alteraai)
              </button>
            </>
          ) : (
            <button 
              onClick={handleAprovar}
              disabled={isSaving}
              className="flex items-center gap-2 px-5 py-2.5 bg-green-600 text-white font-semibold rounded-xl hover:bg-green-700 transition-all shadow-md shrink-0 active:scale-95 disabled:opacity-50"
            >
              {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
              {isSaving ? 'Salvando...' : 'Aprovar e Salvar Roteiro'}
            </button>
          )}
        </div>
      </div>

      {/* ── CORPO DIVIDIDO ── */}
      <div className="flex flex-1 overflow-hidden bg-gray-50">
        {viewMode === 'visualizacao' ? (
          <div className="flex flex-1 overflow-hidden">
            {/* ── ESQUERDA: lista de dias scrollável ── */}
            <div className="w-[380px] shrink-0 overflow-y-auto bg-gray-50 border-r border-gray-200 p-4 space-y-4">
              
              {/* Card de Inteligência de Roteiro */}
              <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                <div className="flex items-center gap-2 mb-3">
                  <Activity className="w-4 h-4 text-blue-600" />
                  <p className="text-xs font-bold text-gray-700 uppercase tracking-wider">Inteligência Logística</p>
                </div>
                
                <div className="grid grid-cols-2 gap-3 mb-3">
                  <div className="bg-gray-50 rounded-lg p-3 border border-gray-100">
                    <p className="text-[10px] text-gray-500 uppercase font-semibold">Estimativa Rota</p>
                    <p className="text-lg font-black text-blue-700">{Math.round(totalEstimatedKM)} km</p>
                  </div>
                  <div className="bg-gray-50 rounded-lg p-3 border border-gray-100">
                    <p className="text-[10px] text-gray-500 uppercase font-semibold">Custo Previsto</p>
                    <p className="text-lg font-black text-gray-800">
                      {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(estimatedCost)}
                    </p>
                  </div>
                </div>

                {/* Breakdown Calibrado 360° (VExpenses x Compras x Checkin) */}
                <div className="mb-3 p-2.5 bg-gray-50 border border-gray-200 rounded-lg space-y-1.5 text-[11px]">
                  <div className="flex justify-between items-center text-gray-600">
                    <span>🚗 KM Reembolsável (R$ 0,80)</span>
                    <span className="font-semibold text-gray-800">{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(custoRealBreakdown.kmCost)}</span>
                  </div>
                  {custoRealBreakdown.pedagioCost > 0 && (
                    <div className="flex justify-between items-center text-gray-600">
                      <span>🛣️ Pedágios Mapeados</span>
                      <span className="font-semibold text-gray-800">{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(custoRealBreakdown.pedagioCost)}</span>
                    </div>
                  )}
                  {custoRealBreakdown.estacionamentoCost > 0 && (
                    <div className="flex justify-between items-center text-gray-600">
                      <span>🅿️ Estacionamento PDV</span>
                      <span className="font-semibold text-gray-800">{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(custoRealBreakdown.estacionamentoCost)}</span>
                    </div>
                  )}
                  {custoRealBreakdown.refeicoesCost > 0 && (
                    <div className="flex justify-between items-center text-gray-600">
                      <span>🍽️ Refeições em Viagem</span>
                      <span className="font-semibold text-gray-800">{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(custoRealBreakdown.refeicoesCost)}</span>
                    </div>
                  )}
                  {(custoRealBreakdown.hospedagemCost > 0 || custoRealBreakdown.passagensCost > 0) && (
                    <div className="flex justify-between items-center text-gray-600">
                      <span>✈️🏨 Passagens / Hospedagem</span>
                      <span className="font-semibold text-gray-800">{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(custoRealBreakdown.hospedagemCost + custoRealBreakdown.passagensCost)}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center pt-1.5 border-t border-gray-200 font-bold text-gray-800">
                    <span className="text-gray-700">Média Real / Visita</span>
                    <span className="text-blue-700">{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(custoRealBreakdown.custoMedioPorVisita)}</span>
                  </div>
                </div>

                {hist && (
                  <div className={`rounded-lg p-3 border ${economizouCusto ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
                    <p className="text-[11px] font-bold text-gray-700 mb-1 flex items-center justify-between">
                      Comparação vs Mês Anterior
                      <span className={`text-xs ${economizouCusto ? 'text-green-600' : 'text-red-600'}`}>
                        {economizouCusto ? <TrendingDown className="w-3 h-3" /> : <TrendingUp className="w-3 h-3" />}
                      </span>
                    </p>
                    <div className="flex justify-between items-end mt-2">
                      <div>
                        <p className="text-[10px] text-gray-500">Histórico Declarado</p>
                        <p className="text-sm font-semibold text-gray-800">{Math.round(histKM)} km</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] text-gray-500">Economia Projetada</p>
                        <p className={`text-sm font-black ${economizouCusto ? 'text-green-600' : 'text-red-600'}`}>
                          {economizouCusto ? '-' : '+'}{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Math.abs(variacaoCusto || 0))}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
                {!hist && (
                  <p className="text-[10px] text-amber-600 bg-amber-50 p-2 rounded text-center">Sem dados de despesas do mês anterior para comparar.</p>
                )}

                {/* Auditoria de Integridade de Março */}
                {resultado.consultor && auditKM[resultado.consultor as keyof typeof auditKM] && (
                  <div className="mt-4 p-4 bg-white border border-amber-200 rounded-xl shadow-sm">
                    <h3 className="text-xs font-bold text-amber-800 flex items-center gap-2 mb-3">
                      <AlertCircle className="w-3 h-3" /> AUDITORIA DE INTEGRIDADE (MARÇO)
                    </h3>
                    
                    {(() => {
                      const audit = auditKM[resultado.consultor as keyof typeof auditKM];
                      const diasSemVisita = audit.days.filter(d => d.status === 'Sem visitas').length;
                      const desvioTotal = audit.total_declared_km - audit.total_calculated_km;
                      const isCritico = diasSemVisita > 0 || desvioTotal > 100;

                      return (
                        <div className="space-y-3">
                          <div className="flex justify-between items-center bg-amber-50 p-2 rounded-lg">
                            <span className="text-[10px] text-amber-700">Dias com KM s/ Visita:</span>
                            <span className={`text-xs font-bold ${diasSemVisita > 0 ? 'text-red-600' : 'text-green-600'}`}>
                              {diasSemVisita} {diasSemVisita === 1 ? 'dia' : 'dias'}
                            </span>
                          </div>
                          
                          <div className="flex justify-between items-center bg-amber-50 p-2 rounded-lg">
                            <span className="text-[10px] text-amber-700">Desvio de Distância:</span>
                            <span className={`text-xs font-bold ${desvioTotal > 50 ? 'text-red-600' : 'text-green-600'}`}>
                              {Math.round(desvioTotal)} km
                            </span>
                          </div>

                          {isCritico && (
                            <div className="bg-red-50 p-2 rounded-lg border border-red-100">
                              <p className="text-[10px] text-red-700 leading-tight">
                                <strong>Atenção:</strong> Detectamos inconsistências entre o KM declarado e o histórico de GPS de Março.
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>

              <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest px-1 mt-2">Clique num dia para ver no mapa</p>
              {roteiroState.map((dia: RoteiroDia) => (
                <DiaCard
                  key={dia.data}
                  dia={dia}
                  selected={diaSelecionado?.data === dia.data}
                  onClick={() => setDiaSelecionado(dia)}
                  distancia={distancias[dia.data]}
                  onBuscarVoo={(loja, d) => {
                    const key = `${d.data}-${loja.nome_pdv}`;
                    const role = flightPoints[key] || 'ida';
                    setFlightTargetLoja(loja);
                    setFlightTargetDia(d);
                    setFlightTargetRole(role);
                    setFlightModalOpen(true);
                  }}
                  chosenFlights={chosenFlights}
                   onSwapDays={handleSwapDays}
                  outrosDias={roteiroState.map(d => ({ data: d.data, diaSemana: d.diaSemana }))}
                  onRemoveLoja={handleRemoveLoja}
                  onAddStore={setAddStoreDia}
                  onTimeChange={handleTimeChange}
                  flightPoints={flightPoints}
                  hotelPoints={hotelPoints}
                  onBuscarHotel={(loja, dia, checkout) => {
                    setHotelTargetLoja(loja);
                    setHotelTargetDia(dia);
                    setHotelTargetCheckout(checkout);
                    setHotelModalOpen(true);
                  }}
                  chosenHotels={chosenHotels}
                  isManualFlight={manualFlights[dia.data] || false}
                  onToggleManualFlight={() => {
                    setManualFlights(prev => ({
                      ...prev,
                      [dia.data]: !prev[dia.data]
                    }));
                  }}
                />
              ))}
            </div>

            {/* ── DIREITA: mapa fixo ── */}
            <div className="flex-1 overflow-hidden flex flex-col">
              {diaSelecionado ? (
                <MapPreview
                  key={diaSelecionado.data} // Re-monta o mapa ao trocar de dia
                  lojas={diaSelecionado.lojas}
                  consultorCoords={consultorCoords}
                  consultorEndereco={consultorEndereco}
                  data={diaSelecionado.data}
                  diaSemana={diaSelecionado.diaSemana}
                  onDistanceCalculated={(dist) => {
                    setDistancias(prev => ({ ...prev, [diaSelecionado.data]: dist }));
                  }}
                  isManualFlight={manualFlights[diaSelecionado.data] || false}
                />
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-gray-400 gap-3">
                  <MapLucide className="w-12 h-12" />
                  <p className="text-sm">Selecione um dia na lista para ver a rota no mapa</p>
                </div>
              )}
            </div>

            {/* ── PAINEL DE AUDITORIA DE FREQUÊNCIA DE VISITAS ── */}
            {showAuditPanel && (
              <div className="w-[340px] shrink-0 border-l border-gray-200 bg-white flex flex-col overflow-hidden animate-in slide-in-from-right duration-250">
                {/* Cabeçalho */}
                <div className="p-4 border-b border-gray-100 flex items-center justify-between bg-gray-50 shrink-0">
                  <div className="flex items-center gap-2">
                    <CheckSquare className="w-5 h-5 text-amber-600" />
                    <div>
                      <h3 className="font-bold text-gray-900 text-xs">Frequência de Visitas</h3>
                      <p className="text-[9px] text-gray-500 uppercase tracking-widest font-semibold">Coluna F vs Roteiro</p>
                    </div>
                  </div>
                  <button 
                    onClick={() => setShowAuditPanel(false)}
                    className="p-1 hover:bg-gray-200 rounded-lg text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4 rotate-180" />
                  </button>
                </div>

                {/* Resumo Rápido */}
                <div className="p-3 bg-gray-100/50 border-b border-gray-100 grid grid-cols-3 gap-1.5 shrink-0 text-center text-[9px] font-bold">
                  <div className="bg-white p-1.5 rounded-lg border border-gray-200">
                    <p className="text-gray-500">CONFORME</p>
                    <p className="text-sm text-green-600 font-black">
                      {frequencyAudit.filter(f => f.status === 'ok').length}
                    </p>
                  </div>
                  <div className="bg-white p-1.5 rounded-lg border border-gray-200">
                    <p className="text-gray-500">EXCESSO</p>
                    <p className="text-sm text-red-600 font-black">
                      {frequencyAudit.filter(f => f.status === 'excesso').length}
                    </p>
                  </div>
                  <div className="bg-white p-1.5 rounded-lg border border-gray-200">
                    <p className="text-gray-500">PENDENTE</p>
                    <p className="text-sm text-amber-600 font-black">
                      {frequencyAudit.filter(f => f.status === 'falta').length}
                    </p>
                  </div>
                </div>

                {/* Pesquisa */}
                <div className="p-3 border-b border-gray-100 shrink-0">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                    <input 
                      type="text"
                      placeholder="Pesquisar loja ou cidade..."
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      className="w-full pl-8 pr-8 py-1.5 bg-gray-50 border border-gray-200 rounded-lg outline-none focus:border-amber-400 text-xs focus:ring-1 focus:ring-amber-200 transition-all font-medium"
                    />
                    {auditSearch && (
                      <button 
                        onClick={() => setAuditSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs font-bold"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>

                {/* Lista de Lojas */}
                <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
                  {(() => {
                    const filtered = frequencyAudit.filter(item => {
                      const s = normalize(auditSearch);
                      if (!s) return true;
                      return normalize(item.nome_pdv).includes(s) || normalize(item.cidade).includes(s) || normalize(item.cliente).includes(s);
                    });

                    if (filtered.length === 0) {
                      return (
                        <div className="py-8 text-center text-gray-400 text-xs font-semibold">
                          Nenhuma loja correspondente.
                        </div>
                      );
                    }

                    return filtered.map((item, idx) => {
                      const isExcesso = item.status === 'excesso';
                      const isFalta = item.status === 'falta';
                      const isOk = item.status === 'ok';

                      let badgeClass = "bg-green-50 text-green-700 border-green-200";
                      if (isExcesso) badgeClass = "bg-red-50 text-red-700 border-red-200";
                      if (isFalta) badgeClass = "bg-amber-50 text-amber-700 border-amber-200";

                      const codeMatch = item.nome_pdv.match(/^(S\d+)/);
                      const displayCode = codeMatch ? codeMatch[1] : '';
                      const displayCleanName = item.nome_pdv.replace(/^(S\d+\s*-\s*)/, '').replace(/(\s*-\s*\d+)?\s*-\s*[^-]+-[^-]+$/, '');

                      return (
                        <div 
                          key={idx}
                          className={`p-3 rounded-xl border transition-all text-xs flex flex-col gap-2 ${
                            isOk 
                              ? 'bg-white border-gray-200 hover:border-green-300' 
                              : isExcesso 
                              ? 'bg-red-50/20 border-red-200 hover:bg-red-50/30' 
                              : 'bg-amber-50/20 border-amber-200 hover:bg-amber-50/30'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {displayCode && (
                                  <span className="font-mono font-bold bg-gray-100 text-gray-700 px-1 py-0.5 rounded text-[10px] shrink-0 border border-gray-200">
                                    {displayCode}
                                  </span>
                                )}
                                <span className="font-bold text-gray-800 truncate" title={item.nome_pdv}>
                                  {displayCleanName}
                                </span>
                              </div>
                              <p className="text-[10px] text-gray-500 mt-0.5">{item.cliente} · {item.cidade} - {item.uf}</p>
                            </div>

                            {/* Badge contadora */}
                            <div className={`px-2 py-0.5 rounded-lg border text-center font-bold shrink-0 flex flex-col justify-center leading-tight ${badgeClass}`}>
                              <p className="text-xs">{item.atual} / {item.esperado}</p>
                              <p className="text-[7px] font-black uppercase tracking-widest mt-0.5">Visitas</p>
                            </div>
                          </div>

                          {/* Seção das datas agendadas */}
                          {item.dias.length > 0 && (
                            <div className="flex items-center gap-1 flex-wrap border-t border-gray-100 pt-2">
                              <span className="text-[9px] text-gray-400 font-semibold uppercase tracking-wider mr-1">Visitas em:</span>
                              {item.dias.map((d, dIdx) => {
                                const diaNum = d.data.split('-').reverse().slice(0, 2).join('/');
                                return (
                                  <button
                                    key={dIdx}
                                    onClick={() => {
                                      const target = roteiroState.find(day => day.data === d.data);
                                      if (target) {
                                        setDiaSelecionado(target);
                                        const el = document.getElementById(`dia-${d.data}`);
                                        if (el) {
                                          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                        }
                                      }
                                    }}
                                    className={`px-2 py-0.5 text-[10px] font-bold rounded-lg border transition-all active:scale-95 flex items-center gap-0.5 ${
                                      diaSelecionado?.data === d.data
                                        ? 'bg-blue-600 text-white border-blue-700 shadow-sm'
                                        : 'bg-white hover:bg-gray-100 text-gray-700 border-gray-200'
                                    }`}
                                    title={`Ir para ${d.diaSemana}`}
                                  >
                                    <Calendar className="w-2.5 h-2.5 shrink-0" />
                                    {diaNum}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {item.dias.length === 0 && (
                            <p className="text-[10px] text-amber-600 font-semibold italic border-t border-gray-100 pt-2">
                              Nenhuma visita agendada
                            </p>
                          )}
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto">
            <EfficiencyAnalysis resultado={resultado} totalEstimatedKM={totalEstimatedKM} historico={hist} mesComparacao={mesComparacao} />
          </div>
        )}
        {flightModalOpen && flightTargetLoja && flightTargetDia && (
          <FlightSelector 
            // Na IDA: consultor -> destino. Na VOLTA: destino -> base do consultor
            originCity={flightTargetRole === 'ida' ? (consultorInfo?.cidade || 'SAO PAULO') : flightTargetLoja.cidade}
            originUF={flightTargetRole === 'ida' ? (consultorInfo?.uf_base || '') : flightTargetLoja.uf}
            destinationCity={flightTargetRole === 'ida' ? flightTargetLoja.cidade : (consultorInfo?.cidade || 'SAO PAULO')}
            departureDate={flightTargetDia.data}
            flightRole={flightTargetRole}
            onSelectFlight={(price, details) => {
              setChosenFlights(prev => ({
                ...prev,
                [`${flightTargetDia.data}-${flightTargetLoja.nome_pdv}`]: { ...details, role: flightTargetRole }
              }));
              setFlightModalOpen(false);
            }}
            onClose={() => setFlightModalOpen(false)}
          />
        )}

        {showVersionModal && (
          <SaveVersionModal
            consultorNome={resultado.consultor}
            onConfirm={handleConfirmSave}
            onClose={() => setShowVersionModal(false)}
            initialVersaoId={resultado.versao_id}
          />
        )}

        {addStoreDia && (
          <AddStoreModal 
            dia={addStoreDia}
            lojasBase={lojasBase}
            consultorNome={resultado.consultor}
            alreadyVisitedNames={alreadyVisitedNames}
            onSelect={handleAddLojaToDia}
            onClose={() => setAddStoreDia(null)}
          />
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────
// Painel Principal
// ─────────────────────────────────────────────────────────
export default function ConfigurationPanel() {
  const [consultores, setConsultores] = useState<ConsultorLocal[]>([]);
  const [lojas, setLojas] = useState<Loja[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<any>(null);
  const [consultorInfo, setConsultorInfo] = useState<ConsultorLocal | undefined>(undefined);
  const [consolidatedRoutes, setConsolidatedRoutes] = useState<any[] | null>(null);
  const [spreadsheetMode, setSpreadsheetMode] = useState<{ open: boolean; versaoId?: string | null }>({ open: false, versaoId: null });

  const [selectedConsultor, setSelectedConsultor] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [viagem, setViagem] = useState(false);
  const [mes, setMes] = useState('');
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [selectedRotasBase, setSelectedRotasBase] = useState<string[]>([]);
  const [selectedCoberturaLojas, setSelectedCoberturaLojas] = useState<Set<string>>(new Set());
  const [cenarioNome, setCenarioNome] = useState('Cenário Principal');
  const [ufFiltroCobertura, setUfFiltroCobertura] = useState<string>('');

  useEffect(() => {
    setSelectedCoberturaLojas(new Set());
    setUfFiltroCobertura('');
  }, [selectedRotasBase]);

  useEffect(() => {
    setDataInicio('');
    setDataFim('');
  }, [mes]);

  const [selectedClientes, setSelectedClientes] = useState<Set<string>>(new Set());
  const [selectedClusters, setSelectedClusters] = useState<Set<string>>(new Set());
  const [selectedCanais, setSelectedCanais] = useState<Set<string>>(new Set());
  const [selectedPolos, setSelectedPolos] = useState<Set<string>>(new Set());
  const [selectedUFs, setSelectedUFs] = useState<Set<string>>(new Set());
  const [excludedLojasIds, setExcludedLojasIds] = useState<Set<string>>(new Set());
  const [filtroCarteira, setFiltroCarteira] = useState('');
  const [filtroPolos, setFiltroPolos] = useState('');

  useEffect(() => {
    async function loadDataFromSupabase() {
      try {
        setLoading(true);
        
        // 1. Buscar Consultores
        const { data: dataC, error: errorC } = await supabase
          .from('consultores')
          .select('*')
          .order('nome');
        
        if (errorC) throw errorC;
        
        // Enriquecer dados dos consultores com cidade extraída do endereço se necessário
        const enrichedConsultores = (dataC || []).map((c: any) => {
          let cidadeFinal = c.cidade_base || c.cidade;
          const endereco = c.endereco_completo || c.endereco || '';
          
          if (!cidadeFinal && endereco) {
            // Tenta extrair cidade: Rio de Janeiro - RJ ou Porto Alegre/RS usando Regex
            const parts = endereco.split(',').map((p: string) => p.trim());
            const cityUFPattern = /(.+)[-/]\s*([A-Z]{2})/;
            
            for (const part of parts) {
              const match = part.match(cityUFPattern);
              if (match) {
                cidadeFinal = match[1].trim();
                break;
              }
            }
            
            // Heurística 2: UF isolada (ex: ..., Rio de Janeiro, RJ, CEP)
            if (!cidadeFinal) {
              const ufIndex = parts.findIndex((p: string) => p.length === 2 && /^[A-Z]{2}$/.test(p));
              if (ufIndex > 0) {
                cidadeFinal = parts[ufIndex - 1];
              }
            }
            
            // Se ainda não achou, tenta pegar o penúltimo antes do que parece ser um CEP
            if (!cidadeFinal && parts.length >= 2) {
              const lastPart = parts[parts.length - 1];
              if (/\d{5}-\d{3}/.test(lastPart) || lastPart.length <= 9) {
                cidadeFinal = parts[parts.length - 2].trim();
              }
            }
          }
          return { ...c, cidade: cidadeFinal, uf_base: c.uf_base || c.uf || '' };
        });
        
        setConsultores(enrichedConsultores);

        // 2. Buscar Lojas
        const lojasTable = process.env.NEXT_PUBLIC_LOJAS_TABLE || 'lojas_julho';
        const { data: dataL, error: errorL } = await supabase
          .from(lojasTable)
          .select('*')
          .order('nome_pdv');
        
        if (errorL) throw errorL;
        
        const forbiddenClients = ['A.DIAS', 'DUFRIO'];
        const mappedLojas = (dataL || [])
          .filter(l => {
            if (l.cliente && forbiddenClients.includes(l.cliente.toUpperCase().trim())) return false;
            
            // Ignorar lojas que tem periodo '0', em branco ou nulo para julho
            const p = String(l.periodo || '').trim();
            if (p === '0' || p === '') return false;
            return true;
          })
          .map(l => ({
            cliente: l.cliente,
            nome_pdv_novo: l.nome_pdv, // Ajustado para bater com a interface do frontend
            endereco: l.endereco,
            cidade: l.cidade,
            uf: l.uf,
            cluster: l.cluster,
            canal: l.canal,
            periodo: l.periodo,
            status: l.status,
            consultor: l.consultor || l.consultor_vinculado || '',
            rota: l.rota || '',
            lat: l.lat,
            lng: l.lng
          }));
        
        setLojas(mappedLojas as any);
      } catch (e: any) {
        console.error(e);
        setError('Erro ao carregar dados do Supabase: ' + e.message);
      } finally {
        setLoading(false);
      }
    }
    loadDataFromSupabase();
  }, []);

  // 0. Sincronizar consultorInfo imediatamente ao selecionar no dropdown
  useEffect(() => {
    if (selectedConsultor) {
      setConsultorInfo(consultores.find(c => c.nome === selectedConsultor));
      setSelectedStatus('');
      setViagem(false);
      setExcludedLojasIds(new Set());
    } else {
      setConsultorInfo(undefined);
    }
  }, [selectedConsultor, consultores]);

  const lojasFiltradasBase = useMemo(() => {
    const normalizedSelectedRotas = selectedRotasBase.map(r => normalize(r));
    return lojas.filter(l => {
      const isMyStore = selectedConsultor && normalize(l.consultor) === normalize(selectedConsultor);
      const isCoveredStore = normalizedSelectedRotas.includes(normalize(l.consultor));
      
      if (!isMyStore && !isCoveredStore) return false;
      
      if (isCoveredStore) {
        const lojaId = `${l.nome_pdv_novo}-${l.cidade}`;
        if (!selectedCoberturaLojas.has(lojaId)) return false;
      }
      
      if (selectedStatus) {
        const sNorm = normalize(selectedStatus);
        const lStatusNorm = normalize(l.status);
        if (sNorm !== lStatusNorm) return false;
      }
      return true;
    });
  }, [lojas, selectedConsultor, selectedStatus, selectedRotasBase, selectedCoberturaLojas]);

  // 2. Calcular opções de Cluster e Cliente baseadas nas lojas filtradas acima
  const lojasFiltradasCompletas = useMemo(() => {
    return lojasFiltradasBase.filter(l => {
      if (selectedClientes.size > 0 && !selectedClientes.has(l.cliente)) return false;
      if (selectedClusters.size > 0 && !selectedClusters.has(l.cluster)) return false;
      if (selectedCanais.size > 0 && !selectedCanais.has(l.canal)) return false;
      return true;
    });
  }, [lojasFiltradasBase, selectedClientes, selectedClusters, selectedCanais]);

  const opcoesClientes = useMemo(() => {
    return Array.from(new Set(lojasFiltradasBase.map(l => l.cliente).filter(Boolean))).sort();
  }, [lojasFiltradasBase]);

  const opcoesClusters = useMemo(() => {
    return Array.from(new Set(lojasFiltradasBase.map(l => l.cluster).filter(Boolean))).sort();
  }, [lojasFiltradasBase]);

  const opcoesCanais = useMemo(() => {
    return Array.from(new Set(lojasFiltradasBase.map(l => l.canal).filter(Boolean))).sort();
  }, [lojasFiltradasBase]);

  // 2.1 Calcular os Pólos de Viagem caso haja lojas de viagem para o consultor atual
  const polosViagem = useMemo(() => {
    if (!consultorInfo) return [];
    
    // Normalizar o dicionário de coordenadas para busca sem acentos
    const cityCoordsNormalized: Record<string, {lat: number, lng: number}> = {};
    Object.keys(cityCoords).forEach(k => {
      cityCoordsNormalized[normalize(k)] = (cityCoords as any)[k];
    });

    // Identificar lojas de viagem (mesma lógica do backend)
    let ufConsultor = 'SP';
    const ufRegex = /\s([A-Z]{2})(?:\s|,|-|$)/g;
    const matches = Array.from((consultorInfo.endereco || '').matchAll(ufRegex));
    if (matches.length > 0) ufConsultor = matches[matches.length - 1][1];

    const lojasViagemPre = lojasFiltradasCompletas.map(l => {
      const cityKey = normalize(`${l.cidade}-${l.uf}`);
      const fallbackCoords = cityCoordsNormalized[cityKey];
      
      const coords = (l.lat && l.lng && (l.lat !== 0 || l.lng !== 0)) 
        ? { lat: l.lat, lng: l.lng } 
        : fallbackCoords;
      
      if (coords && consultorInfo.lat && consultorInfo.lng) {
        const dist = computeDistance({ lat: consultorInfo.lat, lng: consultorInfo.lng }, coords);
        return { ...l, distDoConsultor: dist };
      }
      return { ...l, distDoConsultor: 0 };
    }).filter(l => {
      const ufLoja = (l.uf || '').trim().toUpperCase();
      const ufCons = (ufConsultor || '').trim().toUpperCase();
      const cidadeLojaNorm = normalize(l.cidade);
      // Tentamos extrair a cidade do consultor do endereço
      const cidadeConsNorm = normalize(consultorInfo.endereco || '').split(',').find(p => p.includes(' - ')) || '';
      
      // Consideramos viagem se:
      // 1. Distância > 35km
      // 2. UF diferente
      // 3. Cidade diferente (fallback caso não tenha coordenadas)
      const isOutraCidade = cidadeLojaNorm !== '' && !normalize(consultorInfo.endereco || '').includes(cidadeLojaNorm);
      
      return l.distDoConsultor > 35 || (ufLoja !== ufCons && ufLoja !== '') || (l.distDoConsultor === 0 && isOutraCidade);
    });

    // Agrupar em Hubs (Pólos)
    interface ViagemHub { id: number; lojas: Loja[]; ufPrincipal: string; nome: string; }
    const hubs: ViagemHub[] = [];
    let unclustered = [...lojasViagemPre];

    while (unclustered.length > 0) {
      const centerStore = unclustered.shift()!;
      const keyCenter = normalize(`${centerStore.cidade}-${centerStore.uf}`);
      const fallbackCenter = cityCoordsNormalized[keyCenter] || { lat: 0, lng: 0 };
      const coordsCenter = (centerStore.lat && centerStore.lng && (centerStore.lat !== 0 || centerStore.lng !== 0))
        ? { lat: centerStore.lat, lng: centerStore.lng }
        : fallbackCenter;
      
      const hub: ViagemHub = { 
        id: hubs.length + 1, 
        lojas: [centerStore], 
        ufPrincipal: centerStore.uf || '',
        nome: centerStore.cidade || 'Pólo Regional'
      };
      
      let i = 0;
      while (i < unclustered.length) {
        const candidate = unclustered[i];
        const keyCand = normalize(`${candidate.cidade}-${candidate.uf}`);
        const fallbackCand = cityCoordsNormalized[keyCand];
        const coordsCand = (candidate.lat && candidate.lng && (candidate.lat !== 0 || candidate.lng !== 0))
          ? { lat: candidate.lat, lng: candidate.lng }
          : fallbackCand;
        
        let shouldGroup = false;
        if (coordsCenter.lat !== 0 && coordsCand) {
          // Raio de 150km para agrupamento de VIAGEM e mesma UF
          if (computeDistance(coordsCenter, coordsCand) <= 150 && candidate.uf === centerStore.uf) shouldGroup = true;
        } 
        
        // Se for a mesma cidade, agrupa sempre (evita duplicados de SÃO PAULO)
        if (!shouldGroup && normalize(candidate.cidade || '') === normalize(centerStore.cidade || '')) {
          shouldGroup = true;
        }

        if (shouldGroup) {
          hub.lojas.push(unclustered.splice(i, 1)[0]);
          continue;
        }
        i++;
      }
      hubs.push(hub);
    }
    return hubs;
  }, [lojasFiltradasCompletas, consultorInfo]);

  const lojasVisiveisConsultor = useMemo(() => {
    const cityCoordsNormalized: Record<string, {lat: number, lng: number}> = {};
    Object.keys(cityCoords).forEach(k => {
      cityCoordsNormalized[normalize(k)] = (cityCoords as any)[k];
    });

    let filtered = lojasFiltradasCompletas.filter(l => normalize(l.consultor) === normalize(selectedConsultor));
    
    filtered = filtered.map(l => {
      const cityKey = normalize(`${l.cidade}-${l.uf}`);
      const fallbackCoords = cityCoordsNormalized[cityKey];
      
      const coords = (l.lat && l.lng && (l.lat !== 0 || l.lng !== 0)) 
        ? { lat: l.lat, lng: l.lng } 
        : fallbackCoords;
      
      if (coords && consultorInfo?.lat && consultorInfo?.lng) {
        const dist = computeDistance({ lat: consultorInfo.lat, lng: consultorInfo.lng }, coords);
        return { ...l, distDoConsultor: dist };
      }
      return { ...l, distDoConsultor: 0 };
    });

    if (viagem) {
      filtered = filtered.filter(l => {
        if (selectedUFs.size > 0 && l.uf && !selectedUFs.has(l.uf)) return false;
        
        const poloDaLoja = polosViagem.find(p => p.lojas.some(lojaPolo => `${lojaPolo.nome_pdv_novo}-${lojaPolo.cidade}` === `${l.nome_pdv_novo}-${l.cidade}`));
        if (poloDaLoja && selectedPolos.size > 0 && !selectedPolos.has(poloDaLoja.nome)) return false;
        
        return true;
      });
    }
    
    return filtered;
  }, [lojasFiltradasCompletas, selectedConsultor, viagem, selectedUFs, selectedPolos, polosViagem, consultorInfo]);

  const lojasVisiveisFiltradas = useMemo(() => {
    if (!filtroCarteira) return lojasVisiveisConsultor;
    const search = normalize(filtroCarteira);
    return lojasVisiveisConsultor.filter(l => 
      normalize(l.nome_pdv_novo || '').includes(search) || 
      normalize(l.cidade || '').includes(search) || 
      normalize(l.uf || '').includes(search)
    );
  }, [lojasVisiveisConsultor, filtroCarteira]);

  const opcoesUFs = useMemo(() => {
    const ufs = new Set<string>();
    polosViagem.forEach(p => ufs.add(p.ufPrincipal));
    return Array.from(ufs).sort();
  }, [polosViagem]);

  // 3. Resetar seleções quando as opções mudam
  useEffect(() => {
    setSelectedPolos(new Set(polosViagem.map(p => p.nome)));
    setSelectedUFs(new Set(polosViagem.map(p => p.ufPrincipal)));
  }, [polosViagem]);

  const toggleUF = (uf: string) => {
    const newUFs = new Set(selectedUFs);
    const newPolos = new Set(selectedPolos);
    
    if (newUFs.has(uf)) {
      newUFs.delete(uf);
      // Desmarcar todos os polos desta UF
      polosViagem.filter(p => p.ufPrincipal === uf).forEach(p => newPolos.delete(p.nome));
    } else {
      newUFs.add(uf);
      // Marcar todos os polos desta UF
      polosViagem.filter(p => p.ufPrincipal === uf).forEach(p => newPolos.add(p.nome));
    }
    
    setSelectedUFs(newUFs);
    setSelectedPolos(newPolos);
  };

  // 3. Resetar seleções quando as opções mudam (opcional, mas evita seleções "fantasmas")
  useEffect(() => {
    setSelectedClientes(new Set(opcoesClientes));
  }, [opcoesClientes]);

  useEffect(() => {
    setSelectedClusters(new Set(opcoesClusters));
  }, [opcoesClusters]);

  useEffect(() => {
    setSelectedCanais(new Set(opcoesCanais));
  }, [opcoesCanais]);

  // 4. Contagem final das lojas (Filtros Primários + Secundários)
  const lojasFiltadasCount = lojasFiltradasCompletas.length;

  const handleGenerate = async () => {
    if (!selectedConsultor || !mes) return;
    setGenerating(true);
    setError(null);

    const [anoStr, mesStr] = mes.split('-');

    try {
      const res = await axios.post('/api/gerar-roteiro', {
        consultor: selectedConsultor,
        mes: parseInt(mesStr),
        ano: parseInt(anoStr),
        selectedClientes: Array.from(selectedClientes),
        selectedClusters: Array.from(selectedClusters),
        selectedPolos: Array.from(selectedPolos),
        excludedLojasIds: Array.from(excludedLojasIds),
        selectedStatus,
        viagem,
        dataInicio,
        dataFim,
        selectedRotasBase,
        includedCoberturaLojasIds: Array.from(selectedCoberturaLojas),
      });
      setResultado(res.data);
      setConsultorInfo(consultores.find(c => c.nome === selectedConsultor));
    } catch (e: any) {
      setError(e.response?.data?.error || 'Erro ao gerar roteiro. Tente novamente.');
    } finally {
      setGenerating(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-screen gap-4 text-gray-500">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        <p className="text-lg font-medium">Carregando base de dados...</p>
      </div>
    );
  }

  // Mostrar Planilha Interativa Online (Estilo Excel)
  if (spreadsheetMode.open) {
    return (
      <SpreadsheetEditor
        initialVersaoId={spreadsheetMode.versaoId}
        onBack={() => setSpreadsheetMode({ open: false, versaoId: null })}
      />
    );
  }

  // Mostrar prévia se roteiro foi gerado
  if (resultado) {
    return <PreviewRoteiro resultado={resultado} consultorInfo={consultorInfo} lojasBase={lojas} initialCenario={cenarioNome} onVoltar={() => setResultado(null)} />;
  }

  // Mostrar Dashboard Consolidado
  if (consolidatedRoutes) {
    return (
      <ConsolidatedDashboard 
        roteiros={consolidatedRoutes} 
        consultores={consultores} 
        onVoltar={() => setConsolidatedRoutes(null)}
        onSelectRoteiro={(dados) => {
          const cNome = dados?.consultor || '';
          setConsultorInfo(consultores.find(c => normalize(c.nome) === normalize(cNome)));
          setResultado({
            ...dados,
            consultor: cNome,
            mes: dados?.mes || 11,
            ano: dados?.ano || 2026
          });
          setConsolidatedRoutes(null); // Fecha o consolidado ao abrir o detalhe
        }}
      />
    );
  }

  const count = lojasFiltadasCount;

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="flex gap-0 max-w-[1400px] mx-auto">
        {/* ── Coluna Esquerda: Formulário ── */}
        <div className="flex-1 min-w-0 p-6 space-y-6">

          {/* Barra Executiva de Acesso Rápido à Planilha Online */}
          <div className="bg-slate-900 text-white p-4 border-l-4 border-[#1428A0] shadow-sm flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-[#1428A0] flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-5 h-5 text-white" />
              </div>
              <div>
                <h2 className="text-sm font-black uppercase tracking-wider">
                  Validação & Edição em Planilha Online (Estilo Excel)
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Faça ajustes pontuais de lojas, datas e horários com validação automática de regras e baixe o Excel final em 1 clique.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSpreadsheetMode({ open: true, versaoId: 'v-fevereiro-2027-v1' })}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider transition-all cursor-pointer shadow-sm"
            >
              Abrir Planilha Online →
            </button>
          </div>

          {error && (
            <div className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-xl text-red-700">
              <AlertCircle className="w-5 h-5 mt-0.5 shrink-0" />
              <p className="text-sm">{error}</p>
            </div>
          )}

          {/* Parâmetros Principais */}
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200">
            <h2 className="text-base font-semibold mb-5 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-600" /> Parâmetros Principais
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700 flex items-center justify-between">
                  <span className="flex items-center gap-2"><Users className="w-4 h-4" /> Consultor</span>
                  {selectedConsultor && (
                    <span className="text-[10px] bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full font-bold">
                      {lojas.filter(l => {
                        const isMyStore = selectedConsultor && normalize(l.consultor) === normalize(selectedConsultor);
                        const isCoveredStore = selectedRotasBase.map(r => normalize(r)).includes(normalize(l.consultor));
                        if (!isMyStore && !isCoveredStore) return false;
                        if (isCoveredStore) {
                          const lojaId = `${l.nome_pdv_novo}-${l.cidade}`;
                          if (!selectedCoberturaLojas.has(lojaId)) return false;
                        }
                        return true;
                      }).length} LOJAS NA ROTA
                    </span>
                  )}
                </label>
                <select id="select-consultor" value={selectedConsultor} onChange={e => setSelectedConsultor(e.target.value)} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white text-sm font-medium">
                  <option value="">Selecione um consultor...</option>
                  {consultores.map(c => {
                    const countLojas = lojas.filter(l => normalize(l.consultor) === normalize(c.nome)).length;
                    return (
                      <option key={c.nome} value={c.nome}>
                        {c.nome} ({countLojas} lojas)
                      </option>
                    );
                  })}
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Mês de Referência</label>
                <input id="input-mes" type="month" value={mes} onChange={e => setMes(e.target.value)} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm" />
              </div>
              <DateRangePicker 
                mes={mes} 
                startDate={dataInicio} 
                endDate={dataFim} 
                onChange={(start, end) => {
                  setDataInicio(start);
                  setDataFim(end);
                }} 
              />
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Nome do Cenário</label>
                <input 
                  type="text" 
                  value={cenarioNome} 
                  onChange={(e) => setCenarioNome(e.target.value)} 
                  placeholder="ex: Cenário A" 
                  className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm font-medium" 
                />
              </div>
            </div>
            
            {selectedConsultor && (
              <div className="mt-4 pt-4 border-t border-gray-200">
                <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
                  <p className="text-xs font-bold text-blue-800 uppercase flex items-center gap-2">
                    <Users className="w-4 h-4" /> Carteira de Lojas do Consultor ({selectedConsultor.split(' ')[0]}):
                  </p>
                  <div className="flex items-center gap-2 flex-1 md:flex-initial">
                    <input 
                      type="text" 
                      value={filtroCarteira} 
                      onChange={(e) => setFiltroCarteira(e.target.value)} 
                      placeholder="Buscar por loja, cidade ou UF..." 
                      className="px-2 py-1 text-[10px] border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 outline-none w-full md:w-48 font-medium" 
                    />
                    <button 
                      onClick={() => {
                        const lojasConsultor = lojasVisiveisConsultor;
                        const allIds = lojasConsultor.map(l => `${l.nome_pdv_novo}-${l.cidade}`);
                        const someExcluded = allIds.some(id => excludedLojasIds.has(id));
                        const nextExcl = new Set(excludedLojasIds);
                        if (someExcluded) {
                          allIds.forEach(id => nextExcl.delete(id));
                        } else {
                          allIds.forEach(id => nextExcl.add(id));
                        }
                        setExcludedLojasIds(nextExcl);
                      }}
                      className="text-[10px] whitespace-nowrap font-bold text-blue-600 bg-blue-100 hover:bg-blue-200 px-2 py-1 rounded transition-colors"
                    >
                      {lojasVisiveisConsultor.map(l => `${l.nome_pdv_novo}-${l.cidade}`).every(id => excludedLojasIds.has(id)) ? 'Selecionar Todas' : 'Desmarcar Todas'}
                    </button>
                  </div>
                </div>
                <div className="max-h-48 overflow-y-auto pr-2 grid grid-cols-1 md:grid-cols-2 gap-2 custom-scrollbar">
                  {lojasVisiveisFiltradas.map((loja, idx) => {
                    const lojaId = `${loja.nome_pdv_novo}-${loja.cidade}`;
                    const isExcluded = excludedLojasIds.has(lojaId);
                    return (
                      <label key={idx} className={`flex items-center gap-2 p-2 rounded border text-[10px] cursor-pointer transition-all ${!isExcluded ? 'bg-blue-50/50 border-blue-200' : 'bg-gray-50 border-gray-200 opacity-50 hover:opacity-100'}`}>
                        <input 
                          type="checkbox" 
                          checked={!isExcluded}
                          onChange={(e) => {
                            const nextExcl = new Set(excludedLojasIds);
                            if (e.target.checked) nextExcl.delete(lojaId);
                            else nextExcl.add(lojaId);
                            setExcludedLojasIds(nextExcl);
                          }}
                          className="rounded text-blue-600 w-3 h-3"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-gray-700 block truncate">{loja.nome_pdv_novo}</span>
                            {(loja as any).distDoConsultor !== undefined && (loja as any).distDoConsultor > 0 && (
                              <span className="shrink-0 text-[9px] bg-blue-50 text-blue-600 font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5" title="Distância aproximada da casa do consultor">
                                <Navigation className="w-2.5 h-2.5" /> {Math.round((loja as any).distDoConsultor)} km
                              </span>
                            )}
                          </div>
                          <span className="text-gray-400 block truncate">{loja.cidade} - {loja.uf} · Status: {loja.status}</span>
                        </div>
                      </label>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="mt-4 p-4 bg-gray-50 border border-gray-200 rounded-lg">
              <label className="text-sm font-medium text-gray-700 flex items-center justify-between mb-2">
                <span className="flex items-center gap-2"><Users className="w-4 h-4 text-gray-500" /> Cobrir Lojas de Outra Rota (Opcional)</span>
              </label>
              <div className="flex flex-wrap gap-2 mt-2 mb-3">
                {consultores.map(c => {
                  if (c.nome === selectedConsultor) return null;
                  const isSelected = selectedRotasBase.includes(c.nome);
                  const rotaSigla = ROTA_MAP[c.nome] || c.nome.split(' ')[0];
                  const countLojas = lojas.filter(l => normalize(l.consultor) === normalize(c.nome)).length;
                  return (
                    <label key={c.nome} className={`flex items-center gap-2 p-2.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-all ${isSelected ? 'bg-orange-100/80 border-orange-300 text-orange-900 shadow-sm' : 'bg-white border-gray-200 text-gray-700 hover:border-orange-200'}`}>
                      <input 
                        type="checkbox" 
                        checked={isSelected} 
                        onChange={(e) => {
                          const nextRotas = e.target.checked 
                            ? [...selectedRotasBase, c.nome] 
                            : selectedRotasBase.filter(r => r !== c.nome);
                          setSelectedRotasBase(nextRotas);
                        }} 
                        className="rounded text-orange-500 w-3.5 h-3.5" 
                      />
                      <span>ROTA {rotaSigla} ({countLojas} lojas)</span>
                    </label>
                  );
                })}
              </div>

              {selectedRotasBase.length > 0 && (() => {
                const lojasRotas = lojas.filter(l => selectedRotasBase.map(r => normalize(r)).includes(normalize(l.consultor)));
                const ufsCobertura = Array.from(new Set(lojasRotas.map(l => l.uf?.toUpperCase().trim()).filter(Boolean))).sort();
                
                const lojasVisiveis = lojasRotas.filter(l => !ufFiltroCobertura || l.uf?.toUpperCase().trim() === ufFiltroCobertura.toUpperCase().trim());
                const allVisibleIds = lojasVisiveis.map(l => `${l.nome_pdv_novo}-${l.cidade}`);
                const someVisibleExcluded = allVisibleIds.some(id => !selectedCoberturaLojas.has(id));
                
                return (
                  <div className="mt-4 pt-4 border-t border-orange-200">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-3">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <p className="text-xs font-bold text-orange-800 uppercase">Selecione as lojas das rotas cobertas para incluir:</p>
                        
                        {ufsCobertura.length > 1 && (
                          <div className="flex items-center gap-2 bg-orange-50 border border-orange-200 rounded-xl px-3 py-1 shadow-sm">
                            <span className="text-[10px] font-bold text-orange-700 uppercase">Filtrar por UF:</span>
                            <select
                              value={ufFiltroCobertura}
                              onChange={(e) => setUfFiltroCobertura(e.target.value)}
                              className="text-[11px] font-bold bg-white border border-orange-200 rounded-lg px-2 py-1 text-orange-800 focus:outline-none focus:ring-2 focus:ring-orange-500 cursor-pointer shadow-inner"
                            >
                              <option value="">Todos os Estados</option>
                              {ufsCobertura.map(uf => (
                                <option key={uf} value={uf}>{uf}</option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>

                      <button 
                        type="button"
                        onClick={() => {
                          const nextSet = new Set(selectedCoberturaLojas);
                          if (someVisibleExcluded) {
                            allVisibleIds.forEach(id => nextSet.add(id));
                          } else {
                            allVisibleIds.forEach(id => nextSet.delete(id));
                          }
                          setSelectedCoberturaLojas(nextSet);
                        }}
                        className="text-xs font-bold text-orange-700 bg-orange-100 hover:bg-orange-200 px-3 py-1.5 rounded-xl transition-all shadow-sm active:scale-95"
                      >
                        {someVisibleExcluded ? 'Selecionar Todas Visíveis' : 'Desmarcar Todas Visíveis'}
                      </button>
                    </div>
                    
                    <div className="max-h-48 overflow-y-auto pr-2 grid grid-cols-1 md:grid-cols-2 gap-2 custom-scrollbar">
                      {lojasVisiveis.map((loja, idx) => {
                        const lojaId = `${loja.nome_pdv_novo}-${loja.cidade}`;
                        const isSelected = selectedCoberturaLojas.has(lojaId);
                        const siglaLoja = ROTA_MAP[loja.consultor] || loja.consultor?.split(' ')[0] || '';
                        return (
                          <label key={idx} className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-[11px] cursor-pointer transition-all ${isSelected ? 'bg-orange-50 border-orange-300 shadow-sm' : 'bg-white border-gray-100 opacity-70 hover:opacity-100 hover:border-orange-200'}`}>
                            <input 
                              type="checkbox" 
                              checked={isSelected}
                              onChange={(e) => {
                                const nextSet = new Set(selectedCoberturaLojas);
                                if (e.target.checked) nextSet.add(lojaId);
                                else nextSet.delete(lojaId);
                                setSelectedCoberturaLojas(nextSet);
                              }}
                              className="rounded text-orange-500 w-3.5 h-3.5"
                            />
                            <div className="flex-1 min-w-0">
                              <span className="font-semibold text-gray-800 block truncate">{loja.nome_pdv_novo}</span>
                              <span className="text-gray-400 font-medium block truncate mt-0.5">{loja.cidade} - {loja.uf} <span className="text-orange-500 font-bold ml-1">({siglaLoja})</span></span>
                            </div>
                          </label>
                        )
                      })}
                    </div>
                    {selectedCoberturaLojas.size === 0 && (
                       <p className="text-xs text-red-500 mt-2 font-medium">Nenhuma loja selecionada. A geração irá ignorar estas rotas.</p>
                    )}
                  </div>
                )
              })()}
            </div>
            <div className={`mt-5 flex flex-col gap-4 p-4 rounded-lg border transition-all ${viagem ? 'bg-blue-50 border-blue-300' : 'bg-gray-50 border-gray-200 hover:border-blue-200'}`}>
              <div className="flex items-center gap-4 cursor-pointer" onClick={() => setViagem(!viagem)}>
                <input type="checkbox" id="viagem" checked={viagem} readOnly className="w-5 h-5 text-blue-600 rounded pointer-events-none" />
                <div>
                  <p className={`font-medium flex items-center gap-2 text-sm ${viagem ? 'text-blue-900' : 'text-gray-700'}`}><MapLucide className="w-4 h-4" /> Incluir Rotas de Viagem</p>
                  <p className="text-xs text-gray-500 mt-0.5">Inclui lojas fora da região/estado base do consultor</p>
                </div>
              </div>

              {viagem && opcoesUFs.length > 0 && (
                <div className="flex flex-wrap gap-3 mt-2 pl-9 pt-3 border-t border-blue-100">
                  <p className="w-full text-[10px] font-bold text-blue-400 uppercase tracking-widest mb-1">Filtrar Estados da Viagem:</p>
                  {opcoesUFs.map(uf => (
                    <label key={uf} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border cursor-pointer transition-all ${selectedUFs.has(uf) ? 'bg-blue-600 border-blue-600 text-white shadow-sm' : 'bg-white border-gray-200 text-gray-500 hover:border-blue-300'}`}>
                      <input 
                        type="checkbox" 
                        checked={selectedUFs.has(uf)} 
                        onChange={() => toggleUF(uf)}
                        className="hidden" 
                      />
                      <span className="text-xs font-black">{uf}</span>
                    </label>
                  ))}
                </div>
              )}

              {viagem && polosViagem.length > 0 && (
                <div className="pt-4 border-t border-blue-200 mt-2">
                  <p className="text-sm font-semibold text-blue-900 mb-3 flex items-center gap-2"><Navigation className="w-4 h-4" /> Selecione os Pólos Regionais:</p>
                  <div className="flex flex-wrap gap-3">
                    {polosViagem.map(polo => {
                      const isSelected = selectedPolos.has(polo.nome);
                      return (
                        <div
                          key={polo.id}
                          onClick={() => {
                            const newSet = new Set(selectedPolos);
                            const newUFs = new Set(selectedUFs);
                            if (isSelected) {
                              newSet.delete(polo.nome);
                              const outrosDessaUF = polosViagem.filter(p => p.ufPrincipal === polo.ufPrincipal && p.nome !== polo.nome);
                              const algumAindaMarcado = outrosDessaUF.some(p => newSet.has(p.nome));
                              if (!algumAindaMarcado) newUFs.delete(polo.ufPrincipal);
                            } else {
                              newSet.add(polo.nome);
                              newUFs.add(polo.ufPrincipal);
                            }
                            setSelectedPolos(newSet);
                            setSelectedUFs(newUFs);
                          }}
                          className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-all w-full md:w-[48%] ${isSelected ? 'bg-white border-blue-400 shadow-sm' : 'bg-gray-50/50 border-gray-200 opacity-60 hover:opacity-100 grayscale'}`}
                        >
                          <input type="checkbox" checked={isSelected} readOnly className="w-4 h-4 text-blue-600 rounded pointer-events-none" />
                          <div className="flex-1 min-w-0">
                            <p className={`font-medium text-xs truncate ${isSelected ? 'text-gray-900' : 'text-gray-500'}`}>
                              {polo.lojas.length === 1 ? (polo.lojas[0].nome_pdv_novo || 'Loja sem nome').split(' - ').slice(0, 2).join(' - ') : polo.nome}
                            </p>
                            <p className="text-[11px] text-gray-500 truncate">
                              {polo.lojas.length === 1 ? `📍 ${polo.lojas[0].cidade} - ${polo.lojas[0].uf}` : `${polo.lojas.length} lojas em ${Array.from(new Set(polo.lojas.map(l => l.cidade))).join(', ')}`}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Detalhamento das Lojas dos Pólos Selecionados */}
              {viagem && selectedPolos.size > 0 && (
                <div className="pt-4 border-t border-blue-100 mt-4 bg-white/50 p-4 rounded-xl border border-blue-50">
                  <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
                    <p className="text-xs font-bold text-blue-600 uppercase tracking-widest flex items-center gap-2">
                      <CheckSquare className="w-3 h-3" /> Gestão Individual de Lojas por Pólo
                    </p>
                    <input 
                      type="text" 
                      value={filtroPolos} 
                      onChange={(e) => setFiltroPolos(e.target.value)} 
                      placeholder="Buscar por loja ou cidade..." 
                      className="px-2 py-1 text-[10px] border border-gray-200 rounded focus:ring-1 focus:ring-blue-400 outline-none w-full md:w-48 font-medium bg-white" 
                    />
                  </div>
                  <div className="space-y-4 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                    {polosViagem.filter(p => selectedPolos.has(p.nome)).map(polo => {
                      let lojasPolo = polo.lojas;
                      if (filtroPolos) {
                        const search = normalize(filtroPolos);
                        lojasPolo = lojasPolo.filter(l => 
                          normalize(l.nome_pdv_novo || '').includes(search) || 
                          normalize(l.cidade || '').includes(search)
                        );
                      }
                      if (lojasPolo.length === 0) return null;
                      
                      const allIds = lojasPolo.map(l => `${l.nome_pdv_novo}-${l.cidade}`);
                      const allExcluded = allIds.every(id => excludedLojasIds.has(id));
                      const someExcluded = allIds.some(id => excludedLojasIds.has(id));
                      
                      return (
                        <div key={polo.id} className="space-y-2">
                          <button 
                            onClick={() => {
                              const nextExcl = new Set(excludedLojasIds);
                              if (allExcluded) {
                                allIds.forEach(id => nextExcl.delete(id));
                              } else {
                                allIds.forEach(id => nextExcl.add(id));
                              }
                              setExcludedLojasIds(nextExcl);
                            }}
                            className={`text-[10px] font-black uppercase px-2 py-1 rounded inline-flex items-center gap-2 transition-all hover:scale-105 active:scale-95 ${allExcluded ? 'bg-red-100 text-red-600' : someExcluded ? 'bg-amber-100 text-amber-600' : 'bg-gray-100 text-gray-500'}`}
                          >
                            {polo.nome}
                            <span className="opacity-50">{allExcluded ? '(Desativado)' : someExcluded ? '(Parcial)' : '(Ativo)'}</span>
                          </button>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {lojasPolo.map((loja, idx) => {
                              const lojaId = `${loja.nome_pdv_novo}-${loja.cidade}`;
                              const isExcluded = excludedLojasIds.has(lojaId);
                              const isCovered = selectedRotasBase.map(r => normalize(r)).includes(normalize(loja.consultor));
                            return (
                              <label key={idx} className={`flex items-center gap-3 p-2 rounded-lg border text-[11px] transition-all cursor-pointer ${isExcluded ? 'bg-red-50 border-red-100 opacity-60' : isCovered ? 'bg-orange-50 border-orange-200 hover:border-orange-300 shadow-sm' : 'bg-white border-gray-100 hover:border-blue-200 shadow-sm'}`}>
                                <input 
                                  type="checkbox" 
                                  checked={!isExcluded} 
                                  onChange={() => {
                                    const nextExcl = new Set(excludedLojasIds);
                                    if (isExcluded) nextExcl.delete(lojaId);
                                    else nextExcl.add(lojaId);
                                    setExcludedLojasIds(nextExcl);
                                  }}
                                  className={`w-3.5 h-3.5 rounded ${isCovered ? 'text-orange-600' : 'text-blue-600'}`}
                                />
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center justify-between gap-2">
                                    <p className={`font-semibold truncate ${isExcluded ? 'text-gray-400' : isCovered ? 'text-orange-900' : 'text-gray-700'}`}>{loja.nome_pdv_novo}</p>
                                    {isCovered && (
                                      <span className="shrink-0 text-[8px] bg-orange-100 text-orange-700 font-bold px-1.5 py-0.5 rounded flex items-center">
                                        COBERTURA
                                      </span>
                                    )}
                                    {(loja as any).distDoConsultor !== undefined && (loja as any).distDoConsultor > 0 && !isCovered && (
                                      <span className="shrink-0 text-[9px] bg-blue-50 text-blue-600 font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5" title="Distância aproximada da casa do consultor">
                                        <Navigation className="w-2.5 h-2.5" /> {Math.round((loja as any).distDoConsultor)} km
                                      </span>
                                    )}
                                  </div>
                                  <p className={`text-[10px] ${isCovered ? 'text-orange-600/80' : 'text-gray-400'}`}>{loja.cidade} - {loja.uf} · Cluster {loja.cluster}</p>
                                </div>
                              </label>
                            );
                          })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              {viagem && polosViagem.length === 0 && selectedConsultor && (
                <div className="pt-4 border-t border-blue-200 mt-2">
                  <p className="text-sm text-gray-600">Este consultor não possui lojas de viagem cadastradas.</p>
                </div>
              )}
            </div>
          </div>

          {/* Filtros */}
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-semibold">Filtros da Base de Lojas</h2>
              {selectedConsultor && (
                <span className="text-xs font-medium text-blue-600 bg-blue-50 px-3 py-1 rounded-full">{count} loja{count !== 1 ? 's' : ''} selecionada{count !== 1 ? 's' : ''}</span>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Status</label>
                <select value={selectedStatus} onChange={e => setSelectedStatus(e.target.value)} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white text-sm">
                  <option value="">Todos</option>
                  <option value="ATENDIMENTO">Ativo (Atendimento)</option>
                  <option value="NÃO ATENDIMENTO">Não Atendimento</option>
                </select>
              </div>
              <CheckboxList title="Canal" options={opcoesCanais} selected={selectedCanais} onChange={setSelectedCanais} />
              <CheckboxList title="Cluster" options={opcoesClusters} selected={selectedClusters} onChange={setSelectedClusters} />
              <CheckboxList title="Cliente (Rede)" options={opcoesClientes} selected={selectedClientes} onChange={setSelectedClientes} />
            </div>
          </div>

          {/* Botão */}
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">
              {!selectedConsultor && '⚠️ Selecione um consultor para continuar.'}
              {selectedConsultor && !mes && '⚠️ Selecione o mês de referência.'}
              {selectedConsultor && mes && count === 0 && '⚠️ Nenhuma loja encontrada com os filtros atuais.'}
            </p>
            <button id="btn-gerar" onClick={handleGenerate} disabled={!selectedConsultor || !mes || count === 0 || generating} className="flex items-center gap-2 px-8 py-3 bg-[#1428A0] text-white font-semibold rounded-xl hover:bg-blue-800 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-md hover:shadow-lg text-sm">
              {generating ? <><Loader2 className="w-5 h-5 animate-spin" /> Gerando roteiro...</> : <><CheckCircle className="w-5 h-5" /> Gerar Prévia de Roteiro</>}
            </button>
          </div>

          <SugestaoJourney lojas={lojas} />
          
          <div className="mt-8 pt-8 border-t border-gray-200">
            <RoteirosSalvos 
              onEdit={(dados) => {
                const cNome = dados?.consultor || '';
                setConsultorInfo(consultores.find(c => normalize(c.nome) === normalize(cNome)));
                setResultado({
                  ...dados,
                  consultor: cNome,
                  mes: dados?.mes || 1,
                  ano: dados?.ano || 2027
                });
              }} 
              onViewConsolidated={(roteiros) => setConsolidatedRoutes(roteiros)}
              onOpenSpreadsheet={(versaoId) => setSpreadsheetMode({ open: true, versaoId })}
            />
          </div>
        </div>

        {/* ── Coluna Direita: Dashboard de Inteligência ── */}
        <div className="w-80 shrink-0 p-6 border-l border-gray-200 bg-white/50 sticky top-0 h-screen overflow-y-auto">
          <DashboardIntel 
            consultor={selectedConsultor || undefined} 
            status={selectedStatus || undefined}
            clusters={Array.from(selectedClusters)}
            clientes={Array.from(selectedClientes)}
            canais={Array.from(selectedCanais)}
          />
        </div>
      </div>
    </div>
  );
}
