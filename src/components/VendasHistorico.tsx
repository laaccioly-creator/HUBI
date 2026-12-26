import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { caixaService } from '../services/caixaService';
import { SessaoCaixa } from '../types';
import {
  Search,
  Printer,
  Share2,
  CheckCircle2,
  Clock,
  Truck,
  Package,
  XCircle,
  Store,
  X,
  FileText,
  User,
  ArrowUpDown,
  Volume2,
  VolumeX,
  Receipt,
  Check,
  Tag,
  CreditCard,
  ChevronDown,
  Copy,
  Info,
  Mail,
  Download,
  ArrowLeft,
  DollarSign,
  Loader2,
  Filter,
  Calendar,
  ExternalLink,
  MapPin,
  Ban,
  ShoppingBag,
  Wallet,
  Coins
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { usePermissions } from '../hooks/usePermissions';
import { Pedido, ItemPedido, Produto, Cliente, UsuarioLoja, StatusPedido, FormaPagamento } from '../types';
import { PrintService, formatarDataRecibo, obterDadosPagamentoRecibo } from '../services/printService';
import { extrairObservacaoLimpa, formatarMoeda } from '../utils/formatters';
import { ModalItensPedido } from './ModalItensPedido';
import { ModalDetalhesProduto } from './ModalDetalhesProduto';
import { VendasHistoricoMobile } from './VendasHistoricoMobile';
import { ReciboPedidoModal } from './pedidos/ReciboPedidoModal';
import { obterInfoVencimentoFiado } from '../utils/statusPedidoUtils';
import { obterDataOperacao } from '../utils/dataOperacao';
import { obterInicioDiaISO, obterFimDiaISO } from '../utils/dateTime';
import {
  obterDataRecebimentoPedidoISO,
  obterDataRecebimentoPedidoDate,
  pedidoCriadoEmDiaDiferenteDoPagamento
} from '../utils/regimeCaixa';
import { useFeedbackModal } from '../contexts/FeedbackContext';
import { useRegisterOverlay } from '../hooks/useRegisterOverlay';
import { EstoquePedidoService } from '../services/estoquePedidoService';

// Helper para limpar prefixos repetidos de endereço (ex: "Entrega: Entrega - " -> limpo)
const limparEnderecoRecibo = (end?: string | null) => {
  if (!end) return '';
  return end
    .replace(/^(\s*entrega\s*[:\-–—]\s*)+/gi, '')
    .replace(/^(\s*retirada\s*[:\-–—]\s*)+/gi, '')
    .trim();
};

type OrdenacaoCampo = 'data' | 'valor' | 'codigo' | 'cliente';
type OrdenacaoDirecao = 'asc' | 'desc';
type PeriodoPreset =
  | 'todos'
  | '30dias'
  | 'hoje'
  | 'ontem'
  | 'esta_semana'
  | 'semana_passada'
  | 'este_mes'
  | 'mes_passado'
  | 'este_ano'
  | 'ano_passado'
  | 'custom';

export const VendasHistorico: React.FC = () => {
  const { loja, usuario } = useAuth();
  const { tema } = useTheme();
  const isDark = tema === 'dark';
  const permissions = usePermissions();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  // Filtro de Turno Ativo do Caixa (quando chamado do módulo financeiro)
  const [filtroTurnoAtual, setFiltroTurnoAtual] = useState<boolean>(() => {
    return searchParams.get('turno') === 'atual' || !!(location.state as any)?.turnoAtual;
  });
  const [sessaoTurnoAtivo, setSessaoTurnoAtivo] = useState<SessaoCaixa | null>(null);

  useEffect(() => {
    if (filtroTurnoAtual && loja?.id) {
      caixaService.obterSessaoAtiva(loja.id, undefined, usuario?.id).then(sessao => {
        setSessaoTurnoAtivo(sessao);
      });
    }
  }, [filtroTurnoAtual, loja?.id, usuario?.id]);

  // Estados principais de dados
  const [vendas, setVendas] = useState<Pedido[]>([]);

  const vendasParaExibir = useMemo(() => {
    if (!filtroTurnoAtual || !sessaoTurnoAtivo) return vendas;
    const tsAbertura = sessaoTurnoAtivo.aberto_em ? new Date(sessaoTurnoAtivo.aberto_em).getTime() : 0;
    const tsFechamento = sessaoTurnoAtivo.fechado_em ? new Date(sessaoTurnoAtivo.fechado_em).getTime() : Infinity;

    return vendas.filter(v => {
      const vAny = v as any;
      if (vAny.sessao_caixa_id && vAny.sessao_caixa_id === sessaoTurnoAtivo.id) return true;
      const dtIso = obterDataRecebimentoPedidoISO(v);
      if (!dtIso) return false;
      const t = new Date(dtIso).getTime();
      return t >= tsAbertura && t <= tsFechamento;
    });
  }, [vendas, filtroTurnoAtual, sessaoTurnoAtivo]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [usuarios, setUsuarios] = useState<UsuarioLoja[]>([]);
  const [formasPagamentoLoja, setFormasPagamentoLoja] = useState<FormaPagamento[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);

  // Estados de busca e filtros
  const [busca, setBusca] = useState<string>('');
  const [drawerFiltrosAberto, setDrawerFiltrosAberto] = useState<boolean>(false);
  const [dropdownVendedorAberto, setDropdownVendedorAberto] = useState<boolean>(false);

  // Filtros aplicados
  const [periodoSelecionado, setPeriodoSelecionado] = useState<PeriodoPreset>('todos');
  const [dataInicial, setDataInicial] = useState<string>('');
  const [dataFinal, setDataFinal] = useState<string>('');
  const [meiosPagamentoSelecionados, setMeiosPagamentoSelecionados] = useState<string[]>([]);
  const [vendedorSelecionadoId, setVendedorSelecionadoId] = useState<string>('todos');

  // Ordenação
  const [campoOrdenacao, setCampoOrdenacao] = useState<OrdenacaoCampo>('data');
  const [direcaoOrdenacao, setDirecaoOrdenacao] = useState<OrdenacaoDirecao>('desc');

  // Modais e Popovers
  const [vendaReciboModal, setVendaReciboModal] = useState<Pedido | null>(null);
  const [vendaItensModal, setVendaItensModal] = useState<Pedido | null>(null);
  const [vendaCancelarModal, setVendaCancelarModal] = useState<Pedido | null>(null);
  const [motivoCancelamento, setMotivoCancelamento] = useState<string>('');
  const [cancelandoVenda, setCancelandoVenda] = useState<boolean>(false);
  const [produtoDetalhesModal, setProdutoDetalhesModal] = useState<Produto | null>(null);

  // Popover de Endereço de Entrega (TELA004)
  const [enderecoPopover, setEnderecoPopover] = useState<{
    venda: Pedido;
    rect: DOMRect | null;
  } | null>(null);

  const [copiado, setCopiado] = useState<boolean>(false);
  const dropdownVendedorRef = useRef<HTMLDivElement>(null);
  const { mostrarSucesso, mostrarErro } = useFeedbackModal();

  useRegisterOverlay(drawerFiltrosAberto, () => setDrawerFiltrosAberto(false), 'drawer-filtros-vendas-desktop', 'drawer');
  useRegisterOverlay(Boolean(enderecoPopover), () => setEnderecoPopover(null), 'popover-endereco-vendas', 'modal');
  useRegisterOverlay(Boolean(vendaCancelarModal), () => setVendaCancelarModal(null), 'modal-cancelar-venda', 'modal');
  useRegisterOverlay(Boolean(vendaItensModal), () => setVendaItensModal(null), 'modal-itens-venda', 'modal');
  useRegisterOverlay(Boolean(produtoDetalhesModal), () => setProdutoDetalhesModal(null), 'modal-produto-detalhes-venda', 'modal');

  // Fechar dropdowns ao clicar fora
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownVendedorRef.current &&
        !dropdownVendedorRef.current.contains(event.target as Node)
      ) {
        setDropdownVendedorAberto(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Carregar dados
  const carregarVendas = async () => {
    if (!loja?.id) return;
    try {
      setCarregando(true);

      // Carregar clientes, usuários e formas de pagamento cadastradas
      supabase
        .from('clientes')
        .select('*')
        .eq('loja_id', loja.id)
        .then(({ data }) => {
          if (data) setClientes(data);
        });

      supabase
        .from('usuarios_loja')
        .select('*')
        .eq('loja_id', loja.id)
        .then(({ data }) => {
          if (data) setUsuarios(data);
        });

      supabase
        .from('formas_pagamento')
        .select('*')
        .eq('loja_id', loja.id)
        .eq('ativo', true)
        .order('criado_em', { ascending: true })
        .then(({ data }) => {
          if (data) setFormasPagamentoLoja(data);
        });

      let query = supabase
        .from('pedidos')
        .select(`
          *,
          cliente:clientes(*),
          vendedor:usuarios_loja!pedidos_vendedor_id_fkey(*),
          atualizado_por_usuario:usuarios_loja!pedidos_atualizado_por_fkey(*),
          itens:itens_pedido(*, produto:produtos(tipo_item)),
          pagamentos:pagamentos_pedido(
            *,
            forma_pagamento:formas_pagamento(*)
          ),
          pedido_entregas(
            id,
            tipo_atendimento,
            provedor,
            servico_codigo,
            codigo_corrida,
            codigo_rastreio,
            link_rastreio,
            link_etiqueta,
            status_envio,
            valor_frete,
            forma_entrega_id,
            nome_app,
            nome_transportadora,
            transportadora_nome,
            servico_correios,
            tipo_operacao,
            entregador_nome,
            contato_entregador,
            pin_entrega,
            despachado_em,
            prazo_estimado_texto,
            destino_cep,
            destino_logradouro,
            destino_numero,
            destino_complemento,
            destino_bairro,
            destino_cidade,
            destino_uf
          )
        `)
        .eq('loja_id', loja.id)
        // Regra de negócio: Na tela de Vendas, somente pedidos Concluídos (e vendas canceladas originárias de vendas)
        .in('status', ['concluido', 'cancelado']);

      // Se operador restrito, filtra apenas suas transações
      if (usuario && !permissions.podeVerTransacoesOutros) {
        query = query.eq('vendedor_id', usuario.id);
      }

      const { data, error } = await query.order('criado_em', { ascending: false });

      if (error) throw error;
      if (data) {
        setVendas(data as unknown as Pedido[]);
      }
    } catch (err) {
      console.error('Erro ao buscar histórico de vendas:', err);
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregarVendas();

    if (loja?.id) {
      const canalNome = `vendas_historico_realtime_${loja.id}_${Math.random().toString(36).substring(2, 9)}`;
      const channel = supabase
        .channel(canalNome)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'pedidos', filter: `loja_id=eq.${loja.id}` },
          () => carregarVendas()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'pagamentos_pedido', filter: `loja_id=eq.${loja.id}` },
          () => carregarVendas()
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [loja?.id, usuario?.id, permissions.podeVerTransacoesOutros]);

  // Cálculos das Métricas de Resumo (Hoje, Ontem, Esta semana, Este mês)
  const metricas = useMemo(() => {
    const agora = obterDataOperacao();
    const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), 0, 0, 0);

    const inicioOntem = new Date(inicioHoje);
    inicioOntem.setDate(inicioOntem.getDate() - 1);
    const fimOntem = new Date(inicioHoje);
    fimOntem.setMilliseconds(-1);

    // Início da semana (Segunda-feira)
    const diaSemana = agora.getDay();
    const diffSegunda = diaSemana === 0 ? -6 : 1 - diaSemana; // 0 é domingo
    const inicioEstaSemana = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + diffSegunda, 0, 0, 0);

    // Início deste mês
    const inicioEsteMes = new Date(agora.getFullYear(), agora.getMonth(), 1, 0, 0, 0);

    let hojeVendas = 0;
    let hojeTotal = 0;
    let ontemVendas = 0;
    let ontemTotal = 0;
    let semanaVendas = 0;
    let semanaTotal = 0;
    let mesVendas = 0;
    let mesTotal = 0;

    vendas.forEach((v) => {
      // Considera apenas vendas efetivamente concluídas (não canceladas) para métricas
      if (v.status !== 'concluido') return;

      const dataVenda = obterDataRecebimentoPedidoDate(v);
      const valor = Number(v.valor_total || 0);

      // Hoje
      if (dataVenda >= inicioHoje) {
        hojeVendas++;
        hojeTotal += valor;
      }

      // Ontem
      if (dataVenda >= inicioOntem && dataVenda <= fimOntem) {
        ontemVendas++;
        ontemTotal += valor;
      }

      // Esta semana
      if (dataVenda >= inicioEstaSemana) {
        semanaVendas++;
        semanaTotal += valor;
      }

      // Este mês
      if (dataVenda >= inicioEsteMes) {
        mesVendas++;
        mesTotal += valor;
      }
    });

    return {
      hoje: { qtd: hojeVendas, total: hojeTotal },
      ontem: { qtd: ontemVendas, total: ontemTotal },
      estaSemana: { qtd: semanaVendas, total: semanaTotal },
      esteMes: { qtd: mesVendas, total: mesTotal }
    };
  }, [vendas]);

  // Aplicar filtros por período e meio de pagamento
  const vendasFiltradas = useMemo(() => {
    return vendas
      .filter((v) => {
        // 1. Busca textual
        const termo = busca.toLowerCase().trim();
        if (termo) {
          const nomeCliente = (v.cliente?.nome || 'cliente avulso balcão').toLowerCase();
          const docCliente = (v.cliente?.numero_documento || '').toLowerCase();
          const numPedido = v.numero_pedido.toString();
          const nomeVendedor = (v.vendedor?.nome_completo || '').toLowerCase();
          const temItem = v.itens?.some((i) => i.nome_produto.toLowerCase().includes(termo));

          const bateBusca =
            nomeCliente.includes(termo) ||
            docCliente.includes(termo) ||
            numPedido.includes(termo) ||
            nomeVendedor.includes(termo) ||
            temItem;

          if (!bateBusca) return false;
        }

        // 2. Filtro de Vendedor
        if (vendedorSelecionadoId !== 'todos') {
          if (vendedorSelecionadoId === 'catalogo') {
            if (v.origem !== 'catalogo_online') return false;
          } else {
            if (v.vendedor_id !== vendedorSelecionadoId) return false;
          }
        }

        // 3. Filtro de Meio de Pagamento (apenas formas cadastradas da loja)
        if (meiosPagamentoSelecionados.length > 0) {
          const fpsSelecionadas = formasPagamentoLoja.filter((fp) => meiosPagamentoSelecionados.includes(fp.id));
          const temFormaSelecionada = (v.pagamentos || []).some((p: any) => {
            if (p.forma_pagamento_id && meiosPagamentoSelecionados.includes(p.forma_pagamento_id)) return true;
            if (p.forma_pagamento?.id && meiosPagamentoSelecionados.includes(p.forma_pagamento.id)) return true;
            const tipoP = (p.forma_pagamento?.tipo || (p.eh_pagamento_fiado ? 'fiado' : '')).toLowerCase();
            const nomeP = (p.forma_pagamento?.nome || '').toLowerCase();
            return fpsSelecionadas.some((fp) =>
              fp.id === p.forma_pagamento_id ||
              (fp.tipo && tipoP.includes(fp.tipo.toLowerCase())) ||
              (fp.nome && nomeP.includes(fp.nome.toLowerCase()))
            );
          });
          if (!temFormaSelecionada && (v.pagamentos || []).length > 0) return false;
        }

        // 4. Filtro de Período (Regime de Caixa Real pela data do pagamento/recebimento)
        const dataVenda = obterDataRecebimentoPedidoDate(v);
        const agora = obterDataOperacao();
        const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), 0, 0, 0);

        if (periodoSelecionado === 'hoje') {
          if (dataVenda < inicioHoje) return false;
        } else if (periodoSelecionado === 'ontem') {
          const inicioOntem = new Date(inicioHoje);
          inicioOntem.setDate(inicioOntem.getDate() - 1);
          const fimOntem = new Date(inicioHoje);
          fimOntem.setMilliseconds(-1);
          if (dataVenda < inicioOntem || dataVenda > fimOntem) return false;
        } else if (periodoSelecionado === '30dias') {
          const limite30 = new Date(inicioHoje);
          limite30.setDate(limite30.getDate() - 30);
          if (dataVenda < limite30) return false;
        } else if (periodoSelecionado === 'esta_semana') {
          const diaSemana = agora.getDay();
          const diffSegunda = diaSemana === 0 ? -6 : 1 - diaSemana;
          const inicioEstaSemana = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + diffSegunda, 0, 0, 0);
          if (dataVenda < inicioEstaSemana) return false;
        } else if (periodoSelecionado === 'semana_passada') {
          const diaSemana = agora.getDay();
          const diffSegunda = diaSemana === 0 ? -6 : 1 - diaSemana;
          const inicioEstaSemana = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + diffSegunda, 0, 0, 0);
          const inicioSemanaPassada = new Date(inicioEstaSemana);
          inicioSemanaPassada.setDate(inicioSemanaPassada.getDate() - 7);
          const fimSemanaPassada = new Date(inicioEstaSemana);
          fimSemanaPassada.setMilliseconds(-1);
          if (dataVenda < inicioSemanaPassada || dataVenda > fimSemanaPassada) return false;
        } else if (periodoSelecionado === 'este_mes') {
          const inicioEsteMes = new Date(agora.getFullYear(), agora.getMonth(), 1, 0, 0, 0);
          if (dataVenda < inicioEsteMes) return false;
        } else if (periodoSelecionado === 'mes_passado') {
          const inicioMesPassado = new Date(agora.getFullYear(), agora.getMonth() - 1, 1, 0, 0, 0);
          const fimMesPassado = new Date(agora.getFullYear(), agora.getMonth(), 1, 0, 0, 0);
          fimMesPassado.setMilliseconds(-1);
          if (dataVenda < inicioMesPassado || dataVenda > fimMesPassado) return false;
        } else if (periodoSelecionado === 'este_ano') {
          const inicioAno = new Date(agora.getFullYear(), 0, 1, 0, 0, 0);
          if (dataVenda < inicioAno) return false;
        } else if (periodoSelecionado === 'ano_passado') {
          const inicioAnoPassado = new Date(agora.getFullYear() - 1, 0, 1, 0, 0, 0);
          const fimAnoPassado = new Date(agora.getFullYear(), 0, 1, 0, 0, 0);
          fimAnoPassado.setMilliseconds(-1);
          if (dataVenda < inicioAnoPassado || dataVenda > fimAnoPassado) return false;
        } else if (periodoSelecionado === 'custom' || (dataInicial && dataFinal)) {
          if (dataInicial) {
            const dtIni = new Date(obterInicioDiaISO(dataInicial));
            if (dataVenda < dtIni) return false;
          }
          if (dataFinal) {
            const dtFim = new Date(obterFimDiaISO(dataFinal));
            if (dataVenda > dtFim) return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (campoOrdenacao === 'data') {
          cmp = obterDataRecebimentoPedidoDate(a).getTime() - obterDataRecebimentoPedidoDate(b).getTime();
        } else if (campoOrdenacao === 'valor') {
          cmp = Number(a.valor_total || 0) - Number(b.valor_total || 0);
        } else if (campoOrdenacao === 'codigo') {
          cmp = (Number(a.numero_pedido) || 0) - (Number(b.numero_pedido) || 0);
        } else if (campoOrdenacao === 'cliente') {
          const nomeA = a.cliente?.nome || 'cliente';
          const nomeB = b.cliente?.nome || 'cliente';
          cmp = nomeA.localeCompare(nomeB);
        }
        return direcaoOrdenacao === 'asc' ? cmp : -cmp;
      });
  }, [
    vendas,
    busca,
    vendedorSelecionadoId,
    meiosPagamentoSelecionados,
    formasPagamentoLoja,
    periodoSelecionado,
    dataInicial,
    dataFinal,
    campoOrdenacao,
    direcaoOrdenacao
  ]);

  const toggleOrdenacao = (campo: OrdenacaoCampo) => {
    if (campoOrdenacao === campo) {
      setDirecaoOrdenacao((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setCampoOrdenacao(campo);
      setDirecaoOrdenacao('desc');
    }
  };

  // Contagem de filtros ativos
  const totalFiltrosAtivos = useMemo(() => {
    let count = 0;
    if (periodoSelecionado !== 'todos') count++;
    if (meiosPagamentoSelecionados.length > 0) count += meiosPagamentoSelecionados.length;
    if (dataInicial || dataFinal) count++;
    return count;
  }, [periodoSelecionado, meiosPagamentoSelecionados, dataInicial, dataFinal]);

  const limparTodosFiltros = () => {
    setPeriodoSelecionado('todos');
    setDataInicial('');
    setDataFinal('');
    setMeiosPagamentoSelecionados([]);
  };

  // Cancelar venda (TELA005)
  const handleConfirmarCancelamento = async () => {
    if (!vendaCancelarModal || !loja?.id) return;
    try {
      setCancelandoVenda(true);
      await EstoquePedidoService.estornarEstoquePedido({
        pedidoId: vendaCancelarModal.id,
        lojaId: loja.id,
        usuarioId: usuario?.id,
        itens: vendaCancelarModal.itens || vendaCancelarModal.itens_pedido
      });

      const { error } = await supabase
        .from('pedidos')
        .update({
          status: 'cancelado',
          motivo_cancelamento: motivoCancelamento || 'Cancelado pelo usuário no Histórico de Vendas',
          atualizado_em: new Date().toISOString()
        })
        .eq('id', vendaCancelarModal.id)
        .eq('loja_id', loja.id);

      if (error) throw error;

      setVendas((prev) =>
        prev.map((v) =>
          v.id === vendaCancelarModal.id
            ? { ...v, status: 'cancelado' as StatusPedido, estoque_baixado: false, motivo_cancelamento: motivoCancelamento }
            : v
        )
      );

      setVendaCancelarModal(null);
      setMotivoCancelamento('');
      mostrarSucesso('Venda cancelada e estoque estornado com sucesso!');
    } catch (err: any) {
      console.error('Erro ao cancelar venda:', err);
      mostrarErro('Não foi possível cancelar a venda.');
    } finally {
      setCancelandoVenda(false);
    }
  };

  const handleConsultarProduto = async (item: ItemPedido) => {
    try {
      if (item.produto_id && loja?.id) {
        const { data } = await supabase
          .from('produtos')
          .select('*, categoria:categorias!categoria_id(*), variacoes:variacoes_produto(*)')
          .eq('id', item.produto_id)
          .eq('loja_id', loja.id)
          .maybeSingle();

        if (data) {
          setProdutoDetalhesModal(data as unknown as Produto);
          return;
        }
      }
      setProdutoDetalhesModal({
        id: item.produto_id || 'temp',
        loja_id: loja?.id || '',
        nome: item.nome_produto,
        preco_venda_varejo: item.preco_venda_unitario,
        preco_custo: 0,
        quantidade_estoque: 0,
        estoque_minimo_alerta: 0,
        tipo_unidade: 'un',
        ativo: true,
        exibir_catalogo: true,
        destaque: false,
        fotos_urls: [],
        tem_variacoes: false,
        controlar_estoque: false,
        promocao_ativa: false,
        qtd_minima_atacado: 1,
        qtd_minima_autoatacado: 1,
        criado_em: new Date().toISOString()
      } as unknown as Produto);
    } catch (e) {
      console.warn('Erro ao carregar detalhes do produto:', e);
    }
  };

  const formatarDataTabela = (dataStr: string) => {
    try {
      const d = new Date(dataStr);
      const dia = String(d.getDate()).padStart(2, '0');
      const mes = String(d.getMonth() + 1).padStart(2, '0');
      const ano = String(d.getFullYear()).slice(-2);
      const hora = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      return { data: `${dia}/${mes}/${ano}`, hora: `${hora}:${min}` };
    } catch {
      return { data: dataStr, hora: '' };
    }
  };

  const calcularTotalItens = (pedido: Pedido) => {
    const itens = pedido.itens || pedido.itens_pedido || [];
    return itens.length > 0 ? Math.max(1, Math.round(itens.reduce((acc, i) => acc + Math.round(Number(i.quantidade || 1)), 0))) : 0;
  };

  const obterIconeMeioPagamento = (pedido: Pedido) => {
    const pag = pedido.pagamentos?.[0];
    const tipo = (pag as any)?.forma_pagamento?.tipo?.toLowerCase() || '';
    if (tipo === 'dinheiro') {
      return (
        <span title="Dinheiro">
          <Coins className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
        </span>
      );
    }
    if (tipo === 'pix') {
      return (
        <span title="Pix">
          <Wallet className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
        </span>
      );
    }
    if (tipo === 'cartao_credito' || tipo === 'cartao_debito') {
      return (
        <span title="Cartão">
          <CreditCard className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
        </span>
      );
    }
    return (
      <span title="Pagamento">
        <DollarSign className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
      </span>
    );
  };

  const handleCopiarReciboTexto = (pedido: Pedido) => {
    if (!loja) return;
    const msg = PrintService.generateWhatsAppMessage(pedido, loja);
    navigator.clipboard.writeText(msg);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  // Nome do vendedor selecionado para exibição no botão
  const labelVendedorBotao = useMemo(() => {
    if (vendedorSelecionadoId === 'todos') return 'Todos os vendedores';
    if (vendedorSelecionadoId === 'catalogo') return 'Catálogo Online';
    const user = usuarios.find((u) => u.id === vendedorSelecionadoId);
    return user ? user.nome_completo : 'Vendedor';
  }, [vendedorSelecionadoId, usuarios]);

  return (
    <div className="h-full w-full overflow-hidden select-none">
      {/* 1. VISUALIZAÇÃO MOBILE EXCLUSIVA (TEMA CLARO PADRÃO PEDIDOS/PRODUTOS) */}
      <div className="block md:hidden h-full overflow-hidden">
        <VendasHistoricoMobile
          vendas={vendasParaExibir}
          clientes={clientes}
          usuarios={usuarios}
          carregando={carregando}
          onVerItens={(pedido) => setVendaItensModal(pedido)}
          onVerRecibo={(pedido) => setVendaReciboModal(pedido)}
          onCancelarVenda={(pedido) => {
            setMotivoCancelamento('');
            setVendaCancelarModal(pedido);
          }}
          filtroTurnoAtivo={filtroTurnoAtual && !!sessaoTurnoAtivo}
          onLimparFiltroTurno={() => {
            setFiltroTurnoAtual(false);
            searchParams.delete('turno');
            setSearchParams(searchParams);
          }}
        />
      </div>

      {/* 2. VISUALIZAÇÃO DESKTOP (UNIFICADA COM DESIGN SYSTEM) */}
      <div className={`hidden md:flex flex-col h-full overflow-hidden font-sans ${isDark ? 'bg-[#08131A] text-slate-100' : 'bg-slate-100 text-black'}`}>
        {/* CORPO PRINCIPAL */}
        <div className="flex-1 flex flex-col h-full overflow-hidden">
          {/* TOPO: CABEÇALHO DA TELA DE VENDAS */}
          <div className={`relative z-30 p-4 sm:px-6 py-4 border-b space-y-4 backdrop-blur ${isDark ? 'border-slate-800 bg-[#08131A]' : 'border-slate-300 bg-slate-100'}`}>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate(-1)}
                className={`p-2 rounded-xl border transition cursor-pointer ${isDark ? 'bg-[#000000] border-slate-700 hover:bg-slate-900 text-white' : 'bg-white border-2 border-slate-300 hover:bg-slate-50 text-black'}`}
                title="Voltar"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div>
                <h1 className={`text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2 ${isDark ? 'text-white' : 'text-black'}`}>
                  <span>Histórico de vendas</span>
                </h1>
                <p className={`text-xs flex items-center gap-2 mt-0.5 ${isDark ? 'text-slate-300' : 'text-black font-semibold'}`}>
                  <span>{vendasFiltradas.length} vendas concluídas listadas</span>
                  {!permissions.podeVerTransacoesOutros && (
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${isDark ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' : 'bg-emerald-100 text-emerald-800 border-emerald-300'}`}>
                      👤 Suas Vendas ({usuario?.nome_completo || 'Vendedor'})
                    </span>
                  )}
                </p>
              </div>
            </div>

            {/* BARRA DE AÇÕES: BUSCA + BOTÃO FILTROS + BOTÃO VENDEDORES */}
            <div className="flex items-center gap-2.5 flex-wrap">
              {/* Campo de Busca (TELA001) */}
              <div className="relative min-w-[240px] sm:min-w-[280px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Nome do cliente ou produto"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  className={`w-full border rounded-xl pl-10 pr-8 py-2 text-xs sm:text-sm focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition shadow-xs ${isDark ? 'bg-[#000000] border-slate-700 text-white placeholder:text-slate-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-500'}`}
                />
                {busca && (
                  <button
                    onClick={() => setBusca('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Botão de Filtros (TELA001 / Abre Gaveta TELA002) */}
              <button
                type="button"
                onClick={() => setDrawerFiltrosAberto(true)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer shadow-sm ${
                  totalFiltrosAtivos > 0
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500 font-bold shadow-xs'
                    : isDark
                    ? 'bg-[#000000] hover:bg-slate-900 border-slate-700 text-white font-bold'
                    : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black font-bold'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                <span>Filtros</span>
                {totalFiltrosAtivos > 0 && (
                  <span className="w-4 h-4 rounded-full bg-white text-emerald-800 text-[10px] font-black flex items-center justify-center ml-0.5">
                    {totalFiltrosAtivos}
                  </span>
                )}
              </button>

              {/* Dropdown de Vendedores (TELA001 / Popover TELA003) */}
              <div className="relative z-30" ref={dropdownVendedorRef}>
                <button
                  type="button"
                  onClick={() => setDropdownVendedorAberto((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer shadow-sm ${
                    vendedorSelecionadoId !== 'todos'
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500 font-bold shadow-xs'
                      : isDark
                      ? 'bg-[#000000] hover:bg-slate-900 border-slate-700 text-white font-bold'
                      : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black font-bold'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span className="max-w-[130px] truncate">{labelVendedorBotao}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${dropdownVendedorAberto ? 'rotate-180 text-emerald-500' : ''}`}
                  />
                </button>

                {/* Popover TELA003 (Filtrar por Vendedor) */}
                {dropdownVendedorAberto && (
                  <div className={`absolute right-0 top-full mt-2 w-64 rounded-2xl shadow-2xl p-3 z-50 space-y-2 animate-in fade-in zoom-in-95 duration-150 ${isDark ? 'bg-[#08131A] border-2 border-slate-400 text-white' : 'bg-slate-100 border-2 border-slate-300 text-black'}`}>
                    <div className={`flex items-center justify-between border-b pb-2 ${isDark ? 'border-slate-800' : 'border-slate-300'}`}>
                      <span className={`text-xs font-bold ${isDark ? 'text-white' : 'text-black'}`}>Filtrar por vendedor</span>
                      <button
                        type="button"
                        onClick={() => {
                          setVendedorSelecionadoId('todos');
                        }}
                        className={`text-[11px] font-bold cursor-pointer hover:underline ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}
                      >
                        Limpar
                      </button>
                    </div>

                    <div className="space-y-1 max-h-56 overflow-y-auto pt-1">
                      {/* Opção Todos */}
                      <label
                        className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs cursor-pointer transition ${
                          vendedorSelecionadoId === 'todos'
                            ? 'bg-emerald-600 text-white font-bold'
                            : isDark
                            ? 'text-white hover:bg-[#000000]'
                            : 'text-black font-semibold hover:bg-white'
                        }`}
                      >
                        <input
                          type="radio"
                          name="vendedor_filtro"
                          checked={vendedorSelecionadoId === 'todos'}
                          onChange={() => setVendedorSelecionadoId('todos')}
                          className="accent-emerald-500"
                        />
                        <div className="flex items-center gap-1.5 truncate">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          <span>Todos os vendedores</span>
                        </div>
                      </label>

                      {/* Opção Catálogo */}
                      <label
                        className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs cursor-pointer transition ${
                          vendedorSelecionadoId === 'catalogo'
                            ? 'bg-emerald-600 text-white font-bold'
                            : isDark
                            ? 'text-white hover:bg-[#000000]'
                            : 'text-black font-semibold hover:bg-white'
                        }`}
                      >
                        <input
                          type="radio"
                          name="vendedor_filtro"
                          checked={vendedorSelecionadoId === 'catalogo'}
                          onChange={() => setVendedorSelecionadoId('catalogo')}
                          className="accent-emerald-500"
                        />
                        <div className="flex items-center gap-1.5 truncate">
                          <Store className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Catálogo Online</span>
                        </div>
                      </label>

                      {/* Vendedores Cadastrados */}
                      {usuarios.map((u) => (
                        <label
                          key={u.id}
                          className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs cursor-pointer transition ${
                            vendedorSelecionadoId === u.id
                              ? 'bg-emerald-600 text-white font-bold'
                              : isDark
                              ? 'text-white hover:bg-[#000000]'
                              : 'text-black font-semibold hover:bg-white'
                          }`}
                        >
                          <input
                            type="radio"
                            name="vendedor_filtro"
                            checked={vendedorSelecionadoId === u.id}
                            onChange={() => setVendedorSelecionadoId(u.id)}
                            className="accent-emerald-500"
                          />
                          <div className="flex items-center gap-1.5 truncate">
                            <User className="w-3.5 h-3.5 text-slate-400" />
                            <span className="truncate">{u.nome_completo}</span>
                          </div>
                        </label>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setDropdownVendedorAberto(false)}
                      className="hubi-btn-cta w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold border border-emerald-500 transition cursor-pointer shadow-sm mt-1"
                    >
                      Filtrar histórico
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* BARRA DE MÉTRICAS DE RESUMO (TELA001) - CARDS CENTRALIZADOS E TIPOGRAFIA PADRONIZADA */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 pt-1">
            <div className={`rounded-2xl p-3.5 shadow-sm text-center flex flex-col items-center justify-center space-y-1 ${
              isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'
            }`}>
              <span className={`text-[11px] font-bold block uppercase tracking-wider ${
                isDark ? 'text-slate-300' : 'text-black font-extrabold'
              }`}>
                Hoje: <strong className={`font-extrabold ${isDark ? 'text-white' : 'text-black'}`}>{metricas.hoje.qtd} {metricas.hoje.qtd === 1 ? 'venda' : 'vendas'}</strong>
              </span>
              <div className={`text-sm sm:text-base font-black font-mono ${
                isDark ? 'text-white' : 'text-black'
              }`}>
                {formatarMoeda(metricas.hoje.total)}
              </div>
            </div>

            <div className={`rounded-2xl p-3.5 shadow-sm text-center flex flex-col items-center justify-center space-y-1 ${
              isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'
            }`}>
              <span className={`text-[11px] font-bold block uppercase tracking-wider ${
                isDark ? 'text-slate-300' : 'text-black font-extrabold'
              }`}>
                Ontem: <strong className={`font-extrabold ${isDark ? 'text-white' : 'text-black'}`}>{metricas.ontem.qtd} {metricas.ontem.qtd === 1 ? 'venda' : 'vendas'}</strong>
              </span>
              <div className={`text-sm sm:text-base font-black font-mono ${
                isDark ? 'text-white' : 'text-black'
              }`}>
                {formatarMoeda(metricas.ontem.total)}
              </div>
            </div>

            <div className={`rounded-2xl p-3.5 shadow-sm text-center flex flex-col items-center justify-center space-y-1 ${
              isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'
            }`}>
              <span className={`text-[11px] font-bold block uppercase tracking-wider ${
                isDark ? 'text-slate-300' : 'text-black font-extrabold'
              }`}>
                Esta semana: <strong className={`font-extrabold ${isDark ? 'text-white' : 'text-black'}`}>{metricas.estaSemana.qtd} {metricas.estaSemana.qtd === 1 ? 'venda' : 'vendas'}</strong>
              </span>
              <div className={`text-sm sm:text-base font-black font-mono ${
                isDark ? 'text-white' : 'text-black'
              }`}>
                {formatarMoeda(metricas.estaSemana.total)}
              </div>
            </div>

            <div className={`rounded-2xl p-3.5 shadow-sm text-center flex flex-col items-center justify-center space-y-1 ${
              isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'
            }`}>
              <span className={`text-[11px] font-bold block uppercase tracking-wider ${
                isDark ? 'text-slate-300' : 'text-black font-extrabold'
              }`}>
                Este mês: <strong className={`font-extrabold ${isDark ? 'text-white' : 'text-black'}`}>{metricas.esteMes.qtd} {metricas.esteMes.qtd === 1 ? 'venda' : 'vendas'}</strong>
              </span>
              <div className={`text-sm sm:text-base font-black font-mono ${
                isDark ? 'text-white' : 'text-black'
              }`}>
                {formatarMoeda(metricas.esteMes.total)}
              </div>
            </div>
          </div>

        </div>

        {/* TABELA DE VENDAS (TELA001) */}
        <div className="flex-1 overflow-auto">
          {carregando ? (
            <div className="flex flex-col items-center justify-center h-64 space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
              <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-black font-semibold'}`}>Carregando histórico de vendas...</p>
            </div>
          ) : vendasFiltradas.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-72 text-center p-6 space-y-3">
              <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${isDark ? 'bg-[#000000] border border-slate-700 text-slate-400' : 'bg-white border-2 border-slate-300 text-black'}`}>
                <Receipt className="w-7 h-7" />
              </div>
              <p className={`text-sm font-bold ${isDark ? 'text-white' : 'text-black font-black'}`}>Nenhuma venda concluída encontrada</p>
              <p className={`text-xs max-w-sm ${isDark ? 'text-slate-400' : 'text-black font-medium'}`}>
                Os pedidos concluídos na frente de caixa e no catálogo online aparecerão listados aqui como vendas finalizadas.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className={`font-bold uppercase tracking-wider sticky top-0 z-10 border-b backdrop-blur ${isDark ? 'bg-[#08131A] text-white border-slate-800' : 'bg-slate-100 text-black border-slate-300'}`}>
                <tr>
                  <th
                    onClick={() => toggleOrdenacao('codigo')}
                    className="py-3 px-4 cursor-pointer hover:text-emerald-500 transition"
                  >
                    <div className="flex items-center gap-1">
                      <span>Código</span>
                      <ArrowUpDown className="w-3 h-3 opacity-60" />
                    </div>
                  </th>
                  <th
                    onClick={() => toggleOrdenacao('data')}
                    className="py-3 px-4 cursor-pointer hover:text-emerald-500 transition"
                  >
                    <div className="flex items-center gap-1">
                      <span>Data</span>
                      <ArrowUpDown className="w-3 h-3 opacity-60" />
                    </div>
                  </th>
                  <th
                    onClick={() => toggleOrdenacao('cliente')}
                    className="py-3 px-4 cursor-pointer hover:text-emerald-500 transition"
                  >
                    <div className="flex items-center gap-1">
                      <span>Cliente</span>
                      <ArrowUpDown className="w-3 h-3 opacity-60" />
                    </div>
                  </th>
                  <th className="py-3 px-4">Vendedor</th>
                  <th className="py-3 px-4 text-center">Itens</th>
                  <th
                    onClick={() => toggleOrdenacao('valor')}
                    className="py-3 px-4 text-right cursor-pointer hover:text-emerald-500 transition"
                  >
                    <div className="flex items-center justify-end gap-1">
                      <span>Valor</span>
                      <ArrowUpDown className="w-3 h-3 opacity-60" />
                    </div>
                  </th>
                  <th className="py-3 px-4 text-center">Obs.</th>
                  <th className="py-3 px-4 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-200'}`}>
                {vendasFiltradas.map((venda) => {
                  const dataRecebIso = obterDataRecebimentoPedidoISO(venda);
                  const { data, hora } = formatarDataTabela(dataRecebIso);
                  const infoPedidoAntigo = pedidoCriadoEmDiaDiferenteDoPagamento(venda);
                  const totalItens = calcularTotalItens(venda);
                  const isCatalogo = venda.origem === 'catalogo_online';
                  const codigoFormatado = isCatalogo ? `#c-${venda.numero_pedido}` : `#${venda.numero_pedido}`;
                  const foiCancelada = venda.status === 'cancelado';

                  return (
                    <tr
                      key={venda.id}
                      className={`border-b transition group ${isDark ? 'bg-[#000000] hover:bg-slate-900 border-slate-800 text-white' : 'bg-white hover:bg-slate-50 border-slate-200 text-black'} ${
                        foiCancelada ? 'opacity-60 bg-rose-950/20' : ''
                      }`}
                    >
                      {/* Código da Venda / Pedido */}
                      <td className="py-3.5 px-4 font-mono font-medium">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setVendaReciboModal(venda);
                            }}
                            className={`rounded-lg p-1 transition-colors cursor-pointer ${isDark ? 'hover:bg-slate-900 text-slate-400 hover:text-emerald-400' : 'hover:bg-slate-100 text-black hover:text-emerald-700'}`}
                            title={`Visualizar recibo de ${codigoFormatado}`}
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate(`/orders?id=${venda.id}&origem=sales`)}
                            className={`transition cursor-pointer font-bold hover:underline ${isDark ? 'text-white hover:text-emerald-400' : 'text-black hover:text-emerald-700'}`}
                            title={`Abrir detalhes do pedido ${codigoFormatado}`}
                          >
                            {codigoFormatado}
                          </button>
                        </div>
                      </td>

                      {/* Data do Recebimento (Regime de Caixa) */}
                      <td className={`py-3.5 px-4 whitespace-nowrap ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        <div>
                          <span className={`font-semibold ${isDark ? 'text-slate-200' : 'text-black'}`}>{data}</span>
                          {hora && <span className={`ml-1.5 font-mono text-[11px] ${isDark ? 'text-slate-400' : 'text-black'}`}>{hora}</span>}
                        </div>
                        {infoPedidoAntigo.diferente && (
                          <div className={`text-[10px] font-medium mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                            Pedido: {infoPedidoAntigo.dataPedidoCurta}
                          </div>
                        )}
                      </td>

                      {/* Cliente */}
                      <td className={`py-3.5 px-4 font-bold max-w-[200px] truncate ${isDark ? 'text-white' : 'text-black'}`}>
                        {venda.cliente?.nome || 'Cliente Avulso (Balcão)'}
                      </td>

                      {/* Vendedor */}
                      <td className={`py-3.5 px-4 whitespace-nowrap font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        {isCatalogo ? (
                          <span className="inline-flex items-center gap-1 text-emerald-500 font-bold">
                            <Store className="w-3.5 h-3.5" />
                            <span>Catálogo</span>
                          </span>
                        ) : (
                          <span className={`inline-flex items-center gap-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                            <User className={`w-3.5 h-3.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`} />
                            <span>{venda.vendedor?.nome_completo || 'Balcão'}</span>
                          </span>
                        )}
                      </td>

                      {/* Itens (TELA008) */}
                      <td className="py-3.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => setVendaItensModal(venda)}
                          className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer shadow-xs ${
                            isDark
                              ? 'bg-[#000000] border border-slate-700 text-white hover:bg-slate-900'
                              : 'bg-white border-2 border-slate-300 text-black hover:bg-slate-50'
                          }`}
                          title="Clique para ver os itens do pedido (TELA008)"
                        >
                          {totalItens} {totalItens === 1 ? 'item' : 'itens'}
                        </button>
                      </td>

                      {/* Valor */}
                      <td className={`py-3.5 px-4 text-right whitespace-nowrap font-mono font-bold ${isDark ? 'text-white' : 'text-black'}`}>
                        <div className="flex items-center justify-end gap-1.5">
                          {obterIconeMeioPagamento(venda)}
                          <span className={foiCancelada ? 'line-through text-slate-400' : (isDark ? 'text-white font-black' : 'text-black font-black')}>
                            {formatarMoeda(venda.valor_total || 0)}
                          </span>
                        </div>
                      </td>

                      {/* Observações */}
                      <td className="py-3.5 px-4 text-center text-slate-400">
                        {(() => {
                          const obsLimpa = extrairObservacaoLimpa(venda.observacoes);
                          return obsLimpa ? (
                            <span className={`truncate max-w-[120px] block mx-auto text-[11px] ${isDark ? 'text-slate-300' : 'text-black font-medium'}`} title={obsLimpa}>
                              {obsLimpa}
                            </span>
                          ) : (
                            <span className={isDark ? 'text-slate-600' : 'text-slate-400'}>-</span>
                          );
                        })()}
                      </td>

                      {/* Ações: Recibo da Venda (TELA006) e Cancelamento (TELA005) */}
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => setVendaReciboModal(venda)}
                            className={`p-1.5 rounded-lg transition cursor-pointer ${isDark ? 'text-slate-300 hover:text-emerald-400 hover:bg-slate-900' : 'text-black hover:text-emerald-700 hover:bg-slate-100'}`}
                            title="Ver Recibo da Venda (TELA006)"
                          >
                            <Receipt className="w-4 h-4" />
                          </button>
                          {foiCancelada ? (
                            <span className="text-[10px] font-bold text-rose-400 bg-rose-500/10 border border-rose-500/20 px-2 py-0.5 rounded">
                              Cancelada
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setVendaCancelarModal(venda)}
                              className={`p-1.5 rounded-lg transition cursor-pointer ${isDark ? 'text-rose-400 hover:text-rose-300 hover:bg-rose-500/10' : 'text-rose-600 hover:text-rose-700 hover:bg-rose-100'}`}
                              title="Cancelar venda (TELA005)"
                            >
                              <Ban className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* GAVETA LATERAL DE FILTROS (TELA002) */}
      {drawerFiltrosAberto && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex justify-end animate-in fade-in">
          <div className={`w-full max-w-md h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-200 ${
            isDark ? 'bg-[#08131A] border-l-2 border-slate-400 text-slate-100' : 'bg-slate-100 border-l-2 border-slate-300 text-black'
          }`}>
            {/* Header da Gaveta */}
            <div className={`p-4 border-b flex items-center justify-between ${isDark ? 'border-slate-800' : 'border-slate-300'}`}>
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-emerald-500" />
                <h3 className={`font-bold text-base ${isDark ? 'text-white' : 'text-black'}`}>Filtros</h3>
              </div>
              <button
                type="button"
                onClick={() => setDrawerFiltrosAberto(false)}
                className={`hubi-btn-close-x p-1.5 rounded-xl border transition cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
                title="Fechar filtros"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Conteúdo com scroll */}
            <div className={`flex-1 overflow-y-auto p-5 space-y-6 ${isDark ? 'bg-[#08131A]' : 'bg-slate-100'}`}>
              {/* SEÇÃO 1: PERÍODO */}
              <div className="space-y-3">
                <h4 className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-white' : 'text-black'}`}>Período</h4>

                {/* Inputs de Data Inicial e Final */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className={`text-[10px] block mb-1 font-semibold ${isDark ? 'text-slate-300' : 'text-black'}`}>Inicial</label>
                    <div className="relative">
                      <input
                        type="date"
                        value={dataInicial}
                        onChange={(e) => {
                          setDataInicial(e.target.value);
                          setPeriodoSelecionado('custom');
                        }}
                        className={`w-full rounded-xl px-2.5 py-1.5 text-xs focus:border-emerald-500 focus:outline-none ${
                          isDark ? 'bg-[#000000] border border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black font-semibold'
                        }`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={`text-[10px] block mb-1 font-semibold ${isDark ? 'text-slate-300' : 'text-black'}`}>Final</label>
                    <div className="relative">
                      <input
                        type="date"
                        value={dataFinal}
                        onChange={(e) => {
                          setDataFinal(e.target.value);
                          setPeriodoSelecionado('custom');
                        }}
                        className={`w-full rounded-xl px-2.5 py-1.5 text-xs focus:border-emerald-500 focus:outline-none ${
                          isDark ? 'bg-[#000000] border border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black font-semibold'
                        }`}
                      />
                    </div>
                  </div>
                </div>

                {/* Checkboxes de Períodos Rápidos (Conforme TELA002) */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {[
                    { id: '30dias', label: 'Últimos 30 dias' },
                    { id: 'hoje', label: 'Hoje' },
                    { id: 'ontem', label: 'Ontem' },
                    { id: 'esta_semana', label: 'Esta semana' },
                    { id: 'semana_passada', label: 'Semana passada' },
                    { id: 'este_mes', label: 'Este mês' },
                    { id: 'mes_passado', label: 'Mês passado' },
                    { id: 'este_ano', label: 'Este ano' },
                    { id: 'ano_passado', label: 'Ano passado' }
                  ].map((p) => (
                    <label
                      key={p.id}
                      className={`flex items-center gap-2 p-2 rounded-xl border text-xs cursor-pointer transition ${
                        periodoSelecionado === p.id
                          ? 'bg-emerald-600 text-white border-emerald-500 font-bold shadow-xs'
                          : isDark
                          ? 'bg-[#000000] border-slate-700 text-white hover:bg-slate-900 font-semibold'
                          : 'bg-white border-2 border-slate-300 text-black font-semibold hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="periodo_preset"
                        checked={periodoSelecionado === p.id}
                        onChange={() => {
                          setPeriodoSelecionado(p.id as PeriodoPreset);
                          setDataInicial('');
                          setDataFinal('');
                        }}
                        className="accent-emerald-500"
                      />
                      <span>{p.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* SEÇÃO 2: MEIO DE PAGAMENTO (Conforme TELA002) */}
              <div className={`space-y-3 pt-2 border-t ${isDark ? 'border-slate-800' : 'border-slate-300'}`}>
                <div className="flex items-center justify-between">
                  <h4 className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-white' : 'text-black'}`}>Meio de Pagamento</h4>
                  {meiosPagamentoSelecionados.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMeiosPagamentoSelecionados([])}
                      className={`text-[10px] font-bold hover:underline cursor-pointer ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}
                    >
                      Desmarcar todos
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {formasPagamentoLoja.length === 0 ? (
                    <div className={`col-span-2 text-center py-4 text-xs ${isDark ? 'text-slate-500' : 'text-black font-medium'}`}>
                      Nenhuma forma de pagamento ativa encontrada.
                    </div>
                  ) : (
                    formasPagamentoLoja.map((fp) => {
                      const ativo = meiosPagamentoSelecionados.includes(fp.id);
                      return (
                        <label
                          key={fp.id}
                          className={`flex items-center gap-2 p-2 rounded-xl border text-xs cursor-pointer transition ${
                            ativo
                              ? 'bg-emerald-600 text-white border-emerald-500 font-bold shadow-xs'
                              : isDark
                              ? 'bg-[#000000] border-slate-700 text-white hover:bg-slate-900 font-semibold'
                              : 'bg-white border-2 border-slate-300 text-black font-semibold hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={ativo}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setMeiosPagamentoSelecionados((prev) => [...prev, fp.id]);
                              } else {
                                setMeiosPagamentoSelecionados((prev) => prev.filter((id) => id !== fp.id));
                              }
                            }}
                            className="accent-emerald-500"
                          />
                          <span className="truncate" title={fp.nome}>{fp.nome}</span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Rodapé da Gaveta */}
            <div className={`p-4 border-t flex items-center justify-between gap-3 ${isDark ? 'border-slate-800 bg-[#08131A]' : 'border-slate-300 bg-slate-100'}`}>
              <button
                type="button"
                onClick={limparTodosFiltros}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  isDark
                    ? 'bg-[#000000] hover:bg-slate-900 border-slate-700 text-white'
                    : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black'
                }`}
              >
                Limpar filtros
              </button>
              <button
                type="button"
                onClick={() => setDrawerFiltrosAberto(false)}
                className="hubi-btn-cta flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold border border-emerald-500 transition cursor-pointer shadow-sm"
              >
                Filtrar ({vendasFiltradas.length} vendas)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POPOVER DE ENDEREÇO DE ENTREGA (TELA004) */}
      {enderecoPopover && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className={`rounded-2xl w-full max-w-sm p-4 shadow-2xl space-y-3 animate-in zoom-in-95 duration-150 ${
            isDark ? 'bg-[#08131A] border-2 border-slate-400 text-white' : 'bg-slate-100 border-2 border-slate-300 text-black'
          }`}>
            <div className={`flex items-center justify-between border-b pb-2 ${isDark ? 'border-slate-800' : 'border-slate-300'}`}>
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <Truck className="w-4 h-4 text-emerald-500" />
                <span className={isDark ? 'text-white' : 'text-black font-extrabold'}>Endereço de entrega</span>
              </div>
              <button
                type="button"
                onClick={() => setEnderecoPopover(null)}
                className={`hubi-btn-close-x p-1.5 rounded-xl border transition cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className={`space-y-1.5 text-xs p-3 rounded-xl border ${
              isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
            }`}>
              <p className={`font-bold ${isDark ? 'text-white' : 'text-black'}`}>
                {limparEnderecoRecibo(enderecoPopover.venda.endereco_entrega) || 'Endereço não especificado'}
              </p>
              {enderecoPopover.venda.cliente?.nome && (
                <p className={`text-[11px] font-semibold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  Destinatário: {enderecoPopover.venda.cliente.nome}
                </p>
              )}
            </div>

            {enderecoPopover.venda.endereco_entrega && (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  enderecoPopover.venda.endereco_entrega
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-1.5 text-xs font-bold transition ${isDark ? 'text-emerald-400 hover:text-emerald-300' : 'text-emerald-700 hover:text-emerald-800'}`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Ver no mapa</span>
                <ExternalLink className="w-3 h-3 text-slate-400" />
              </a>
            )}
          </div>
        </div>
      )}
      </div>

      {/* MODAL DE CANCELAMENTO DE VENDA (TELA005) */}
      {vendaCancelarModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className={`rounded-3xl w-full max-w-md overflow-hidden shadow-2xl p-6 space-y-4 animate-in zoom-in-95 duration-150 ${
            isDark ? 'bg-[#08131A] border-2 border-slate-400 text-white' : 'bg-slate-100 border-2 border-slate-300 text-black'
          }`}>
            <div className={`flex items-center justify-between text-xs pb-1 border-b ${isDark ? 'border-slate-800 text-slate-300' : 'border-slate-300 text-black'}`}>
              <span className={`font-bold ${isDark ? 'text-white' : 'text-black font-black'}`}>
                R$ {Number(vendaCancelarModal.valor_total || 0).toFixed(2)} para{' '}
                {vendaCancelarModal.cliente?.nome || 'Cliente Balcão'}
              </span>
              <button
                type="button"
                onClick={() => setVendaCancelarModal(null)}
                className={`hubi-btn-close-x p-1.5 rounded-xl border transition cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-center space-y-1.5 py-2">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center mx-auto mb-2 border border-rose-500/30">
                <Ban className="w-6 h-6" />
              </div>
              <h3 className={`text-lg font-black ${isDark ? 'text-white' : 'text-black'}`}>Cancelar venda?</h3>
              <p className={`text-xs ${isDark ? 'text-slate-300' : 'text-black font-medium'}`}>
                Esta venda <strong className={isDark ? 'text-white' : 'text-black font-extrabold'}>não poderá ser reativada</strong>.
              </p>
            </div>

            <div>
              <label className={`text-[11px] block mb-1 font-semibold ${isDark ? 'text-slate-300' : 'text-black'}`}>Motivo do cancelamento (opcional):</label>
              <input
                type="text"
                placeholder="Ex: Desistência do cliente, troca, etc."
                value={motivoCancelamento}
                onChange={(e) => setMotivoCancelamento(e.target.value)}
                className={`w-full rounded-xl px-3 py-2 text-xs focus:border-rose-500 focus:outline-none ${
                  isDark ? 'bg-[#000000] border border-slate-700 text-white placeholder:text-slate-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-500'
                }`}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setVendaCancelarModal(null)}
                disabled={cancelandoVenda}
                className={`py-2.5 px-4 rounded-xl text-xs font-bold transition cursor-pointer border ${
                  isDark
                    ? 'bg-[#000000] hover:bg-slate-900 border-slate-700 text-white'
                    : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black'
                }`}
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={handleConfirmarCancelamento}
                disabled={cancelandoVenda}
                className="py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black transition cursor-pointer shadow flex items-center justify-center gap-1.5"
              >
                {cancelandoVenda ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>Cancelar venda</span>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CANÔNICO DE RECIBO DA VENDA */}
      <ReciboPedidoModal
        isOpen={Boolean(vendaReciboModal)}
        pedido={vendaReciboModal}
        loja={loja}
        onClose={() => setVendaReciboModal(null)}
      />

      {/* MODAL DE ITENS DO PEDIDO (TELA008) */}
      <ModalItensPedido
        isOpen={!!vendaItensModal}
        onClose={() => setVendaItensModal(null)}
        pedido={vendaItensModal}
        onConsultarProduto={(item) => handleConsultarProduto(item)}
      />

      {/* MODAL DE DETALHES DO PRODUTO */}
      <ModalDetalhesProduto
        isOpen={!!produtoDetalhesModal}
        onClose={() => setProdutoDetalhesModal(null)}
        produto={produtoDetalhesModal}
      />
    </div>
  );
};
