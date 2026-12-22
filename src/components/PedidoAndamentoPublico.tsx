import React, { useState, useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Package,
  MapPin,
  Phone,
  Mail,
  Instagram,
  ShoppingBag,
  ExternalLink,
  Store,
  MessageCircle,
  AlertCircle,
  Printer,
  Download,
  Copy,
  CheckCircle2,
  Loader2,
  Scale,
  CreditCard,
  Calendar,
  Clock,
  Paperclip,
  Upload,
  X,
  Share2,
  FileText
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  SELECT_AGENDAMENTO_PUBLICO_COM_RELACOES,
  SELECT_CLIENTE_PUBLICO,
  SELECT_HISTORICO_PEDIDO_PUBLICO,
  SELECT_ITEM_PEDIDO_PUBLICO,
  SELECT_LOJA_PUBLICA,
  SELECT_PAGAMENTO_PEDIDO_COM_FORMA,
  SELECT_PAGAMENTO_PREVISTO_PUBLICO,
  SELECT_PEDIDO_ENTREGA_PUBLICO,
  SELECT_PEDIDO_PUBLICO,
  SELECT_PEDIDO_PUBLICO_COMPLETO,
} from '../lib/publicSelects';
import { Pedido, Loja, ItemPedido } from '../types';
import { formatarDataPtBr } from '../services/agendamentoService';
import { formatarDataLocal, formatarHoraLocal } from '../utils/dateTime';
import {
  obterDadosPagamentoRecibo,
  obterInfoEntregaRecibo,
  PrintService
} from '../services/printService';
import { ReceiptPdfService } from '../services/receiptPdfService';
import { formatarMoeda } from '../utils/formatters';
import { extrairInfoPagamentoEntrega } from '../utils/statusPedidoUtils';
import {
  resolverDadosReciboPedido,
  formatarTelefoneComDdiLimpo,
  isEmailSinteticoHubi
} from '../utils/reciboServicoHelper';
import { useTheme } from '../contexts/ThemeContext';
import {
  consolidarHistoricoPedidos,
  formatarDataHoraHistorico
} from '../utils/historicoPedidoUtils';
import { paymentGatewayService } from '../services/paymentGatewayService';
import { montarItensCheckoutOnlinePedido } from './catalogo/regrasDecisaoPagamentoCatalogo';
import {
  abrirWhatsappComprovanteDireto,
  enviarComprovantePedidoCatalogo,
  montarLinkWhatsappComprovantePix,
  obterEstadoAcaoPagamentoCatalogo,
  pedidoEhPixCatalogo
} from '../services/comprovantePedidoService';

export const PedidoAndamentoPublico: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { isDark } = useTheme();
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [loja, setLoja] = useState<Loja | null>(null);
  const [historico, setHistorico] = useState<any[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [copiado, setCopiado] = useState<boolean>(false);
  const [baixandoPdf, setBaixandoPdf] = useState<boolean>(false);
  const [gerandoLinkPagamento, setGerandoLinkPagamento] = useState<boolean>(false);
  const [erroPagamentoOnline, setErroPagamentoOnline] = useState<string | null>(null);
  const [linkCheckoutGerado, setLinkCheckoutGerado] = useState<string | null>(null);
  const [modalComprovanteAberto, setModalComprovanteAberto] = useState<boolean>(false);
  const [arquivoComprovante, setArquivoComprovante] = useState<File | null>(null);
  const [previewComprovanteUrl, setPreviewComprovanteUrl] = useState<string | null>(null);
  const [enviandoComprovante, setEnviandoComprovante] = useState<boolean>(false);
  const [comprovanteEnviadoSucesso, setComprovanteEnviadoSucesso] = useState<boolean>(false);
  const [linkWhatsappComprovante, setLinkWhatsappComprovante] = useState<string | null>(null);
  const [erroComprovante, setErroComprovante] = useState<string | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState<number>(0);
  const reciboRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!arquivoComprovante || !arquivoComprovante.type.startsWith('image/')) {
      setPreviewComprovanteUrl(null);
      return;
    }
    const objUrl = URL.createObjectURL(arquivoComprovante);
    setPreviewComprovanteUrl(objUrl);
    return () => {
      URL.revokeObjectURL(objUrl);
    };
  }, [arquivoComprovante]);

  useEffect(() => {
    let cancelado = false;

    const carregarDados = async () => {
      if (!id) return;
      try {
        const rawId = (id || '').trim();
        const numMatch = rawId.match(/^(?:#|PED-|c-)?(\d+)$/i);
        const ehUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawId);

        const aplicarFiltro = (q: any) => {
          if (numMatch) {
            return q.eq('numero_pedido', parseInt(numMatch[1], 10));
          } else if (ehUuid) {
            return q.eq('id', rawId);
          } else {
            const apenasDigitos = rawId.replace(/\D/g, '');
            if (apenasDigitos.length > 0 && apenasDigitos.length <= 10) {
              return q.eq('numero_pedido', parseInt(apenasDigitos, 10));
            } else {
              return q.eq('id', rawId);
            }
          }
        };

        let query = supabase
          .from('pedidos')
          .select(SELECT_PEDIDO_PUBLICO_COMPLETO);

        query = aplicarFiltro(query);

        let { data: pedidosData, error } = await query;
        let ped = pedidosData?.[0];

        // Fallback resiliente: caso a query com todas as relações aninhadas falhe
        if (error || !ped) {
          console.warn('[PedidoAndamentoPublico] Tentando busca direta resiliente do pedido...', error);
          let simpleQuery = supabase.from('pedidos').select(SELECT_PEDIDO_PUBLICO);
          simpleQuery = aplicarFiltro(simpleQuery);
          const { data: simplePed, error: simpleErr } = await simpleQuery.maybeSingle();

          if (simplePed && !simpleErr) {
            ped = simplePed as any;
            const [itensRes, clienteRes, pagRes, entregaRes, prevRes, agendRes] = await Promise.allSettled([
              supabase.from('itens_pedido').select(SELECT_ITEM_PEDIDO_PUBLICO).eq('pedido_id', simplePed.id),
              simplePed.cliente_id ? supabase.from('clientes').select(SELECT_CLIENTE_PUBLICO).eq('id', simplePed.cliente_id).maybeSingle() : Promise.resolve({ data: null }),
              supabase.from('pagamentos_pedido').select(SELECT_PAGAMENTO_PEDIDO_COM_FORMA).eq('pedido_id', simplePed.id),
              supabase.from('pedido_entregas').select(SELECT_PEDIDO_ENTREGA_PUBLICO).eq('pedido_id', simplePed.id),
              supabase.from('pedidos_pagamentos_previstos').select(SELECT_PAGAMENTO_PREVISTO_PUBLICO).eq('pedido_id', simplePed.id),
              supabase.from('agendamentos_servicos').select(SELECT_AGENDAMENTO_PUBLICO_COM_RELACOES).eq('pedido_id', simplePed.id)
            ]);

            if (itensRes.status === 'fulfilled' && (itensRes.value as any)?.data) {
              (ped as any).itens = (itensRes.value as any).data;
            }
            if (clienteRes.status === 'fulfilled' && (clienteRes.value as any)?.data) {
              (ped as any).cliente = (clienteRes.value as any).data;
            }
            if (pagRes.status === 'fulfilled' && (pagRes.value as any)?.data) {
              (ped as any).pagamentos = (pagRes.value as any).data;
            }
            if (entregaRes.status === 'fulfilled' && (entregaRes.value as any)?.data) {
              (ped as any).pedido_entregas = (entregaRes.value as any).data;
            }
            if (prevRes.status === 'fulfilled' && (prevRes.value as any)?.data) {
              (ped as any).pagamentos_previstos = (prevRes.value as any).data;
            }
            if (agendRes.status === 'fulfilled' && (agendRes.value as any)?.data) {
              (ped as any).agendamentos = (agendRes.value as any).data;
            }
          }
        }

        if (ped && !cancelado) {
          if (!(ped as any).pedido_entrega && (ped as any).pedido_entregas) {
            (ped as any).pedido_entrega = Array.isArray((ped as any).pedido_entregas)
              ? (ped as any).pedido_entregas[0]
              : (ped as any).pedido_entregas;
          }
          setPedido(ped as unknown as Pedido);
          if (ped.loja_id) {
            const { data: lojaData } = await supabase
              .from('lojas')
              .select(SELECT_LOJA_PUBLICA)
              .eq('id', ped.loja_id)
              .single();
            if (lojaData && !cancelado) setLoja(lojaData as unknown as Loja);
          }

          // Carrega histórico real do pedido
          const { data: histData } = await supabase
            .from('historico_pedidos')
            .select(SELECT_HISTORICO_PEDIDO_PUBLICO)
            .eq('pedido_id', ped.id)
            .order('criado_em', { ascending: true });

          if (histData && !cancelado) {
            const consolidado = consolidarHistoricoPedidos(histData);
            setHistorico(consolidado);
          }
        }
      } catch (err) {
        console.error('Erro ao carregar andamento do pedido:', err);
      } finally {
        if (!cancelado) setCarregando(false);
      }
    };

    carregarDados();

    // Inscrição Realtime para atualizar status e histórico ao vivo escopado ao pedido
    const canalNome = `andamento_pedido_${id}_${Math.random().toString(36).substring(2, 9)}`;
    const canal = supabase
      .channel(canalNome)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pedidos' },
        () => {
          carregarDados();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pedido_entregas' },
        () => {
          carregarDados();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pedidos_pagamentos_previstos' },
        () => {
          carregarDados();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'historico_pedidos' },
        () => {
          carregarDados();
        }
      )
      .subscribe();

    return () => {
      cancelado = true;
      supabase.removeChannel(canal);
    };
  }, [id, refreshTrigger]);

  if (carregando) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-300 p-4">
        <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-sm font-medium">Carregando andamento do seu pedido...</p>
      </div>
    );
  }

  if (!pedido) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-300 p-4 text-center">
        <AlertCircle className="w-12 h-12 text-amber-500 mb-3" />
        <h2 className="text-lg font-bold text-slate-100">Pedido não encontrado</h2>
        <p className="text-xs text-slate-400 mt-1 max-w-sm">
          Verifique o link informado ou entre em contato com a loja para mais informações.
        </p>
      </div>
    );
  }

  const itens = (pedido.itens || (pedido as any).itens_pedido || []) as ItemPedido[];
  const cliente = pedido.cliente;
  const configExtras = (loja as any)?.configuracoes_extras || {};
  const instagram = configExtras.instagram || '@' + (loja?.slug_catalogo || 'loja');
  const enderecoLoja = [
    loja?.endereco_logradouro,
    loja?.endereco_numero,
    loja?.endereco_bairro,
    loja?.endereco_cidade
  ].filter(Boolean).join(', ') || 'Endereço da Loja';

  const logoUrl = loja?.url_logo;
  const pe = (pedido as any)?.pedido_entregas?.[0] || (pedido as any)?.pedido_entrega;
  const linkRastreio = (pedido.link_rastreio || pe?.link_rastreio || '').trim();
  const provEntrega = (pe?.provedor || (pedido as any).metadados?.provedor_frete || pedido.nome_app || pedido.nome_transportadora || '').toLowerCase();
  const ehModalidadeUber = provEntrega.includes('uber') || linkRastreio.includes('uber.com') || linkRastreio.includes('ubr.to');
  const temLinkUberValido = Boolean(
    ehModalidadeUber &&
    linkRastreio &&
    (linkRastreio.startsWith('http://') || linkRastreio.startsWith('https://'))
  );
  const pinEntrega = pe?.pin_entrega || pedido.pin_entrega || null;

  // Status efetivo considerando entrega
  const statusEfetivo = pe?.status_envio === 'entregue' ? 'entregue' : (pedido.status || 'pendente');
  const ehEntregue = statusEfetivo === 'entregue' || statusEfetivo === 'concluido';
  const ehCancelado = statusEfetivo === 'cancelado' || pe?.status_envio === 'cancelado';
  const ehEmRota = statusEfetivo === 'saiu_para_entrega' || statusEfetivo === 'enviado' || pe?.status_envio === 'em_transito';

  let iconeStatus = '📦';
  let tituloStatus = 'Pendente';

  if (pedido.status_pagamento === 'aguardando_pesagem') {
    iconeStatus = '⚖️';
    tituloStatus = 'Aguardando Pesagem / Separação';
  } else if (ehEntregue) {
    iconeStatus = '✓';
    tituloStatus = statusEfetivo === 'concluido' ? 'Pedido Concluído' : 'Pedido Entregue';
  } else if (ehCancelado) {
    iconeStatus = '✕';
    tituloStatus = 'Pedido Cancelado';
  } else if (ehEmRota) {
    iconeStatus = '🚗';
    tituloStatus = 'Em Rota de Entrega';
  } else if (statusEfetivo === 'pronto_para_retirar') {
    iconeStatus = '🛍️';
    tituloStatus = 'Pronto para Retirada';
  } else if (statusEfetivo === 'em_producao' || (statusEfetivo as string) === 'em_preparacao') {
    iconeStatus = '⏳';
    tituloStatus = 'Em Preparação';
  } else if (statusEfetivo === 'confirmado' || statusEfetivo === 'aguardando_envio') {
    iconeStatus = '✓';
    tituloStatus = statusEfetivo === 'aguardando_envio' ? 'Aguardando Envio' : 'Pedido Confirmado';
  }

  // Dados do Recibo
  const {
    ehRetirada,
    formaEntregaTexto,
    labelEndereco,
    enderecoExibicao
  } = obterInfoEntregaRecibo(pedido, loja);

  const dadosRecibo = resolverDadosReciboPedido(pedido, itens, loja);
  const infoEntrega = extrairInfoPagamentoEntrega(pedido);
  const ehRetiradaOuLoja = Boolean(
    ehRetirada ||
    (dadosRecibo.isSomenteServico && !dadosRecibo.isAtendimentoDomicilio) ||
    /retirada|balc[aã]o|na\s+loja/i.test(formaEntregaTexto)
  );
  const estadoAcaoPagamento = obterEstadoAcaoPagamentoCatalogo(pedido, {
    ehPresencial: Boolean(infoEntrega),
    historico
  });
  const ehPixPedido = pedidoEhPixCatalogo(pedido, historico);

  const handleEfetuarPagamentoAgora = async () => {
    if (!pedido || !loja || gerandoLinkPagamento) return;

    setErroPagamentoOnline(null);

    if (linkCheckoutGerado) {
      window.location.href = linkCheckoutGerado;
      return;
    }

    const mercadoPagoAtivo = Boolean(
      (loja as any)?.configuracoes_extras?.pagamentos_digitais?.mercado_pago?.ativo
    );
    if (!mercadoPagoAtivo) {
      setErroPagamentoOnline(
        'O pagamento online (Mercado Pago) não está ativo nesta loja no momento. Entre em contato com a loja para concluir o pagamento.'
      );
      return;
    }

    try {
      setGerandoLinkPagamento(true);

      const itensPreference = montarItensCheckoutOnlinePedido({
        numeroPedido: pedido.numero_pedido,
        nomeLoja: loja.nome_fantasia,
        valorTotal: Number(pedido.valor_total || 0),
        saldoDevedor: Number(pedido.saldo_devedor || 0),
        valorDesconto: Number(pedido.valor_desconto || 0),
        valorFrete: Number(pedido.valor_frete || 0),
        valorTaxaDomicilio: Number((pedido as any).valor_taxa_domicilio || 0),
        itens
      });

      const emailBruto = (pedido.cliente_email_avulso || pedido.cliente?.email || '').trim();
      const emailEfetivo =
        emailBruto && !isEmailSinteticoHubi(emailBruto) ? emailBruto : undefined;

      const linkRes = await paymentGatewayService.gerarLinkMercadoPago({
        loja,
        itens: itensPreference,
        pedidoNumero: pedido.numero_pedido || 0,
        clienteEmail: emailEfetivo
      });

      if (linkRes.sucesso && linkRes.linkPagamento) {
        setLinkCheckoutGerado(linkRes.linkPagamento);
        window.location.href = linkRes.linkPagamento;
        return;
      }

      setErroPagamentoOnline(
        'Não foi possível iniciar o pagamento online agora. Tente novamente em instantes ou fale com a loja pelo WhatsApp.'
      );
    } catch {
      console.warn('[PedidoAndamentoPublico] Falha ao iniciar checkout online do pedido.');
      setErroPagamentoOnline(
        'Não foi possível iniciar o pagamento online agora. Tente novamente em instantes ou fale com a loja pelo WhatsApp.'
      );
    } finally {
      setGerandoLinkPagamento(false);
    }
  };

  const handleEnviarComprovantePix = async () => {
    if (!pedido?.id || !pedido?.loja_id || !arquivoComprovante) return;
    try {
      setEnviandoComprovante(true);
      setErroComprovante(null);

      const arquivoSelecionado = arquivoComprovante;
      const resultado = await enviarComprovantePedidoCatalogo({
        pedidoId: pedido.id,
        lojaId: pedido.loja_id,
        arquivo: arquivoSelecionado
      });

      setPedido((prev) =>
        prev
          ? {
              ...prev,
              comprovante_pagamento_url: resultado.url,
              comprovante_enviado_em: resultado.enviadoEm,
              forma_pagamento_catalogo:
                resultado.formaPagamentoCatalogo || prev.forma_pagamento_catalogo || 'pix'
            }
          : prev
      );

      const urlWpp = montarLinkWhatsappComprovantePix({
        whatsappLoja: loja?.whatsapp || loja?.telefone,
        numeroPedido: pedido.numero_pedido,
        nomeCliente: pedido.cliente?.nome || pedido.cliente_nome_avulso || 'Cliente',
        valorTotal: Number(pedido.valor_total || 0),
        comprovanteUrl: resultado.url
      });
      setLinkWhatsappComprovante(urlWpp);
      if (urlWpp) {
        abrirWhatsappComprovanteDireto(urlWpp);
      }

      setComprovanteEnviadoSucesso(true);
      setRefreshTrigger((prev) => prev + 1);
    } catch (err: any) {
      setErroComprovante(
        err?.message || 'Não foi possível enviar o comprovante. Tente novamente.'
      );
    } finally {
      setEnviandoComprovante(false);
    }
  };

  const badgeEstilo = ehRetirada
    ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20'
    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20';

  const handleIniciarNovaCompra = (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    try {
      localStorage.setItem('hubi_fechar_pedidos_catalogo', Date.now().toString());
    } catch {
      // ignore
    }

    const destino = loja?.slug_catalogo ? `/catalog/${loja.slug_catalogo}?fechar_pedidos=true` : `/catalog?fechar_pedidos=true`;

    if (window.opener && !window.opener.closed) {
      try {
        window.opener.postMessage({ type: 'HUBI_FECHAR_MODAL_PEDIDOS' }, '*');
        window.opener.focus();
        window.close();
        return;
      } catch {
        // Fallback para redirecionar se fechar aba for bloqueado pelo navegador
      }
    }

    window.location.href = destino;
  };

  const valorSubtotal = Number(
    (pedido as any).subtotal_produtos ||
    pedido.subtotal ||
    (itens.reduce((acc, i) => acc + Number(i.subtotal || (Number(i.preco_venda_unitario) * Number(i.quantidade)) || 0), 0)) ||
    pedido.valor_total ||
    0
  );
  const valorDesconto = Number(pedido.valor_desconto || 0);
  const valorFrete = Number(pedido.valor_frete || 0);
  const valorTotal = Number(pedido.valor_total || 0);
  const pagInfo = obterDadosPagamentoRecibo(pedido);

  // Ações do Recibo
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

  const handleCopiarRecibo = () => {
    if (!pedido || !loja) return;
    const txt = PrintService.generateWhatsAppMessage(pedido, loja);
    navigator.clipboard.writeText(txt);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  const formatarDataHora = (dataStr: string) => {
    return formatarDataHoraHistorico(dataStr);
  };

  const mapearStatusParaTitulo = (st: string) => {
    switch (st) {
      case 'criacao':
      case 'pendente':
        return 'Pedido Realizado';
      case 'aguardando_pesagem':
        return 'Aguardando Pesagem / Separação';
      case 'pesagem_confirmada':
      case 'pesagem_concluida':
        return 'Pesagem Confirmada na Balança';
      case 'confirmado':
        return 'Pedido Confirmado';
      case 'aguardando_envio':
        return 'Aguardando Envio';
      case 'em_producao':
      case 'em_preparacao':
        return 'Em Preparação';
      case 'pronto_para_retirar':
        return 'Pronto para Retirada';
      case 'enviado':
      case 'saiu_para_entrega':
        return 'Despachado / Em Rota';
      case 'entregue':
        return 'Entregue';
      case 'concluido':
        return 'Concluído';
      case 'cancelado':
        return 'Cancelado';
      default:
        return st;
    }
  };

  // Linha do tempo baseada no histórico real
  type TimelineItem = { titulo: string; dataHora: string; descricao?: string; destaque: boolean };
  let timelineItens: TimelineItem[] = [];

  if (historico && historico.length > 0) {
    timelineItens = historico.map((h, idx, arr) => {
      const isLast = idx === arr.length - 1;
      const statusNome = h.status_novo || h.tipo_evento;
      const tituloCustom =
        h.tipo_evento === 'comprovante_enviado'
          ? 'Comprovante Pix Enviado'
          : mapearStatusParaTitulo(statusNome);
      return {
        titulo: tituloCustom,
        dataHora: formatarDataHora(h.criado_em),
        descricao: h.descricao || undefined,
        destaque: isLast
      };
    });
  } else {
    timelineItens.push({
      titulo: 'Pedido Confirmado',
      dataHora: formatarDataHora(pedido.criado_em || ''),
      destaque: !ehEmRota && !ehEntregue
    });

    if (ehEmRota || ehEntregue) {
      timelineItens.push({
        titulo: 'Despachado / Em Rota',
        dataHora: formatarDataHora(pe?.despachado_em || pedido.atualizado_em || ''),
        descricao: ehModalidadeUber ? 'Despachado via Uber Direct' : undefined,
        destaque: ehEmRota && !ehEntregue
      });
    }

    if (ehEntregue) {
      timelineItens.push({
        titulo: 'Pedido Entregue',
        dataHora: formatarDataHora(pe?.atualizado_em || pedido.atualizado_em || ''),
        descricao: 'Entrega finalizada com sucesso',
        destaque: true
      });
    }
  }

  return (
    <div className={`min-h-screen pb-16 font-sans transition-colors duration-200 ${
      isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-100 text-slate-900'
    }`}>
      {/* TOPO COM LOGO DA LOJA */}
      <div className={`border-b py-4 px-4 flex justify-center sticky top-0 z-20 backdrop-blur-md ${
        isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white/95 border-slate-200'
      }`}>
        {logoUrl ? (
          <img src={logoUrl} alt={loja?.nome_fantasia} className="h-10 max-w-[180px] object-contain" />
        ) : (
          <div className="flex items-center gap-2 font-black text-base text-emerald-500">
            <Store className="w-5 h-5" />
            <span className={isDark ? 'text-white' : 'text-slate-900'}>{loja?.nome_fantasia || 'Rubi'}</span>
          </div>
        )}
      </div>

      <div className="max-w-5xl mx-auto px-4 pt-6 space-y-6">
        <div className="flex items-center gap-2 text-xs">
          <Package className="w-4 h-4 text-emerald-500" />
          <span className={`font-bold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
            Andamento do pedido #{pedido.numero_pedido || pedido.id.slice(0, 5)}
          </span>
        </div>

        {/* GRID PRINCIPAL: STATUS (ESQUERDA) + RECIBO (DIREITA) */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          {/* COLUNA ESQUERDA: STATUS E HISTÓRICO REAL */}
          <div className="md:col-span-6 space-y-6">
            {/* Card Status Atual */}
            <div className={`border rounded-3xl p-6 text-center space-y-4 shadow-xl ${
              isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
            }`}>
              <div className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto text-xl font-bold border ${
                ehEntregue
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                  : ehCancelado
                  ? 'bg-rose-500/20 text-rose-400 border-rose-500/40'
                  : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
              }`}>
                {iconeStatus}
              </div>

              <div>
                <h3 className={`text-xl font-black capitalize ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                  {tituloStatus}
                </h3>
                <span className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {formatarDataLocal(pedido.criado_em || Date.now())} às{' '}
                  {formatarHoraLocal(pedido.criado_em || Date.now(), { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>

              {/* Alerta de Pesagem e Botão de Pagamento */}
              {pedido.status_pagamento === 'aguardando_pesagem' && (
                <div className={`p-3.5 rounded-2xl text-left space-y-1.5 border ${
                  isDark
                    ? 'bg-slate-800/80 border-slate-700 text-slate-200'
                    : 'bg-emerald-50/70 border-emerald-200 text-slate-800'
                }`}>
                  <div className={`flex items-center gap-2 font-bold text-xs ${
                    isDark ? 'text-emerald-400' : 'text-emerald-900'
                  }`}>
                    <Scale className="w-4 h-4 shrink-0" />
                    <span>Conferência de Peso em Andamento</span>
                  </div>
                  <p className={`text-[11px] leading-relaxed font-medium ${
                    isDark ? 'text-slate-300' : 'text-slate-700'
                  }`}>
                    Seu pedido contém itens vendidos por quilo. A loja está pesando os produtos na balança para apurar o valor final exato. Assim que concluído, o botão de pagamento será liberado aqui.
                  </p>
                </div>
              )}

              {pedido.status_pagamento === 'aguardando_pagamento' && (pedido as any).status !== 'cancelado' && (
                <div className="pt-1">
                  {infoEntrega ? (
                    <div className={`p-4 rounded-2xl border text-left space-y-1.5 shadow-sm ${
                      isDark
                        ? 'bg-amber-950/30 border-amber-800/50 text-amber-200'
                        : 'bg-amber-50/90 border-amber-200 text-amber-900'
                    }`}>
                      <div className="flex items-center gap-2 font-black text-xs uppercase tracking-wider">
                        {infoEntrega.tipo === 'dinheiro' ? (
                          <>
                            <span className="text-base">💵</span>
                            <span>{ehRetiradaOuLoja ? 'Pagamento na Loja (Dinheiro)' : 'Pagamento em Dinheiro na Entrega'}</span>
                          </>
                        ) : infoEntrega.tipo === 'debito' ? (
                          <>
                            <span className="text-base">💳</span>
                            <span>{ehRetiradaOuLoja ? 'Pagamento na Loja (Cartão de Débito)' : 'Pagamento com Cartão de Débito na Entrega'}</span>
                          </>
                        ) : (
                          <>
                            <span className="text-base">💳</span>
                            <span>{ehRetiradaOuLoja ? 'Pagamento na Loja (Cartão de Crédito)' : 'Pagamento com Cartão de Crédito na Entrega'}</span>
                          </>
                        )}
                      </div>
                      <p className={`text-[11px] leading-relaxed font-medium ${
                        isDark ? 'text-amber-300/90' : 'text-amber-800/90'
                      }`}>
                        {ehRetiradaOuLoja ? (
                          infoEntrega.tipo === 'dinheiro'
                            ? (infoEntrega.temTroco && infoEntrega.troco && infoEntrega.troco > 0
                                ? `Pagamento presencial na loja via Dinheiro (troco para ${formatarMoeda(infoEntrega.pagaCom || 0)}: ${formatarMoeda(infoEntrega.troco)}). Efetue o pagamento diretamente na recepção/caixa da loja.`
                                : 'Pagamento presencial na loja via Dinheiro. Efetue o pagamento diretamente na recepção/caixa da loja.')
                            : infoEntrega.tipo === 'debito'
                            ? 'Pagamento presencial na loja via Cartão de Débito. Efetue o pagamento diretamente na recepção/caixa da loja.'
                            : (infoEntrega.parcelas && infoEntrega.parcelas > 1
                                ? `Pagamento presencial na loja via Cartão de Crédito (${infoEntrega.parcelas}x de ${formatarMoeda(infoEntrega.valorParcela || 0)}). Efetue o pagamento diretamente na recepção/caixa da loja.`
                                : 'Pagamento presencial na loja via Cartão de Crédito. Efetue o pagamento diretamente na recepção/caixa da loja.')
                        ) : (
                          infoEntrega.tipo === 'dinheiro'
                            ? (infoEntrega.temTroco && infoEntrega.troco && infoEntrega.troco > 0
                                ? `Troco preparado para ${formatarMoeda(infoEntrega.pagaCom || 0)} (Troco: ${formatarMoeda(infoEntrega.troco)}). Aguarde a chegada do entregador para efetuar o pagamento.`
                                : 'Pagamento em valor exato, sem necessidade de troco. Aguarde a chegada do entregador para efetuar o pagamento.')
                            : infoEntrega.tipo === 'debito'
                            ? 'O entregador levará a máquina de cartão habilitada para Débito. Aguarde a chegada do entregador para efetuar o pagamento.'
                            : (infoEntrega.parcelas && infoEntrega.parcelas > 1
                                ? `O entregador levará a máquina de cartão habilitada para Crédito (${infoEntrega.parcelas}x de ${formatarMoeda(infoEntrega.valorParcela || 0)}). Aguarde a chegada do entregador para efetuar o pagamento.`
                                : 'O entregador levará a máquina de cartão habilitada para Crédito. Aguarde a chegada do entregador para efetuar o pagamento.')
                        )}
                      </p>
                    </div>
                  ) : estadoAcaoPagamento === 'comprovante_enviado' ? (
                    <div className={`p-3.5 rounded-2xl border text-center space-y-1 ${
                      isDark
                        ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-300'
                        : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    }`}>
                      <div className="flex items-center justify-center gap-2 font-black text-xs">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Comprovante Enviado • Aguardando confirmação da loja</span>
                      </div>
                    </div>
                  ) : estadoAcaoPagamento === 'enviar_comprovante_pix' ? (
                    <div className="space-y-2">
                      <p className={`text-xs font-semibold ${
                        isDark ? 'text-cyan-300' : 'text-cyan-800'
                      }`}>
                        Pix registrado • Aguardando comprovante/confirmação
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setArquivoComprovante(null);
                          setComprovanteEnviadoSucesso(false);
                          setLinkWhatsappComprovante(null);
                          setErroComprovante(null);
                          setModalComprovanteAberto(true);
                        }}
                        className="w-full py-3.5 px-4 rounded-2xl bg-cyan-600 hover:bg-cyan-500 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-cyan-600/25 transition cursor-pointer active:scale-95 border border-cyan-500"
                      >
                        <Paperclip className="w-4 h-4" />
                        <span>Enviar Comprovante do Pix</span>
                      </button>
                    </div>
                  ) : estadoAcaoPagamento === 'pagar_pedido' ? (
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={gerandoLinkPagamento}
                        onClick={() => {
                          void handleEfetuarPagamentoAgora();
                        }}
                        className="hubi-btn-cta w-full py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 transition cursor-pointer disabled:cursor-not-allowed active:scale-95 border border-emerald-500"
                      >
                        {gerandoLinkPagamento ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Redirecionando para pagamento...</span>
                          </>
                        ) : (
                          <>
                            <CreditCard className="w-4 h-4" />
                            <span>Efetuar Pagamento Agora ({formatarMoeda ? formatarMoeda(valorTotal) : `R$ ${valorTotal.toFixed(2)}`})</span>
                          </>
                        )}
                      </button>

                      {erroPagamentoOnline && (
                        <div className={`p-3 rounded-xl border text-xs flex items-start gap-2 text-left ${
                          isDark
                            ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                            : 'bg-rose-50 border-rose-200 text-rose-700'
                        }`}>
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span className="leading-relaxed">{erroPagamentoOnline}</span>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              )}

              {/* Botão Destacado Oficial da Uber Direct: Acompanhar Motorista no Mapa ao Vivo */}
              {temLinkUberValido && (
                <div className="pt-2">
                  <a
                    href={linkRastreio}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 transition cursor-pointer active:scale-95 border border-emerald-500"
                  >
                    <span className="text-base">🚗</span>
                    <span>Acompanhar Motorista no Mapa ao Vivo</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  {pinEntrega && (
                    <div className="mt-2 text-xs text-slate-300 flex items-center justify-center gap-1.5 font-medium">
                      <span>PIN de Entrega:</span>
                      <span className="font-mono font-black text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                        {pinEntrega}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Linha do Tempo / Histórico Real do Pedido */}
              <div className="pt-4 border-t border-slate-800 text-left space-y-3">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                  Histórico do Pedido
                </span>

                <div className="space-y-3">
                  {timelineItens.map((item, idx) => (
                    <div key={idx} className="flex items-start gap-2.5">
                      <div
                        className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${
                          item.destaque
                            ? 'bg-emerald-400 ring-4 ring-emerald-400/20'
                            : 'bg-slate-600'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs font-bold ${item.destaque ? 'text-emerald-400' : 'text-slate-300'}`}>
                            {item.titulo}
                          </span>
                          <span className="text-[10px] text-slate-500 shrink-0">
                            {item.dataHora}
                          </span>
                        </div>
                        {item.descricao && (
                          <p className="text-[10px] text-slate-400 mt-0.5 leading-relaxed">{item.descricao}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Card Contato da Loja */}
            <div className={`border rounded-3xl p-6 space-y-4 shadow-xl ${
              isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
            }`}>
              <div className="flex items-center gap-2 font-bold text-sm">
                <Phone className="w-4 h-4 text-emerald-500" />
                <span className={isDark ? 'text-slate-200' : 'text-slate-900'}>Contato da Loja</span>
              </div>
              <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                Para cancelar, editar ou falar sobre seu pedido, entre em contato direto com a loja.
              </p>

              <div className="space-y-2.5 pt-2 text-xs">
                {loja?.whatsapp && (
                  <a
                    href={`https://wa.me/55${loja.whatsapp.replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2.5 text-emerald-600 dark:text-emerald-400 hover:underline font-bold"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>{formatarTelefoneComDdiLimpo(loja.whatsapp)}</span>
                  </a>
                )}

                <div className={`flex items-center gap-2.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  <Instagram className="w-4 h-4 text-pink-500" />
                  <span>{instagram}</span>
                </div>

                {loja?.email && !isEmailSinteticoHubi(loja.email) && (
                  <div className={`flex items-center gap-2.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    <Mail className="w-4 h-4 text-sky-500" />
                    <span>{loja.email}</span>
                  </div>
                )}

                <div className={`flex items-start gap-2.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  <MapPin className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                  <span>{enderecoLoja}</span>
                </div>
              </div>
            </div>
          </div>

          {/* COLUNA DIREITA: RECIBO OFICIAL + BOTÃO NOVA COMPRA */}
          <div className="md:col-span-6 space-y-4">
            {/* Barra de Ações Rápidas do Recibo */}
            <div className={`flex items-center justify-between gap-2 p-3 rounded-2xl shadow-xl border ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
            }`}>
              <div className="flex items-center gap-2">
                <div className={`w-7 h-7 rounded-xl flex items-center justify-center border ${
                  isDark ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}>
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <span className={`text-xs font-bold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>Recibo do Pedido</span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => PrintService.printReceipt(pedido, loja, '80mm')}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition border border-slate-700 hover:border-slate-600 cursor-pointer shadow-2xs"
                  title="Imprimir"
                >
                  <Printer className="w-3.5 h-3.5 text-slate-300" />
                  <span className="hidden sm:inline text-[11px]">Imprimir</span>
                </button>

                <button
                  type="button"
                  disabled={baixandoPdf}
                  onClick={handleBaixarPdf}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition border border-slate-700 hover:border-slate-600 cursor-pointer disabled:opacity-50 shadow-2xs"
                  title="Baixar PDF"
                >
                  {baixandoPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5 text-sky-400" />}
                  <span className="hidden sm:inline text-[11px]">PDF</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopiarRecibo}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition border border-slate-700 hover:border-slate-600 cursor-pointer shadow-2xs"
                  title="Copiar texto do recibo"
                >
                  <Copy className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-[11px]">{copiado ? 'Copiado' : 'Copiar'}</span>
                </button>
              </div>
            </div>

            {/* Recibo Estilo Cupom Térmico */}
            <div
              ref={reciboRef}
              className="bg-white text-slate-900 p-5 sm:p-6 rounded-3xl border border-slate-200 text-xs space-y-3 shadow-2xl font-mono"
            >
              {/* Logo e Cabeçalho */}
              <div className="text-center border-b border-slate-200 border-dashed pb-3 space-y-1">
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt={loja?.nome_fantasia}
                    crossOrigin="anonymous"
                    className="max-h-10 max-w-[150px] mx-auto object-contain mb-1"
                  />
                ) : (
                  <Store className="w-6 h-6 text-slate-700 mx-auto mb-1" />
                )}
                <h4 className="font-black text-sm text-slate-950 uppercase">{loja?.nome_fantasia || 'Rubi PDV'}</h4>
                <p className="text-[10px] text-slate-500 leading-tight">{enderecoLoja}</p>
                <p className="text-[10px] text-slate-500">
                  {loja?.whatsapp ? `Tel: ${formatarTelefoneComDdiLimpo(loja.whatsapp)}` : (loja?.telefone ? `Tel: ${formatarTelefoneComDdiLimpo(loja.telefone)}` : '')}
                </p>
              </div>

              {/* Número e Data */}
              <div className="flex justify-between items-center text-[11px] text-slate-600 border-b border-slate-200 border-dashed pb-2">
                <span className="font-bold text-slate-900">RECIBO #{pedido.numero_pedido}</span>
                <span>{formatarDataLocal(pedido.criado_em || Date.now())} às {formatarHoraLocal(pedido.criado_em || Date.now(), { hour: '2-digit', minute: '2-digit' })}</span>
              </div>

              {/* Vendedor / Canal */}
              <div className="space-y-0.5 text-xs text-slate-700 border-b border-slate-200 border-dashed pb-2">
                <span className="text-slate-500 font-semibold text-[11px]">
                  {pedido.origem === 'catalogo_online' ? 'Canal / Vendedor:' : 'Vendedor:'}
                </span>
                <p className="font-bold text-slate-900">
                  {pedido.origem === 'catalogo_online'
                    ? 'Catálogo Online (Pedido Online)'
                    : (pedido as any).vendedor?.nome_completo || 'Caixa / Balcão'}
                </p>
              </div>

              {/* Cliente */}
              <div className="space-y-0.5 text-xs text-slate-700 border-b border-slate-200 border-dashed pb-2">
                <span className="text-slate-500 font-semibold text-[11px]">Cliente:</span>
                <p className="font-bold text-slate-900">{cliente?.nome || 'Cliente Avulso'}</p>
                {(cliente?.whatsapp || cliente?.telefone) && (
                  <p className="text-slate-500 text-[10px]">
                    Tel: {formatarTelefoneComDdiLimpo(cliente.whatsapp || cliente.telefone)}
                  </p>
                )}
              </div>

              {/* Forma de Entrega / Local do Atendimento & Endereço */}
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 border-dashed text-[11px] space-y-1">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-slate-700 uppercase">
                    {dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido
                      ? `${dadosRecibo.rotuloLocalCabecalho}:`
                      : ehRetirada
                      ? 'Forma de Retirada:'
                      : 'Forma de Entrega:'}
                  </span>
                  <span className={`font-black px-1.5 py-0.5 rounded text-[10px] ${
                    dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido
                      ? 'bg-emerald-100 text-emerald-800'
                      : badgeEstilo
                  }`}>
                    {dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido
                      ? dadosRecibo.badgeLocalValor
                      : formaEntregaTexto}
                  </span>
                </div>
                <div className="text-slate-600 pt-0.5">
                  <strong className="text-slate-800">
                    {dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido
                      ? `${dadosRecibo.rotuloEndereco}:`
                      : labelEndereco}{' '}
                  </strong>
                  <span>
                    {dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido
                      ? dadosRecibo.enderecoFormatado
                      : enderecoExibicao}
                  </span>
                </div>
                {dadosRecibo.isPedidoHibrido && dadosRecibo.entregaProdutosDescricao && (
                  <div className="text-slate-600 pt-1 border-t border-slate-200/80">
                    <strong className="text-slate-800 uppercase text-[10px]">
                      {dadosRecibo.entregaProdutosDescricao.toLowerCase().includes('retirada')
                        ? 'FORMA DE RETIRADA: '
                        : 'ENTREGA / RETIRADA DOS PRODUTOS: '}
                    </strong>
                    <span className="font-semibold text-slate-800">{dadosRecibo.entregaProdutosDescricao}</span>
                  </div>
                )}
                {pe?.codigo_rastreio && (
                  <div className="text-emerald-700 font-bold pt-0.5 text-[10px]">
                    Rastreio: {pe.codigo_rastreio}
                  </div>
                )}
              </div>

              {/* Horários de Agendamento do Serviço */}
              {((pedido as any).agendamentos || []).length > 0 && (
                <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200 border-dashed text-[11px] space-y-1.5">
                  <div className="flex items-center justify-between font-black text-teal-900 uppercase">
                    <span className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-teal-700" />
                      Horário(s) de Atendimento Agendado:
                    </span>
                    <span className="text-[10px] bg-teal-200/80 text-teal-800 px-1.5 py-0.5 rounded font-bold">
                      Agendamento
                    </span>
                  </div>
                  {((pedido as any).agendamentos as any[]).map((ag) => (
                    <div key={ag.id} className="pt-1 border-t border-teal-200/60 text-slate-800 space-y-0.5">
                      <div className="font-bold flex justify-between">
                        <span>{ag.produto?.nome || 'Serviço'}</span>
                        <span className="text-teal-700 font-semibold">{ag.modalidade_local === 'loja' ? 'Na Loja' : 'A Domicílio'}</span>
                      </div>
                      <div className="text-slate-600 text-[10px]">
                        <strong>{formatarDataPtBr(ag.data_agendamento)}</strong> às <strong>{ag.hora_inicio}</strong>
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
              )}

              {/* Itens do Pedido */}
              <div className="space-y-1.5 border-b border-slate-200 border-dashed pb-2">
                <div className="font-bold text-slate-600 text-[10px] uppercase tracking-wider">
                  Itens ({itens.length})
                </div>
                {itens.map((item, idx) => (
                  <div key={idx} className="flex justify-between items-start text-xs text-slate-800 py-0.5">
                    <div className="min-w-0 pr-2">
                      <strong className="text-slate-950">{item.quantidade}x</strong> {item.nome_produto} {item.rotulo_variacao ? ` - ${item.rotulo_variacao}` : ''}
                    </div>
                    <span className="font-bold text-slate-900 whitespace-nowrap">
                      R$ {Number(item.subtotal || Number(item.preco_venda_unitario) * Number(item.quantidade) || 0).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Fechamento Financeiro */}
              <div className="space-y-1.5 text-xs text-slate-700">
                {dadosRecibo.isPedidoHibrido ? (
                  <>
                    <div className="flex justify-between text-slate-800">
                      <span>Subtotal dos Produtos:</span>
                      <span className="font-semibold text-slate-900">R$ {Number(dadosRecibo.subtotalProdutos).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-slate-800">
                      <span>Subtotal dos Serviços:</span>
                      <span className="font-semibold text-slate-900">R$ {Number(dadosRecibo.subtotalServicos).toFixed(2)}</span>
                    </div>
                  </>
                ) : dadosRecibo.isSomenteServico ? (
                  <div className="flex justify-between text-slate-800">
                    <span>Subtotal dos Serviços:</span>
                    <span className="font-semibold text-slate-900">R$ {Number(dadosRecibo.subtotalServicos).toFixed(2)}</span>
                  </div>
                ) : (
                  <div className="flex justify-between text-slate-800">
                    <span>Subtotal dos Produtos:</span>
                    <span className="font-semibold text-slate-900">R$ {valorSubtotal.toFixed(2)}</span>
                  </div>
                )}

                {valorDesconto > 0 && (
                  <div className="flex justify-between text-red-600 font-bold">
                    <span>Desconto:</span>
                    <span>- R$ {valorDesconto.toFixed(2)}</span>
                  </div>
                )}

                {dadosRecibo.taxaVisitaDomicilio > 0 && (
                  <div className="flex justify-between text-slate-800">
                    <span>Taxa de Visita (Domicílio):</span>
                    <span className="font-semibold text-slate-900">+ R$ {Number(dadosRecibo.taxaVisitaDomicilio).toFixed(2)}</span>
                  </div>
                )}

                {!dadosRecibo.isSomenteServico && (
                  <div className="flex justify-between text-slate-800">
                    <span>
                      {ehRetirada
                        ? 'Retirada na Loja:'
                        : `Frete${formaEntregaTexto ? ` (${formaEntregaTexto})` : ''}:`}
                    </span>
                    <span className="font-semibold text-slate-900">
                      {valorFrete > 0 ? `+ R$ ${valorFrete.toFixed(2)}` : 'Grátis'}
                    </span>
                  </div>
                )}

                <div className="border-t border-dashed border-slate-300 pt-2 my-1" />

                <div className="flex justify-between items-center text-sm font-black text-slate-950">
                  <span>TOTAL:</span>
                  <span className="text-base text-emerald-700 font-black">R$ {valorTotal.toFixed(2)}</span>
                </div>
              </div>

              {/* Status de Pagamento & Meio */}
              <div className="mt-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs">
                <div className="flex justify-between items-center pb-1 border-b border-dashed border-slate-200">
                  <span className="font-bold text-[10px] text-slate-600 uppercase">Status Pagamento:</span>
                  <span className={`font-black text-[10px] px-2 py-0.5 rounded-full border ${
                    pagInfo.foiPago
                      ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20'
                      : infoEntrega
                      ? 'bg-amber-500/10 text-amber-700 border-amber-500/20'
                      : 'bg-slate-100 text-slate-800 border-slate-300'
                  }`}>
                    {pagInfo.foiPago
                      ? '✓ PAGO'
                      : infoEntrega
                      ? (ehRetiradaOuLoja
                          ? (infoEntrega.tipo === 'dinheiro' ? 'Dinheiro na loja' : infoEntrega.tipo === 'debito' ? 'Débito na loja' : 'Crédito na loja')
                          : infoEntrega.badgeTexto)
                      : 'AGUARDANDO PAGAMENTO'}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-1 text-[11px] text-slate-600">
                  <span>Forma:</span>
                  <span className="font-bold text-slate-900">
                    {pagInfo.pagamentosDetalhados?.[0]?.forma || (infoEntrega ? (ehRetiradaOuLoja ? (infoEntrega.tipo === 'dinheiro' ? 'Dinheiro na loja' : infoEntrega.tipo === 'debito' ? 'Cartão de Débito na loja' : 'Cartão de Crédito na loja') : (infoEntrega.tipo === 'dinheiro' ? 'Dinheiro na entrega' : infoEntrega.tipo === 'debito' ? 'Cartão de Débito na entrega' : 'Cartão de Crédito na entrega')) : pedido.pagamentos?.[0]?.forma_pagamento?.nome || (ehPixPedido ? 'Pix (Aguardando confirmação)' : 'A Combinar'))}
                  </span>
                </div>
                {infoEntrega && !pagInfo.foiPago && (
                  <div className="mt-2 pt-2 border-t border-dashed border-slate-200 text-[11px] text-amber-800 font-medium leading-relaxed">
                    <strong>Forma de Cobrança:</strong> {ehRetiradaOuLoja
                      ? `Pagamento presencial na loja via ${infoEntrega.tipo === 'dinheiro' ? 'Dinheiro' : infoEntrega.tipo === 'debito' ? 'Cartão de Débito' : 'Cartão de Crédito'}. Efetue o pagamento diretamente na recepção/caixa da loja.`
                      : `Pagamento presencial na entrega via ${infoEntrega.tipo === 'dinheiro' ? 'Dinheiro' : infoEntrega.tipo === 'debito' ? 'Cartão de Débito' : 'Cartão de Crédito'}. Aguarde a chegada do entregador para efetuar o pagamento.`}
                  </div>
                )}
                {infoEntrega && pagInfo.foiPago && (
                  <div className="mt-2 pt-2 border-t border-dashed border-slate-200 text-[11px] text-emerald-800 font-medium text-center">
                    {ehRetiradaOuLoja
                      ? '✓ Pagamento presencial recebido na loja com sucesso.'
                      : '✓ Pagamento presencial recebido na entrega com sucesso.'}
                  </div>
                )}
              </div>
            </div>

            {/* Iniciar Nova Compra no Catálogo */}
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={handleIniciarNovaCompra}
                className="inline-flex items-center justify-center gap-2 w-full py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider transition shadow-lg shadow-emerald-600/25 active:scale-95 cursor-pointer border border-emerald-500/30"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Iniciar nova compra no Catálogo</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Modal de Envio de Comprovante Pix */}
      {modalComprovanteAberto && pedido && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className={`border rounded-3xl w-full max-w-sm p-5 space-y-4 shadow-2xl animate-in zoom-in-95 ${
            isDark
              ? 'bg-slate-900 border-slate-800 text-white'
              : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <div className={`flex items-center justify-between border-b pb-3 ${
              isDark ? 'border-slate-800' : 'border-slate-200'
            }`}>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-cyan-500/20 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
                  <Paperclip className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-sm">Enviar Comprovante Pix</h4>
                  <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Pedido #{pedido.numero_pedido}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalComprovanteAberto(false);
                  setArquivoComprovante(null);
                  setComprovanteEnviadoSucesso(false);
                  setLinkWhatsappComprovante(null);
                  setErroComprovante(null);
                }}
                className={`p-1 rounded-lg ${isDark ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-100 text-slate-500'}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {comprovanteEnviadoSucesso ? (
              <div className="py-3 text-center space-y-3">
                <div className="w-12 h-12 bg-emerald-500/20 text-emerald-500 rounded-full flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h5 className="font-bold text-sm text-emerald-600 dark:text-emerald-400">
                    Comprovante Enviado com Sucesso!
                  </h5>
                  <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    O comprovante foi salvo no pedido e enviado para conferência da loja.
                  </p>
                </div>
                <div className="space-y-2 pt-1">
                  {linkWhatsappComprovante && (
                    <a
                      href={linkWhatsappComprovante}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`w-full py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                        isDark
                          ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-100'
                          : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-900'
                      }`}
                    >
                      <Share2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Reabrir WhatsApp da Loja</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setModalComprovanteAberto(false);
                      setArquivoComprovante(null);
                      setComprovanteEnviadoSucesso(false);
                      setLinkWhatsappComprovante(null);
                      setErroComprovante(null);
                    }}
                    className={`w-full py-2.5 px-3 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                      isDark
                        ? 'border-slate-700 hover:bg-slate-800 text-slate-200'
                        : 'bg-slate-100 border-slate-300 hover:bg-slate-200 text-slate-900'
                    }`}
                  >
                    Fechar
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {erroComprovante && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{erroComprovante}</span>
                  </div>
                )}

                <p className={`text-xs ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  Selecione a imagem ou PDF do comprovante da transferência Pix para enviar à loja:
                </p>

                <label className={`cursor-pointer flex flex-col items-center justify-center p-4 border-2 border-dashed rounded-2xl hover:border-emerald-500/60 transition gap-2 text-center ${
                  isDark
                    ? 'border-slate-700 bg-slate-950/60'
                    : 'border-slate-300 bg-slate-50'
                }`}>
                  {previewComprovanteUrl ? (
                    <img
                      src={previewComprovanteUrl}
                      alt="Prévia do comprovante selecionado"
                      className="max-h-36 w-auto object-contain rounded-xl border border-slate-200 dark:border-slate-700"
                    />
                  ) : arquivoComprovante ? (
                    <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border ${
                      isDark
                        ? 'bg-slate-900 border-slate-700 text-slate-200'
                        : 'bg-white border-slate-200 text-slate-800'
                    }`}>
                      <FileText className="w-5 h-5 text-emerald-500 shrink-0" />
                      <span className="text-xs font-bold truncate max-w-[200px]">
                        {arquivoComprovante.name}
                      </span>
                    </div>
                  ) : (
                    <Upload className="w-6 h-6 text-emerald-500" />
                  )}

                  <span className={`text-xs font-bold truncate max-w-full px-2 ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                    {arquivoComprovante ? arquivoComprovante.name : 'Clique para escolher o arquivo'}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {arquivoComprovante
                      ? `${(arquivoComprovante.size / 1024).toFixed(0)} KB • Clique para trocar`
                      : 'JPG, PNG, WEBP ou PDF'}
                  </span>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setArquivoComprovante(f);
                        setErroComprovante(null);
                      }
                    }}
                  />
                </label>

                <button
                  type="button"
                  disabled={!arquivoComprovante || enviandoComprovante}
                  onClick={handleEnviarComprovantePix}
                  className={`w-full py-2.5 px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer shadow-xs active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed ${
                    isDark
                      ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white'
                      : 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black'
                  }`}
                >
                  {enviandoComprovante ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Paperclip className="w-4 h-4" />
                  )}
                  <span>Enviar Comprovante</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
