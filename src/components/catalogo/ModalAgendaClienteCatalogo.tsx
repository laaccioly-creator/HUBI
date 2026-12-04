import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Calendar,
  Clock,
  MapPin,
  User,
  Users,
  ExternalLink,
  Download,
  MessageCircle,
  Loader2,
  CalendarPlus,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import { useTheme } from '../../contexts/ThemeContext';
import {
  agendamentoService,
  extrairDataExecucaoDeAlocacao,
  formatarDataPtBr
} from '../../services/agendamentoService';
import type { AgendamentoAlocacaoEquipe, AgendamentoServico } from '../../types/agendamento';
import type { Loja } from '../../types';

interface ModalAgendaClienteCatalogoProps {
  isOpen: boolean;
  onClose: () => void;
  loja: Loja;
  clienteId?: string | null;
  clienteWhatsapp?: string | null;
  corTema?: string;
  onContagemAtualizada?: (qtdFuturos: number) => void;
}

const formatarHoraIso = (iso?: string | null, fallback?: string): string => {
  if (iso) {
    const dt = new Date(iso);
    if (!Number.isNaN(dt.getTime())) {
      return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
    }
  }
  return (fallback || '09:00').slice(0, 5);
};

const formatIsoUtc = (iso: string): string => {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
};

export const ModalAgendaClienteCatalogo: React.FC<ModalAgendaClienteCatalogoProps> = ({
  isOpen,
  onClose,
  loja,
  clienteId,
  clienteWhatsapp,
  onContagemAtualizada
}) => {
  useRegisterOverlay(isOpen, onClose, 'modal-agenda-cliente-catalogo');
  const { isDark } = useTheme();

  const [abaAtiva, setAbaAtiva] = useState<'proximos' | 'historico'>('proximos');
  const [agendamentos, setAgendamentos] = useState<AgendamentoServico[]>([]);
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    if (!isOpen || !loja?.id) return;
    let ativo = true;
    setCarregando(true);

    agendamentoService
      .listarAgendamentosClienteCatalogo(loja.id, clienteId, clienteWhatsapp)
      .then((lista) => {
        if (!ativo) return;
        setAgendamentos(lista);
        const qtdFut = lista.filter(
          (a) =>
            a.status_agendamento !== 'concluido' &&
            a.status_agendamento !== 'cancelado' &&
            a.status_agendamento !== 'nao_compareceu'
        ).length;
        onContagemAtualizada?.(qtdFut);
      })
      .catch((err) => {
        console.warn('[ModalAgendaClienteCatalogo] Falha ao carregar agenda do cliente:', err);
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });

    return () => {
      ativo = false;
    };
  }, [isOpen, loja?.id, clienteId, clienteWhatsapp, onContagemAtualizada]);

  const { proximos, historico } = useMemo(() => {
    const prox: AgendamentoServico[] = [];
    const hist: AgendamentoServico[] = [];

    for (const ag of agendamentos) {
      if (
        ag.status_agendamento === 'concluido' ||
        ag.status_agendamento === 'cancelado' ||
        ag.status_agendamento === 'nao_compareceu'
      ) {
        hist.push(ag);
      } else {
        prox.push(ag);
      }
    }

    prox.sort(
      (a, b) =>
        (a.data_agendamento || '').localeCompare(b.data_agendamento || '') ||
        (a.hora_inicio || '').localeCompare(b.hora_inicio || '')
    );
    hist.sort(
      (a, b) =>
        (b.data_agendamento || '').localeCompare(a.data_agendamento || '') ||
        (b.hora_inicio || '').localeCompare(a.hora_inicio || '')
    );

    return { proximos: prox, historico: hist };
  }, [agendamentos]);

  const listaExibida = abaAtiva === 'proximos' ? proximos : historico;

  const gerarLinkGoogleCalendar = (ag: AgendamentoServico): string => {
    const nomeServico = ag.produto?.nome || 'Serviço Agendado';
    const titulo = encodeURIComponent(`${nomeServico} - ${loja.nome_fantasia}`);
    const localStr =
      ag.modalidade_local === 'externo'
        ? ag.endereco_prestacao_snapshot || 'No seu endereço'
        : `${loja.endereco_logradouro || ''} ${loja.endereco_numero || ''}`.trim() || loja.nome_fantasia;

    const primeiroInicio =
      ag.alocacoes_equipe && ag.alocacoes_equipe.length > 0
        ? ag.alocacoes_equipe[0].data_hora_inicio
        : ag.data_hora_inicio;
    const ultimoFim =
      ag.alocacoes_equipe && ag.alocacoes_equipe.length > 0
        ? ag.alocacoes_equipe[ag.alocacoes_equipe.length - 1].data_hora_fim
        : ag.data_hora_fim;

    const iniUtc = formatIsoUtc(primeiroInicio);
    const fimUtc = formatIsoUtc(ultimoFim);
    const resumoEtapas =
      ag.alocacoes_equipe && ag.alocacoes_equipe.length > 0
        ? ag.alocacoes_equipe
            .map((al) => {
              const dt = formatarDataPtBr(
                al.data_execucao || extrairDataExecucaoDeAlocacao(al.data_hora_inicio, ag.data_agendamento)
              );
              return `• ${dt} ${formatarHoraIso(al.data_hora_inicio)}–${formatarHoraIso(al.data_hora_fim)}: ${al.etapa?.nome_etapa || 'Etapa'}`;
            })
            .join('\n')
        : `Profissional: ${ag.profissional?.nome_completo || 'Equipe da Loja'}`;

    const detalhes = encodeURIComponent(
      `Serviço: ${nomeServico}\n${resumoEtapas}\nLocal: ${localStr}`
    );
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${titulo}&dates=${iniUtc}/${fimUtc}&details=${detalhes}&location=${encodeURIComponent(localStr)}`;
  };

  const handleBaixarIcs = (ag: AgendamentoServico) => {
    try {
      const nomeServico = ag.produto?.nome || 'Serviço Agendado';
      const localStr =
        ag.modalidade_local === 'externo'
          ? ag.endereco_prestacao_snapshot || 'No seu endereço'
          : `${loja.endereco_logradouro || ''} ${loja.endereco_numero || ''}`.trim() || loja.nome_fantasia;
      const nowUtc = formatIsoUtc(new Date().toISOString());

      const eventos: string[] = [];
      if (ag.alocacoes_equipe && ag.alocacoes_equipe.length > 0) {
        ag.alocacoes_equipe.forEach((al, idx) => {
          const etNome = al.etapa?.nome_etapa || `Etapa ${idx + 1}`;
          const profNome = al.profissional?.nome_completo || 'Equipe da Loja';
          eventos.push(
            [
              'BEGIN:VEVENT',
              `UID:${ag.id}-${al.id || idx}@rubi.ia.br`,
              `DTSTAMP:${nowUtc}`,
              `DTSTART:${formatIsoUtc(al.data_hora_inicio)}`,
              `DTEND:${formatIsoUtc(al.data_hora_fim)}`,
              `SUMMARY:${nomeServico} (${etNome}) - ${loja.nome_fantasia}`,
              `DESCRIPTION:Etapa: ${etNome}\\nProfissional: ${profNome}\\nLocal: ${localStr}`,
              `LOCATION:${localStr}`,
              'STATUS:CONFIRMED',
              'END:VEVENT'
            ].join('\r\n')
          );
        });
      } else {
        eventos.push(
          [
            'BEGIN:VEVENT',
            `UID:${ag.id}@rubi.ia.br`,
            `DTSTAMP:${nowUtc}`,
            `DTSTART:${formatIsoUtc(ag.data_hora_inicio)}`,
            `DTEND:${formatIsoUtc(ag.data_hora_fim)}`,
            `SUMMARY:${nomeServico} - ${loja.nome_fantasia}`,
            `DESCRIPTION:Profissional: ${ag.profissional?.nome_completo || 'Equipe da Loja'}\\nLocal: ${localStr}`,
            `LOCATION:${localStr}`,
            'STATUS:CONFIRMED',
            'END:VEVENT'
          ].join('\r\n')
        );
      }

      const icsContent = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Rubi//Minha Agenda//PT',
        ...eventos,
        'END:VCALENDAR'
      ].join('\r\n');

      const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `agenda_${ag.data_agendamento}_${(ag.hora_inicio || '').slice(0, 5).replace(/:/g, '')}.ics`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // Silencioso em caso de navegador restrito
    }
  };

  const gerarLinkWhatsapp = (ag: AgendamentoServico): string | null => {
    const fone = (loja.whatsapp || '').replace(/\D/g, '');
    if (!fone) return null;
    const foneBr = fone.startsWith('55') ? fone : `55${fone}`;
    const nomeServico = ag.produto?.nome || 'Serviço Agendado';
    const texto = encodeURIComponent(
      `Olá, ${loja.nome_fantasia}! Gostaria de falar sobre meu agendamento de *${nomeServico}* para *${formatarDataPtBr(ag.data_agendamento)}* às *${(ag.hora_inicio || '').slice(0, 5)}*.`
    );
    return `https://wa.me/${foneBr}?text=${texto}`;
  };

  const renderBadgeStatus = (ag: AgendamentoServico) => {
    if (ag.requer_acao_gerencia || ag.status_agendamento === 'aguardando_alocacao_gerencia') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-black border border-amber-300">
          <Clock className="w-3 h-3 text-amber-800" />
          Em organização
        </span>
      );
    }
    switch (ag.status_agendamento) {
      case 'confirmado':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
            <CheckCircle2 className="w-3 h-3" />
            Confirmado
          </span>
        );
      case 'concluido':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-300">
            Concluído
          </span>
        );
      case 'cancelado':
      case 'nao_compareceu':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-900 border border-rose-300">
            Cancelado
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-black border border-slate-300">
            Agendado
          </span>
        );
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full max-w-2xl max-h-[90vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? 'bg-slate-900 border-slate-700 text-white'
            : 'bg-white border-slate-200 text-black'
        }`}
      >
        {/* Cabeçalho */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${
            isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-emerald-100 border border-emerald-300 text-emerald-900 shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold truncate">Minha Agenda</h3>
              <p className={`text-xs truncate ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                Acompanhe seus horários e etapas em {loja.nome_fantasia}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-black transition cursor-pointer shrink-0"
            aria-label="Fechar Minha Agenda"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Abas Próximos / Histórico */}
        <div className={`px-5 pt-3 pb-2 border-b flex items-center gap-2 shrink-0 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <button
            type="button"
            onClick={() => setAbaAtiva('proximos')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border ${
              abaAtiva === 'proximos'
                ? 'bg-emerald-300 text-black border-emerald-400'
                : 'bg-slate-100 hover:bg-slate-200 text-black border-slate-300'
            }`}
          >
            Próximos ({proximos.length})
          </button>
          <button
            type="button"
            onClick={() => setAbaAtiva('historico')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border ${
              abaAtiva === 'historico'
                ? 'bg-emerald-300 text-black border-emerald-400'
                : 'bg-slate-100 hover:bg-slate-200 text-black border-slate-300'
            }`}
          >
            Histórico ({historico.length})
          </button>
        </div>

        {/* Lista */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {carregando ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
              <span>Carregando seus agendamentos...</span>
            </div>
          ) : listaExibida.length === 0 ? (
            <div className="p-6 rounded-2xl border border-slate-200 bg-slate-50 text-center space-y-1.5 text-black">
              <Calendar className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-bold">
                {abaAtiva === 'proximos'
                  ? 'Nenhum atendimento próximo agendado.'
                  : 'Nenhum atendimento no histórico ainda.'}
              </p>
              <p className="text-xs text-slate-600">
                Quando você contratar um serviço ou combo no catálogo, todos os detalhes aparecerão aqui.
              </p>
            </div>
          ) : (
            listaExibida.map((ag) => {
              const linkWpp = gerarLinkWhatsapp(ag);
              const alocsOrdenadas = [...(ag.alocacoes_equipe || [])].sort(
                (a, b) =>
                  (a.data_execucao || extrairDataExecucaoDeAlocacao(a.data_hora_inicio, ag.data_agendamento)).localeCompare(
                    b.data_execucao || extrairDataExecucaoDeAlocacao(b.data_hora_inicio, ag.data_agendamento)
                  ) ||
                  a.data_hora_inicio.localeCompare(b.data_hora_inicio)
              );

              const gruposDias = Array.from(
                alocsOrdenadas.reduce((acc, al) => {
                  const dt =
                    al.data_execucao ||
                    extrairDataExecucaoDeAlocacao(al.data_hora_inicio, ag.data_agendamento);
                  const arr = acc.get(dt) || [];
                  arr.push(al);
                  acc.set(dt, arr);
                  return acc;
                }, new Map<string, AgendamentoAlocacaoEquipe[]>())
              ).sort(([a], [b]) => a.localeCompare(b));

              return (
                <div
                  key={ag.id}
                  className={`p-4 rounded-2xl border space-y-3 ${
                    isDark ? 'bg-slate-800/70 border-slate-700' : 'bg-white border-slate-200 shadow-xs'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="min-w-0">
                      <h4 className="text-sm font-extrabold truncate">
                        {ag.produto?.nome || 'Serviço Agendado'}
                      </h4>
                      <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 mt-0.5 flex-wrap">
                        {ag.data_evento && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-black border border-emerald-300 text-[11px] font-bold">
                            Evento: {formatarDataPtBr(ag.data_evento)}
                            {ag.hora_evento ? ` às ${String(ag.hora_evento).slice(0, 5)}` : ''}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Calendar className="w-3.5 h-3.5 text-emerald-700" />
                          {ag.data_evento ? 'Início: ' : ''}
                          {formatarDataPtBr(ag.data_agendamento)}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono font-bold text-black dark:text-white">
                          <Clock className="w-3.5 h-3.5 text-emerald-700" />
                          {(ag.hora_inicio || '').slice(0, 5)} – {(ag.hora_fim || '').slice(0, 5)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-500" />
                          {ag.modalidade_local === 'externo' ? 'No seu endereço' : 'Na loja'}
                        </span>
                      </div>
                    </div>
                    {renderBadgeStatus(ag)}
                  </div>

                  {ag.requer_acao_gerencia && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-black text-xs flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
                      <div>
                        <strong className="block">Cronograma em organização pela nossa equipe</strong>
                        <span className="text-[11px] text-slate-800">
                          Nossa coordenação confirmará todos os horários e profissionais pelo WhatsApp em breve.
                        </span>
                      </div>
                    </div>
                  )}

                  {gruposDias.length > 0 ? (
                    <div className="space-y-2 pt-2 border-t border-slate-200">
                      <span className="text-[11px] font-extrabold uppercase tracking-wide flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                        <Users className="w-3.5 h-3.5 text-emerald-700" />
                        Cronograma das Etapas
                      </span>
                      <div className="space-y-1.5">
                        {gruposDias.map(([dt, itensDia]) => (
                          <div key={dt} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-black space-y-1">
                            <div className="text-[11px] font-extrabold">
                              📅 {formatarDataPtBr(dt)}
                            </div>
                            {itensDia.map((al) => (
                              <div
                                key={al.id}
                                className="flex items-center justify-between gap-2 text-xs flex-wrap"
                              >
                                <span className="font-medium">
                                  • {formatarHoraIso(al.data_hora_inicio)}–{formatarHoraIso(al.data_hora_fim)} —{' '}
                                  <strong>{al.etapa?.nome_etapa || 'Etapa'}</strong>
                                </span>
                                <span className="text-[11px] text-slate-700 font-semibold">
                                  {al.profissional?.nome_completo || 'Em definição'}
                                </span>
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    ag.profissional?.nome_completo && (
                      <div className="text-xs flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <User className="w-3.5 h-3.5 text-emerald-700" />
                        <span>
                          Profissional: <strong>{ag.profissional.nome_completo}</strong>
                        </span>
                      </div>
                    )
                  )}

                  {/* Ações do cliente */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
                    {ag.token_confirmacao && abaAtiva === 'proximos' && (
                      <a
                        href={`/confirmar-agendamento/${ag.token_confirmacao}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-bold inline-flex items-center gap-1.5 transition"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Confirmar / Remarcar</span>
                      </a>
                    )}

                    <a
                      href={gerarLinkGoogleCalendar(ag)}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-black border border-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                    >
                      <CalendarPlus className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Google Agenda</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => handleBaixarIcs(ag)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-black border border-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Baixar .ics</span>
                    </button>

                    {linkWpp && (
                      <a
                        href={linkWpp}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-black border border-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Falar no WhatsApp</span>
                      </a>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
