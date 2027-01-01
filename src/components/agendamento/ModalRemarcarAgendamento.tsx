import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  Search,
  User,
  X
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { useFeedbackModal } from '../../contexts/FeedbackContext';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import { agendamentoService, formatarDataPtBr } from '../../services/agendamentoService';
import { logger } from '../../services/loggerService';
import type { AgendamentoServico, SlotHorarioDisponivel } from '../../types/agendamento';
import type { UsuarioLoja } from '../../types';
import { ModalMiniCurriculoProfissional } from './ModalMiniCurriculoProfissional';

export interface ModalRemarcarAgendamentoProps {
  isOpen: boolean;
  onClose: () => void;
  agendamento: AgendamentoServico;
  duracaoMinutos?: number;
  profissionais: UsuarioLoja[];
  onRemarcado: () => void;
}

// [AGENDA-PEDIDOS] Extraído de AgendaServicosLoja.tsx para reutilização direta em Pedidos e na Agenda
export const ModalRemarcarAgendamento: React.FC<ModalRemarcarAgendamentoProps> = ({
  isOpen,
  onClose,
  agendamento,
  duracaoMinutos,
  profissionais,
  onRemarcado
}) => {
  useRegisterOverlay(isOpen, onClose, 'modal-remarcar-agendamento-retaguarda');
  const { isDark } = useTheme();
  const { mostrarAviso, mostrarErro } = useFeedbackModal();

  const [novaData, setNovaData] = useState<string>(agendamento.data_agendamento);
  const [profissionalId, setProfissionalId] = useState<string>(agendamento.profissional_id || '');
  const [motivo, setMotivo] = useState<string>('');

  const [slotsDisponiveis, setSlotsDisponiveis] = useState<SlotHorarioDisponivel[]>([]);
  const [slotSelecionado, setSlotSelecionado] = useState<SlotHorarioDisponivel | null>(null);
  const [carregandoSlots, setCarregandoSlots] = useState<boolean>(false);
  const [salvando, setSalvando] = useState<boolean>(false);
  const [profissionalCurriculo, setProfissionalCurriculo] = useState<UsuarioLoja | null>(null);
  const [buscaProfissionalRemarcar, setBuscaProfissionalRemarcar] = useState<string>('');

  useEffect(() => {
    setNovaData(agendamento.data_agendamento);
    setProfissionalId(agendamento.profissional_id || '');
    setMotivo('');
    setBuscaProfissionalRemarcar('');
  }, [isOpen, agendamento.id, agendamento.data_agendamento, agendamento.profissional_id]);

  const profissionaisFiltrados = useMemo(() => {
    const normalizar = (texto: string) =>
      texto
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();

    const termo = normalizar(buscaProfissionalRemarcar);
    if (!termo) return profissionais;

    return profissionais.filter((p) => {
      const nome = normalizar(p.nome_completo || '');
      const especialidade = normalizar(p.especialidade_cargo || '');
      return nome.includes(termo) || especialidade.includes(termo);
    });
  }, [profissionais, buscaProfissionalRemarcar]);

  useEffect(() => {
    if (!agendamento.loja_id || !agendamento.produto_id || !profissionalId || !novaData) return;

    let ativo = true;
    setCarregandoSlots(true);
    setSlotSelecionado(null);

    agendamentoService
      .calcularSlotsDisponiveis(
        agendamento.loja_id,
        agendamento.produto_id,
        profissionalId,
        novaData,
        duracaoMinutos || agendamento.duracao_minutos || 30,
        agendamento.id
      )
      .then((slots) => {
        if (ativo) setSlotsDisponiveis(slots);
      })
      .catch((err) => {
        logger.warn(
          'ModalRemarcarAgendamento',
          'calcular_slots_remarcacao',
          err instanceof Error ? err.message : String(err),
          { loja_id: agendamento.loja_id }
        );
      })
      .finally(() => {
        if (ativo) setCarregandoSlots(false);
      });

    return () => {
      ativo = false;
    };
  }, [agendamento, duracaoMinutos, profissionalId, novaData]);

  const handleConfirmarRemarcacao = async () => {
    if (!slotSelecionado) {
      mostrarAviso('Selecione o novo horário disponível.');
      return;
    }

    setSalvando(true);
    try {
      await agendamentoService.remarcarAgendamento(
        agendamento.loja_id,
        agendamento.id,
        novaData,
        slotSelecionado.hora_inicio,
        profissionalId,
        motivo.trim() || undefined
      );
      onRemarcado();
    } catch (err: unknown) {
      logger.error('ModalRemarcarAgendamento', 'remarcar_agendamento', err, {
        loja_id: agendamento.loja_id
      });
      const errMsg = err instanceof Error ? err.message : 'Falha ao remarcar horário.';
      mostrarErro(errMsg);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-in fade-in">
      <div
        className={`w-full max-w-md max-h-[92vh] rounded-3xl border flex flex-col shadow-2xl overflow-hidden ${
          isDark
            ? 'bg-[#0F172A] border-slate-700 text-white'
            : 'bg-white border-slate-300 text-slate-900'
        }`}
      >
        <div className="p-4 border-b border-slate-700/60 flex items-center justify-between shrink-0">
          <h3 className="font-bold text-sm sm:text-base flex items-center gap-2 text-emerald-400">
            <Clock className="w-5 h-5" />
            Remarcar Horário do Atendimento
          </h3>
          <button
            type="button"
            onClick={onClose}
            className={`hubi-btn-close-x p-1.5 rounded-xl border transition cursor-pointer ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {/* [RESUMO-AGENDAMENTO-ATUAL] Card compacto com resumo completo do atendimento atual */}
          {(() => {
            const nomeProfissionalAtual =
              agendamento.profissional?.nome_completo ||
              profissionais.find((p) => p.id === agendamento.profissional_id)?.nome_completo ||
              'Não definido';
            const dataAtualFmt = agendamento.data_agendamento
              ? formatarDataPtBr(agendamento.data_agendamento)
              : 'Data não definida';
            const horaIniFmt = agendamento.hora_inicio
              ? String(agendamento.hora_inicio).slice(0, 5)
              : '';
            const horaFimFmt = agendamento.hora_fim
              ? String(agendamento.hora_fim).slice(0, 5)
              : '';
            const dataHorarioAtualFmt = horaIniFmt
              ? horaFimFmt
                ? `${dataAtualFmt} • ${horaIniFmt} às ${horaFimFmt}`
                : `${dataAtualFmt} às ${horaIniFmt}`
              : dataAtualFmt;

            return (
              <div
                className={`rounded-2xl border p-3 sm:p-3.5 space-y-1.5 text-xs ${
                  isDark
                    ? 'bg-slate-900/80 border-slate-700/80 text-slate-300'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <div
                  className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 mb-1 ${
                    isDark ? 'text-emerald-400' : 'text-emerald-700'
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span>Agendamento Atual</span>
                </div>
                <div className="flex items-start gap-1.5">
                  <span className="shrink-0">Cliente:</span>
                  <strong className={isDark ? 'text-white' : 'text-slate-900'}>
                    {agendamento.cliente_nome || 'Cliente'}
                  </strong>
                </div>
                <div className="flex items-start gap-1.5">
                  <span className="shrink-0">Serviço:</span>
                  <strong className={isDark ? 'text-white' : 'text-slate-900'}>
                    {agendamento.produto?.nome || 'Serviço'}
                  </strong>
                </div>
                <div className="flex items-center gap-1.5">
                  <User className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
                  <span className="shrink-0">Profissional atual:</span>
                  <strong className={`truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {nomeProfissionalAtual}
                  </strong>
                </div>
                <div className="flex items-center gap-1.5">
                  <Clock className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
                  <span className="shrink-0">Data e horário atual:</span>
                  <strong className={isDark ? 'text-emerald-300' : 'text-emerald-800'}>
                    {dataHorarioAtualFmt}
                  </strong>
                </div>
              </div>
            );
          })()}

          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <label
                htmlFor="busca-profissional-remarcar"
                className="text-xs font-bold whitespace-nowrap"
              >
                2. Com qual profissional?
              </label>
              <div className="relative w-44 sm:w-56">
                <Search
                  className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                />
                <input
                  id="busca-profissional-remarcar"
                  type="text"
                  value={buscaProfissionalRemarcar}
                  onChange={(e) => setBuscaProfissionalRemarcar(e.target.value)}
                  placeholder="Buscar nome..."
                  className={`w-full pl-7 pr-7 py-1 text-xs rounded-lg border focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition ${
                    isDark
                      ? 'bg-slate-900 border-slate-700 text-white placeholder:text-slate-500'
                      : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                  }`}
                />
                {buscaProfissionalRemarcar && (
                  <button
                    type="button"
                    onClick={() => setBuscaProfissionalRemarcar('')}
                    aria-label="Limpar busca de profissional"
                    className={`absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded transition cursor-pointer ${
                      isDark
                        ? 'text-slate-400 hover:text-white'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 max-h-40 overflow-y-auto pr-0.5">
              {profissionaisFiltrados.length === 0 && buscaProfissionalRemarcar.trim() ? (
                <div
                  className={`py-4 px-3 text-center text-xs rounded-2xl border ${
                    isDark
                      ? 'border-slate-800 bg-slate-900/50 text-slate-400'
                      : 'border-slate-200 bg-slate-50 text-slate-600'
                  }`}
                >
                  Nenhum profissional encontrado para &ldquo;{buscaProfissionalRemarcar.trim()}&rdquo;
                </div>
              ) : (
                profissionaisFiltrados.map((p) => {
                  const isSel = p.id === profissionalId;
                  const iniciais = (p.nome_completo || 'PR')
                    .split(' ')
                    .filter(Boolean)
                    .map((n) => n[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase();
                  const temCurriculoAprovado =
                    Boolean(p.mini_curriculo?.trim()) && p.curriculo_aprovado === true;

                  return (
                    <div
                      key={p.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setProfissionalId(p.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setProfissionalId(p.id);
                        }
                      }}
                      className={`p-2.5 rounded-2xl border text-left transition cursor-pointer flex items-center gap-3 ${
                        isSel
                          ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/30'
                          : isDark
                          ? 'border-slate-800 bg-slate-900/70 hover:bg-slate-800'
                          : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                      }`}
                    >
                      <div
                        className={`w-14 h-14 rounded-xl font-black text-sm flex items-center justify-center shrink-0 border overflow-hidden ${
                          isSel
                            ? 'bg-emerald-600 text-white border-emerald-500'
                            : isDark
                            ? 'bg-slate-800 border-slate-700 text-slate-200'
                            : 'bg-white border-slate-300 text-slate-700'
                        }`}
                      >
                        {p.url_foto ? (
                          <img
                            src={p.url_foto}
                            alt={p.nome_completo}
                            className="w-full h-full object-cover object-top"
                          />
                        ) : (
                          iniciais
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold truncate">{p.nome_completo}</span>
                          {temCurriculoAprovado && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setProfissionalCurriculo(p);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 hover:bg-slate-300 text-black border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white dark:border-slate-700 transition cursor-pointer"
                            >
                              <Info className="w-3 h-3" />
                              <span>Ver currículo</span>
                            </button>
                          )}
                        </div>
                        {p.especialidade_cargo && (
                          <span className="text-[11px] text-slate-400 truncate block">
                            {p.especialidade_cargo}
                          </span>
                        )}
                      </div>
                      {isSel && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div>
            <label className="text-xs font-bold block mb-1">Nova Data:</label>
            <input
              type="date"
              value={novaData}
              onChange={(e) => setNovaData(e.target.value)}
              className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-emerald-500 cursor-pointer ${
                isDark
                  ? 'bg-slate-900 border-slate-700 text-white'
                  : 'bg-white border-slate-300 text-slate-900'
              }`}
            />
          </div>

          <div>
            <label className="text-xs font-bold block mb-1.5">Novo Horário Disponível:</label>
            {carregandoSlots ? (
              <div className="py-6 text-center text-xs text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin mx-auto mb-1 text-emerald-500" />
                Buscando horários disponíveis...
              </div>
            ) : slotsDisponiveis.length === 0 ? (
              <div className="py-4 text-center text-xs text-amber-500">
                Nenhum horário livre para esta data.
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 max-h-40 overflow-y-auto p-1">
                {slotsDisponiveis.map((slot) => {
                  const isSel = slotSelecionado?.hora_inicio === slot.hora_inicio;
                  return (
                    <button
                      key={slot.hora_inicio}
                      type="button"
                      disabled={!slot.disponivel}
                      onClick={() => setSlotSelecionado(slot)}
                      className={`p-2 rounded-xl border text-xs font-bold transition flex flex-col items-center justify-center cursor-pointer ${
                        !slot.disponivel
                          ? 'opacity-30 cursor-not-allowed bg-slate-900/40 border-slate-800 text-slate-500 line-through'
                          : isSel
                          ? 'bg-emerald-600 text-white border-emerald-500'
                          : isDark
                          ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-300 text-slate-800'
                      }`}
                    >
                      <span>{slot.hora_inicio}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="text-xs font-bold block mb-1">Motivo da Remarcação (opcional):</label>
            <input
              type="text"
              placeholder="Ex: Pedido pelo cliente por WhatsApp"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-emerald-500 ${
                isDark
                  ? 'bg-slate-900 border-slate-700 text-white'
                  : 'bg-white border-slate-300 text-slate-900'
              }`}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-700/60">
            <button
              type="button"
              onClick={onClose}
              className="hubi-btn-neutral px-4 py-2 rounded-xl text-xs font-bold text-slate-400 hover:text-white transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={salvando || !slotSelecionado}
              onClick={handleConfirmarRemarcacao}
              className="hubi-btn-cta px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-40"
            >
              {salvando ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>Salvar Novo Horário</span>
            </button>
          </div>
        </div>
      </div>

      <ModalMiniCurriculoProfissional
        isOpen={Boolean(profissionalCurriculo)}
        onClose={() => setProfissionalCurriculo(null)}
        profissional={profissionalCurriculo}
        onSelecionar={(prof) => setProfissionalId(prof.id)}
      />
    </div>
  );
};
