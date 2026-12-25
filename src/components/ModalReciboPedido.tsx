import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Store,
  Printer,
  Edit,
  Loader2,
  Download,
  Copy,
  Calendar,
  Clock,
  User
} from 'lucide-react';
import { Pedido, Loja, ItemPedido, Cliente } from '../types';
import { supabase } from '../lib/supabase';
import {
  formatarDataRecibo,
  formatarDataHoraCurtaRecibo,
  obterDadosPagamentoRecibo,
  obterInfoEntregaRecibo,
  PrintService
} from '../services/printService';
import { ReceiptPdfService } from '../services/receiptPdfService';
import { obterInfoVencimentoFiado } from '../utils/statusPedidoUtils';
import {
  AgendamentoReciboInput,
  resolverDadosReciboPedido
} from '../utils/reciboServicoHelper';
import { filtrarAgendamentosVigentesDoPedido } from '../services/agendamentoService';
import { formatarDataLocal } from '../utils/dateTime';
import { useTheme } from '../contexts/ThemeContext';

export interface ModalReciboPedidoProps {
  isOpen: boolean;
  onClose: () => void;
  pedido: Pedido | null;
  loja?: Loja | null;
  lojaId?: string;
  onEditarRecibo?: () => void;
}

export const ModalReciboPedido: React.FC<ModalReciboPedidoProps> = ({
  isOpen,
  onClose,
  pedido,
  loja: lojaProp,
  lojaId,
  onEditarRecibo
}) => {
  const { tema } = useTheme();
  const isDark = tema === 'dark';
  const [pedidoCompleto, setPedidoCompleto] = useState<Pedido | null>(null);
  const [lojaCompleta, setLojaCompleta] = useState<Loja | null>(lojaProp || null);
  const [agendamentosServico, setAgendamentosServico] = useState<AgendamentoReciboInput[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [baixandoPdf, setBaixandoPdf] = useState<boolean>(false);
  const [copiado, setCopiado] = useState<boolean>(false);
  const reciboRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let ativo = true;

    async function carregarDetalhes() {
      if (!isOpen || !pedido) {
        setPedidoCompleto(null);
        setAgendamentosServico([]);
        return;
      }

      setPedidoCompleto(pedido);
      setCarregando(true);

      try {
        const idLojaAlvo = lojaProp?.id || pedido.loja_id || lojaId;

        const [itensRes, pagRes, entregaRes, lojaRes, agendamentoRes, clienteRes, clienteEndRes] = await Promise.allSettled([
          !pedido.itens || pedido.itens.length === 0
            ? supabase.from('itens_pedido').select('*').eq('pedido_id', pedido.id)
            : Promise.resolve({ data: pedido.itens }),
          !pedido.pagamentos || pedido.pagamentos.length === 0
            ? supabase.from('pagamentos_pedido').select('*, forma_pagamento:formas_pagamento(*)').eq('pedido_id', pedido.id)
            : Promise.resolve({ data: pedido.pagamentos }),
          supabase.from('pedido_entregas').select('*').eq('pedido_id', pedido.id),
          !lojaProp && idLojaAlvo
            ? supabase.from('lojas').select('*').eq('id', idLojaAlvo).maybeSingle()
            : Promise.resolve({ data: lojaProp || null }),
          (idLojaAlvo
            ? supabase
                .from('agendamentos_servicos')
                .select('*, produto:produtos(nome), profissional:usuarios_loja!agendamentos_servicos_profissional_id_fkey(nome_completo)')
                .eq('loja_id', idLojaAlvo)
                .eq('pedido_id', pedido.id)
                .neq('status_agendamento', 'cancelado')
                .order('atualizado_em', { ascending: false })
                .order('criado_em', { ascending: false })
            : supabase
                .from('agendamentos_servicos')
                .select('*, produto:produtos(nome), profissional:usuarios_loja!agendamentos_servicos_profissional_id_fkey(nome_completo)')
                .eq('pedido_id', pedido.id)
                .neq('status_agendamento', 'cancelado')
                .order('atualizado_em', { ascending: false })
                .order('criado_em', { ascending: false })
          ),
          pedido.cliente_id && (!pedido.cliente || !pedido.cliente.endereco_logradouro)
            ? supabase
                .from('clientes')
                .select('id, nome, telefone, whatsapp, endereco_logradouro, endereco_numero, endereco_complemento, endereco_bairro, endereco_cidade, endereco_estado, endereco_cep, endereco_principal')
                .eq('id', pedido.cliente_id)
                .maybeSingle()
            : Promise.resolve({ data: pedido.cliente || null }),
          pedido.cliente_id
            ? supabase
                .from('cliente_enderecos')
                .select('logradouro, numero, complemento, bairro, cidade, uf, cep, is_principal')
                .eq('cliente_id', pedido.cliente_id)
                .order('is_principal', { ascending: false })
                .limit(1)
                .maybeSingle()
            : Promise.resolve({ data: null })
        ]);

        if (!ativo) return;

        const itens = itensRes.status === 'fulfilled' && (itensRes.value as { data?: ItemPedido[] | null })?.data
          ? (itensRes.value as { data: ItemPedido[] }).data
          : pedido.itens || [];

        const pagamentos = pagRes.status === 'fulfilled' && (pagRes.value as { data?: Pedido['pagamentos'] | null })?.data
          ? (pagRes.value as { data: Pedido['pagamentos'] }).data
          : pedido.pagamentos || [];

        const pedidoEntregas = entregaRes.status === 'fulfilled' && (entregaRes.value as { data?: unknown[] | null })?.data
          ? (entregaRes.value as { data: unknown[] }).data
          : (pedido as { pedido_entregas?: unknown[] })?.pedido_entregas || [];

        const lojaFinal = lojaRes.status === 'fulfilled' && (lojaRes.value as { data?: Loja | null })?.data
          ? (lojaRes.value as { data: Loja }).data
          : lojaProp || null;

        const agendamentosBrutos: AgendamentoReciboInput[] =
          agendamentoRes.status === 'fulfilled' &&
          Array.isArray((agendamentoRes.value as { data?: AgendamentoReciboInput[] | null })?.data)
            ? ((agendamentoRes.value as { data: AgendamentoReciboInput[] }).data || [])
            : ((pedido.agendamentos || []) as AgendamentoReciboInput[]);
        const agendamentosCarregados = filtrarAgendamentosVigentesDoPedido(agendamentosBrutos, itens);

        const clienteCarregado =
          clienteRes.status === 'fulfilled' && (clienteRes.value as { data?: Cliente | null })?.data
            ? (clienteRes.value as { data: Cliente }).data
            : pedido.cliente || undefined;

        const endPrincipal =
          clienteEndRes.status === 'fulfilled'
            ? (clienteEndRes.value as {
                data?: {
                  logradouro?: string | null;
                  numero?: string | null;
                  complemento?: string | null;
                  bairro?: string | null;
                  cidade?: string | null;
                  uf?: string | null;
                  cep?: string | null;
                } | null;
              })?.data ?? null
            : null;

        const clienteFinal: Cliente | undefined =
          endPrincipal?.logradouro && (!clienteCarregado || !clienteCarregado.endereco_logradouro)
            ? ({
                ...(clienteCarregado || { id: pedido.cliente_id || '', loja_id: pedido.loja_id, nome: 'Cliente', tabela_preco_padrao: 'varejo', saldo_devedor_fiado: 0 }),
                endereco_logradouro: endPrincipal.logradouro,
                endereco_numero: endPrincipal.numero,
                endereco_complemento: endPrincipal.complemento,
                endereco_bairro: endPrincipal.bairro,
                endereco_cidade: endPrincipal.cidade,
                endereco_estado: endPrincipal.uf,
                endereco_cep: endPrincipal.cep
              } as Cliente)
            : clienteCarregado;

        setAgendamentosServico(agendamentosCarregados);
        setLojaCompleta(lojaFinal);
        setPedidoCompleto({
          ...pedido,
          cliente: clienteFinal,
          itens,
          pagamentos,
          pedido_entregas: pedidoEntregas,
          agendamentos: agendamentosCarregados as never
        } as Pedido);
      } catch (err) {
        console.warn('[ModalReciboPedido] Erro ao carregar detalhes do recibo:', err);
      } finally {
        if (ativo) setCarregando(false);
      }
    }

    carregarDetalhes();

    return () => {
      ativo = false;
    };
  }, [isOpen, pedido, lojaProp, lojaId]);

  if (!isOpen || !pedido) return null;

  const pedAtual = pedidoCompleto || pedido;
  const lojaAtual = lojaCompleta || lojaProp;

  const formatarData = (iso?: string) => {
    if (!iso) return '';
    try {
      return formatarDataLocal(iso, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      });
    } catch {
      return iso;
    }
  };

  const calcularTotalItens = (ped: Pedido) => {
    const itens = ped.itens || ped.itens_pedido || [];
    if (itens.length === 0) return 0;
    const soma = itens.reduce((acc, i) => acc + Math.round(Number(i.quantidade || 1)), 0);
    return Math.max(1, Math.round(soma));
  };

  const enderecoLojaFormatado = [
    lojaAtual?.endereco_logradouro,
    lojaAtual?.endereco_numero,
    lojaAtual?.endereco_bairro,
    lojaAtual?.endereco_cidade
  ].filter(Boolean).join(', ');

  const logoLojaUrl = lojaAtual?.url_logo;

  const {
    ehRetirada,
    formaEntregaTexto,
    enderecoExibicao
  } = obterInfoEntregaRecibo(pedAtual, lojaAtual);

  const badgeEstilo = ehRetirada ? 'bg-purple-100 text-purple-900 border border-purple-300' : 'bg-emerald-100 text-emerald-900 border border-emerald-300';

  const rawPe = (pedAtual as any).pedido_entrega || (pedAtual as any).pedido_entregas;
  const pe = Array.isArray(rawPe) ? rawPe[0] : rawPe;

  const enderecoDestino = (() => {
    if (pe?.destino_logradouro) {
      const comp = pe.destino_complemento ? ` - ${pe.destino_complemento}` : '';
      const cep = pe.destino_cep ? ` (CEP: ${pe.destino_cep})` : '';
      return `${pe.destino_logradouro}, ${pe.destino_numero || 'S/N'}${comp}, ${pe.destino_bairro}, ${pe.destino_cidade}-${pe.destino_uf}${cep}`;
    }
    if (pedAtual.endereco_entrega) {
      return pedAtual.endereco_entrega;
    }
    if (pedAtual.cliente?.endereco_principal) {
      return pedAtual.cliente.endereco_principal;
    }
    return enderecoExibicao || 'Endereço não informado';
  })();

  const pagInfo = obterDadosPagamentoRecibo(pedAtual);
  const dadosRecibo = resolverDadosReciboPedido(
    pedAtual,
    pedAtual.itens,
    lojaAtual,
    agendamentosServico
  );
  const subtotalProdutos = Number((pedAtual as { subtotal_produtos?: number }).subtotal_produtos || pedAtual.subtotal || pedAtual.valor_total || 0);
  const valorDesconto = Number(pedAtual.valor_desconto || 0);
  const valorFrete = Number(pedAtual.valor_frete || 0);
  const valorTotal = Number(pedAtual.valor_total || 0);

  const handleBaixarPdf = async () => {
    if (!reciboRef.current || !pedAtual || !lojaAtual) return;
    try {
      setBaixandoPdf(true);
      await ReceiptPdfService.baixarPdfRecibo(reciboRef.current, pedAtual, lojaAtual);
    } catch (err) {
      console.error('Erro ao gerar PDF do recibo:', err);
    } finally {
      setBaixandoPdf(false);
    }
  };

  const handleCopiarRecibo = () => {
    if (!pedAtual || !lojaAtual) return;
    const txt = PrintService.generateWhatsAppMessage(pedAtual, lojaAtual);
    navigator.clipboard.writeText(txt);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
      <div className={`w-full max-w-2xl border rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh] animate-in zoom-in-95 ${
        isDark ? 'bg-slate-900 border-slate-700/80' : 'bg-white border-slate-200'
      }`}>
        {/* Cabeçalho do Modal */}
        <div className={`p-4 border-b flex items-center justify-between shrink-0 ${
          isDark ? 'border-slate-700/80 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-900'
        }`}>
          <div>
            <h3 className="text-sm font-bold">
              Recibo #{pedAtual.numero_pedido}
            </h3>
            <p className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {dadosRecibo.subtituloRecibo}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-xl transition cursor-pointer ${
              isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Corpo do Recibo Rolável */}
        <div className={`flex-1 min-h-0 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:[scrollbar-width:auto] md:[&::-webkit-scrollbar]:block p-4 sm:p-6 flex justify-center items-start md:custom-scrollbar ${
          isDark ? 'bg-slate-950' : 'bg-slate-100'
        }`}>
          {carregando && (!pedAtual.itens || pedAtual.itens.length === 0) ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-500" />
              <span className="text-xs font-medium">Carregando dados do recibo...</span>
            </div>
          ) : (
            <div
              ref={reciboRef}
              data-recibo-root="true"
              data-theme="light"
              style={{ colorScheme: 'light', backgroundColor: '#ffffff', color: '#0f172a' }}
              className="w-full max-w-sm bg-white text-slate-900 rounded-xl p-5 shadow-xl border border-slate-200 font-mono text-xs space-y-3.5 min-h-fit mb-6"
            >
              {/* Logo e Cabeçalho do Recibo */}
              <div className="text-center space-y-1 border-b border-slate-200 border-dashed pb-3">
                {logoLojaUrl ? (
                  <img src={logoLojaUrl} alt="Logo" className="h-10 max-w-[160px] object-contain mx-auto mb-2" />
                ) : (
                  <Store className="w-8 h-8 text-slate-500 mx-auto mb-1" />
                )}
                <h4 className="font-bold text-sm text-slate-900 uppercase tracking-wider">{lojaAtual?.nome_fantasia || 'Rubi PDV'}</h4>
                {enderecoLojaFormatado && <p className="text-[11px] text-slate-600">{enderecoLojaFormatado}</p>}
                {(lojaAtual?.whatsapp || lojaAtual?.telefone) && (
                  <p className="text-[11px] text-slate-600">{lojaAtual?.whatsapp || lojaAtual?.telefone}</p>
                )}
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 pt-1">
                  {dadosRecibo.subtituloRecibo}
                </p>
              </div>

              {/* Número e Data */}
              <div className="flex flex-wrap justify-between items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-700 border-b border-slate-200 border-dashed pb-2">
                <span className="font-bold text-slate-900">RECIBO #{pedAtual.numero_pedido}</span>
                <span className="font-medium text-slate-800">
                  Data do Pedido: <strong className="text-slate-900">{formatarDataHoraCurtaRecibo(pedAtual.data_venda || pedAtual.criado_em || '')}</strong>
                </span>
              </div>

              {/* Vendedor / Canal (Antes do Cliente) */}
              <div className="space-y-0.5 border-b border-slate-200 border-dashed pb-2 text-[11px]">
                <span className="text-slate-500 font-semibold">
                  {pedAtual.origem === 'catalogo_online' ? 'Canal / Vendedor:' : 'Vendedor:'}
                </span>
                <p className="font-bold text-slate-900">
                  {pedAtual.origem === 'catalogo_online'
                    ? 'Catálogo Online (Pedido Online)'
                    : pedAtual.vendedor?.nome_completo || 'Caixa / Balcão'}
                </p>
              </div>

              {/* Cliente */}
              <div className="space-y-0.5 border-b border-slate-200 border-dashed pb-2 text-[11px]">
                <span className="text-slate-500 font-semibold">Cliente:</span>
                <p className="font-bold text-slate-900">{pedAtual.cliente?.nome || pedAtual.cliente_nome_avulso || 'Cliente Balcão'}</p>
                {(pedAtual.cliente?.whatsapp || pedAtual.cliente?.telefone || pedAtual.cliente_telefone_avulso) && (
                  <p className="text-slate-600">{pedAtual.cliente?.whatsapp || pedAtual.cliente?.telefone || pedAtual.cliente_telefone_avulso}</p>
                )}
              </div>

              {/* Forma de Entrega / Local do Serviço & Endereço */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-slate-700 uppercase text-[10px] tracking-wider">
                    {dadosRecibo.rotuloLocalCabecalho}:
                  </span>
                  <span className={`font-black px-1.5 py-0.5 rounded text-[10px] ${
                    dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido ? 'bg-emerald-100 text-emerald-800' : badgeEstilo
                  }`}>
                    {dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido ? dadosRecibo.badgeLocalValor : formaEntregaTexto}
                  </span>
                </div>
                <div className="text-slate-700 pt-0.5">
                  <strong className="text-slate-900">
                    {dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido
                      ? `${dadosRecibo.rotuloEndereco}:`
                      : (ehRetirada ? 'Local de Retirada:' : 'Endereço de Entrega:')}{' '}
                  </strong>
                  <span className="text-slate-700">
                    {dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido
                      ? dadosRecibo.enderecoFormatado
                      : (ehRetirada ? (enderecoLojaFormatado || 'Balcão da Loja') : enderecoDestino)}
                  </span>
                </div>
                {dadosRecibo.isPedidoHibrido && dadosRecibo.entregaProdutosDescricao && (
                  <div className="text-slate-700 pt-1 border-t border-slate-200/80">
                    <strong className="text-slate-900 uppercase text-[10px] tracking-wider">ENTREGA DOS PRODUTOS: </strong>
                    <span className="text-slate-800 font-semibold">{dadosRecibo.entregaProdutosDescricao}</span>
                    {dadosRecibo.entregaProdutosEndereco && (
                      <div className="text-slate-600 mt-0.5">
                        Destino: {dadosRecibo.entregaProdutosEndereco}
                      </div>
                    )}
                  </div>
                )}
                {(() => {
                  const rawCod = pe?.codigo_corrida || (pedAtual as any)?.codigo_corrida || (pedAtual as any)?.metadados?.codigo_corrida;
                  const codCorrida = (rawCod && !String(rawCod).startsWith('dqt_') && (String(rawCod).startsWith('del_') || !String(rawCod).includes('_'))) ? rawCod : null;
                  if (!codCorrida) return null;
                  return (
                    <div className="text-emerald-700 font-bold pt-0.5">
                      Código da Corrida: {codCorrida}
                    </div>
                  );
                })()}
                {pe?.codigo_rastreio && (
                  <div className="text-emerald-700 font-bold pt-0.5">
                    Rastreio: {pe.codigo_rastreio}
                  </div>
                )}
              </div>

              {/* Itens */}
              <div className="space-y-2 border-b border-slate-200 border-dashed pb-2">
                <span className="font-bold text-slate-600 uppercase tracking-wider text-[10px] block">
                  Itens ({calcularTotalItens(pedAtual)} un)
                </span>
                {pedAtual.itens?.map((item: ItemPedido, idx: number) => (
                  <div key={idx} className="flex items-start justify-between py-0.5 text-slate-800 gap-2">
                    <div className="flex items-start gap-1.5 min-w-0 flex-1">
                      <span className="font-bold text-slate-900 shrink-0 leading-snug">{item.quantidade}x</span>
                      <div className="flex flex-col min-w-0">
                        <span className="text-slate-800 break-words leading-snug overflow-visible whitespace-normal">{item.nome_produto}{item.rotulo_variacao ? ` / ${item.rotulo_variacao}` : ''}</span>
                        {item.quantidade_solicitada != null && Math.abs(Number(item.quantidade_solicitada) - Number(item.quantidade)) > 0.001 && (item.unidade_medida || '').toLowerCase() === 'kg' && (
                          <span className="text-[10px] text-amber-700 font-mono font-medium">
                            (Pedido: {Number(item.quantidade_solicitada).toFixed(3)} kg | Pesado: {Number(item.quantidade).toFixed(3)} kg)
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="font-bold text-slate-900 whitespace-nowrap pl-2 shrink-0 leading-snug">
                      R$ {Number(item.subtotal || item.preco_venda_unitario * item.quantidade || 0).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Fechamento Financeiro */}
              <div className="space-y-1.5 text-xs text-slate-700">
                {dadosRecibo.isPedidoHibrido ? (
                  <>
                    <div className="flex justify-between">
                      <span>Subtotal dos Produtos:</span>
                      <span className="font-semibold text-slate-900">
                        R$ {dadosRecibo.subtotalProdutos.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Subtotal dos Serviços:</span>
                      <span className="font-semibold text-slate-900">
                        R$ {dadosRecibo.subtotalServicos.toFixed(2)}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between">
                    <span>{dadosRecibo.rotuloSubtotal}:</span>
                    <span className="font-semibold text-slate-900">
                      R$ {(dadosRecibo.isSomenteServico ? dadosRecibo.subtotalItens : subtotalProdutos).toFixed(2)}
                    </span>
                  </div>
                )}

                {valorDesconto > 0 && (
                  <div className="flex justify-between text-rose-600 font-bold">
                    <span>Desconto Aplicado:</span>
                    <span>- R$ {valorDesconto.toFixed(2)}</span>
                  </div>
                )}

                {dadosRecibo.isPedidoHibrido ? (
                  <>
                    {dadosRecibo.taxaVisitaDomicilio > 0 && (
                      <div className="flex justify-between">
                        <span>Taxa de Visita (Domicílio):</span>
                        <span className="font-semibold text-slate-900">
                          + R$ {dadosRecibo.taxaVisitaDomicilio.toFixed(2)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span>Frete de Entrega:</span>
                      <span className="font-semibold text-slate-900">
                        {dadosRecibo.valorFreteProdutos > 0
                          ? `+ R$ ${dadosRecibo.valorFreteProdutos.toFixed(2)}`
                          : dadosRecibo.levarProdutoNoAtendimento && dadosRecibo.isAtendimentoDomicilio
                          ? 'R$ 0,00 — Incluso na visita'
                          : 'R$ 0,00 — Grátis'}
                      </span>
                    </div>
                  </>
                ) : dadosRecibo.isSomenteServico ? (
                  dadosRecibo.taxaVisitaDomicilio > 0 ? (
                    <div className="flex justify-between">
                      <span>{dadosRecibo.rotuloTaxaAdicional || 'Taxa de Visita (Domicílio)'}:</span>
                      <span className="font-semibold text-slate-900">
                        + R$ {dadosRecibo.taxaVisitaDomicilio.toFixed(2)}
                      </span>
                    </div>
                  ) : null
                ) : !ehRetirada && (
                  <div className="flex justify-between">
                    <span>Frete{formaEntregaTexto ? ` (${formaEntregaTexto})` : ''}:</span>
                    <span className="font-semibold text-slate-900">
                      {valorFrete > 0 
                        ? `+ R$ ${valorFrete.toFixed(2)}` 
                        : (formaEntregaTexto && !formaEntregaTexto.toLowerCase().includes('definir') && !formaEntregaTexto.toLowerCase().includes('combinar'))
                          ? 'Grátis (R$ 0,00)'
                          : 'A Definir'}
                    </span>
                  </div>
                )}

                <div className="border-t border-dashed border-slate-200 pt-2 my-1"></div>

                <div className="flex justify-between items-center text-sm font-bold text-slate-900 pt-0.5">
                  <span>VALOR TOTAL:</span>
                  <span className="text-lg font-black text-slate-900">R$ {valorTotal.toFixed(2)}</span>
                </div>
              </div>

              {/* Dados do Pagamento */}
              {pagInfo.ehFiado && Number(pedAtual.saldo_devedor || 0) > 0 && (
                <div className="mt-2.5 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-center space-y-0.5">
                  <span className="text-[10px] font-bold text-slate-700 uppercase tracking-wider block">Saldo a Pagar (Fiado)</span>
                  <span className="text-sm font-black text-emerald-800 block">R$ {Number(pedAtual.saldo_devedor).toFixed(2)}</span>
                  <span className="text-[11px] font-semibold text-slate-700 block pt-0.5">
                    Data de Vencimento: {obterInfoVencimentoFiado(pedAtual).formatada}
                  </span>
                </div>
              )}

              <div className="mt-3 p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2 text-xs">
                <div className="flex justify-between items-center pb-2 border-b border-dashed border-slate-200 gap-2">
                  <span className="font-bold text-[10px] text-slate-700 uppercase tracking-wider leading-none">Status Pagamento:</span>
                  <span
                    style={{ lineHeight: 1.15 }}
                    className={`inline-flex items-center justify-center font-black text-[10px] px-2.5 py-1.5 rounded border ${pedAtual.status_pagamento === 'aguardando_pesagem' ? 'bg-emerald-100 text-emerald-900 border-emerald-300' : pagInfo.foiPago ? 'bg-emerald-100 text-emerald-900 border-emerald-300' : 'bg-amber-100 text-amber-900 border-amber-300'}`}
                  >
                    {pedAtual.status_pagamento === 'aguardando_pesagem' ? 'AGUARDANDO PESAGEM / SEPARAÇÃO' : pagInfo.foiPago ? '✓ PAGO' : 'AGUARDANDO PAGAMENTO'}
                  </span>
                </div>
                {pagInfo.foiPago && pagInfo.dataPagamento && (
                  <div className="flex justify-between items-center text-[11px] pb-1.5 border-b border-dashed border-slate-200">
                    <span className="font-semibold text-slate-700">Data do Pagamento:</span>
                    <span className="font-bold text-slate-900">{formatarDataHoraCurtaRecibo(pagInfo.dataPagamento)}</span>
                  </div>
                )}
                {pedAtual.status_pagamento === 'aguardando_pesagem' && (
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 text-[11px] leading-relaxed">
                    ⚠️ AVISO: Valor estimado sujeito a pequena variação após a pesagem real dos produtos na loja. Aguarde a confirmação e a mensagem da loja para efetuar o pagamento.
                  </div>
                )}
                {pagInfo.foiPago && pagInfo.pagamentosDetalhados.length > 0 ? (
                  <div className="space-y-1.5 pt-1 text-slate-700">
                    {pagInfo.pagamentosDetalhados.map((pag, idx) => (
                      <div key={idx} className="flex justify-between items-start text-[11px]">
                        <div>
                          <span className="font-semibold text-slate-900 block">{pag.forma}{pag.parcelas ? ` (${pag.parcelas}x)` : ''}</span>
                          {pag.origemGateway && (
                            <span className="text-[10px] text-slate-500 block font-medium">Origem: {pag.origemGateway}</span>
                          )}
                        </div>
                        <span className="font-bold text-slate-900">R$ {pag.valor.toFixed(2)}</span>
                      </div>
                    ))}
                    <div className="flex justify-between items-center pt-2 border-t border-slate-200 text-xs">
                      <span className="text-slate-700 font-medium">Valor Pago:</span>
                      <span className="text-emerald-800 font-black text-sm">R$ {pagInfo.totalPago.toFixed(2)}</span>
                    </div>
                  </div>
                ) : null}
              </div>

              {dadosRecibo.agendamentosFormatados.length > 0 && (
                <div className="mt-4 pt-3 border-t border-slate-200">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                      <Calendar className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>
                        {dadosRecibo.agendamentosFormatados.length > 1
                          ? 'AGENDAMENTOS DO PEDIDO'
                          : 'AGENDAMENTO DO SERVIÇO'}
                      </span>
                    </div>
                    <div className="space-y-2">
                      {dadosRecibo.agendamentosFormatados.map((ag) => (
                        <div
                          key={ag.id}
                          className="rounded-lg border border-emerald-200/80 bg-white/80 p-2.5 text-xs space-y-1"
                        >
                          <p className="font-bold text-slate-900 leading-snug">
                            Serviço: <span className="font-semibold text-emerald-900">{ag.servicoNome}</span>
                          </p>
                          <p className="text-slate-700 flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>
                              Profissional: <strong className="text-slate-900">{ag.profissionalNome}</strong>
                            </span>
                          </p>
                          <p className="text-slate-700 flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>
                              Data e Horário:{' '}
                              <strong className="text-emerald-800">
                                {ag.dataFormatada} {ag.horarioFormatado}
                              </strong>
                            </span>
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer do Modal de Recibo com Ações e Link "Editar meu recibo" */}
        <div className={`p-4 border-t flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0 ${
          isDark ? 'border-slate-700/80 bg-slate-900' : 'border-slate-200 bg-white'
        }`}>
          {onEditarRecibo ? (
            <button
              type="button"
              onClick={onEditarRecibo}
              className="text-xs text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 hover:underline font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Edit className="w-3.5 h-3.5" />
              <span>Editar meu recibo</span>
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => PrintService.printReceipt(pedAtual, lojaAtual, '80mm')}
              className={`px-3.5 py-2 rounded-xl border shadow-sm transition text-xs flex items-center gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap ${
                isDark
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white font-bold border-emerald-500 shadow-emerald-600/20'
                  : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-black font-semibold'
              }`}
              title="Imprimir Recibo"
            >
              <Printer className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-white' : 'text-black'}`} />
              <span>Imprimir</span>
            </button>

            <button
              type="button"
              disabled={baixandoPdf}
              onClick={handleBaixarPdf}
              className="hubi-btn-neutral px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-400 font-bold border border-slate-700 text-xs flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 active:scale-95 whitespace-nowrap"
              title="Baixar PDF"
            >
              {baixandoPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span>PDF</span>
            </button>

            <button
              type="button"
              onClick={handleCopiarRecibo}
              className="hubi-btn-neutral px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-bold border border-slate-700 text-xs flex items-center gap-1.5 transition cursor-pointer active:scale-95 whitespace-nowrap"
              title="Copiar texto do recibo"
            >
              <Copy className="w-3.5 h-3.5 text-emerald-400" />
              <span>{copiado ? 'Copiado!' : 'Copiar'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
