'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  LogOut,
  Mail,
  MapPin,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
  Store,
  ThumbsDown,
  ThumbsUp,
  User,
} from 'lucide-react';

const STORAGE_EMAIL_KEY = 'route_samsung_validar_email';
const DEFAULT_VERSAO_ID = 'v-dezembro-2026-poloar';

const QUICK_TAGS = [
  'Loja fecha neste dia',
  'Horário restrito pelo gerente',
  'Inverter horário com outra loja',
  'Distância / deslocamento excessivo',
  'Loja em reforma ou sem atendimento',
];

const QUICK_EMAILS_HINT = [
  'diogo.santos@protrademkt.com.br',
  'giovanna.mendes@protrademkt.com.br',
  'liedy.gomes@protrademkt.com.br',
  'luiz.falcao@protrademkt.com.br',
  'marcio.pereira@protrademkt.com.br',
];

function formatDateBr(dateStr: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '';
  const [, m, d] = dateStr.split('-');
  return `${d}/${m}`;
}

function ValidarContent() {
  const searchParams = useSearchParams();
  const isEmbed = searchParams.get('embed') === '1';

  const [emailInput, setEmailInput] = useState('');
  const [activeEmail, setActiveEmail] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [userInfo, setUserInfo] = useState<any>(null);
  const [validacao, setValidacao] = useState<any>(null);
  const [roteiroState, setRoteiroState] = useState<any[]>([]);
  const [observacaoGeral, setObservacaoGeral] = useState('');
  const [versaoSelecionada, setVersaoSelecionada] = useState<string>(DEFAULT_VERSAO_ID);
  const [versoesDisponiveis, setVersoesDisponiveis] = useState<Array<{ versao_id: string; versao_nome: string }>>([]);
  const [consultorSelecionado, setConsultorSelecionado] = useState<string>('');
  const [consultoresDisponiveis, setConsultoresDisponiveis] = useState<string[]>([]);
  const [mondayBoardUrl, setMondayBoardUrl] = useState<string>('https://protrademarketing.monday.com/boards/18442253039');

  const [filtroStatus, setFiltroStatus] = useState<'todos' | 'pendentes' | 'aprovadas' | 'reavaliar'>('todos');
  const [expandedObsKeys, setExpandedObsKeys] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveBanner, setSaveBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Resolve initial email from query param or localStorage
  useEffect(() => {
    const paramEmail = searchParams.get('email');
    const savedEmail = typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_EMAIL_KEY) : null;
    const initial = (paramEmail || savedEmail || '').trim().toLowerCase();
    if (initial) {
      setEmailInput(initial);
      setActiveEmail(initial);
    }
  }, [searchParams]);

  const carregarDados = useCallback(
    async (emailToUse: string, versaoId: string, consultorOpt?: string) => {
      setLoading(true);
      setAuthError(null);
      try {
        const params = new URLSearchParams({
          email: emailToUse,
          versao_id: versaoId || DEFAULT_VERSAO_ID,
        });
        if (consultorOpt) {
          params.set('consultor', consultorOpt);
        }

        const res = await fetch(`/api/validacao/responder?${params.toString()}`);
        const json = await res.json();

        if (res.status === 401 || json.unauthorized) {
          setAuthError(json.error || 'E-mail corporativo não autorizado.');
          setActiveEmail(null);
          if (typeof window !== 'undefined') {
            window.localStorage.removeItem(STORAGE_EMAIL_KEY);
          }
          return;
        }

        if (!res.ok || !json.success) {
          throw new Error(json.error || 'Erro ao carregar roteiro.');
        }

        if (typeof window !== 'undefined') {
          window.localStorage.setItem(STORAGE_EMAIL_KEY, emailToUse);
        }

        setUserInfo(json.user);
        setVersoesDisponiveis(json.versoesDisponiveis || []);
        setConsultoresDisponiveis(json.consultoresDisponiveis || []);
        if (json.mondayBoardUrl) setMondayBoardUrl(json.mondayBoardUrl);

        if (json.validacao) {
          setValidacao(json.validacao);
          setConsultorSelecionado(json.validacao.consultor);
          setRoteiroState(Array.isArray(json.validacao.roteiro) ? json.validacao.roteiro : []);
          setObservacaoGeral(json.validacao.observacao_geral || '');
        } else {
          setValidacao(null);
          setRoteiroState([]);
          if (consultorOpt) setConsultorSelecionado(consultorOpt);
        }
      } catch (err: any) {
        setSaveBanner({ type: 'error', text: err.message || 'Falha ao buscar dados.' });
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (activeEmail) {
      carregarDados(activeEmail, versaoSelecionada, consultorSelecionado || undefined);
    }
  }, [activeEmail, versaoSelecionada, carregarDados]);

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = emailInput.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) {
      setAuthError('Informe seu e-mail corporativo @protrademkt.com.br.');
      return;
    }
    setSaveBanner(null);
    setActiveEmail(cleaned);
  };

  const handleLogout = () => {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(STORAGE_EMAIL_KEY);
    }
    setActiveEmail(null);
    setUserInfo(null);
    setValidacao(null);
    setRoteiroState([]);
    setConsultorSelecionado('');
    setSaveBanner(null);
  };

  const updateLoja = (dataDia: string, idxLoja: number, updater: (l: any) => any) => {
    setSaveBanner(null);
    setRoteiroState((prev) =>
      prev.map((dia) => {
        if (dia.data !== dataDia) return dia;
        return {
          ...dia,
          lojas: (dia.lojas || []).map((l: any, idx: number) => (idx === idxLoja ? updater(l) : l)),
        };
      })
    );
  };

  const handleSetStatus = (dataDia: string, idxLoja: number, status: 'aprovado' | 'reavaliar', lojaKey: string) => {
    updateLoja(dataDia, idxLoja, (l) => ({
      ...l,
      status_validacao: status,
      observacao: l.observacao || '',
    }));
    if (status === 'reavaliar') {
      setExpandedObsKeys((prev) => ({ ...prev, [lojaKey]: true }));
    }
  };

  const handleToggleObs = (lojaKey: string) => {
    setExpandedObsKeys((prev) => ({ ...prev, [lojaKey]: !prev[lojaKey] }));
  };

  const handleAddQuickTag = (dataDia: string, idxLoja: number, tag: string) => {
    updateLoja(dataDia, idxLoja, (l) => {
      const atual = (l.observacao || '').trim();
      const jaTem = atual.toLowerCase().includes(tag.toLowerCase());
      const novaObs = jaTem ? atual : atual ? `${atual} | ${tag}` : tag;
      return {
        ...l,
        motivo_categoria: tag,
        observacao: novaObs,
      };
    });
  };

  const handleAprovarTodasPendentes = () => {
    setSaveBanner(null);
    setRoteiroState((prev) =>
      prev.map((dia) => ({
        ...dia,
        lojas: (dia.lojas || []).map((l: any) => {
          const st = (l.status_validacao || 'pendente').toLowerCase();
          if (st !== 'reavaliar' && st !== 'aprovado') {
            return { ...l, status_validacao: 'aprovado' };
          }
          return l;
        }),
      }))
    );
  };

  const metricas = useMemo(() => {
    let total = 0;
    let aprovadas = 0;
    let reavaliar = 0;
    let pendentes = 0;

    for (const dia of roteiroState) {
      for (const l of dia.lojas || []) {
        total++;
        const st = (l.status_validacao || 'pendente').toLowerCase();
        if (st === 'aprovado') aprovadas++;
        else if (st === 'reavaliar') reavaliar++;
        else pendentes++;
      }
    }
    const avaliadas = aprovadas + reavaliar;
    const percentual = total > 0 ? Math.round((avaliadas / total) * 100) : 0;
    return { total, aprovadas, reavaliar, pendentes, percentual };
  }, [roteiroState]);

  const handleEnviarValidacao = async () => {
    if (!validacao || !activeEmail) return;

    // Require observation if any visit is marked reavaliar without details
    const semObs = [];
    for (const dia of roteiroState) {
      for (const l of dia.lojas || []) {
        if (l.status_validacao === 'reavaliar' && !(l.observacao || '').trim()) {
          semObs.push(`${formatDateBr(dia.data)} - ${l.filial || l.nome_pdv}`);
        }
      }
    }
    if (semObs.length > 0) {
      setSaveBanner({
        type: 'error',
        text: `Preencha a observação antes de enviar nos itens marcados para Reavaliar: ${semObs.slice(0, 2).join(', ')}${semObs.length > 2 ? '...' : ''}`,
      });
      return;
    }

    setSaving(true);
    setSaveBanner(null);
    try {
      const res = await fetch('/api/validacao/responder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: validacao.id,
          email: activeEmail,
          roteiro: roteiroState,
          observacao_geral: observacaoGeral,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Erro ao salvar validação.');
      }

      setValidacao(json.validacao);
      const syncedCount = json.mondaySync?.synced ?? 0;
      const syncSkipped = Boolean(json.mondaySync?.skipped);
      setSaveBanner({
        type: 'success',
        text: syncSkipped
          ? 'Validação salva com sucesso! (Sincronização automática com o Monday aguarda configuração de MONDAY_API_TOKEN na Vercel.)'
          : `Validação registrada! ${syncedCount} visita(s) sincronizada(s) em tempo real com o painel no Monday.`,
      });
    } catch (err: any) {
      setSaveBanner({ type: 'error', text: err.message || 'Erro ao enviar validação.' });
    } finally {
      setSaving(false);
    }
  };

  // SCREEN 1: Corporate email sign-in
  if (!activeEmail) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-lg border border-slate-200 overflow-hidden">
          <div className="bg-slate-900 px-6 py-6 text-white">
            <div className="flex items-center gap-2 text-blue-400 text-xs font-semibold uppercase tracking-wider mb-1">
              <ShieldCheck className="w-4 h-4" />
              <span>Samsung AC • Protrade Marketing</span>
            </div>
            <h1 className="text-xl font-bold">Validação de Roteiro em Campo</h1>
            <p className="text-slate-300 text-sm mt-1">
              Acesse com seu e-mail corporativo para validar suas visitas e enviar apontamentos ao Monday.
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="p-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                E-mail Corporativo
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="seu.nome@protrademkt.com.br"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 text-slate-900"
                />
              </div>
            </div>

            {authError && (
              <div className="flex items-start gap-2 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl p-3">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full bg-blue-700 hover:bg-blue-800 text-white font-semibold py-2.5 px-4 rounded-xl text-sm transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Acessar Meu Roteiro</span>
            </button>

            <div className="pt-2 border-t border-slate-100">
              <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide mb-2">
                Acesso Rápido (Consultores)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_EMAILS_HINT.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      setEmailInput(em);
                      setAuthError(null);
                      setActiveEmail(em);
                    }}
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 transition cursor-pointer"
                  >
                    {em.split('@')[0]}
                  </button>
                ))}
              </div>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-28">
      {/* HEADER */}
      <header className="bg-slate-900 text-white sticky top-0 z-30 shadow-md">
        <div className={`max-w-4xl mx-auto px-4 ${isEmbed ? 'py-3' : 'py-4'}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-blue-600 text-white">
                  {userInfo?.rota || 'JP'}
                </span>
                <span className="text-xs text-slate-300 font-medium">
                  {userInfo?.nomeCurto || activeEmail}
                </span>
              </div>
              <h1 className="text-base sm:text-lg font-bold mt-0.5 leading-tight">
                Validação de Roteiro (JP)
              </h1>
            </div>

            <div className="flex items-center gap-2">
              <a
                href={mondayBoardUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
              >
                <span>Painel Monday</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={handleLogout}
                title="Trocar e-mail"
                className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sair</span>
              </button>
            </div>
          </div>

          {/* SELECTORS ROW */}
          <div className="mt-3 flex flex-wrap gap-2">
            {versoesDisponiveis.length > 0 && (
              <select
                value={versaoSelecionada}
                onChange={(e) => setVersaoSelecionada(e.target.value)}
                className="flex-1 min-w-[200px] bg-slate-800 text-white text-xs rounded-lg px-3 py-2 border border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {versoesDisponiveis.map((v) => (
                  <option key={v.versao_id} value={v.versao_id}>
                    {v.versao_nome}
                  </option>
                ))}
              </select>
            )}

            {userInfo?.isAdmin && consultoresDisponiveis.length > 0 && (
              <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                <User className="w-4 h-4 text-blue-400 shrink-0" />
                <select
                  value={consultorSelecionado}
                  onChange={(e) => {
                    const novo = e.target.value;
                    setConsultorSelecionado(novo);
                    carregarDados(activeEmail, versaoSelecionada, novo);
                  }}
                  className="w-full bg-slate-800 text-white text-xs rounded-lg px-3 py-2 border border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {consultoresDisponiveis.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 pt-4 space-y-4">
        {saveBanner && (
          <div
            className={`rounded-xl p-3.5 text-sm font-medium flex items-start gap-2.5 border ${
              saveBanner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {saveBanner.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            )}
            <span>{saveBanner.text}</span>
          </div>
        )}

        {loading && (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
            <RefreshCw className="w-7 h-7 text-blue-600 animate-spin mx-auto mb-2" />
            <p className="text-sm text-slate-600 font-medium">Carregando roteiro...</p>
          </div>
        )}

        {!loading && !validacao && (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
            <Calendar className="w-10 h-10 text-slate-400 mx-auto" />
            <h2 className="text-base font-bold text-slate-800">Nenhum roteiro encontrado</h2>
            <p className="text-sm text-slate-500">
              Não há roteiro publicado para este consultor na versão selecionada.
            </p>
            <button
              type="button"
              onClick={() => carregarDados(activeEmail, versaoSelecionada, consultorSelecionado || undefined)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-lg bg-blue-700 text-white hover:bg-blue-800 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Atualizar
            </button>
          </div>
        )}

        {!loading && validacao && (
          <>
            {/* KPI + PROGRESS CARD */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs text-slate-500 font-medium">Status atual</span>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-sm font-bold text-slate-900">{validacao.consultor}</span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        validacao.status === 'Validado'
                          ? 'bg-emerald-100 text-emerald-800'
                          : validacao.status === 'Com Apontamentos'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {validacao.status}
                    </span>
                  </div>
                </div>

                {metricas.pendentes > 0 && (
                  <button
                    type="button"
                    onClick={handleAprovarTodasPendentes}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition cursor-pointer"
                  >
                    <CheckCheck className="w-4 h-4" />
                    Aprovar Todas Pendentes ({metricas.pendentes})
                  </button>
                )}
              </div>

              {/* PROGRESS BAR */}
              <div>
                <div className="flex justify-between text-xs text-slate-600 mb-1">
                  <span>Progresso da revisão</span>
                  <span className="font-bold text-slate-900">{metricas.percentual}%</span>
                </div>
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-700 transition-all duration-300"
                    style={{ width: `${metricas.percentual}%` }}
                  />
                </div>
              </div>

              {/* FILTER PILLS */}
              <div className="grid grid-cols-4 gap-2 pt-1">
                {[
                  { key: 'todos', label: 'Total', count: metricas.total, cls: 'bg-slate-100 text-slate-800 border-slate-200' },
                  { key: 'aprovadas', label: 'Aprovadas', count: metricas.aprovadas, cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
                  { key: 'reavaliar', label: 'Reavaliar', count: metricas.reavaliar, cls: 'bg-amber-50 text-amber-800 border-amber-200' },
                  { key: 'pendentes', label: 'Pendentes', count: metricas.pendentes, cls: 'bg-blue-50 text-blue-800 border-blue-200' },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFiltroStatus(tab.key as any)}
                    className={`rounded-xl border px-2 py-2 text-center transition cursor-pointer ${tab.cls} ${
                      filtroStatus === tab.key ? 'ring-2 ring-blue-600 ring-offset-1' : 'opacity-80 hover:opacity-100'
                    }`}
                  >
                    <div className="text-base font-bold leading-none">{tab.count}</div>
                    <div className="text-[11px] font-medium mt-1 truncate">{tab.label}</div>
                  </button>
                ))}
              </div>
            </section>

            {/* DAYS LIST */}
            <section className="space-y-3">
              {roteiroState.map((dia) => {
                const lojasRaw = dia.lojas || [];
                const isOff = dia.status === 'FERIADO' || dia.status === 'RECESSO';
                const lojasFiltradas = lojasRaw
                  .map((l: any, idx: number) => ({ l, idx }))
                  .filter(({ l }: { l: any }) => {
                    const st = (l.status_validacao || 'pendente').toLowerCase();
                    if (filtroStatus === 'todos') return true;
                    if (filtroStatus === 'aprovadas') return st === 'aprovado';
                    if (filtroStatus === 'reavaliar') return st === 'reavaliar';
                    return st !== 'aprovado' && st !== 'reavaliar';
                  });

                if (lojasRaw.length > 0 && lojasFiltradas.length === 0) {
                  return null;
                }
                if (lojasRaw.length === 0 && filtroStatus !== 'todos') {
                  return null;
                }

                return (
                  <div
                    key={dia.data}
                    className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm"
                  >
                    <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-blue-700" />
                        <span className="font-bold text-sm text-slate-900">
                          {formatDateBr(dia.data)}
                        </span>
                        <span className="text-xs font-medium text-slate-500">
                          {dia.diaSemana || dia.dia_semana}
                        </span>
                      </div>

                      {isOff ? (
                        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-700">
                          {dia.feriado || dia.status}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500 font-medium">
                          {lojasRaw.length} visita(s)
                        </span>
                      )}
                    </div>

                    {lojasRaw.length === 0 ? (
                      <div className="px-4 py-3 text-xs text-slate-500 italic">
                        Sem visitas programadas ({dia.feriado || dia.status || 'Folga / Recesso'}).
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {lojasFiltradas.map(({ l, idx }: { l: any; idx: number }) => {
                          const lojaKey = `${dia.data}|${idx}`;
                          const st = (l.status_validacao || 'pendente').toLowerCase();
                          const showObs =
                            st === 'reavaliar' ||
                            Boolean(expandedObsKeys[lojaKey]) ||
                            Boolean((l.observacao || '').trim());

                          return (
                            <div key={lojaKey} className="p-4 space-y-3">
                              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                <div className="space-y-1 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">
                                      <Clock className="w-3 h-3 text-slate-500" />
                                      {l.checkIn || '--:--'} – {l.checkOut || '--:--'}
                                    </span>
                                    <span
                                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                                        String(l.tipo || '').toLowerCase() === 'viagem'
                                          ? 'bg-blue-100 text-blue-800'
                                          : 'bg-slate-100 text-slate-600'
                                      }`}
                                    >
                                      {String(l.tipo || '').toLowerCase() === 'viagem' ? 'Viagem' : 'Local'}
                                    </span>
                                    {l.cluster && (
                                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                                        Cluster {l.cluster}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex items-start gap-1.5 pt-0.5">
                                    <Store className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                                    <div>
                                      <div className="text-sm font-bold text-slate-900 leading-snug">
                                        {l.filial || l.nome_pdv}
                                      </div>
                                      <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                                        <MapPin className="w-3 h-3 shrink-0" />
                                        <span>
                                          {l.cidade}/{l.uf}
                                          {l.endereco ? ` • ${l.endereco}` : ''}
                                        </span>
                                      </div>
                                    </div>
                                  </div>

                                  {l.decisao_gestor && (
                                    <div
                                      className={`mt-2 inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-lg ${
                                        l.decisao_gestor === 'aceito'
                                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                          : 'bg-rose-50 text-rose-800 border border-rose-200'
                                      }`}
                                    >
                                      {l.decisao_gestor === 'aceito' ? (
                                        <ThumbsUp className="w-3.5 h-3.5" />
                                      ) : (
                                        <ThumbsDown className="w-3.5 h-3.5" />
                                      )}
                                      <span>
                                        Gestor: {l.decisao_gestor === 'aceito' ? 'Ajuste Aceito' : 'Ajuste Negado'}
                                        {l.obs_gestor ? ` — ${l.obs_gestor}` : ''}
                                      </span>
                                    </div>
                                  )}
                                </div>

                                {/* TOUCH ACTION BUTTONS */}
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleSetStatus(dia.data, idx, 'aprovado', lojaKey)}
                                    className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                      st === 'aprovado'
                                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                        : 'bg-white text-slate-700 border-slate-300 hover:border-emerald-500 hover:text-emerald-700'
                                    }`}
                                  >
                                    <Check className="w-4 h-4" />
                                    <span>Aprovar</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleSetStatus(dia.data, idx, 'reavaliar', lojaKey)}
                                    className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                      st === 'reavaliar'
                                        ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                                        : 'bg-white text-slate-700 border-slate-300 hover:border-amber-500 hover:text-amber-700'
                                    }`}
                                  >
                                    <AlertTriangle className="w-4 h-4" />
                                    <span>Reavaliar</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleToggleObs(lojaKey)}
                                    title="Adicionar observação"
                                    className={`p-2 rounded-xl border transition cursor-pointer ${
                                      showObs
                                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                                        : 'bg-white text-slate-500 border-slate-300 hover:text-slate-800'
                                    }`}
                                  >
                                    <MessageSquare className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>

                              {/* OBSERVAÇÃO & QUICK TAGS PANEL */}
                              {showObs && (
                                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                                  <div className="flex flex-wrap gap-1.5">
                                    {QUICK_TAGS.map((tag) => (
                                      <button
                                        key={tag}
                                        type="button"
                                        onClick={() => handleAddQuickTag(dia.data, idx, tag)}
                                        className={`text-[11px] px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                                          (l.observacao || '').toLowerCase().includes(tag.toLowerCase())
                                            ? 'bg-blue-700 text-white border-blue-700'
                                            : 'bg-white text-slate-700 border-slate-300 hover:border-blue-500'
                                        }`}
                                      >
                                        + {tag}
                                      </button>
                                    ))}
                                  </div>

                                  <textarea
                                    rows={2}
                                    value={l.observacao || ''}
                                    onChange={(e) =>
                                      updateLoja(dia.data, idx, (prevLoja) => ({
                                        ...prevLoja,
                                        observacao: e.target.value,
                                      }))
                                    }
                                    placeholder="Detalhe aqui o motivo do ajuste, restrição de horário ou sugestão de troca..."
                                    className="w-full text-xs sm:text-sm bg-white border border-slate-300 rounded-lg p-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>

            {/* OBSERVAÇÃO GERAL */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2">
              <label className="block text-sm font-bold text-slate-900">
                Observação Geral do Roteiro (Opcional)
              </label>
              <textarea
                rows={3}
                value={observacaoGeral}
                onChange={(e) => {
                  setSaveBanner(null);
                  setObservacaoGeral(e.target.value);
                }}
                placeholder="Comentários gerais sobre a rota do mês, férias/exames, ou observações para a coordenação..."
                className="w-full text-sm bg-slate-50 border border-slate-300 rounded-xl p-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </section>
          </>
        )}
      </main>

      {/* STICKY SUBMIT FOOTER */}
      {!loading && validacao && (
        <div className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur border-t border-slate-200 px-4 py-3 z-40 shadow-lg">
          <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
            <div className="hidden sm:block text-xs text-slate-600">
              <strong className="text-slate-900">{metricas.aprovadas}</strong> aprovadas •{' '}
              <strong className="text-amber-700">{metricas.reavaliar}</strong> reavaliar •{' '}
              <strong className="text-slate-700">{metricas.pendentes}</strong> pendentes
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleEnviarValidacao}
              className="flex-1 sm:flex-none bg-blue-700 hover:bg-blue-800 disabled:bg-slate-400 text-white font-bold text-sm px-6 py-3 rounded-xl shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
            >
              {saving ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Sincronizando com Monday...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Enviar Validação (Sincronizar com Monday)</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ValidarPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-100 flex items-center justify-center text-sm text-slate-600">
          Carregando painel de validação...
        </div>
      }
    >
      <ValidarContent />
    </Suspense>
  );
}

