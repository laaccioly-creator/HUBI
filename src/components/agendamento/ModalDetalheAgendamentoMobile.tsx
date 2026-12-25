import React, { useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Building2,
  Calendar as CalendarIcon,
  CalendarClock,
  CheckCircle2,
  CheckCheck,
  Clock,
  DollarSign,
  Home,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  PlayCircle,
  Receipt,
  User,
  Users
} from 'lucide-react';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import { formatarDataPtBr, isAgendamentoAtrasado } from '../../services/agendamentoService';
import type { AgendamentoServico, StatusAgendamento } from '../../types/agendamento';

type AbaDetalheMobile = 'detalhes' | 'cliente' | 'pedido' | 'acoes';

export interface ModalDetalheAgendamentoMobileProps {
  agendamento: AgendamentoServico | null;
  onClose: () => void;
  isDark: boolean;
  duracaoTotalMinutos: number;
  precisaAcaoGerencia: boolean;
  podeResolverEquipeGerencia: boolean;
  pagamentoPendente: boolean;
  processandoAcao: boolean;
  enviandoWpp: boolean;
  carregandoRecibo: boolean;
  badgeStatusNode: React.ReactNode;
  onAlterarStatus: (agendamentoId: string, novoStatus: StatusAgendamento) => void;
  onDispararWhatsApp: (agendamento: AgendamentoServico, tipo: 'confirmacao_criacao' | 'lembrete') => void;
  onRemarcar: (agendamento: AgendamentoServico) => void;
  onGerenciarCombo: (agendamento: AgendamentoServico) => void;
  onResolverEquipe: (agendamento: AgendamentoServico) => void;
  onAbrirRecibo: (agendamento: AgendamentoServico) => void;
  onAbrirEndereco: (agendamento: AgendamentoServico) => void;
  onCancelar: (agendamento: AgendamentoServico) => void;
  onAbrirCliente?: (clienteId: string) => void;
}

const formatarDuracaoHumana = (minutos: number): string => {
  const m = Math.max(0, Math.round(minutos));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest}min`;
  if (rest === 0) return `${h}h`;
  return `${h}h ${rest}min`;
};

const formatarMoeda = (valor: number): string =>
  `R$ ${Number(valor || 0).toFixed(2).replace('.', ',')}`;

export const ModalDetalheAgendamentoMobile: React.FC<ModalDetalheAgendamentoMobileProps> = ({
  agendamento,
  onClose,
  isDark,
  duracaoTotalMinutos,
  precisaAcaoGerencia,
  podeResolverEquipeGerencia,
  pagamentoPendente,
  processandoAcao,
  enviandoWpp,
  carregandoRecibo,
  badgeStatusNode,
  onAlterarStatus,
  onDispararWhatsApp,
  onRemarcar,
  onGerenciarCombo,
  onResolverEquipe,
  onAbrirRecibo,
  onAbrirEndereco,
  onCancelar,
  onAbrirCliente
}) => {
  const [abaAtiva, setAbaAtiva] = useState<AbaDetalheMobile>('detalhes');

  useRegisterOverlay(Boolean(agendamento), onClose, 'modal-detalhe-agendamento-mobile', 'modal');

  if (!agendamento) return null;

  const atrasado = isAgendamentoAtrasado(agendamento);
  const modalidade = agendamento.modalidade_local as string;
  const isExterno = modalidade === 'externo' || modalidade === 'domicilio';
  const finalizadoOuCancelado =
    agendamento.status_agendamento === 'cancelado' ||
    agendamento.status_agendamento === 'concluido' ||
    agendamento.status_agendamento === 'nao_compareceu';
  const alocsCombo = agendamento.alocacoes_equipe || [];
  const ehEquipeCombo = agendamento.modo_atendimento === 'equipe' && alocsCombo.length > 0;
  const isComboOuEquipe = Boolean(
    ehEquipeCombo ||
      agendamento.combo_multi_dias ||
      agendamento.modo_atendimento === 'equipe' ||
      agendamento.produto?.eh_combo
  );
  const podeRemarcarOuRefazerCombo =
    !finalizadoOuCancelado &&
    (isComboOuEquipe ? !precisaAcaoGerencia && podeResolverEquipeGerencia : true);

  const pedido = agendamento.pedido;
  const statusPagamentoPedido = String(pedido?.status_pagamento || '').toLowerCase();
  const pedidoPago = Boolean(agendamento.pedido_id && statusPagamentoPedido === 'pago');
  const valorServico = Number(agendamento.produto?.preco_venda_varejo || 0);
  const valorTotalPedido = Number(pedido?.valor_total || 0);
  const valorPagoPedido = Number(pedido?.valor_pago || 0);
  const saldoDevedorPedido = Number(pedido?.saldo_devedor || 0);
  const itensFisicos = agendamento.itens_fisicos_levar || [];
  const telefoneLimpo = String(agendamento.cliente_whatsapp || '').replace(/\D/g, '');

  const cardCls = isDark
    ? 'bg-[#05080f] border-slate-800 text-white'
    : 'bg-white border-slate-200 text-slate-900';

  const abas: Array<{ id: AbaDetalheMobile; label: string }> = [
    { id: 'detalhes', label: 'DETALHES' },
    { id: 'cliente', label: 'CLIENTE' },
    { id: 'pedido', label: 'PEDIDO' },
    { id: 'acoes', label: 'AÇÕES' }
  ];

  return (
    <div
      className={`fixed inset-0 z-[90] flex flex-col md:hidden ${
        isDark ? 'bg-[#0B0F17] text-white' : 'bg-slate-50 text-slate-900'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="Detalhes do agendamento"
    >
      {/* Topo fixo com Voltar */}
      <header
        className={`shrink-0 px-3 py-3 border-b flex items-center gap-2.5 ${
          isDark ? 'bg-[#05080f] border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <button
          type="button"
          onClick={onClose}
          className={`p-2 rounded-xl border transition cursor-pointer shrink-0 ${
            isDark
              ? 'bg-[#0B0F17] border-slate-800 text-white hover:bg-slate-900'
              : 'bg-slate-50 border-slate-200 text-slate-900 hover:bg-slate-100'
          }`}
          aria-label="Voltar para a agenda"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-black truncate leading-tight">
            {agendamento.produto?.nome || 'Serviço Agendado'}
          </h2>
          <p className={`text-[11px] font-semibold truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            {formatarDataPtBr(agendamento.data_agendamento)} • {(agendamento.hora_inicio || '').slice(0, 5)}–
            {(agendamento.hora_fim || '').slice(0, 5)}
          </p>
        </div>

        <div className="shrink-0">{badgeStatusNode}</div>
      </header>

      {/* Abas horizontais no padrão ClientePerfilMobile */}
      <nav
        className={`shrink-0 px-3 py-2 border-b flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          isDark ? 'bg-[#05080f] border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        {abas.map((aba) => {
          const ativa = abaAtiva === aba.id;
          return (
            <button
              key={aba.id}
              type="button"
              onClick={() => setAbaAtiva(aba.id)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold tracking-wide whitespace-nowrap shrink-0 border transition cursor-pointer ${
                ativa
                  ? isDark
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-emerald-300 text-black border-emerald-400'
                  : isDark
                  ? 'bg-transparent text-slate-400 border-transparent hover:text-white'
                  : 'bg-transparent text-slate-600 border-transparent hover:text-slate-900'
              }`}
            >
              {aba.label}
            </button>
          );
        })}
      </nav>

      {/* Conteúdo rolável da aba ativa */}
      <main className="flex-1 min-h-0 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3 space-y-3 pb-8">
        {abaAtiva === 'detalhes' && (
          <>
            <div className={`rounded-2xl border p-4 space-y-3 ${cardCls}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Serviço
                  </span>
                  <h3 className="text-base font-black leading-snug">
                    {agendamento.produto?.nome || 'Serviço Agendado'}
                  </h3>
                </div>
                {ehEquipeCombo && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-900 border border-slate-200 shrink-0">
                    <Users className="w-3 h-3" />
                    Combo ({alocsCombo.length})
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className={`rounded-xl p-2.5 border ${isDark ? 'bg-[#0B0F17] border-slate-800' : 'bg-slate-50 border-slate-200/80'}`}>
                  <span className={`text-[10px] font-bold uppercase block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Data e Horário
                  </span>
                  <span className="font-extrabold inline-flex items-center gap-1 mt-0.5">
                    <CalendarIcon className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    {formatarDataPtBr(agendamento.data_agendamento)}
                  </span>
                  <span className={`block text-[11px] font-semibold mt-0.5 ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                    {(agendamento.hora_inicio || '').slice(0, 5)} às {(agendamento.hora_fim || '').slice(0, 5)}
                  </span>
                </div>

                <div className={`rounded-xl p-2.5 border ${isDark ? 'bg-[#0B0F17] border-slate-800' : 'bg-slate-50 border-slate-200/80'}`}>
                  <span className={`text-[10px] font-bold uppercase block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Duração
                  </span>
                  <span className="font-extrabold inline-flex items-center gap-1 mt-0.5">
                    <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    {formatarDuracaoHumana(duracaoTotalMinutos)}
                  </span>
                  <span className={`block text-[11px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    ({duracaoTotalMinutos} min)
                  </span>
                </div>
              </div>

              <div className={`rounded-xl p-3 border space-y-1 ${isDark ? 'bg-[#0B0F17] border-slate-800' : 'bg-slate-50 border-slate-200/80'}`}>
                <span className={`text-[10px] font-bold uppercase block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Local de Atendimento
                </span>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold inline-flex items-center gap-1.5">
                    {isExterno ? (
                      <>
                        <Home className="w-4 h-4 text-amber-500 shrink-0" />
                        Em Domicílio
                      </>
                    ) : (
                      <>
                        <Building2 className="w-4 h-4 text-slate-500 shrink-0" />
                        Na Loja
                      </>
                    )}
                  </span>
                  {isExterno && (
                    <button
                      type="button"
                      onClick={() => onAbrirEndereco(agendamento)}
                      className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      Ver mapa
                    </button>
                  )}
                </div>
                {isExterno && agendamento.endereco_prestacao_snapshot && (
                  <p className={`text-xs leading-snug ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    {agendamento.endereco_prestacao_snapshot}
                  </p>
                )}
              </div>

              <div className={`rounded-xl p-3 border space-y-1.5 ${isDark ? 'bg-[#0B0F17] border-slate-800' : 'bg-slate-50 border-slate-200/80'}`}>
                <span className={`text-[10px] font-bold uppercase block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Profissional Alocado
                </span>
                {ehEquipeCombo ? (
                  <div className="space-y-1.5">
                    {alocsCombo.map((al) => (
                      <div key={al.id} className="text-xs flex items-center justify-between gap-2">
                        <span className="font-semibold truncate">
                          {al.etapa?.nome_etapa || 'Etapa'}
                        </span>
                        <span className={`truncate ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                          {al.profissional?.nome_completo || 'Não definido'}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-slate-500 shrink-0" />
                    <span className="text-xs font-bold">
                      {agendamento.profissional?.nome_completo || 'Não informado'}
                    </span>
                    {agendamento.profissional?.especialidade_cargo && (
                      <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        ({agendamento.profissional.especialidade_cargo})
                      </span>
                    )}
                  </div>
                )}
              </div>

              {agendamento.observacoes && (
                <div className={`rounded-xl p-3 border ${isDark ? 'bg-[#0B0F17] border-slate-800' : 'bg-slate-50 border-slate-200/80'}`}>
                  <span className={`text-[10px] font-bold uppercase block mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Observações
                  </span>
                  <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    {agendamento.observacoes}
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={enviandoWpp || agendamento.status_agendamento === 'cancelado'}
              onClick={() =>
                onDispararWhatsApp(
                  agendamento,
                  agendamento.status_agendamento === 'agendado' ? 'confirmacao_criacao' : 'lembrete'
                )
              }
              className="w-full h-11 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
            >
              {enviandoWpp ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageCircle className="w-4 h-4" />}
              <span>
                {agendamento.status_agendamento === 'agendado'
                  ? 'Cobrar Confirmação no WhatsApp'
                  : 'Enviar Lembrete no WhatsApp'}
              </span>
            </button>
          </>
        )}

        {abaAtiva === 'cliente' && (
          <div className={`rounded-2xl border p-4 space-y-3 ${cardCls}`}>
            <div>
              <span className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Cliente
              </span>
              <h3 className="text-base font-black">{agendamento.cliente_nome}</h3>
            </div>

            <div className={`rounded-xl p-3 border flex items-center justify-between gap-2 ${isDark ? 'bg-[#0B0F17] border-slate-800' : 'bg-slate-50 border-slate-200/80'}`}>
              <div className="min-w-0">
                <span className={`text-[10px] font-bold uppercase block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  WhatsApp
                </span>
                <span className="text-sm font-bold">{agendamento.cliente_whatsapp || 'Não informado'}</span>
              </div>
              {telefoneLimpo && (
                <a
                  href={`tel:${telefoneLimpo}`}
                  className={`p-2 rounded-xl border ${isDark ? 'border-slate-700 text-slate-200' : 'border-slate-300 text-slate-700'}`}
                  aria-label="Ligar para o cliente"
                >
                  <Phone className="w-4 h-4" />
                </a>
              )}
            </div>

            {isExterno && (
              <div className={`rounded-xl p-3 border space-y-1.5 ${isDark ? 'bg-[#0B0F17] border-slate-800' : 'bg-slate-50 border-slate-200/80'}`}>
                <span className={`text-[10px] font-bold uppercase block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Endereço de Domicílio
                </span>
                <p className={`text-xs ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  {agendamento.endereco_prestacao_snapshot || 'Endereço não informado.'}
                </p>
                <button
                  type="button"
                  onClick={() => onAbrirEndereco(agendamento)}
                  className="text-xs font-bold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  Abrir mapa / detalhes do endereço
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2 pt-1">
              <button
                type="button"
                disabled={enviandoWpp || agendamento.status_agendamento === 'cancelado'}
                onClick={() => onDispararWhatsApp(agendamento, 'lembrete')}
                className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Chamar no WhatsApp</span>
              </button>

              {agendamento.cliente_id && onAbrirCliente && (
                <button
                  type="button"
                  onClick={() => onAbrirCliente(agendamento.cliente_id!)}
                  className={`w-full h-11 rounded-xl border font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer ${
                    isDark ? 'border-slate-700 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-900'
                  }`}
                >
                  <User className="w-4 h-4" />
                  <span>Abrir Clientes / Histórico</span>
                </button>
              )}
            </div>
          </div>
        )}

        {abaAtiva === 'pedido' && (
          <div className="space-y-3">
            <div className={`rounded-2xl border p-4 space-y-3 ${cardCls}`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Resumo Financeiro
                  </span>
                  {pedido?.numero_pedido ? (
                    <h3 className="text-sm font-black">Pedido #{pedido.numero_pedido}</h3>
                  ) : (
                    <h3 className="text-sm font-black">Agendamento Avulso</h3>
                  )}
                </div>

                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                    pedidoPago
                      ? isDark
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : pagamentoPendente
                      ? isDark
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        : 'bg-amber-50 text-amber-900 border-amber-300'
                      : isDark
                      ? 'bg-slate-800 text-slate-300 border-slate-700'
                      : 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {pedidoPago ? (
                    <>
                      <CheckCircle2 className="w-3 h-3" />
                      Pago
                    </>
                  ) : pagamentoPendente ? (
                    <>
                      <DollarSign className="w-3 h-3" />
                      Aguardando pgto
                    </>
                  ) : (
                    'Sem cobrança vinculada'
                  )}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                {valorServico > 0 && (
                  <div className="flex items-center justify-between">
                    <span className={isDark ? 'text-slate-400' : 'text-slate-600'}>Valor do Serviço</span>
                    <span className="font-bold">{formatarMoeda(valorServico)}</span>
                  </div>
                )}
                {isExterno && valorTotalPedido > valorServico && valorServico > 0 && itensFisicos.length === 0 && (
                  <div className="flex items-center justify-between">
                    <span className={isDark ? 'text-slate-400' : 'text-slate-600'}>Taxa de Domicílio / Adicional</span>
                    <span className="font-bold">{formatarMoeda(valorTotalPedido - valorServico)}</span>
                  </div>
                )}
                {valorTotalPedido > 0 && (
                  <div className={`flex items-center justify-between pt-2 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                    <span className="font-bold">Total do Pedido</span>
                    <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                      {formatarMoeda(valorTotalPedido)}
                    </span>
                  </div>
                )}
                {valorPagoPedido > 0 && (
                  <div className="flex items-center justify-between">
                    <span className={isDark ? 'text-slate-400' : 'text-slate-600'}>Valor Pago</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {formatarMoeda(valorPagoPedido)}
                    </span>
                  </div>
                )}
                {saldoDevedorPedido > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-amber-700 dark:text-amber-400">Saldo Pendente</span>
                    <span className="font-black text-amber-700 dark:text-amber-400">
                      {formatarMoeda(saldoDevedorPedido)}
                    </span>
                  </div>
                )}
              </div>

              {agendamento.pedido_id && (
                <button
                  type="button"
                  disabled={carregandoRecibo}
                  onClick={() => onAbrirRecibo(agendamento)}
                  className={`w-full h-10 rounded-xl border font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
                    isDark ? 'border-slate-700 bg-slate-900 text-white' : 'border-slate-300 bg-slate-50 text-slate-900'
                  }`}
                >
                  {carregandoRecibo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Receipt className="w-4 h-4" />}
                  <span>Ver Recibo / Cobrança</span>
                </button>
              )}
            </div>

            {itensFisicos.length > 0 && (
              <div className={`rounded-2xl border p-4 space-y-2.5 ${cardCls}`}>
                <div className="flex items-center gap-2">
                  <Package className="w-4 h-4 text-amber-500 shrink-0" />
                  <h4 className="text-xs font-black uppercase tracking-wider">
                    Produtos para Entregar Junto
                  </h4>
                </div>
                <div className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-100'}`}>
                  {itensFisicos.map((prod, idx) => (
                    <div key={idx} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-bold block truncate">{prod.nome_produto}</span>
                        {prod.rotulo_variacao && (
                          <span className={`text-[11px] block truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {prod.rotulo_variacao}
                          </span>
                        )}
                      </div>
                      <span className="font-black px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 shrink-0">
                        {prod.quantidade}x
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {abaAtiva === 'acoes' && (
          <div className={`rounded-2xl border p-4 space-y-2.5 ${cardCls}`}>
            {precisaAcaoGerencia && !finalizadoOuCancelado && podeResolverEquipeGerencia && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (ehEquipeCombo) {
                    onGerenciarCombo(agendamento);
                  } else {
                    onResolverEquipe(agendamento);
                  }
                }}
                className="w-full h-12 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Users className="w-4 h-4" />
                <span>{ehEquipeCombo ? 'Organizar Agenda do Combo' : 'Definir Profissionais'}</span>
              </button>
            )}

            {(agendamento.status_agendamento === 'agendado' || agendamento.status_agendamento === 'confirmado') &&
              !precisaAcaoGerencia && (
                <>
                  <button
                    type="button"
                    disabled={processandoAcao}
                    onClick={() => onAlterarStatus(agendamento.id, 'em_atendimento')}
                    className={`w-full h-12 rounded-xl font-bold text-xs inline-flex items-center justify-center gap-2 border cursor-pointer disabled:opacity-50 ${
                      isDark
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-400'
                        : 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400'
                    }`}
                  >
                    {processandoAcao ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
                    <span>Iniciar Atendimento</span>
                  </button>

                  {atrasado && (
                    <button
                      type="button"
                      disabled={processandoAcao}
                      onClick={() => onAlterarStatus(agendamento.id, 'concluido')}
                      className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCheck className="w-4 h-4" />
                      <span>Concluir Retroativamente</span>
                    </button>
                  )}
                </>
              )}

            {agendamento.status_agendamento === 'em_atendimento' && (
              <button
                type="button"
                disabled={processandoAcao}
                onClick={() => onAlterarStatus(agendamento.id, 'concluido')}
                className={`w-full h-12 rounded-xl font-bold text-xs inline-flex items-center justify-center gap-2 border cursor-pointer disabled:opacity-50 ${
                  isDark
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-400'
                    : 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400'
                }`}
              >
                {processandoAcao ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCheck className="w-4 h-4" />}
                <span>Concluir Atendimento</span>
              </button>
            )}

            {podeRemarcarOuRefazerCombo && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (isComboOuEquipe) {
                    onGerenciarCombo(agendamento);
                  } else {
                    onRemarcar(agendamento);
                  }
                }}
                className={`w-full h-12 rounded-xl border font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer ${
                  isDark ? 'border-slate-700 bg-slate-900 text-white' : 'border-slate-300 bg-slate-50 text-slate-900'
                }`}
              >
                <CalendarClock className="w-4 h-4" />
                <span>{isComboOuEquipe ? 'Gerenciar Equipe / Combo' : 'Remarcar Horário'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={enviandoWpp || agendamento.status_agendamento === 'cancelado'}
              onClick={() =>
                onDispararWhatsApp(
                  agendamento,
                  agendamento.status_agendamento === 'agendado' ? 'confirmacao_criacao' : 'lembrete'
                )
              }
              className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Lembrete WhatsApp</span>
            </button>

            {agendamento.pedido_id && (
              <button
                type="button"
                disabled={carregandoRecibo}
                onClick={() => onAbrirRecibo(agendamento)}
                className={`w-full h-12 rounded-xl border font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
                  isDark ? 'border-slate-700 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-900'
                }`}
              >
                <Receipt className="w-4 h-4" />
                <span>Cobrar / Ver Recibo</span>
              </button>
            )}

            {!finalizadoOuCancelado && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCancelar(agendamento);
                }}
                className={`w-full h-12 rounded-xl border font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer ${
                  isDark
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                    : 'border-rose-200 bg-rose-50 text-rose-700'
                }`}
              >
                <Ban className="w-4 h-4" />
                <span>Cancelar / Não compareceu</span>
              </button>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
