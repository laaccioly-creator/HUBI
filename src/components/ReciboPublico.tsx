import React, { useState, useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Download,
  AlertCircle,
  Loader2,
  Store,
  Calendar,
  Clock,
  User
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  SELECT_AGENDAMENTO_PUBLICO_COM_RELACOES,
  SELECT_CLIENTE_PUBLICO,
  SELECT_ITEM_PEDIDO_PUBLICO,
  SELECT_LOJA_PUBLICA,
  SELECT_PAGAMENTO_PEDIDO_COM_FORMA,
  SELECT_PAGAMENTO_PREVISTO_PUBLICO,
  SELECT_PEDIDO_ENTREGA_PUBLICO,
  SELECT_PEDIDO_PUBLICO,
  SELECT_PEDIDO_PUBLICO_COMPLETO,
} from '../lib/publicSelects';
import { Pedido, Loja, ItemPedido } from '../types';
import {
  formatarDataRecibo,
  formatarDataHoraCurtaRecibo,
  obterDadosPagamentoRecibo,
  obterInfoEntregaRecibo
} from '../services/printService';
import { ReceiptPdfService } from '../services/receiptPdfService';
import { obterInfoVencimentoFiado, extrairInfoPagamentoEntrega } from '../utils/statusPedidoUtils';
import { formatarMoeda } from '../utils/formatters';
import { extrairInfoVisitaPedido } from '../utils/taxaDomicilioUtils';
import {
  AgendamentoReciboInput,
  resolverDadosReciboPedido,
  formatarTelefoneComDdiLimpo
} from '../utils/reciboServicoHelper';
import { filtrarAgendamentosVigentesDoPedido } from '../services/agendamentoService';

export const ReciboPublico: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [loja, setLoja] = useState<Loja | null>(null);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [erroMsg, setErroMsg] = useState<string | null>(null);
  const [baixandoPdf, setBaixandoPdf] = useState<boolean>(false);
  const reciboRef = useRef<HTMLDivElement>(null);

  // Forçar modo claro irrestrito na rota pública do recibo
  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;
    const estavaDark = root.classList.contains('dark') || body.classList.contains('dark');
    const estavaLight = root.classList.contains('light');

    const aplicarLightMode = () => {
      root.classList.remove('dark');
      root.classList.add('light');
      root.style.colorScheme = 'light';
      body.classList.remove('dark');
      body.classList.add('light');
      body.style.backgroundColor = '#f1f5f9';
      body.style.color = '#0f172a';
    };

    aplicarLightMode();

    // Blindagem ativa com MutationObserver para impedir que outro script reinjete 'dark'
    const observer = new MutationObserver(() => {
      if (root.classList.contains('dark') || body.classList.contains('dark')) {
        aplicarLightMode();
      }
    });

    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    observer.observe(body, { attributes: true, attributeFilter: ['class'] });

    return () => {
      observer.disconnect();
      body.style.backgroundColor = '';
      body.style.color = '';
      if (estavaDark) {
        root.classList.add('dark');
        root.classList.remove('light');
        root.style.colorScheme = 'dark';
        body.classList.add('dark');
        body.classList.remove('light');
      } else if (estavaLight) {
        root.classList.add('light');
        root.classList.remove('dark');
        root.style.colorScheme = 'light';
        body.classList.add('light');
        body.classList.remove('dark');
      }
    };
  }, []);

  useEffect(() => {
    const buscarPedido = async () => {
      if (!id) {
        setErroMsg('Identificador de pedido não informado.');
        setCarregando(false);
        return;
      }

      try {
        setCarregando(true);
        setErroMsg(null);

        // Busca o pedido com todas as relações estruturadas (aceita UUID ou número sequencial)
        const cleanId = (id || '').trim();
        const numApenas = cleanId.replace(/^PED-/i, '').trim();
        const isNumero = /^\d+$/.test(numApenas);
        const ehUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId);

        const aplicarFiltroIdentificador = (builder: any) => {
          if (isNumero) {
            return builder.eq('numero_pedido', parseInt(numApenas, 10));
          }
          if (ehUuid) {
            return builder.eq('id', cleanId);
          }
          const numParsed = parseInt(numApenas, 10);
          if (!isNaN(numParsed) && numParsed > 0) {
            return builder.eq('numero_pedido', numParsed);
          }
          return builder.eq('id', cleanId);
        };

        let query = supabase
          .from('pedidos')
          .select(SELECT_PEDIDO_PUBLICO_COMPLETO);

        query = aplicarFiltroIdentificador(query);

        let { data: pedData, error: pedErr } = await query.maybeSingle();

        // Fallback resiliente: caso a query com todas as relações aninhadas falhe
        // (por exemplo por restrição de cache de schema ou relação opcional),
        // busca o pedido isoladamente e agrega as entidades filhas de forma segura.
        if (pedErr || !pedData) {
          console.warn('[ReciboPublico] Tentando busca direta resiliente do pedido...', pedErr);
          let simpleQuery = supabase.from('pedidos').select(SELECT_PEDIDO_PUBLICO);
          simpleQuery = aplicarFiltroIdentificador(simpleQuery);
          let { data: simplePed, error: simpleErr } = await simpleQuery.maybeSingle();

          if (
            simpleErr &&
            (simpleErr.code === '42703' ||
              simpleErr.code === 'PGRST204' ||
              String(simpleErr.message || '').toLowerCase().includes('data_pagamento'))
          ) {
            let legacyQuery = supabase
              .from('pedidos')
              .select(SELECT_PEDIDO_PUBLICO.replace(', data_pagamento', ''));
            legacyQuery = aplicarFiltroIdentificador(legacyQuery);
            const legacyRes = await legacyQuery.maybeSingle();
            simplePed = legacyRes.data as typeof simplePed;
            simpleErr = legacyRes.error;
          }

          if (simplePed && !simpleErr) {
            pedData = simplePed as any;
            const [itensRes, clienteRes, pagRes, entregaRes, prevRes, agendRes] = await Promise.allSettled([
              supabase.from('itens_pedido').select(SELECT_ITEM_PEDIDO_PUBLICO).eq('pedido_id', simplePed.id),
              simplePed.cliente_id ? supabase.from('clientes').select(SELECT_CLIENTE_PUBLICO).eq('id', simplePed.cliente_id).maybeSingle() : Promise.resolve({ data: null }),
              supabase.from('pagamentos_pedido').select(SELECT_PAGAMENTO_PEDIDO_COM_FORMA).eq('pedido_id', simplePed.id),
              supabase.from('pedido_entregas').select(SELECT_PEDIDO_ENTREGA_PUBLICO).eq('pedido_id', simplePed.id),
              supabase.from('pedidos_pagamentos_previstos').select(SELECT_PAGAMENTO_PREVISTO_PUBLICO).eq('pedido_id', simplePed.id),
              supabase
                .from('agendamentos_servicos')
                .select(SELECT_AGENDAMENTO_PUBLICO_COM_RELACOES)
                .eq('pedido_id', simplePed.id)
                .neq('status_agendamento', 'cancelado')
                .order('atualizado_em', { ascending: false })
                .order('criado_em', { ascending: false })
            ]);

            if (itensRes.status === 'fulfilled' && (itensRes.value as any)?.data) {
              (pedData as any).itens = (itensRes.value as any).data;
            }
            if (clienteRes.status === 'fulfilled' && (clienteRes.value as any)?.data) {
              (pedData as any).cliente = (clienteRes.value as any).data;
            }
            if (pagRes.status === 'fulfilled' && (pagRes.value as any)?.data) {
              (pedData as any).pagamentos = (pagRes.value as any).data;
            }
            if (entregaRes.status === 'fulfilled' && (entregaRes.value as any)?.data) {
              (pedData as any).pedido_entregas = (entregaRes.value as any).data;
            }
            if (prevRes.status === 'fulfilled' && (prevRes.value as any)?.data) {
              (pedData as any).pagamentos_previstos = (prevRes.value as any).data;
            }
            if (agendRes.status === 'fulfilled' && Array.isArray((agendRes.value as { data?: AgendamentoReciboInput[] | null })?.data)) {
              (pedData as { agendamentos?: AgendamentoReciboInput[] }).agendamentos = (
                agendRes.value as { data: AgendamentoReciboInput[] }
              ).data;
            }
            if (pedData && typeof pedData === 'object') {
              const pedTipado = pedData as unknown as {
                agendamentos?: AgendamentoReciboInput[] | null;
                itens?: ItemPedido[] | null;
                itens_pedido?: ItemPedido[] | null;
              };
              const itensDoPedido = pedTipado.itens || pedTipado.itens_pedido || [];
              pedTipado.agendamentos = filtrarAgendamentosVigentesDoPedido(
                pedTipado.agendamentos,
                itensDoPedido
              );
            }
          } else {
            throw new Error('Pedido não encontrado no sistema.');
          }
        }

        // Normaliza pedido_entrega se veio em pedido_entregas
        if (!(pedData as any).pedido_entrega && (pedData as any).pedido_entregas) {
          (pedData as any).pedido_entrega = Array.isArray((pedData as any).pedido_entregas)
            ? (pedData as any).pedido_entregas[0]
            : (pedData as any).pedido_entregas;
        }

        // Fallback de endereço principal do cliente caso o pedido não possua snapshot/endereço direto
        if ((pedData as any).cliente_id && !(pedData as any).cliente?.endereco_logradouro) {
          const { data: endPrincipal } = await supabase
            .from('cliente_enderecos')
            .select('logradouro, numero, complemento, bairro, cidade, uf, cep')
            .eq('cliente_id', (pedData as any).cliente_id)
            .order('is_principal', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (endPrincipal?.logradouro) {
            (pedData as any).cliente = {
              ...((pedData as any).cliente || {}),
              endereco_logradouro: endPrincipal.logradouro,
              endereco_numero: endPrincipal.numero,
              endereco_complemento: endPrincipal.complemento,
              endereco_bairro: endPrincipal.bairro,
              endereco_cidade: endPrincipal.cidade,
              endereco_estado: endPrincipal.uf,
              endereco_cep: endPrincipal.cep
            };
          }
        }

        setPedido(pedData as unknown as Pedido);

        // Busca os dados da loja
        if ((pedData as any).loja_id) {
          const { data: lojaData } = await supabase
            .from('lojas')
            .select(SELECT_LOJA_PUBLICA)
            .eq('id', (pedData as any).loja_id)
            .maybeSingle();

          if (lojaData) setLoja(lojaData as unknown as Loja);
        }
      } catch (err: unknown) {
        console.error('Erro ao carregar recibo público:', err);
        setErroMsg((err as Error).message || 'Não foi possível carregar os dados do comprovante.');
      } finally {
        setCarregando(false);
      }
    };

    buscarPedido();
  }, [id]);

  const handleBaixarPdf = async () => {
    if (!reciboRef.current || !pedido || !loja) return;
    try {
      setBaixandoPdf(true);
      await ReceiptPdfService.baixarPdfRecibo(reciboRef.current, pedido, loja);
    } catch (err) {
      console.error('Erro ao gerar PDF do recibo:', err);
    } finally {
      setBaixandoPdf(false);
    }
  };

  if (carregando) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4 text-slate-900" style={{ colorScheme: 'light' }}>
        <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mb-4 border border-emerald-300">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
        </div>
        <p className="text-sm font-semibold text-slate-700">Carregando recibo oficial...</p>
      </div>
    );
  }

  if (erroMsg || !pedido) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4 text-slate-900 text-center" style={{ colorScheme: 'light' }}>
        <div className="w-16 h-16 rounded-3xl bg-rose-100 text-rose-600 flex items-center justify-center mb-4 border border-rose-300">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-lg font-black text-slate-900 mb-1">Recibo não encontrado</h2>
        <p className="text-xs text-slate-600 max-w-sm mb-6 leading-relaxed">
          {erroMsg || 'Verifique o endereço informado ou solicite uma nova via ao estabelecimento.'}
        </p>
        <Link
          to="/"
          className="px-5 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-900 text-xs font-bold transition border border-slate-300"
        >
          Voltar à Página Inicial
        </Link>
      </div>
    );
  }

  const {
    ehRetirada,
    formaEntregaTexto,
    labelEndereco,
    enderecoExibicao
  } = obterInfoEntregaRecibo(pedido, loja);

  const badgeEstilo = ehRetirada ? 'bg-purple-100 text-purple-800' : 'bg-emerald-100 text-emerald-800';

  const valorSubtotal = Number(
    (pedido as unknown as { subtotal_produtos?: number }).subtotal_produtos ||
    pedido.subtotal ||
    pedido.valor_total ||
    0
  );
  const valorDesconto = Number(pedido.valor_desconto || 0);
  const valorFrete = Number(pedido.valor_frete || 0);
  const valorTotal = Number(pedido.valor_total || 0);
  const pagInfo = obterDadosPagamentoRecibo(pedido);
  const infoEntrega = pedido ? extrairInfoPagamentoEntrega(pedido) : null;
  const infoVisita = extrairInfoVisitaPedido(pedido, loja);
  const dadosRecibo = resolverDadosReciboPedido(pedido, pedido.itens || (pedido as { itens_pedido?: Pedido['itens'] }).itens_pedido, loja);
  const ehRetiradaOuLoja = Boolean(ehRetirada || (dadosRecibo.isSomenteServico && !dadosRecibo.isAtendimentoDomicilio));
  const pe = (pedido as any)?.pedido_entrega || (pedido as any)?.pedido_entregas?.[0];
  const itens = (pedido.itens || (pedido as unknown as { itens_pedido?: ItemPedido[] }).itens_pedido || []) as ItemPedido[];
  const totalQtdItens = itens.reduce((acc, i) => acc + Number(i.quantidade || 1), 0);

  return (
    <div
      data-theme="light"
      data-recibo-root="true"
      className="pagina-recibo-publico min-h-screen bg-slate-100 text-slate-900 flex flex-col items-center p-3 sm:p-6 select-none print:p-0 print:bg-white"
      style={{ colorScheme: 'light' }}
    >
      {/* Ação Única do Cabeçalho: Baixar PDF */}
      <div className="w-full max-w-md mb-4 flex items-center justify-end print:hidden">
        <button
          type="button"
          disabled={baixandoPdf}
          onClick={handleBaixarPdf}
          className="py-2 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-black text-xs font-semibold flex items-center gap-2 transition cursor-pointer border border-slate-300 shadow-xs disabled:opacity-50 active:scale-95"
          title="Baixar PDF do Recibo"
        >
          {baixandoPdf ? <Loader2 className="w-4 h-4 animate-spin text-black" /> : <Download className="w-4 h-4 text-black" />}
          <span>Baixar PDF</span>
        </button>
      </div>

      {/* Recibo Impresso / Renderizado Fiel */}
      <div className="w-full max-w-md print:max-w-full">
        <div
          ref={reciboRef}
          data-theme="light"
          data-recibo-root="true"
          style={{ colorScheme: 'light', backgroundColor: '#ffffff', color: '#0f172a' }}
          className="manter-branco bg-white text-slate-900 p-6 sm:p-7 rounded-2xl border border-slate-200 text-xs space-y-3 shadow-lg font-mono print:shadow-none print:border-0 print:rounded-none"
        >
          {/* Logo da Loja */}
          {loja?.url_logo ? (
            <div className="text-center pb-1">
              <img
                src={loja.url_logo}
                alt={loja.nome_fantasia}
                crossOrigin="anonymous"
                className="max-h-12 max-w-[160px] mx-auto object-contain"
              />
            </div>
          ) : (
            <div className="text-center pb-1">
              <Store className="w-8 h-8 text-slate-700 mx-auto mb-1" />
            </div>
          )}

          {/* Cabeçalho do Recibo */}
          <div className="text-center border-b border-slate-200 border-dashed pb-2">
            <h4 className="font-black text-slate-900 text-base tracking-wide uppercase">
              RECIBO #{pedido.numero_pedido}
            </h4>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {dadosRecibo.subtituloRecibo}
            </p>
            <p className="font-bold text-slate-800 uppercase text-[11px]">
              {loja?.nome_fantasia || 'Rubi PDV'}
            </p>
            <p className="text-slate-500 text-[10px]">
              {[loja?.endereco_logradouro, loja?.endereco_numero, loja?.endereco_bairro, loja?.endereco_cidade].filter(Boolean).join(', ')}
              {loja?.whatsapp ? ` • ${formatarTelefoneComDdiLimpo(loja.whatsapp)}` : (loja?.telefone ? ` • ${formatarTelefoneComDdiLimpo(loja.telefone)}` : '')}
            </p>
            <p className="text-[11px] font-semibold text-slate-800 pt-1">
              Data do Pedido: <strong className="text-slate-900">{formatarDataHoraCurtaRecibo(pedido.data_venda || pedido.criado_em)}</strong>
            </p>
          </div>

          {/* Vendedor / Origem */}
          <div className="space-y-0.5 text-xs text-slate-700 border-b border-slate-200 border-dashed pb-2">
            <span className="text-slate-500 font-semibold">
              {pedido.origem === 'catalogo_online' ? 'Canal / Vendedor:' : 'Vendedor:'}
            </span>
            <p className="font-bold text-slate-900">
              {pedido.origem === 'catalogo_online'
                ? 'Catálogo Online (Pedido Online)'
                : pedido.vendedor?.nome_completo || (pedido as unknown as { nome_vendedor?: string }).nome_vendedor || 'Caixa / Balcão'}
            </p>
          </div>

          {/* Cliente */}
          <div className="space-y-0.5 text-xs text-slate-700 border-b border-slate-200 border-dashed pb-2">
            <p className="font-bold text-slate-900">Cliente: {pedido.cliente?.nome || 'Cliente Avulso'}</p>
            {(pedido.cliente?.whatsapp || pedido.cliente?.telefone) && (
              <p className="text-slate-500 text-[10px]">
                Tel: {formatarTelefoneComDdiLimpo(pedido.cliente.whatsapp || pedido.cliente.telefone)}
              </p>
            )}
          </div>

          {/* Forma de Entrega / Local do Serviço & Endereço */}
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 border-dashed text-[11px] space-y-1">
            <div className="flex justify-between items-center">
              <span className="font-bold text-slate-700 uppercase">
                {dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido ? `${dadosRecibo.rotuloLocalCabecalho}:` : 'Forma de Entrega:'}
              </span>
              <span className={`font-black px-1.5 py-0.5 rounded text-[10px] ${
                dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido ? 'bg-emerald-100 text-emerald-800' : badgeEstilo
              }`}>
                {dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido ? dadosRecibo.badgeLocalValor : formaEntregaTexto}
              </span>
            </div>
            <div className="text-slate-600 pt-0.5">
              <strong className="text-slate-800">
                {dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido ? `${dadosRecibo.rotuloEndereco}:` : labelEndereco}{' '}
              </strong>
              <span>{dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido ? dadosRecibo.enderecoFormatado : enderecoExibicao}</span>
            </div>
            {dadosRecibo.isPedidoHibrido && dadosRecibo.entregaProdutosDescricao && (
              <div className="text-slate-600 pt-1 border-t border-slate-200/80">
                <strong className="text-slate-800 uppercase text-[10px]">ENTREGA / RETIRADA DOS PRODUTOS: </strong>
                <span className="font-semibold text-slate-800">{dadosRecibo.entregaProdutosDescricao}</span>
                {dadosRecibo.entregaProdutosEndereco && (
                  <div className="text-slate-600 mt-0.5">Destino: {dadosRecibo.entregaProdutosEndereco}</div>
                )}
              </div>
            )}
            {(() => {
              const rawCod = pe?.codigo_corrida || (pedido as any)?.codigo_corrida || (pedido as any)?.metadados?.codigo_corrida;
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

          {/* Horários de Agendamento do Serviço */}
          {(() => {
            type AgendamentoCardPublico = AgendamentoReciboInput & { token_confirmacao?: string | null };
            const pedComItens = pedido as {
              agendamentos?: AgendamentoCardPublico[];
              itens?: ItemPedido[];
              itens_pedido?: ItemPedido[];
            };
            const agendamentosAtivos = filtrarAgendamentosVigentesDoPedido(
              pedComItens.agendamentos || [],
              pedComItens.itens || pedComItens.itens_pedido || []
            );
            if (agendamentosAtivos.length === 0) return null;
            return (
              <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200 border-dashed text-[11px] space-y-1.5">
                <div className="flex items-center justify-between font-black text-teal-900 uppercase">
                  <span className="flex items-center gap-1">
                    📅 Horário(s) de Atendimento Agendado:
                  </span>
                  <span className="text-[10px] bg-teal-200/80 text-teal-800 px-1.5 py-0.5 rounded font-bold">
                    Agendamento
                  </span>
                </div>
                {agendamentosAtivos.map((ag) => (
                  <div key={ag.id} className="pt-1 border-t border-teal-200/60 text-slate-800 space-y-0.5">
                    <div className="font-bold flex justify-between">
                      <span>{ag.produto?.nome || 'Serviço'}</span>
                      <span className="text-teal-700 font-semibold">{ag.modalidade_local === 'loja' ? 'Na Loja' : 'A Domicílio'}</span>
                    </div>
                    <div className="text-slate-600 text-[10px]">
                      <strong>{formatarDataRecibo(ag.data_agendamento)}</strong> às <strong>{(ag.hora_inicio || '').slice(0, 5)}</strong>
                      {ag.profissional?.nome_completo ? ` • Profissional: ${ag.profissional.nome_completo}` : ''}
                    </div>
                    {ag.token_confirmacao && (
                      <a
                        href={`/confirmar-agendamento/${ag.token_confirmacao}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block text-[10px] text-teal-700 font-bold underline hover:text-teal-900"
                      >
                        Gerenciar Agendamento / Confirmar Presença ↗
                      </a>
                    )}
                  </div>
                ))}
              </div>
            );
          })()}

          {/* Resumo de itens */}
          <div className="font-bold text-slate-600 text-[10px] uppercase tracking-wider">
            {itens.length} itens (Qtd.: {totalQtdItens})
          </div>

          {/* Tabela de Itens */}
          <div className="space-y-1.5 border-b border-slate-200 border-dashed pb-2">
            {itens.map((item, idx) => {
              const qtdSol = Number((item as any).quantidade_solicitada ?? (item as any).peso_solicitado_kg ?? 0);
              const qtdReal = Number(item.quantidade ?? 0);
              const unidade = ((item as any).unidade_medida || (item as any).tipo_unidade || (item as any).produto?.unidade_medida || 'un').toLowerCase();
              const teveVariacaoPeso = unidade === 'kg' && qtdSol > 0 && Math.abs(qtdSol - qtdReal) > 0.001;

              return (
                <div key={idx} className="flex justify-between items-start text-xs text-slate-800">
                  <div className="flex flex-col min-w-0">
                    <div>
                      <strong className="text-slate-950">{unidade === 'kg' ? `${qtdReal.toFixed(3)}kg` : `${Number(item.quantidade)}x`}</strong> {item.nome_produto} {item.rotulo_variacao ? ` / ${item.rotulo_variacao}` : ''}
                    </div>
                    {teveVariacaoPeso && (
                      <span className="text-[10px] text-amber-700 font-mono font-medium block">
                        (Pedido: {qtdSol.toFixed(3)} kg | Pesado: {qtdReal.toFixed(3)} kg)
                      </span>
                    )}
                  </div>
                  <span className="font-bold text-slate-900 whitespace-nowrap pl-3">
                    R$ {Number(item.subtotal || item.preco_venda_unitario || 0).toFixed(2)}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Fechamento Financeiro */}
          <div className="space-y-1.5 text-xs text-slate-700">
            {dadosRecibo.isPedidoHibrido ? (
              <>
                <div className="flex justify-between text-slate-800">
                  <span>Subtotal dos Produtos:</span>
                  <span className="font-semibold text-slate-900">{formatarMoeda(dadosRecibo.subtotalProdutos)}</span>
                </div>
                <div className="flex justify-between text-slate-800">
                  <span>Subtotal dos Serviços:</span>
                  <span className="font-semibold text-slate-900">{formatarMoeda(dadosRecibo.subtotalServicos)}</span>
                </div>
              </>
            ) : dadosRecibo.isSomenteServico ? (
              <div className="flex justify-between text-slate-800">
                <span>{dadosRecibo.rotuloSubtotal}:</span>
                <span className="font-semibold text-slate-900">{formatarMoeda(dadosRecibo.subtotalItens)}</span>
              </div>
            ) : (
              <>
                {infoVisita.subtotalProdutos > 0 && (
                  <div className="flex justify-between text-slate-800">
                    <span>Subtotal dos Produtos:</span>
                    <span className="font-semibold text-slate-900">{formatarMoeda(infoVisita.subtotalProdutos)}</span>
                  </div>
                )}
                {infoVisita.subtotalServicos > 0 && (
                  <div className="flex justify-between text-slate-800">
                    <span>Subtotal dos Serviços:</span>
                    <span className="font-semibold text-slate-900">{formatarMoeda(infoVisita.subtotalServicos)}</span>
                  </div>
                )}
                {!infoVisita.temServicoExterno && infoVisita.totalServicos === 0 && infoVisita.subtotalProdutos === 0 && (
                  <div className="flex justify-between text-slate-800">
                    <span>Subtotal dos Produtos:</span>
                    <span className="font-semibold text-slate-900">{formatarMoeda(valorSubtotal)}</span>
                  </div>
                )}
              </>
            )}

            {valorDesconto > 0 && (
              <div className="flex justify-between text-red-600 font-bold">
                <span>Desconto Aplicado:</span>
                <span>- {formatarMoeda(valorDesconto)}</span>
              </div>
            )}

            {dadosRecibo.isPedidoHibrido ? (
              <>
                {dadosRecibo.taxaVisitaDomicilio > 0 ? (
                  <div className="flex justify-between text-slate-800">
                    <span>Taxa de Visita (Domicílio):</span>
                    <span className="font-semibold text-slate-900">+ {formatarMoeda(dadosRecibo.taxaVisitaDomicilio)}</span>
                  </div>
                ) : dadosRecibo.isAtendimentoDomicilio && infoVisita.taxaVisitaIsenta ? (
                  <div className="flex justify-between text-slate-800">
                    <span>Taxa de Visita (Domicílio):</span>
                    <span className="font-bold text-emerald-600">Isenta (serviço aprovado)</span>
                  </div>
                ) : null}
                <div className="flex justify-between text-slate-800">
                  <span>Frete de Entrega:</span>
                  <span className="font-semibold text-slate-900">
                    {dadosRecibo.valorFreteProdutos > 0
                      ? `+ ${formatarMoeda(dadosRecibo.valorFreteProdutos)}`
                      : dadosRecibo.levarProdutoNoAtendimento && dadosRecibo.isAtendimentoDomicilio
                      ? 'R$ 0,00 — Incluso na visita'
                      : 'R$ 0,00 — Grátis'}
                  </span>
                </div>
              </>
            ) : dadosRecibo.isSomenteServico ? (
              dadosRecibo.taxaVisitaDomicilio > 0 ? (
                <div className="flex justify-between text-slate-800">
                  <span>{dadosRecibo.rotuloTaxaAdicional || 'Taxa de Visita (Domicílio)'}:</span>
                  <span className="font-semibold text-slate-900">+ {formatarMoeda(dadosRecibo.taxaVisitaDomicilio)}</span>
                </div>
              ) : dadosRecibo.isAtendimentoDomicilio && infoVisita.taxaVisitaIsenta ? (
                <div className="flex justify-between text-slate-800">
                  <span>Taxa de Visita (Domicílio):</span>
                  <span className="font-bold text-emerald-600">Isenta (serviço aprovado)</span>
                </div>
              ) : null
            ) : infoVisita.temServicoExterno ? (
              <div className="flex justify-between text-slate-800">
                <span>Taxa de Visita (Domicílio):</span>
                <span className={infoVisita.taxaVisitaIsenta && valorFrete === 0 ? "font-bold text-emerald-600" : "font-semibold text-slate-900"}>
                  {infoVisita.taxaVisitaIsenta && valorFrete === 0
                    ? 'Isenta (serviço aprovado)'
                    : `+ ${formatarMoeda(infoVisita.taxaVisitaCobrada > 0 ? infoVisita.taxaVisitaCobrada : valorFrete)}`}
                </span>
              </div>
            ) : !ehRetirada ? (
              <div className="flex justify-between text-slate-800">
                <span>Frete{formaEntregaTexto ? ` (${formaEntregaTexto})` : ''}:</span>
                <span className="font-semibold text-slate-900">
                  {valorFrete > 0 ? `+ ${formatarMoeda(valorFrete)}` : 'Grátis'}
                </span>
              </div>
            ) : null}

            <div className="border-t border-dashed border-slate-300 pt-2 my-1" />

            <div className="flex justify-between items-center text-sm font-black text-slate-950 pt-0.5">
              <span>VALOR TOTAL:</span>
              <span className="text-base font-black">{formatarMoeda(valorTotal)}</span>
            </div>
          </div>

          {/* Status do Pagamento */}
          {(pagInfo.ehCaderneta || pagInfo.ehFiado) && Number(pedido.saldo_devedor) > 0 && (
            <div className="p-2 bg-red-50 border border-red-200 rounded-lg text-center space-y-0.5">
              <span className="text-[10px] font-bold text-red-800 uppercase tracking-wider block">
                {pagInfo.ehCaderneta ? 'Saldo Caderneta' : 'Saldo a Pagar (Fiado)'}
              </span>
              <span className="text-sm font-black text-red-600">{formatarMoeda(Number(pedido.saldo_devedor))}</span>
              {obterInfoVencimentoFiado(pedido).temVencimento && (
                <span className="text-[11px] font-bold text-red-700 block pt-0.5">
                  Data de Vencimento: {obterInfoVencimentoFiado(pedido).formatada}
                </span>
              )}
            </div>
          )}

          <div className={`mt-2.5 p-2.5 rounded-lg border text-xs ${
            pagInfo.ehCaderneta
              ? 'bg-purple-50 border-purple-200'
              : pagInfo.foiPago
              ? 'bg-emerald-50 border-emerald-200'
              : infoEntrega
              ? 'bg-amber-50 border-amber-200'
              : 'bg-amber-50 border-amber-200'
          }`}>
            <div className="flex justify-between items-center pb-1.5 border-b border-dashed border-slate-200">
              <span className="font-bold text-[10px] text-slate-700 uppercase">Status Pagamento:</span>
              <span className={`font-black text-[10px] px-1.5 py-0.5 rounded ${
                pagInfo.ehCaderneta
                  ? 'bg-purple-100 text-purple-800'
                  : pagInfo.foiPago
                  ? 'bg-emerald-100 text-emerald-800'
                  : infoEntrega
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-amber-100 text-amber-800'
              }`}>
                {pedido.status_pagamento === 'aguardando_pesagem'
                  ? 'AGUARDANDO PESAGEM / SEPARAÇÃO'
                  : pagInfo.ehCaderneta
                  ? 'CADERNETA'
                  : pagInfo.foiPago
                  ? '✓ PAGO'
                  : infoEntrega
                  ? (ehRetiradaOuLoja
                      ? (infoEntrega.tipo === 'dinheiro' ? 'DINHEIRO NA LOJA' : infoEntrega.tipo === 'debito' ? 'DÉBITO NA LOJA' : 'CRÉDITO NA LOJA')
                      : infoEntrega.badgeTexto.toUpperCase())
                  : 'AGUARDANDO PAGAMENTO'}
              </span>
            </div>
            {pagInfo.foiPago && pagInfo.dataPagamento && (
              <div className="flex justify-between items-center text-[11px] pt-1.5 pb-1 border-b border-dashed border-emerald-200">
                <span className="font-semibold text-slate-700">Data do Pagamento:</span>
                <span className="font-bold text-slate-900">{formatarDataHoraCurtaRecibo(pagInfo.dataPagamento)}</span>
              </div>
            )}
            {infoEntrega && !pagInfo.foiPago && (
              <div className="p-2.5 mt-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-900 text-[11px] leading-relaxed">
                <div className="font-bold">
                  Forma de Cobrança: {ehRetiradaOuLoja
                    ? `Pagamento presencial na loja via ${infoEntrega.tipo === 'dinheiro' ? 'Dinheiro' : infoEntrega.tipo === 'debito' ? 'Cartão de Débito' : 'Cartão de Crédito'}. Efetue o pagamento diretamente na recepção/caixa da loja.`
                    : `Pagamento presencial na entrega via ${infoEntrega.tipo === 'dinheiro' ? 'Dinheiro' : infoEntrega.tipo === 'debito' ? 'Cartão de Débito' : 'Cartão de Crédito'}. Aguarde a chegada do entregador para efetuar o pagamento.`}
                </div>
                {infoEntrega.tipo === 'dinheiro' && infoEntrega.temTroco && infoEntrega.troco && infoEntrega.troco > 0 && (
                  <div className="text-[10px] text-amber-800 font-medium mt-0.5">
                    Troco preparado para {formatarMoeda(infoEntrega.pagaCom || 0)} (Troco a levar: {formatarMoeda(infoEntrega.troco)}).
                  </div>
                )}
                {infoEntrega.tipo === 'credito' && infoEntrega.parcelas && infoEntrega.parcelas > 1 && (
                  <div className="text-[10px] text-amber-800 font-medium mt-0.5">
                    Parcelamento: {infoEntrega.parcelas}x de {formatarMoeda(infoEntrega.valorParcela || 0)}.
                  </div>
                )}
              </div>
            )}
            {infoEntrega && pagInfo.foiPago && (
              <div className="p-1.5 mt-2 rounded bg-emerald-100/70 border border-emerald-300 text-emerald-900 text-xs font-semibold text-center">
                {ehRetiradaOuLoja
                  ? '✓ Pagamento presencial na loja realizado com sucesso.'
                  : '✓ Pagamento presencial na entrega realizado com sucesso.'}
              </div>
            )}
            {pedido.status_pagamento === 'aguardando_pesagem' && (
              <div className="p-2 mt-2 rounded bg-amber-500/10 border border-amber-500/30 text-amber-800 text-[11px] leading-relaxed">
                ⚠️ AVISO: Valor estimado sujeito a pequena variação após a pesagem real dos produtos na loja. Aguarde a confirmação e a mensagem da loja para efetuar o pagamento.
              </div>
            )}
            {pagInfo.ehCaderneta && (
              <div className="p-1.5 mt-1.5 rounded bg-purple-100/60 border border-purple-200 text-purple-900 text-xs font-bold text-center">
                {pagInfo.mensagemCaderneta || (() => {
                  const infoVenc = obterInfoVencimentoFiado(pedido);
                  const partes = (infoVenc.formatada || '').split('/');
                  const textoDiaMes = (partes[0] && partes[1]) ? `${partes[0]}/${partes[1]}` : infoVenc.formatada;
                  return `Anotado na caderneta para pagamento no dia ${textoDiaMes}`;
                })()}
              </div>
            )}
            {pagInfo.foiPago && pagInfo.pagamentosDetalhados.length > 0 && (
              <div className="space-y-1.5 pt-1.5 text-slate-800">
                {pagInfo.pagamentosDetalhados.map((pag, idx) => (
                  <div key={idx} className="flex justify-between items-start text-[11px]">
                    <div>
                      <span className="font-bold text-slate-900 block">{pag.forma}{pag.parcelas ? ` (${pag.parcelas}x)` : ''}</span>
                      {pag.origemGateway && (
                        <span className="text-[10px] text-slate-500 block font-medium">Origem: {pag.origemGateway}</span>
                      )}
                    </div>
                    <span className="font-bold text-slate-900">{formatarMoeda(pag.valor)}</span>
                  </div>
                ))}
                <div className="flex justify-between font-extrabold text-emerald-900 pt-1.5 border-t border-emerald-200 text-xs">
                  <span>Valor Pago:</span>
                  <span>{formatarMoeda(pagInfo.totalPago)}</span>
                </div>
              </div>
            )}
          </div>

          {dadosRecibo.agendamentosFormatados.length > 0 && (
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
          )}

          <div className="border-t border-slate-300 my-2" />

          {/* Data por Extenso */}
          <div className="text-center text-[11px] text-slate-600">
            Pedido registrado em {formatarDataRecibo(pedido.data_venda || pedido.criado_em)}
          </div>

          <div className="text-center text-[9px] text-slate-500 pt-1 border-t border-slate-200">
            Comprovante Oficial • Rubi PDV • rubi.ia.br
          </div>
        </div>
      </div>
    </div>
  );
};
