import React, { useState, useEffect, useMemo } from 'react';
import {
  BarChart3,
  TrendingUp,
  ShoppingBag,
  DollarSign,
  Award,
  Calendar,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Users,
  Package,
  ArrowUpRight,
  ArrowDownRight,
  PieChart as PieChartIcon,
  Percent,
  Check,
  ChevronDown,
  ArrowLeft,
  X
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { usePermissions } from '../hooks/usePermissions';
import { useRegisterOverlay } from '../hooks/useRegisterOverlay';
import { Pedido, ItemPedido, PagamentoPedido } from '../types';
import { MobileHeader } from './layout/MobileHeader';
import {
  formatarDataLocal,
  obterDataLocalYYYYMMDD,
  obterInicioDiaISO,
  obterFimDiaISO
} from '../utils/dateTime';
import { obterDataOperacao } from '../utils/dataOperacao';
import {
  obterDataRecebimentoPedidoDate,
  pedidoFoiPagoRealmente
} from '../utils/regimeCaixa';

type TipoMetrica =
  | 'faturamento'
  | 'vendas'
  | 'ticket_medio'
  | 'lucro'
  | 'taxa_venda'
  | 'meio_pagamento'
  | 'ranking_produtos'
  | 'ranking_clientes'
  | 'vendas_usuario';

type TipoAgrupamento = 'hora' | 'dia' | 'dia_semana' | 'mes';

type TipoPeriodo =
  | 'hoje'
  | 'ontem'
  | 'esta_semana'
  | 'semana_passada'
  | 'este_mes'
  | 'mes_passado'
  | 'este_ano'
  | 'ano_passado'
  | 'personalizado';

const PERIODOS_OPCOES: { id: TipoPeriodo; label: string }[] = [
  { id: 'hoje', label: 'Hoje' },
  { id: 'ontem', label: 'Ontem' },
  { id: 'esta_semana', label: 'Esta semana' },
  { id: 'semana_passada', label: 'Semana passada' },
  { id: 'este_mes', label: 'Este mês' },
  { id: 'mes_passado', label: 'Mês passado' },
  { id: 'este_ano', label: 'Este ano' },
  { id: 'ano_passado', label: 'Ano passado' },
  { id: 'personalizado', label: 'Personalizado' }
];

const DIAS_SEMANA_NOMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const MESES_NOMES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MESES_COMPLETOS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

const CORES_PALETA = [
  '#10B981', // Emerald
  '#6366F1', // Indigo
  '#3B82F6', // Blue
  '#F59E0B', // Amber
  '#EC4899', // Pink
  '#8B5CF6', // Purple
  '#14B8A6', // Teal
  '#F97316', // Orange
  '#06B6D4', // Cyan
  '#84CC16'  // Lime
];

export const EstatisticasAnalytics: React.FC = () => {
  const { loja } = useAuth();
  const { tema } = useTheme();
  const isDark = tema === 'dark';
  const permissions = usePermissions();
  const navigate = useNavigate();

  useEffect(() => {
    if (!permissions.podeAcessarAnalytics) {
      navigate('/pos');
    }
  }, [permissions.podeAcessarAnalytics, navigate]);

  const [todosPedidos, setTodosPedidos] = useState<Pedido[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);

  // Estados de navegação e filtros
  const [metricaSelecionada, setMetricaSelecionada] = useState<TipoMetrica>('faturamento');
  const [agrupamentoSelecionado, setAgrupamentoSelecionado] = useState<TipoAgrupamento>('dia');
  const [tipoPeriodo, setTipoPeriodo] = useState<TipoPeriodo>('este_mes');
  const [periodoOffset, setPeriodoOffset] = useState<number>(0);
  const [dropdownPeriodoAberto, setDropdownPeriodoAberto] = useState<boolean>(false);
  const [dataInicioCustom, setDataInicioCustom] = useState<string>('');
  const [dataFimCustom, setDataFimCustom] = useState<string>('');
  const [metricaAtivaMobile, setMetricaAtivaMobile] = useState<TipoMetrica | null>(null);
  const [modalPeriodoMobile, setModalPeriodoMobile] = useState<boolean>(false);

  useRegisterOverlay(Boolean(metricaAtivaMobile), () => setMetricaAtivaMobile(null), 'analytics-metrica-mobile');
  useRegisterOverlay(modalPeriodoMobile, () => setModalPeriodoMobile(false), 'analytics-modal-periodo-mobile', 'modal');
  const [pontoHoverGrafico, setPontoHoverGrafico] = useState<{ x: number; y: number; rotulo: string; val: number } | null>(null);

  // Helper para estilizar cards laterais no modo Claro e Escuro (Padrão PDV)
  const getCardEstilo = (ativo: boolean) => {
    if (isDark) {
      return ativo
        ? 'bg-[#000000] border-2 border-emerald-500 text-white shadow-md'
        : 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-white';
    }
    return ativo
      ? 'bg-emerald-50 border-2 border-emerald-600 text-black shadow-md'
      : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black shadow-xs';
  };

  // 1. Carregar todos os pedidos da loja
  useEffect(() => {
    if (!loja?.id) return;
    const carregarDados = async () => {
      try {
        setCarregando(true);
        const { data, error } = await supabase
          .from('pedidos')
          .select(`
            *,
            cliente:clientes(*),
            vendedor:usuarios_loja!pedidos_vendedor_id_fkey(*),
            itens:itens_pedido(*),
            pagamentos:pagamentos_pedido(*, forma_pagamento:formas_pagamento(*))
          `)
          .eq('loja_id', loja.id)
          .neq('status', 'cancelado')
          .order('atualizado_em', { ascending: false });

        if (error) throw error;
        if (data) {
          setTodosPedidos(data as unknown as Pedido[]);
        }
      } catch (err) {
        console.error('Erro ao carregar pedidos para estatísticas:', err);
      } finally {
        setCarregando(false);
      }
    };

    carregarDados();
  }, [loja?.id]);

  // 2. Calcular intervalo de datas ativo com base no tipoPeriodo e offset
  const { dataInicio, dataFim, labelExibicaoPeriodo } = useMemo(() => {
    const agora = obterDataOperacao();
    const hojeYmd = obterDataLocalYYYYMMDD(agora);
    const [anoHoje, mesHoje, diaHoje] = hojeYmd.split('-').map(Number);
    const fmtYmdUtc = (d: Date) =>
      `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;

    if (tipoPeriodo === 'personalizado') {
      const inicio = dataInicioCustom
        ? new Date(obterInicioDiaISO(dataInicioCustom))
        : new Date(obterInicioDiaISO(`${anoHoje}-${String(mesHoje).padStart(2, '0')}-01`));
      const fim = dataFimCustom ? new Date(obterFimDiaISO(dataFimCustom)) : new Date();
      return {
        dataInicio: inicio,
        dataFim: fim,
        labelExibicaoPeriodo: 'Personalizado'
      };
    }

    if (tipoPeriodo === 'hoje') {
      const ref = new Date(Date.UTC(anoHoje, mesHoje - 1, diaHoje + periodoOffset, 12, 0, 0));
      const ymd = fmtYmdUtc(ref);
      const inicio = new Date(obterInicioDiaISO(ymd));
      const fim = new Date(obterFimDiaISO(ymd));
      const label = periodoOffset === 0 ? 'Hoje' : periodoOffset === -1 ? 'Ontem' : formatarDataLocal(ymd);
      return { dataInicio: inicio, dataFim: fim, labelExibicaoPeriodo: label };
    }

    if (tipoPeriodo === 'ontem') {
      const ref = new Date(Date.UTC(anoHoje, mesHoje - 1, diaHoje - 1 + periodoOffset, 12, 0, 0));
      const ymd = fmtYmdUtc(ref);
      const inicio = new Date(obterInicioDiaISO(ymd));
      const fim = new Date(obterFimDiaISO(ymd));
      return { dataInicio: inicio, dataFim: fim, labelExibicaoPeriodo: 'Ontem' };
    }

    if (tipoPeriodo === 'esta_semana' || tipoPeriodo === 'semana_passada') {
      const baseOffset = tipoPeriodo === 'semana_passada' ? -7 : 0;
      const totalDaysOffset = baseOffset + (periodoOffset * 7);
      const ref = new Date(Date.UTC(anoHoje, mesHoje - 1, diaHoje + totalDaysOffset, 12, 0, 0));

      const dayOfWeek = ref.getUTCDay(); // 0 = Domingo, 1 = Segunda
      const diffToMonday = (dayOfWeek + 6) % 7;

      const refIni = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), ref.getUTCDate() - diffToMonday, 12, 0, 0));
      const refFim = new Date(Date.UTC(refIni.getUTCFullYear(), refIni.getUTCMonth(), refIni.getUTCDate() + 6, 12, 0, 0));
      const inicio = new Date(obterInicioDiaISO(fmtYmdUtc(refIni)));
      const fim = new Date(obterFimDiaISO(fmtYmdUtc(refFim)));
      return { dataInicio: inicio, dataFim: fim, labelExibicaoPeriodo: tipoPeriodo === 'semana_passada' ? 'Semana Passada' : 'Esta Semana' };
    }

    if (tipoPeriodo === 'este_mes' || tipoPeriodo === 'mes_passado') {
      const baseOffset = tipoPeriodo === 'mes_passado' ? -1 : 0;
      const totalMonthsOffset = baseOffset + periodoOffset;
      const ref = new Date(Date.UTC(anoHoje, mesHoje - 1 + totalMonthsOffset, 1, 12, 0, 0));
      const ano = ref.getUTCFullYear();
      const mes = ref.getUTCMonth();
      const dias = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
      const inicio = new Date(obterInicioDiaISO(`${ano}-${String(mes + 1).padStart(2, '0')}-01`));
      const fim = new Date(obterFimDiaISO(`${ano}-${String(mes + 1).padStart(2, '0')}-${String(dias).padStart(2, '0')}`));
      const label = `${MESES_COMPLETOS[mes]} de ${ano}`;
      return { dataInicio: inicio, dataFim: fim, labelExibicaoPeriodo: label };
    }

    if (tipoPeriodo === 'este_ano' || tipoPeriodo === 'ano_passado') {
      const baseOffset = tipoPeriodo === 'ano_passado' ? -1 : 0;
      const ano = anoHoje + baseOffset + periodoOffset;
      const inicio = new Date(obterInicioDiaISO(`${ano}-01-01`));
      const fim = new Date(obterFimDiaISO(`${ano}-12-31`));
      const label = tipoPeriodo === 'ano_passado' && periodoOffset === 0 ? `Ano Passado (${ano})` : `Ano ${ano}`;
      return { dataInicio: inicio, dataFim: fim, labelExibicaoPeriodo: label };
    }

    const diasPadrao = new Date(Date.UTC(anoHoje, mesHoje, 0)).getUTCDate();
    const padraoInicio = new Date(obterInicioDiaISO(`${anoHoje}-${String(mesHoje).padStart(2, '0')}-01`));
    const padraoFim = new Date(obterFimDiaISO(`${anoHoje}-${String(mesHoje).padStart(2, '0')}-${String(diasPadrao).padStart(2, '0')}`));
    return { dataInicio: padraoInicio, dataFim: padraoFim, labelExibicaoPeriodo: 'Este mês' };
  }, [tipoPeriodo, periodoOffset, dataInicioCustom, dataFimCustom]);

  // Funções utilitárias para Regime de Caixa Real (Data do Pagamento / Recebimento)
  const obterDataPagamentoPedido = (p: Pedido): Date => {
    return obterDataRecebimentoPedidoDate(p);
  };

  const obterValorEfetivoPagoPedido = (p: Pedido): number => {
    if (!pedidoFoiPagoRealmente(p)) return 0;
    return Number(p.valor_pago || p.valor_total || 0);
  };

  // 3. Filtrar pedidos dentro do intervalo selecionado considerando estritamente pedidos pagos (status_pagamento = 'pago') pela data_pagamento
  const pedidosFiltrados = useMemo(() => {
    return todosPedidos.filter(p => {
      if (!pedidoFoiPagoRealmente(p)) return false;

      const valorEfetivo = obterValorEfetivoPagoPedido(p);
      if (valorEfetivo <= 0) return false;

      // Considerar data do pagamento/recebimento, não a data de abertura do pedido
      const dataPagamento = obterDataPagamentoPedido(p);
      if (Number.isNaN(dataPagamento.getTime())) return false;
      return dataPagamento >= dataInicio && dataPagamento <= dataFim;
    });
  }, [todosPedidos, dataInicio, dataFim]);

  // Indicador separado de Contas a Receber / Pendentes (sem distorcer o Faturamento Realizado)
  const resumoPendentesAReceber = useMemo(() => {
    let qtd = 0;
    let total = 0;
    for (const p of todosPedidos) {
      if (String(p.status || '').toLowerCase() === 'cancelado') continue;
      if (pedidoFoiPagoRealmente(p)) continue;

      const stPag = String(p.status_pagamento || 'aguardando_pagamento').toLowerCase();
      if (['aguardando_pagamento', 'aguardando_pesagem', 'fiado', 'caderneta', 'parcialmente_pago'].includes(stPag)) {
        const valorAberto = Number(p.saldo_devedor ?? (Number(p.valor_total || 0) - Number(p.valor_pago || 0)));
        if (valorAberto > 0) {
          qtd += 1;
          total += valorAberto;
        }
      }
    }
    return { qtd, total };
  }, [todosPedidos]);

  // 4. Calcular Métricas Gerais do Período (Considerando apenas o valor pago)
  const faturamentoTotal = useMemo(() => {
    return pedidosFiltrados.reduce((acc, p) => acc + obterValorEfetivoPagoPedido(p), 0);
  }, [pedidosFiltrados]);

  const totalVendas = useMemo(() => {
    return pedidosFiltrados.length;
  }, [pedidosFiltrados]);

  const ticketMedio = useMemo(() => {
    return totalVendas > 0 ? faturamentoTotal / totalVendas : 0;
  }, [faturamentoTotal, totalVendas]);

  const custoTotal = useMemo(() => {
    return pedidosFiltrados.reduce((acc, p) => {
      const custoPedido = (p.itens || []).reduce((accI, item) => {
        return accI + (Number(item.preco_custo_unitario || 0) * Number(item.quantidade || 1));
      }, 0);
      return acc + custoPedido;
    }, 0);
  }, [pedidosFiltrados]);

  const usarTaxaPdv = Boolean(loja?.configuracoes_extras?.taxas_venda?.usar_taxa_pdv);

  const taxasVendaTotal = useMemo(() => {
    if (!usarTaxaPdv) return 0;
    return pedidosFiltrados.reduce((acc, p) => {
      const taxas = (p.pagamentos || []).reduce((accP, pag) => accP + Number(pag.valor_taxa || 0), 0);
      return acc + taxas;
    }, 0);
  }, [pedidosFiltrados, usarTaxaPdv]);

  const lucroTotal = useMemo(() => {
    return faturamentoTotal - custoTotal - taxasVendaTotal;
  }, [faturamentoTotal, custoTotal, taxasVendaTotal]);

  // 5. Agrupamentos por Meio de Pagamento
  const dadosMeiosPagamento = useMemo(() => {
    const map: Record<string, { nome: string; qtd: number; valor: number; tipo: string }> = {};

    pedidosFiltrados.forEach(p => {
      if (p.pagamentos && p.pagamentos.length > 0) {
        p.pagamentos.forEach(pag => {
          const nomeFp = pag.forma_pagamento?.nome || (pag.eh_pagamento_fiado ? 'Fiado' : 'Outro');
          if (!map[nomeFp]) {
            map[nomeFp] = { nome: nomeFp, qtd: 0, valor: 0, tipo: pag.forma_pagamento?.tipo || 'outro' };
          }
          map[nomeFp].qtd += 1;
          map[nomeFp].valor += Number(pag.valor || 0);
        });
      } else {
        const nomeFp = 'Dinheiro / Balcão';
        if (!map[nomeFp]) map[nomeFp] = { nome: nomeFp, qtd: 0, valor: 0, tipo: 'dinheiro' };
        map[nomeFp].qtd += 1;
        map[nomeFp].valor += obterValorEfetivoPagoPedido(p);
      }
    });

    const lista = Object.values(map).sort((a, b) => b.valor - a.valor);
    const totalVal = lista.reduce((acc, i) => acc + i.valor, 0);

    return lista.map((item, idx) => ({
      ...item,
      cor: CORES_PALETA[idx % CORES_PALETA.length],
      percentual: totalVal > 0 ? (item.valor / totalVal) * 100 : 0
    }));
  }, [pedidosFiltrados]);

  const principalMeioPagamento = dadosMeiosPagamento[0] || null;

  // 6. Agrupamento Ranking de Produtos
  const rankingProdutos = useMemo(() => {
    const map: Record<string, { nome: string; valor: number; qtd: number }> = {};

    pedidosFiltrados.forEach(p => {
      (p.itens || []).forEach(item => {
        const nome = item.nome_produto || 'Item sem nome';
        if (!map[nome]) {
          map[nome] = { nome, valor: 0, qtd: 0 };
        }
        map[nome].qtd += Number(item.quantidade || 1);
        map[nome].valor += Number(item.subtotal || item.preco_venda_unitario || 0);
      });
    });

    return Object.values(map).sort((a, b) => b.valor - a.valor);
  }, [pedidosFiltrados]);

  const principalProduto = rankingProdutos[0] || null;

  // 7. Agrupamento Ranking de Clientes (considerando valor pago)
  const rankingClientes = useMemo(() => {
    const map: Record<string, { id: string; nome: string; valor: number; compras: number }> = {};

    pedidosFiltrados.forEach(p => {
      const nomeCli = p.cliente?.nome || 'Cliente Avulso (Balcão)';
      const idCli = p.cliente_id || 'avulso';

      if (!map[idCli]) {
        map[idCli] = { id: idCli, nome: nomeCli, valor: 0, compras: 0 };
      }
      map[idCli].compras += 1;
      map[idCli].valor += obterValorEfetivoPagoPedido(p);
    });

    return Object.values(map).sort((a, b) => b.valor - a.valor);
  }, [pedidosFiltrados]);

  const principalCliente = rankingClientes[0] || null;

  // 8. Agrupamento Vendas por Usuário / Colaborador (considerando valor pago)
  const vendasPorUsuario = useMemo(() => {
    const map: Record<string, { id: string; nome: string; qtd: number; valor: number }> = {};

    pedidosFiltrados.forEach(p => {
      const nomeVendedor = p.vendedor?.nome_completo || (p.origem === 'catalogo_online' ? 'Catálogo Online' : 'Caixa / PDV');
      const idVendedor = p.vendedor_id || (p.origem === 'catalogo_online' ? 'catalogo' : 'pdv_geral');

      if (!map[idVendedor]) {
        map[idVendedor] = { id: idVendedor, nome: nomeVendedor, qtd: 0, valor: 0 };
      }
      map[idVendedor].qtd += 1;
      map[idVendedor].valor += obterValorEfetivoPagoPedido(p);
    });

    const lista = Object.values(map).sort((a, b) => b.valor - a.valor);
    const totalVal = lista.reduce((acc, i) => acc + i.valor, 0);

    return lista.map((item, idx) => ({
      ...item,
      cor: CORES_PALETA[idx % CORES_PALETA.length],
      percentual: totalVal > 0 ? (item.valor / totalVal) * 100 : 0
    }));
  }, [pedidosFiltrados]);

  const principalUsuario = vendasPorUsuario[0] || null;

  // 9. Agrupamento Temporal dos Dados para Gráficos e Tabelas (Baseado na Data do Pagamento)
  const dadosAgrupadosTemporais = useMemo(() => {
    if (agrupamentoSelecionado === 'hora') {
      const horas: { chave: string; rotulo: string; faturamento: number; vendas: number; ticketMedio: number; lucro: number; taxaVenda: number }[] = [];
      for (let h = 0; h < 24; h++) {
        horas.push({
          chave: String(h),
          rotulo: `${h}h`,
          faturamento: 0,
          vendas: 0,
          ticketMedio: 0,
          lucro: 0,
          taxaVenda: 0
        });
      }

      pedidosFiltrados.forEach(p => {
        const d = obterDataPagamentoPedido(p);
        const hora = d.getHours();
        const custo = (p.itens || []).reduce((acc, it) => acc + (Number(it.preco_custo_unitario || 0) * Number(it.quantidade || 1)), 0);
        const taxas = usarTaxaPdv ? (p.pagamentos || []).reduce((acc, pag) => acc + Number(pag.valor_taxa || 0), 0) : 0;
        const val = obterValorEfetivoPagoPedido(p);

        if (horas[hora]) {
          horas[hora].faturamento += val;
          horas[hora].vendas += 1;
          horas[hora].taxaVenda += taxas;
          horas[hora].lucro += (val - custo - taxas);
        }
      });

      horas.forEach(h => {
        h.ticketMedio = h.vendas > 0 ? h.faturamento / h.vendas : 0;
      });

      return horas;
    }

    if (agrupamentoSelecionado === 'dia') {
      const formatKeyLocal = (d: Date) => {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const dia = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${dia}`;
      };

      const formatRotuloLocal = (d: Date) => {
        const dia = String(d.getDate()).padStart(2, '0');
        const m = String(d.getMonth() + 1).padStart(2, '0');
        return `${dia}/${m}`;
      };

      const diasLista: { chave: string; rotulo: string; faturamento: number; vendas: number; ticketMedio: number; lucro: number; taxaVenda: number }[] = [];
      const curr = new Date(dataInicio.getFullYear(), dataInicio.getMonth(), dataInicio.getDate());
      const end = new Date(dataFim.getFullYear(), dataFim.getMonth(), dataFim.getDate());

      let safety = 0;
      while (curr <= end && safety < 370) {
        diasLista.push({
          chave: formatKeyLocal(curr),
          rotulo: formatRotuloLocal(curr),
          faturamento: 0,
          vendas: 0,
          ticketMedio: 0,
          lucro: 0,
          taxaVenda: 0
        });
        curr.setDate(curr.getDate() + 1);
        safety++;
      }

      pedidosFiltrados.forEach(p => {
        const d = obterDataPagamentoPedido(p);
        const chave = formatKeyLocal(d);
        let diaItem = diasLista.find(item => item.chave === chave);

        if (!diaItem) {
          diaItem = {
            chave,
            rotulo: formatRotuloLocal(d),
            faturamento: 0,
            vendas: 0,
            ticketMedio: 0,
            lucro: 0,
            taxaVenda: 0
          };
          diasLista.push(diaItem);
        }

        const custo = (p.itens || []).reduce((acc, it) => acc + (Number(it.preco_custo_unitario || 0) * Number(it.quantidade || 1)), 0);
        const taxas = usarTaxaPdv ? (p.pagamentos || []).reduce((acc, pag) => acc + Number(pag.valor_taxa || 0), 0) : 0;
        const val = obterValorEfetivoPagoPedido(p);

        diaItem.faturamento += val;
        diaItem.vendas += 1;
        diaItem.taxaVenda += taxas;
        diaItem.lucro += (val - custo - taxas);
      });

      diasLista.sort((a, b) => a.chave.localeCompare(b.chave));
      diasLista.forEach(d => {
        d.ticketMedio = d.vendas > 0 ? d.faturamento / d.vendas : 0;
      });

      return diasLista.length > 0 ? diasLista : [{ chave: 'hoje', rotulo: 'Hoje', faturamento: 0, vendas: 0, ticketMedio: 0, lucro: 0, taxaVenda: 0 }];
    }

    if (agrupamentoSelecionado === 'dia_semana') {
      const dias = DIAS_SEMANA_NOMES.map((rotulo, idx) => ({
        chave: String(idx),
        rotulo,
        faturamento: 0,
        vendas: 0,
        ticketMedio: 0,
        lucro: 0,
        taxaVenda: 0
      }));

      pedidosFiltrados.forEach(p => {
        const d = obterDataPagamentoPedido(p);
        const diaSemanaIdx = d.getDay();
        const custo = (p.itens || []).reduce((acc, it) => acc + (Number(it.preco_custo_unitario || 0) * Number(it.quantidade || 1)), 0);
        const taxas = usarTaxaPdv ? (p.pagamentos || []).reduce((acc, pag) => acc + Number(pag.valor_taxa || 0), 0) : 0;
        const val = obterValorEfetivoPagoPedido(p);

        if (dias[diaSemanaIdx]) {
          dias[diaSemanaIdx].faturamento += val;
          dias[diaSemanaIdx].vendas += 1;
          dias[diaSemanaIdx].taxaVenda += taxas;
          dias[diaSemanaIdx].lucro += (val - custo - taxas);
        }
      });

      dias.forEach(d => {
        d.ticketMedio = d.vendas > 0 ? d.faturamento / d.vendas : 0;
      });

      return dias;
    }

    if (agrupamentoSelecionado === 'mes') {
      const meses = MESES_NOMES.map((rotulo, idx) => ({
        chave: String(idx),
        rotulo,
        faturamento: 0,
        vendas: 0,
        ticketMedio: 0,
        lucro: 0,
        taxaVenda: 0
      }));

      pedidosFiltrados.forEach(p => {
        const d = obterDataPagamentoPedido(p);
        const mesIdx = d.getMonth();
        const custo = (p.itens || []).reduce((acc, it) => acc + (Number(it.preco_custo_unitario || 0) * Number(it.quantidade || 1)), 0);
        const taxas = usarTaxaPdv ? (p.pagamentos || []).reduce((acc, pag) => acc + Number(pag.valor_taxa || 0), 0) : 0;
        const val = obterValorEfetivoPagoPedido(p);

        if (meses[mesIdx]) {
          meses[mesIdx].faturamento += val;
          meses[mesIdx].vendas += 1;
          meses[mesIdx].taxaVenda += taxas;
          meses[mesIdx].lucro += (val - custo - taxas);
        }
      });

      meses.forEach(m => {
        m.ticketMedio = m.vendas > 0 ? m.faturamento / m.vendas : 0;
      });

      return meses;
    }

    return [];
  }, [pedidosFiltrados, agrupamentoSelecionado, usarTaxaPdv, dataInicio, dataFim]);

  // Identificar melhor e pior hora/dia
  const { melhorItem, piorItem } = useMemo(() => {
    if (dadosAgrupadosTemporais.length === 0) return { melhorItem: null, piorItem: null };
    
    const itensComValores = dadosAgrupadosTemporais.filter(i => {
      if (metricaSelecionada === 'faturamento' || metricaSelecionada === 'meio_pagamento') return i.faturamento > 0;
      if (metricaSelecionada === 'vendas') return i.vendas > 0;
      if (metricaSelecionada === 'ticket_medio') return i.ticketMedio > 0;
      if (metricaSelecionada === 'lucro') return i.lucro > 0;
      if (metricaSelecionada === 'taxa_venda') return i.taxaVenda > 0;
      return false;
    });

    if (itensComValores.length === 0) return { melhorItem: null, piorItem: null };

    const getValor = (item: typeof dadosAgrupadosTemporais[0]) => {
      if (metricaSelecionada === 'faturamento' || metricaSelecionada === 'meio_pagamento') return item.faturamento;
      if (metricaSelecionada === 'vendas') return item.vendas;
      if (metricaSelecionada === 'ticket_medio') return item.ticketMedio;
      if (metricaSelecionada === 'lucro') return item.lucro;
      if (metricaSelecionada === 'taxa_venda') return item.taxaVenda;
      return 0;
    };

    const ordenado = [...itensComValores].sort((a, b) => getValor(b) - getValor(a));
    return {
      melhorItem: ordenado[0],
      piorItem: ordenado.length > 1 ? ordenado[ordenado.length - 1] : null
    };
  }, [dadosAgrupadosTemporais, metricaSelecionada]);

  // Função para renderizar SVG Donut Chart
  const renderDonutChart = (
    dados: { nome: string; valor: number; percentual: number; cor: string }[],
    tema: 'claro' | 'escuro' = 'escuro'
  ) => {
    if (dados.length === 0 || dados.every(d => d.valor === 0)) {
      return (
        <div className={`flex items-center justify-center h-48 text-sm font-medium ${tema === 'claro' ? 'text-black' : 'text-slate-300'}`}>
          Nenhum dado registrado para o período.
        </div>
      );
    }

    const total = dados.reduce((acc, d) => acc + d.valor, 0);
    let acumuloPercent = 0;

    const strokeWidth = 24;
    const radius = 60;
    const circumference = 2 * Math.PI * radius;

    return (
      <div className="flex flex-col sm:flex-row items-center justify-center gap-6 sm:gap-8 py-4 sm:py-6">
        <div className="relative w-40 h-40 sm:w-44 sm:h-44 flex items-center justify-center shrink-0">
          <svg className="w-full h-full transform -rotate-90" viewBox="0 0 160 160">
            {dados.map((d, i) => {
              const strokeDasharray = `${(d.percentual / 100) * circumference} ${circumference}`;
              const strokeDashoffset = -((acumuloPercent / 100) * circumference);
              acumuloPercent += d.percentual;

              return (
                <circle
                  key={i}
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="transparent"
                  stroke={d.cor}
                  strokeWidth={strokeWidth}
                  strokeDasharray={strokeDasharray}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-all duration-500 hover:opacity-80"
                />
              );
            })}
          </svg>
          <div className="absolute flex flex-col items-center justify-center text-center">
            <span className={`text-xs uppercase font-bold ${tema === 'claro' ? 'text-black' : 'text-slate-300'}`}>Total</span>
            <span className={`text-sm font-black ${tema === 'claro' ? 'text-black' : 'text-white'}`}>
              R$ {total.toFixed(2)}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2 w-full max-w-xs">
          {dados.map((d, idx) => (
            <div key={idx} className="flex items-center justify-between sm:justify-start gap-2 text-sm">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: d.cor }} />
                <span className={`font-bold truncate ${tema === 'claro' ? 'text-black' : 'text-white'}`}>
                  {d.nome}:
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <span className={`font-black ${tema === 'claro' ? 'text-black' : 'text-white'}`}>
                  {d.percentual.toFixed(1)}%
                </span>
                <span className={`text-xs font-bold ${tema === 'claro' ? 'text-black' : 'text-slate-300'}`}>
                  (R$ {d.valor.toFixed(2)})
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Renderizar Gráfico de Linhas / Área SVG Interativo
  const renderLineAreaChart = (tema: 'claro' | 'escuro' = 'escuro') => {
    const dados = dadosAgrupadosTemporais;
    if (dados.length === 0) {
      return (
        <div className={`flex items-center justify-center h-56 text-sm font-medium ${tema === 'claro' ? 'text-black' : 'text-slate-300'}`}>
          Sem dados para o período selecionado.
        </div>
      );
    }

    const getValor = (item: typeof dados[0]) => {
      if (metricaSelecionada === 'faturamento' || metricaSelecionada === 'meio_pagamento') return item.faturamento;
      if (metricaSelecionada === 'vendas') return item.vendas;
      if (metricaSelecionada === 'ticket_medio') return item.ticketMedio;
      if (metricaSelecionada === 'lucro') return item.lucro;
      if (metricaSelecionada === 'taxa_venda') return item.taxaVenda;
      return 0;
    };

    const valores = dados.map(getValor);
    const maxVal = Math.max(...valores, 10);
    const minVal = 0;

    const width = 700;
    const height = 220;
    const paddingLeft = 60;
    const paddingRight = 20;
    const paddingTop = 20;
    const paddingBottom = 35;

    const chartWidth = width - paddingLeft - paddingRight;
    const chartHeight = height - paddingTop - paddingBottom;

    const points = dados.map((d, index) => {
      const x = paddingLeft + (index / (dados.length - 1 || 1)) * chartWidth;
      const val = getValor(d);
      const y = paddingTop + chartHeight - ((val - minVal) / (maxVal - minVal || 1)) * chartHeight;
      return { x, y, val, rotulo: d.rotulo, item: d };
    });

    const pathString = points.reduce((acc, pt, i) => {
      return i === 0 ? `M ${pt.x},${pt.y}` : `${acc} L ${pt.x},${pt.y}`;
    }, '');

    const areaString = `${pathString} L ${points[points.length - 1].x},${paddingTop + chartHeight} L ${points[0].x},${paddingTop + chartHeight} Z`;

    const isMoeda = metricaSelecionada !== 'vendas';
    const gradientId = `areaGradient-${tema}`;

    return (
      <div className="relative w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-52 sm:h-56 select-none font-sans text-xs"
          onMouseLeave={() => setPontoHoverGrafico(null)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10B981" stopOpacity={tema === 'claro' ? 0.25 : 0.25} />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Linhas de Grade Horizontais */}
          {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
            const y = paddingTop + chartHeight * (1 - ratio);
            const gridVal = minVal + ratio * (maxVal - minVal);
            return (
              <g key={idx}>
                <line
                  x1={paddingLeft}
                  y1={y}
                  x2={width - paddingRight}
                  y2={y}
                  stroke={tema === 'claro' ? '#F1F5F9' : '#334155'}
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text
                  x={paddingLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                  fill={tema === 'claro' ? '#000000' : '#CBD5E1'}
                  className="text-[11px] font-semibold"
                >
                  {isMoeda ? `R$ ${gridVal >= 1000 ? `${(gridVal / 1000).toFixed(1)}k` : gridVal.toFixed(0)}` : Math.round(gridVal)}
                </text>
              </g>
            );
          })}

          {/* Área Preenchida com Gradiente */}
          <path d={areaString} fill={`url(#${gradientId})`} />

          {/* Linha Principal */}
          <path d={pathString} fill="none" stroke="#10B981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

          {/* Pontos de Dados */}
          {points.map((pt, idx) => {
            const isMelhor = melhorItem && pt.item.chave === melhorItem.chave && pt.val > 0;
            const isPior = piorItem && pt.item.chave === piorItem.chave && pt.val > 0 && !isMelhor;

            return (
              <g
                key={idx}
                className="cursor-pointer group"
                onMouseEnter={() => setPontoHoverGrafico({ x: pt.x, y: pt.y, rotulo: pt.rotulo, val: pt.val })}
              >
                {/* Hit area invisível maior para facilitar hover */}
                <circle cx={pt.x} cy={pt.y} r={12} fill="transparent" />
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isMelhor ? 5.5 : 4}
                  fill={isMelhor ? '#10B981' : isPior ? '#EF4444' : '#10B981'}
                  stroke={tema === 'claro' ? '#FFFFFF' : '#0F172A'}
                  strokeWidth="2"
                  className="transition-transform group-hover:scale-150 drop-shadow-xs"
                />
                {/* Rótulo Eixo X */}
                {(dados.length <= 12 || idx % 2 === 0 || idx === dados.length - 1) && (
                  <text
                    x={pt.x}
                    y={height - 12}
                    textAnchor="middle"
                    fill={tema === 'claro' ? '#000000' : '#CBD5E1'}
                    className="text-[11px] font-semibold"
                  >
                    {pt.rotulo}
                  </text>
                )}
              </g>
            );
          })}

          {/* Tooltip Flutuante Escuro (#1E293B) com Texto Branco para Contraste Perfeito */}
          {pontoHoverGrafico && (
            <g className="pointer-events-none transition-all duration-150 ease-out">
              <rect
                x={Math.max(10, Math.min(width - 130, pontoHoverGrafico.x - 60))}
                y={Math.max(6, pontoHoverGrafico.y - 46)}
                width="120"
                height="38"
                rx="8"
                fill="#1E293B"
                stroke="#334155"
                strokeWidth="1"
              />
              <text
                x={Math.max(10, Math.min(width - 130, pontoHoverGrafico.x - 60)) + 60}
                y={Math.max(6, pontoHoverGrafico.y - 46) + 15}
                textAnchor="middle"
                fill="#94A3B8"
                className="text-[9px] font-semibold"
              >
                {pontoHoverGrafico.rotulo}
              </text>
              <text
                x={Math.max(10, Math.min(width - 130, pontoHoverGrafico.x - 60)) + 60}
                y={Math.max(6, pontoHoverGrafico.y - 46) + 30}
                textAnchor="middle"
                fill="#FFFFFF"
                className="text-[11px] font-bold"
              >
                {isMoeda ? `R$ ${pontoHoverGrafico.val.toFixed(2)}` : `${pontoHoverGrafico.val} pedido${pontoHoverGrafico.val !== 1 ? 's' : ''}`}
              </text>
            </g>
          )}
        </svg>

        {/* Legenda de Picos no Rodapé */}
        <div className={`flex flex-wrap items-center gap-4 text-sm mt-2 px-2 ${tema === 'claro' ? 'text-black' : 'text-slate-300'}`}>
          <div className="flex items-center gap-1.5 font-bold">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-2xs" />
            <span className={tema === 'claro' ? 'text-emerald-700 uppercase font-black' : 'text-emerald-400 uppercase font-black'}>
              Melhor {agrupamentoSelecionado === 'hora' ? 'Hora' : 'Dia'}:
            </span>
            <span className={tema === 'claro' ? 'text-black font-black' : 'text-white font-black'}>
              {melhorItem ? melhorItem.rotulo : '-'}
            </span>
          </div>

          {piorItem && (
            <div className="flex items-center gap-1.5 font-bold">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-2xs" />
              <span className={tema === 'claro' ? 'text-rose-700 uppercase font-black' : 'text-rose-400 uppercase font-black'}>
                Pior {agrupamentoSelecionado === 'hora' ? 'Hora' : 'Dia'}:
              </span>
              <span className={tema === 'claro' ? 'text-black font-black' : 'text-white font-black'}>
                {piorItem.rotulo}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

  const titulosMetricas: Record<TipoMetrica, string> = {
    faturamento: 'Faturamento',
    vendas: 'Vendas',
    ticket_medio: 'Ticket Médio',
    lucro: 'Lucro Real',
    taxa_venda: 'Taxa de Venda',
    meio_pagamento: 'Meios de Pagamento',
    ranking_produtos: 'Ranking de Produtos',
    ranking_clientes: 'Ranking de Clientes',
    vendas_usuario: 'Vendas por Usuário'
  };

  const cardsIndicadores = [
    {
      id: 'faturamento',
      label: 'Faturamento',
      valor: `R$ ${faturamentoTotal.toFixed(2)}`,
      subtexto: `${totalVendas} vendas no período`,
      icone: DollarSign,
      corBg: 'bg-emerald-500/10',
      corTexto: 'text-emerald-600',
    },
    {
      id: 'vendas',
      label: 'Vendas',
      valor: `${totalVendas}`,
      subtexto: 'pedidos concluídos',
      icone: ShoppingBag,
      corBg: 'bg-blue-500/10',
      corTexto: 'text-blue-600',
    },
    {
      id: 'ticket_medio',
      label: 'Ticket Médio',
      valor: `R$ ${ticketMedio.toFixed(2)}`,
      subtexto: 'média por venda',
      icone: TrendingUp,
      corBg: 'bg-indigo-500/10',
      corTexto: 'text-indigo-600',
    },
    {
      id: 'lucro',
      label: 'Lucro Real',
      valor: `R$ ${lucroTotal.toFixed(2)}`,
      subtexto: faturamentoTotal > 0 ? `Margem ${((lucroTotal / faturamentoTotal) * 100).toFixed(1)}%` : 'Margem 0.0%',
      icone: ArrowUpRight,
      corBg: 'bg-teal-500/10',
      corTexto: 'text-teal-600',
    },
    {
      id: 'taxa_venda',
      label: 'Taxa de Venda',
      valor: `R$ ${taxasVendaTotal.toFixed(2)}`,
      subtexto: 'taxas e comissões',
      icone: Percent,
      corBg: 'bg-rose-500/10',
      corTexto: 'text-rose-600',
    },
    {
      id: 'meio_pagamento',
      label: 'Meios de Pagamento',
      valor: `R$ ${dadosMeiosPagamento.reduce((acc, i) => acc + i.valor, 0).toFixed(2)}`,
      subtexto: `${dadosMeiosPagamento.length} formas usadas`,
      icone: CreditCard,
      corBg: 'bg-amber-500/10',
      corTexto: 'text-amber-600',
    },
    {
      id: 'ranking_produtos',
      label: 'Ranking de Produtos',
      valor: `${rankingProdutos.length}`,
      subtexto: 'produtos vendidos',
      icone: Package,
      corBg: 'bg-cyan-500/10',
      corTexto: 'text-cyan-600',
    },
    {
      id: 'ranking_clientes',
      label: 'Ranking de Clientes',
      valor: `${rankingClientes.length}`,
      subtexto: 'clientes ativos',
      icone: Users,
      corBg: 'bg-violet-500/10',
      corTexto: 'text-violet-600',
    },
    {
      id: 'vendas_usuario',
      label: 'Vendas por Usuário',
      valor: `${vendasPorUsuario.length}`,
      subtexto: 'colaboradores ativos',
      icone: Award,
      corBg: 'bg-orange-500/10',
      corTexto: 'text-orange-600',
    },
  ];

  return (
    <div className="h-full w-full overflow-hidden select-none">
      {/* 1. VISÃO MOBILE EXCLUSIVA (PADRÃO PDV DUAL THEME) */}
      <div className={`block md:hidden h-full flex flex-col overflow-hidden font-sans ${isDark ? 'bg-[#08131A] text-white' : 'bg-slate-100 text-black'}`}>
        {/* Header Superior Mobile */}
        <MobileHeader
          titulo={metricaAtivaMobile ? titulosMetricas[metricaAtivaMobile] : 'Estatísticas'}
          mostrarMenu={!metricaAtivaMobile}
          onVoltar={() => {
            if (metricaAtivaMobile) {
              setMetricaAtivaMobile(null);
            } else {
              if (typeof window !== 'undefined' && window.history && window.history.length > 1) {
                navigate(-1);
              } else {
                navigate('/pos');
              }
            }
          }}
          acoesDireita={
            <button
              type="button"
              onClick={() => setModalPeriodoMobile(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black border border-emerald-500 transition cursor-pointer shadow-xs max-w-[180px]"
              title="Selecionar período"
            >
              <Calendar className="w-3.5 h-3.5 shrink-0 text-white" />
              <span className="truncate">{labelExibicaoPeriodo}</span>
              <ChevronDown className="w-3 h-3 shrink-0 opacity-80" />
            </button>
          }
        />

        {/* Barra de Navegação Rápida de Período */}
        <div
          className={`px-4 py-2 border-b shrink-0 flex items-center justify-between ${
            isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
          }`}
        >
          <button
            type="button"
            onClick={() => setPeriodoOffset(prev => prev - 1)}
            className={`p-1.5 rounded-lg transition cursor-pointer ${
              isDark ? 'hover:bg-slate-900 text-white' : 'hover:bg-slate-100 text-black'
            }`}
            title="Período anterior"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setModalPeriodoMobile(true)}
            className={`text-xs font-black transition flex items-center gap-1 cursor-pointer ${
              isDark ? 'text-white hover:text-emerald-400' : 'text-black hover:text-emerald-600'
            }`}
          >
            <span>{labelExibicaoPeriodo}</span>
            {periodoOffset !== 0 && (
              <span className="text-[10px] text-emerald-500 font-black">
                ({periodoOffset > 0 ? `+${periodoOffset}` : periodoOffset})
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setPeriodoOffset(prev => prev + 1)}
            disabled={periodoOffset >= 0}
            className={`p-1.5 rounded-lg transition disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer ${
              isDark ? 'hover:bg-slate-900 text-white' : 'hover:bg-slate-100 text-black'
            }`}
            title="Próximo período"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {!metricaAtivaMobile ? (
          /* Grid de Navegação Modular em 2 Colunas */
          <div className="flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-white' : 'text-black'}`}>
                Indicadores de Desempenho
              </h2>
              <span className={`text-sm font-semibold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                Toque para detalhar
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 pb-4">
              {cardsIndicadores.map((card) => {
                const Icone = card.icone;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => {
                      setMetricaSelecionada(card.id as TipoMetrica);
                      setMetricaAtivaMobile(card.id as TipoMetrica);
                    }}
                    className={`rounded-2xl p-4 flex flex-col items-center justify-center text-center shadow-xs transition active:scale-[0.98] cursor-pointer min-h-[140px] border-2 ${
                      isDark
                        ? 'bg-[#000000] border-slate-700 hover:border-emerald-500 text-white'
                        : 'bg-white border-slate-300 hover:border-emerald-600 text-black'
                    }`}
                  >
                    <div className={`w-11 h-11 rounded-2xl ${card.corBg} flex items-center justify-center ${card.corTexto} mb-2.5 shrink-0 shadow-2xs`}>
                      <Icone className="w-5 h-5" />
                    </div>
                    <span className={`text-[11px] font-bold uppercase tracking-wide leading-tight text-center block max-w-full ${isDark ? 'text-slate-300' : 'text-black'}`}>
                      {card.label}
                    </span>
                    <span className={`text-base font-black block truncate max-w-full mt-0.5 ${isDark ? 'text-white' : 'text-black'}`}>
                      {card.valor}
                    </span>
                    <span className={`text-sm font-medium block truncate max-w-full mt-0.5 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                      {card.subtexto}
                    </span>
                  </button>
                );
              })}
            </div>

            {resumoPendentesAReceber.qtd > 0 && (
              <div
                className={`mb-6 p-3.5 rounded-2xl border-2 flex items-center justify-between gap-3 ${
                  isDark
                    ? 'bg-[#000000] border-slate-700 text-white'
                    : 'bg-white border-slate-300 text-black shadow-xs'
                }`}
              >
                <div>
                  <span className={`text-[11px] font-bold uppercase tracking-wider block ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    A Receber / Pendentes
                  </span>
                  <span className={`text-xs font-medium ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {resumoPendentesAReceber.qtd} pedido{resumoPendentesAReceber.qtd !== 1 ? 's' : ''} fora do caixa realizado
                  </span>
                </div>
                <span className={`text-sm font-black shrink-0 ${isDark ? 'text-amber-400' : 'text-amber-700'}`}>
                  R$ {resumoPendentesAReceber.total.toFixed(2)}
                </span>
              </div>
            )}
          </div>
        ) : (
          /* Visualização Detalhada da Métrica Selecionada */
          <div className="flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4 space-y-4">
            {/* Card de Destaque da Métrica Selecionada */}
            {metricaSelecionada !== 'meio_pagamento' && (
            <div
              className={`p-4 rounded-2xl shadow-xs space-y-2 border ${
                isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
              }`}
            >
              <span className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-black'}`}>
                {metricaSelecionada === 'faturamento' && 'Faturamento Total'}
                {metricaSelecionada === 'vendas' && 'Número de Vendas Concluídas'}
                {metricaSelecionada === 'ticket_medio' && 'Ticket Médio por Venda'}
                {metricaSelecionada === 'lucro' && 'Lucro Líquido Real'}
                {metricaSelecionada === 'taxa_venda' && 'Total em Taxas de Venda'}
                {metricaSelecionada === 'ranking_produtos' && 'Produtos Mais Vendidos'}
                {metricaSelecionada === 'ranking_clientes' && 'Clientes Mais Fiéis'}
                {metricaSelecionada === 'vendas_usuario' && 'Desempenho por Colaborador'}
              </span>

              <div className={`text-2xl font-black ${isDark ? 'text-white' : 'text-black'}`}>
                {metricaSelecionada === 'faturamento' && `R$ ${faturamentoTotal.toFixed(2)}`}
                {metricaSelecionada === 'vendas' && `${totalVendas} pedidos`}
                {metricaSelecionada === 'ticket_medio' && `R$ ${ticketMedio.toFixed(2)}`}
                {metricaSelecionada === 'lucro' && `R$ ${lucroTotal.toFixed(2)}`}
                {metricaSelecionada === 'taxa_venda' && `R$ ${taxasVendaTotal.toFixed(2)}`}
                {metricaSelecionada === 'ranking_produtos' && `${rankingProdutos.length} produtos vendidos`}
                {metricaSelecionada === 'ranking_clientes' && `${rankingClientes.length} clientes ativos`}
                {metricaSelecionada === 'vendas_usuario' && `${vendasPorUsuario.length} colaboradores`}
              </div>

              <div className={`pt-2 border-t flex items-center justify-between text-sm font-medium ${isDark ? 'border-slate-700 text-slate-300' : 'border-slate-300 text-black'}`}>
                <span>Margem de Lucro: <strong className="text-emerald-500 font-black">{faturamentoTotal > 0 ? ((lucroTotal / faturamentoTotal) * 100).toFixed(1) : '0.0'}%</strong></span>
                <span>Ticket: <strong className={`font-black ${isDark ? 'text-white' : 'text-black'}`}>R$ {ticketMedio.toFixed(2)}</strong></span>
              </div>
            </div>
          )}

          {/* PAINEL TEMPORAL (GRÁFICO DE LINHA/ÁREA + TABELA) PARA FATURAMENTO, VENDAS, TICKET, LUCRO, TAXA */}
          {(metricaSelecionada === 'faturamento' ||
            metricaSelecionada === 'vendas' ||
            metricaSelecionada === 'ticket_medio' ||
            metricaSelecionada === 'lucro' ||
            metricaSelecionada === 'taxa_venda') && (
            <div
              className={`p-4 rounded-2xl shadow-xs space-y-4 border ${
                isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
              }`}
            >
              {/* Título do Gráfico & Seletor de Agrupamento Temporal */}
              <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b pb-3 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
                <div>
                  <h3 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-white' : 'text-black'}`}>
                    Evolução no Período
                  </h3>
                  <span className={`text-sm font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    {agrupamentoSelecionado === 'hora' && 'Agrupado por hora do dia'}
                    {agrupamentoSelecionado === 'dia' && 'Agrupado por dia do mês'}
                    {agrupamentoSelecionado === 'dia_semana' && 'Agrupado por dia da semana'}
                    {agrupamentoSelecionado === 'mes' && 'Agrupado por mês'}
                  </span>
                </div>

                <div className={`flex items-center gap-1 p-1 rounded-xl border self-start sm:self-auto ${isDark ? 'bg-[#08131A] border-slate-700' : 'bg-slate-100 border-2 border-slate-300'}`}>
                  {(['hora', 'dia', 'dia_semana', 'mes'] as TipoAgrupamento[]).map((ag) => (
                    <button
                      key={ag}
                      type="button"
                      onClick={() => setAgrupamentoSelecionado(ag)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-black uppercase transition cursor-pointer ${
                        agrupamentoSelecionado === ag
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : isDark ? 'text-slate-300 hover:text-white' : 'text-black hover:text-emerald-700'
                      }`}
                    >
                      {ag === 'dia_semana' ? 'Semana' : ag === 'mes' ? 'Mês' : ag}
                    </button>
                  ))}
                </div>
              </div>

              {/* GRÁFICO INTERATIVO DE LINHAS E ÁREA */}
              {renderLineAreaChart(isDark ? 'escuro' : 'claro')}

              {/* TABELA DE DADOS TEMPORAIS */}
              <div className={`overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-t pt-3 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
                <table className="w-full table-fixed text-left text-xs border-collapse">
                  <thead>
                    <tr className={`border-b text-[10px] uppercase font-black leading-tight ${isDark ? 'border-slate-700 text-slate-300' : 'border-slate-300 text-black'}`}>
                      <th className={`${metricaSelecionada === 'lucro' || metricaSelecionada === 'taxa_venda' ? 'w-[24%]' : 'w-[18%]'} py-2 px-1.5 whitespace-nowrap`}>
                        {agrupamentoSelecionado === 'hora' && 'Hora'}
                        {agrupamentoSelecionado === 'dia' && 'Dia'}
                        {agrupamentoSelecionado === 'dia_semana' && 'Dia da Semana'}
                        {agrupamentoSelecionado === 'mes' && 'Mês'}
                      </th>
                      <th className={`${metricaSelecionada === 'lucro' || metricaSelecionada === 'taxa_venda' ? 'w-[40%]' : 'w-[36%]'} py-2 px-1 text-right`}>
                        Faturamento (R$)
                      </th>
                      {(metricaSelecionada === 'faturamento' || metricaSelecionada === 'vendas' || metricaSelecionada === 'ticket_medio') && (
                        <>
                          <th className="w-[16%] py-2 px-1 text-right whitespace-nowrap">Vendas</th>
                          <th className="w-[30%] py-2 px-1.5 text-right whitespace-nowrap">Ticket (R$)</th>
                        </>
                      )}
                      {metricaSelecionada === 'lucro' && (
                        <th className="w-[36%] py-2 px-1.5 text-right whitespace-nowrap text-emerald-500">Lucro (R$)</th>
                      )}
                      {metricaSelecionada === 'taxa_venda' && (
                        <th className="w-[36%] py-2 px-1.5 text-right whitespace-nowrap text-rose-500">Taxa (R$)</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-200'}`}>
                    {dadosAgrupadosTemporais.filter(d => d.faturamento > 0 || d.vendas > 0).length === 0 ? (
                      <tr>
                        <td
                          colSpan={metricaSelecionada === 'lucro' || metricaSelecionada === 'taxa_venda' ? 3 : 4}
                          className={`text-center py-4 text-xs font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}
                        >
                          Nenhum dado registrado para o período.
                        </td>
                      </tr>
                    ) : (
                      dadosAgrupadosTemporais
                        .filter(d => d.faturamento > 0 || d.vendas > 0)
                        .map((linha, idx) => (
                          <tr key={idx} className={`transition ${isDark ? 'hover:bg-slate-900/50' : 'hover:bg-slate-50'}`}>
                            <td className={`py-2 px-1.5 font-black truncate ${isDark ? 'text-white' : 'text-black'}`}>
                              {linha.rotulo}
                            </td>
                            <td className={`py-2 px-1 text-right font-black whitespace-nowrap tabular-nums ${isDark ? 'text-white' : 'text-black'}`}>
                              {linha.faturamento.toFixed(2)}
                            </td>
                            {(metricaSelecionada === 'faturamento' || metricaSelecionada === 'vendas' || metricaSelecionada === 'ticket_medio') && (
                              <>
                                <td className={`py-2 px-1 text-right font-bold whitespace-nowrap tabular-nums ${isDark ? 'text-slate-300' : 'text-black'}`}>
                                  {linha.vendas}
                                </td>
                                <td className={`py-2 px-1.5 text-right font-bold whitespace-nowrap tabular-nums ${isDark ? 'text-slate-300' : 'text-black'}`}>
                                  {linha.ticketMedio.toFixed(2)}
                                </td>
                              </>
                            )}
                            {metricaSelecionada === 'lucro' && (
                              <td className="py-2 px-1.5 text-right font-black whitespace-nowrap tabular-nums text-emerald-500">
                                {linha.lucro.toFixed(2)}
                              </td>
                            )}
                            {metricaSelecionada === 'taxa_venda' && (
                              <td className="py-2 px-1.5 text-right font-black whitespace-nowrap tabular-nums text-rose-500">
                                {linha.taxaVenda.toFixed(2)}
                              </td>
                            )}
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* CARD DE FORMA DE PAGAMENTO (DONUT + TABELA CONSOLIDADA) */}
          {metricaSelecionada === 'meio_pagamento' && (
            <div
              className={`p-4 rounded-2xl shadow-xs space-y-4 border ${
                isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
              }`}
            >
              <div className={`border-b pb-2 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
                <h3 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-white' : 'text-black'}`}>
                  Distribuição Consolidada por Forma de Pagamento
                </h3>
                <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  Participação de cada forma nas vendas do período.
                </p>
              </div>

              {/* Gráfico Donut */}
              {renderDonutChart(dadosMeiosPagamento, isDark ? 'escuro' : 'claro')}

              {/* Tabela de Meios de Pagamento */}
              <div className={`overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-t pt-3 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
                <table className="w-full table-fixed text-left text-xs border-collapse">
                  <thead>
                    <tr className={`border-b text-[11px] uppercase font-black ${isDark ? 'border-slate-700 text-slate-300' : 'border-slate-300 text-black'}`}>
                      <th className="w-[37%] py-2 px-1.5 whitespace-nowrap">Forma</th>
                      <th className="w-[13%] py-2 px-1 text-center whitespace-nowrap">Qtd</th>
                      <th className="w-[32%] py-2 px-1 text-right whitespace-nowrap">Total (R$)</th>
                      <th className="w-[18%] py-2 px-1.5 text-right whitespace-nowrap">%</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-200'}`}>
                    {dadosMeiosPagamento.length === 0 ? (
                      <tr>
                        <td colSpan={4} className={`text-center py-4 text-xs font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                          Nenhum pagamento registrado.
                        </td>
                      </tr>
                    ) : (
                      dadosMeiosPagamento.map((item, idx) => (
                        <tr key={idx} className={`transition ${isDark ? 'hover:bg-slate-900/50' : 'hover:bg-slate-50'}`}>
                          <td className={`py-2 px-1.5 font-black ${isDark ? 'text-white' : 'text-black'}`}>
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.cor }} />
                              <span className="truncate">{item.nome}</span>
                            </div>
                          </td>
                          <td className={`py-2 px-1 text-center font-bold whitespace-nowrap tabular-nums ${isDark ? 'text-slate-300' : 'text-black'}`}>{item.qtd}</td>
                          <td className={`py-2 px-1 text-right font-black whitespace-nowrap tabular-nums ${isDark ? 'text-white' : 'text-black'}`}>
                            {item.valor.toFixed(2)}
                          </td>
                          <td className={`py-2 px-1.5 text-right font-black whitespace-nowrap tabular-nums ${isDark ? 'text-white' : 'text-black'}`}>
                            {item.percentual.toFixed(1)}%
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    <tr className={`border-t-2 font-black ${isDark ? 'border-slate-700 text-white bg-[#08131A]' : 'border-slate-300 text-black bg-slate-50'}`}>
                      <td className="py-2 px-1.5 whitespace-nowrap">Total</td>
                      <td className="py-2 px-1 text-center whitespace-nowrap tabular-nums">{dadosMeiosPagamento.reduce((acc, i) => acc + i.qtd, 0)}</td>
                      <td className="py-2 px-1 text-right text-emerald-500 font-black whitespace-nowrap tabular-nums">
                        {dadosMeiosPagamento.reduce((acc, i) => acc + i.valor, 0).toFixed(2)}
                      </td>
                      <td className="py-2 px-1.5 text-right whitespace-nowrap tabular-nums">100%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* CARD DE RANKING DE PRODUTOS */}
          {metricaSelecionada === 'ranking_produtos' && (
            <div
              className={`p-4 rounded-2xl shadow-xs space-y-3 border ${
                isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
              }`}
            >
              <div className={`border-b pb-2 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
                <h3 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-white' : 'text-black'}`}>
                  Ranking de Produtos
                </h3>
                <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  Produtos mais vendidos ordenados pelo faturamento gerado.
                </p>
              </div>

              {rankingProdutos.length === 0 ? (
                <div className={`p-4 text-center text-sm font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  Nenhum produto vendido no período.
                </div>
              ) : (
                <div className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <table className="w-full table-fixed text-left text-xs border-collapse">
                    <thead>
                      <tr className={`border-b text-[10px] uppercase font-black ${isDark ? 'border-slate-700 text-slate-300' : 'border-slate-300 text-black'}`}>
                        <th className="py-2 px-1 w-[10%] text-center whitespace-nowrap">#</th>
                        <th className="py-2 px-1.5 w-[46%] whitespace-nowrap">Produto</th>
                        <th className="py-2 px-1 text-right w-[28%] whitespace-nowrap">Total (R$)</th>
                        <th className="py-2 px-1.5 text-right w-[16%] whitespace-nowrap">Qtd</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-200'}`}>
                      {rankingProdutos.map((item, idx) => (
                        <tr key={idx} className={`transition ${isDark ? 'hover:bg-slate-900/50' : 'hover:bg-slate-50'}`}>
                          <td className={`py-2 px-1 text-center font-black whitespace-nowrap tabular-nums ${isDark ? 'text-slate-300' : 'text-black'}`}>{idx + 1}</td>
                          <td className={`py-2 px-1.5 font-black truncate ${isDark ? 'text-white' : 'text-black'}`}>{item.nome}</td>
                          <td className="py-2 px-1 text-right font-black whitespace-nowrap tabular-nums text-emerald-500">{item.valor.toFixed(2)}</td>
                          <td className={`py-2 px-1.5 text-right font-bold whitespace-nowrap tabular-nums ${isDark ? 'text-slate-300' : 'text-black'}`}>{item.qtd}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* CARD DE RANKING DE CLIENTES */}
          {metricaSelecionada === 'ranking_clientes' && (
            <div
              className={`p-4 rounded-2xl shadow-xs space-y-3 border ${
                isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
              }`}
            >
              <div className={`border-b pb-2 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
                <h3 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-white' : 'text-black'}`}>
                  Ranking de Melhores Clientes
                </h3>
                <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  Clientes com maior volume de compras no período selecionado.
                </p>
              </div>

              {rankingClientes.length === 0 ? (
                <div className={`p-4 text-center text-sm font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  Nenhum cliente registrado no período.
                </div>
              ) : (
                <div className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <table className="w-full table-fixed text-left text-xs border-collapse">
                    <thead>
                      <tr className={`border-b text-[10px] uppercase font-black ${isDark ? 'border-slate-700 text-slate-300' : 'border-slate-300 text-black'}`}>
                        <th className="py-2 px-1 w-[10%] text-center whitespace-nowrap">#</th>
                        <th className="py-2 px-1.5 w-[44%] whitespace-nowrap">Cliente</th>
                        <th className="py-2 px-1 text-right w-[28%] whitespace-nowrap">Total (R$)</th>
                        <th className="py-2 px-1.5 text-right w-[18%] whitespace-nowrap">Compras</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-200'}`}>
                      {rankingClientes.map((item, idx) => (
                        <tr key={idx} className={`transition ${isDark ? 'hover:bg-slate-900/50' : 'hover:bg-slate-50'}`}>
                          <td className={`py-2 px-1 text-center font-black whitespace-nowrap tabular-nums ${isDark ? 'text-slate-300' : 'text-black'}`}>{idx + 1}</td>
                          <td className={`py-2 px-1.5 font-black truncate ${isDark ? 'text-white' : 'text-black'}`}>{item.nome}</td>
                          <td className="py-2 px-1 text-right font-black whitespace-nowrap tabular-nums text-emerald-500">{item.valor.toFixed(2)}</td>
                          <td className={`py-2 px-1.5 text-right font-bold whitespace-nowrap tabular-nums ${isDark ? 'text-slate-300' : 'text-black'}`}>{item.compras}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* CARD DE VENDAS POR USUÁRIO (DONUT + TABELA) */}
          {metricaSelecionada === 'vendas_usuario' && (
            <div
              className={`p-4 rounded-2xl shadow-xs space-y-4 border ${
                isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
              }`}
            >
              <div className={`border-b pb-2 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
                <h3 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-white' : 'text-black'}`}>
                  Vendas por Usuário
                </h3>
                <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  Desempenho e faturamento por operador, vendedor ou catálogo online.
                </p>
              </div>

              {/* Gráfico Donut de Usuários */}
              {renderDonutChart(vendasPorUsuario, isDark ? 'escuro' : 'claro')}

              {/* Tabela de Usuários */}
              <div className={`overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-t pt-3 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
                <table className="w-full table-fixed text-left text-xs border-collapse">
                  <thead>
                    <tr className={`border-b text-[10px] uppercase font-black ${isDark ? 'border-slate-700 text-slate-300' : 'border-slate-300 text-black'}`}>
                      <th className="w-[44%] py-2 px-1.5 whitespace-nowrap">Colaborador</th>
                      <th className="w-[18%] py-2 px-1 text-center whitespace-nowrap">Vendas</th>
                      <th className="w-[38%] py-2 px-1.5 text-right whitespace-nowrap">Faturamento (R$)</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-200'}`}>
                    {vendasPorUsuario.length === 0 ? (
                      <tr>
                        <td colSpan={3} className={`text-center py-4 text-xs font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                          Nenhum usuário registrado com vendas.
                        </td>
                      </tr>
                    ) : (
                      vendasPorUsuario.map((user, idx) => (
                        <tr key={idx} className={`transition ${isDark ? 'hover:bg-slate-900/50' : 'hover:bg-slate-50'}`}>
                          <td className={`py-2 px-1.5 font-black ${isDark ? 'text-white' : 'text-black'}`}>
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: user.cor }} />
                              <span className="truncate">{user.nome}</span>
                            </div>
                          </td>
                          <td className={`py-2 px-1 text-center font-bold whitespace-nowrap tabular-nums ${isDark ? 'text-slate-300' : 'text-black'}`}>{user.qtd}</td>
                          <td className={`py-2 px-1.5 text-right font-black whitespace-nowrap tabular-nums ${isDark ? 'text-white' : 'text-black'}`}>
                            {user.valor.toFixed(2)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

        {/* Modal Bottom-Sheet de Intervalos Temporais */}
        {modalPeriodoMobile && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex flex-col justify-end animate-in fade-in duration-150">
            <div
              className="fixed inset-0"
              onClick={() => setModalPeriodoMobile(false)}
            />
            <div
              className={`relative rounded-t-3xl p-5 space-y-4 max-h-[85vh] overflow-y-auto shadow-2xl z-10 animate-in slide-in-from-bottom duration-200 border-t-2 ${
                isDark ? 'bg-[#08131A] text-white border-slate-400' : 'bg-slate-100 text-black border-slate-300'
              }`}
            >
              <div className={`flex items-center justify-between border-b pb-3 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
                <div>
                  <h3 className={`text-base font-black ${isDark ? 'text-white' : 'text-black'}`}>Filtrar Período</h3>
                  <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>Ativo: {labelExibicaoPeriodo}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalPeriodoMobile(false)}
                  className={`hubi-btn-close-x p-1.5 rounded-xl border shadow-xs cursor-pointer transition ${
                    isDark
                      ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                  title="Fechar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-1.5">
                {PERIODOS_OPCOES.map((op) => (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => {
                      setTipoPeriodo(op.id);
                      setPeriodoOffset(0);
                      if (op.id !== 'personalizado') {
                        setModalPeriodoMobile(false);
                      }
                    }}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition border cursor-pointer ${
                      tipoPeriodo === op.id
                        ? 'bg-emerald-600 text-white border-emerald-500 font-black shadow-xs'
                        : isDark
                          ? 'bg-[#000000] text-white border-slate-700 hover:bg-slate-900'
                          : 'bg-white text-black border-2 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span>{op.label}</span>
                    {tipoPeriodo === op.id && <Check className="w-4 h-4 text-white" />}
                  </button>
                ))}
              </div>

              {/* Seletor Customizado se 'personalizado' */}
              {tipoPeriodo === 'personalizado' && (
                <div
                  className={`p-3.5 rounded-2xl space-y-3 animate-in fade-in border ${
                    isDark ? 'bg-[#000000] border-slate-700' : 'bg-white border-2 border-slate-300'
                  }`}
                >
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        Data Início:
                      </label>
                      <input
                        type="date"
                        value={dataInicioCustom}
                        onChange={(e) => setDataInicioCustom(e.target.value)}
                        className={`w-full rounded-xl px-2.5 py-1.5 text-xs font-bold border ${
                          isDark ? 'bg-[#08131A] border-slate-700 text-white' : 'bg-slate-50 border-2 border-slate-300 text-black'
                        }`}
                      />
                    </div>
                    <div>
                      <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        Data Fim:
                      </label>
                      <input
                        type="date"
                        value={dataFimCustom}
                        onChange={(e) => setDataFimCustom(e.target.value)}
                        className={`w-full rounded-xl px-2.5 py-1.5 text-xs font-bold border ${
                          isDark ? 'bg-[#08131A] border-slate-700 text-white' : 'bg-slate-50 border-2 border-slate-300 text-black'
                        }`}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalPeriodoMobile(false)}
                    className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black border border-emerald-500 transition cursor-pointer shadow-xs"
                  >
                    Aplicar Período
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 2. VISÃO DESKTOP (PADRONIZADA NOS TEMAS CLARO E ESCURO - PADRÃO PDV) */}
      <div className={`hidden md:flex flex-col h-full overflow-hidden ${isDark ? 'bg-[#08131A] text-white' : 'bg-slate-100 text-black'}`}>
        {/* CABEÇALHO SUPERIOR */}
        <div className={`flex items-center justify-between px-4 md:px-6 py-4 border-b shrink-0 ${isDark ? 'border-slate-700 bg-[#08131A]' : 'border-slate-300 bg-white shadow-xs'}`}>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className={`p-2 rounded-xl transition cursor-pointer border ${
                isDark ? 'bg-[#000000] hover:bg-slate-900 text-white border-slate-700' : 'bg-slate-100 hover:bg-slate-200 text-black border-2 border-slate-300'
              }`}
              title="Voltar"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className={`text-lg md:text-xl font-black flex items-center gap-2 ${isDark ? 'text-white' : 'text-black'}`}>
                <BarChart3 className="w-5 h-5 text-emerald-500" />
                <span>Estatísticas & Analytics</span>
              </h1>
              <p className={`text-sm leading-relaxed mt-0.5 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                Relatórios completos de vendas, lucro real, clientes e performance da loja.
              </p>
            </div>
          </div>
        </div>

        {/* ÁREA PRINCIPAL: DUAS COLUNAS (MASTER-DETAIL) */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
          
          {/* COLUNA ESQUERDA: LISTA DE INDICADORES / MÉTRICAS */}
          <div className={`w-full md:w-80 lg:w-96 border-b md:border-b-0 md:border-r flex flex-col overflow-y-auto shrink-0 ${isDark ? 'border-slate-700 bg-[#08131A]' : 'border-slate-300 bg-slate-100'}`}>
            
            {/* SELETOR DE PERÍODO (KYTE STYLE) */}
            <div className={`p-3 border-b sticky top-0 z-20 space-y-2 ${isDark ? 'border-slate-700 bg-[#08131A]' : 'border-slate-300 bg-white/95 backdrop-blur-md shadow-2xs'}`}>
              <div className={`flex items-center justify-between rounded-2xl p-1 border ${isDark ? 'bg-[#000000] border-slate-700 shadow-inner' : 'bg-slate-100 border-2 border-slate-300 shadow-xs'}`}>
                <button
                  type="button"
                  onClick={() => setPeriodoOffset(prev => prev - 1)}
                  className={`p-1.5 rounded-xl transition cursor-pointer ${isDark ? 'hover:bg-slate-900 text-white' : 'hover:bg-slate-200 text-black'}`}
                  title="Período Anterior"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <div className="relative flex-1 text-center">
                  <button
                    type="button"
                    onClick={() => setDropdownPeriodoAberto(prev => !prev)}
                    className={`w-full py-1 text-xs font-black transition flex items-center justify-center gap-1 cursor-pointer ${isDark ? 'text-white hover:text-emerald-400' : 'text-black hover:text-emerald-600'}`}
                  >
                    <span>{labelExibicaoPeriodo}</span>
                    <ChevronDown className="w-3 h-3 opacity-70" />
                  </button>

                  {/* Dropdown de Períodos */}
                  {dropdownPeriodoAberto && (
                    <div className={`absolute top-full left-0 right-0 mt-2 rounded-2xl p-1.5 z-50 text-left space-y-1 animate-in fade-in zoom-in-95 border-2 ${isDark ? 'bg-[#08131A] border-slate-400 text-white shadow-2xl' : 'bg-white border-slate-300 text-black shadow-xl'}`}>
                      {PERIODOS_OPCOES.map(op => (
                        <button
                          key={op.id}
                          type="button"
                          onClick={() => {
                            setTipoPeriodo(op.id);
                            setPeriodoOffset(0);
                            setDropdownPeriodoAberto(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs transition cursor-pointer ${
                            tipoPeriodo === op.id
                              ? 'bg-emerald-600 text-white font-black shadow-xs'
                              : isDark ? 'text-white hover:bg-slate-900 font-bold' : 'text-black hover:bg-slate-100 font-bold'
                          }`}
                        >
                          <span>{op.label}</span>
                          {tipoPeriodo === op.id && <Check className="w-3.5 h-3.5 text-white" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setPeriodoOffset(prev => prev + 1)}
                  disabled={periodoOffset >= 0}
                  className={`p-1.5 rounded-xl transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${isDark ? 'hover:bg-slate-900 text-white' : 'hover:bg-slate-200 text-black'}`}
                  title="Próximo Período"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Seletor Customizado se 'personalizado' */}
              {tipoPeriodo === 'personalizado' && (
                <div className="grid grid-cols-2 gap-2 pt-1 animate-in fade-in">
                  <div>
                    <label className={`text-sm font-bold block mb-0.5 ${isDark ? 'text-slate-300' : 'text-black'}`}>De:</label>
                    <input
                      type="date"
                      value={dataInicioCustom}
                      onChange={(e) => setDataInicioCustom(e.target.value)}
                      className={`w-full rounded-xl px-2 py-1 text-xs font-bold border ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black shadow-xs'}`}
                    />
                  </div>
                  <div>
                    <label className={`text-sm font-bold block mb-0.5 ${isDark ? 'text-slate-300' : 'text-black'}`}>Até:</label>
                    <input
                      type="date"
                      value={dataFimCustom}
                      onChange={(e) => setDataFimCustom(e.target.value)}
                      className={`w-full rounded-xl px-2 py-1 text-xs font-bold border ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black shadow-xs'}`}
                    />
                  </div>
                </div>
              )}
            </div>

          {/* LISTA DE CARDS DE INDICADORES (CLICÁVEIS) */}
          <div className="p-3 space-y-2">
            
            {/* 1. FATURAMENTO */}
            <div
              onClick={() => setMetricaSelecionada('faturamento')}
              className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${getCardEstilo(metricaSelecionada === 'faturamento')}`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-black'}`}>Faturamento</span>
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
              </div>
              <div className={`text-lg font-black mt-1 ${isDark ? 'text-white' : 'text-black'}`}>
                R$ {faturamentoTotal.toFixed(2)}
              </div>
              <div className={`text-sm font-medium mt-0.5 flex items-center justify-between ${isDark ? 'text-slate-300' : 'text-black'}`}>
                <span>{totalVendas} pedido{totalVendas !== 1 ? 's' : ''}</span>
                <ChevronRight className={`w-4 h-4 shrink-0 ${isDark ? 'text-slate-300' : 'text-black'}`} />
              </div>
            </div>

            {/* 2. VENDAS */}
            <div
              onClick={() => setMetricaSelecionada('vendas')}
              className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${getCardEstilo(metricaSelecionada === 'vendas')}`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-black'}`}>Vendas</span>
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
              </div>
              <div className={`text-lg font-black mt-1 ${isDark ? 'text-white' : 'text-black'}`}>
                {totalVendas}
              </div>
              <div className={`text-sm font-medium mt-0.5 flex items-center justify-between ${isDark ? 'text-slate-300' : 'text-black'}`}>
                <span>Pedidos concluídos</span>
                <ChevronRight className={`w-4 h-4 shrink-0 ${isDark ? 'text-slate-300' : 'text-black'}`} />
              </div>
            </div>

            {/* 3. TICKET MÉDIO */}
            <div
              onClick={() => setMetricaSelecionada('ticket_medio')}
              className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${getCardEstilo(metricaSelecionada === 'ticket_medio')}`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-black'}`}>Ticket Médio</span>
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
              </div>
              <div className={`text-lg font-black mt-1 ${isDark ? 'text-white' : 'text-black'}`}>
                R$ {ticketMedio.toFixed(2)}
              </div>
              <div className={`text-sm font-medium mt-0.5 flex items-center justify-between ${isDark ? 'text-slate-300' : 'text-black'}`}>
                <span>Média por pedido</span>
                <ChevronRight className={`w-4 h-4 shrink-0 ${isDark ? 'text-slate-300' : 'text-black'}`} />
              </div>
            </div>

            {/* 4. LUCRO */}
            <div
              onClick={() => setMetricaSelecionada('lucro')}
              className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${getCardEstilo(metricaSelecionada === 'lucro')}`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-black'}`}>Lucro Real</span>
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
              </div>
              <div className="text-lg font-black mt-1 text-emerald-500">
                R$ {lucroTotal.toFixed(2)}
              </div>
              <div className={`text-sm font-medium mt-0.5 flex items-center justify-between ${isDark ? 'text-slate-300' : 'text-black'}`}>
                <span>Margem: {faturamentoTotal > 0 ? ((lucroTotal / faturamentoTotal) * 100).toFixed(1) : 0}%</span>
                <ChevronRight className={`w-4 h-4 shrink-0 ${isDark ? 'text-slate-300' : 'text-black'}`} />
              </div>
            </div>

            {/* 5. TAXA DE VENDA */}
            <div
              onClick={() => setMetricaSelecionada('taxa_venda')}
              className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${getCardEstilo(metricaSelecionada === 'taxa_venda')}`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-black'}`}>Taxa de Venda</span>
                <span className="w-2 h-2 rounded-full bg-slate-400" />
              </div>
              <div className={`text-lg font-black mt-1 ${isDark ? 'text-white' : 'text-black'}`}>
                R$ {taxasVendaTotal.toFixed(2)}
              </div>
              <div className={`text-sm font-medium mt-0.5 flex items-center justify-between ${isDark ? 'text-slate-300' : 'text-black'}`}>
                <span>Taxas de cartões e meios</span>
                <ChevronRight className={`w-4 h-4 shrink-0 ${isDark ? 'text-slate-300' : 'text-black'}`} />
              </div>
            </div>

            {/* 6. MEIO DE PAGAMENTO */}
            <div
              onClick={() => setMetricaSelecionada('meio_pagamento')}
              className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${getCardEstilo(metricaSelecionada === 'meio_pagamento')}`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-black'}`}>Forma de Pagamento</span>
                <div className="w-5 h-5 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin-slow" />
              </div>
              <div className={`text-base font-black mt-1 ${isDark ? 'text-white' : 'text-black'}`}>
                {principalMeioPagamento ? `${principalMeioPagamento.percentual.toFixed(1)}%` : '0%'}
              </div>
              <div className={`text-sm font-medium mt-0.5 flex items-center justify-between ${isDark ? 'text-slate-300' : 'text-black'}`}>
                <span>Usam {principalMeioPagamento?.nome || 'N/A'}</span>
                <ChevronRight className={`w-4 h-4 shrink-0 ${isDark ? 'text-slate-300' : 'text-black'}`} />
              </div>
            </div>

            {/* 7. RANKING DE PRODUTOS */}
            <div
              onClick={() => setMetricaSelecionada('ranking_produtos')}
              className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${getCardEstilo(metricaSelecionada === 'ranking_produtos')}`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-black'}`}>Ranking de Produtos</span>
                <Package className={`w-3.5 h-3.5 ${isDark ? 'text-slate-300' : 'text-black'}`} />
              </div>
              <div className={`text-sm font-black mt-1 truncate ${isDark ? 'text-white' : 'text-black'}`}>
                {principalProduto?.nome || 'Nenhum produto'}
              </div>
              <div className={`text-sm font-medium mt-0.5 flex items-center justify-between ${isDark ? 'text-slate-300' : 'text-black'}`}>
                <span>#1 em Vendas: R$ {principalProduto ? principalProduto.valor.toFixed(2) : '0,00'}</span>
                <ChevronRight className={`w-4 h-4 shrink-0 ${isDark ? 'text-slate-300' : 'text-black'}`} />
              </div>
            </div>

            {/* 8. RANKING DE CLIENTES */}
            <div
              onClick={() => setMetricaSelecionada('ranking_clientes')}
              className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${getCardEstilo(metricaSelecionada === 'ranking_clientes')}`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-black'}`}>Ranking de Clientes</span>
                <Users className={`w-3.5 h-3.5 ${isDark ? 'text-slate-300' : 'text-black'}`} />
              </div>
              <div className={`text-sm font-black mt-1 truncate ${isDark ? 'text-white' : 'text-black'}`}>
                {principalCliente?.nome || 'Nenhum cliente'}
              </div>
              <div className={`text-sm font-medium mt-0.5 flex items-center justify-between ${isDark ? 'text-slate-300' : 'text-black'}`}>
                <span>#1 em Compras: R$ {principalCliente ? principalCliente.valor.toFixed(2) : '0,00'}</span>
                <ChevronRight className={`w-4 h-4 shrink-0 ${isDark ? 'text-slate-300' : 'text-black'}`} />
              </div>
            </div>

            {/* 9. VENDAS POR USUÁRIO */}
            <div
              onClick={() => setMetricaSelecionada('vendas_usuario')}
              className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${getCardEstilo(metricaSelecionada === 'vendas_usuario')}`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-black'}`}>Vendas por Usuário</span>
                <div className="w-5 h-5 rounded-full border-2 border-indigo-500 border-t-transparent animate-spin-slow" />
              </div>
              <div className={`text-sm font-black mt-1 truncate ${isDark ? 'text-white' : 'text-black'}`}>
                {principalUsuario?.nome || 'Nenhum usuário'}
              </div>
              <div className={`text-sm font-medium mt-0.5 flex items-center justify-between ${isDark ? 'text-slate-300' : 'text-black'}`}>
                <span>#1 em Vendas: R$ {principalUsuario ? principalUsuario.valor.toFixed(2) : '0,00'}</span>
                <ChevronRight className={`w-4 h-4 shrink-0 ${isDark ? 'text-slate-300' : 'text-black'}`} />
              </div>
            </div>

            {resumoPendentesAReceber.qtd > 0 && (
              <div
                className={`p-3.5 rounded-2xl border-2 ${
                  isDark
                    ? 'bg-[#000000] border-slate-700 text-white'
                    : 'bg-white border-slate-300 text-black shadow-2xs'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    A Receber / Pendentes
                  </span>
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                </div>
                <div className={`text-base font-black mt-1 ${isDark ? 'text-amber-400' : 'text-amber-700'}`}>
                  R$ {resumoPendentesAReceber.total.toFixed(2)}
                </div>
                <div className={`text-xs font-medium mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-700'}`}>
                  {resumoPendentesAReceber.qtd} pedido{resumoPendentesAReceber.qtd !== 1 ? 's' : ''} aguardando quitação (fora do caixa)
                </div>
              </div>
            )}

          </div>
        </div>

        {/* COLUNA DIREITA: DETALHE / GRÁFICOS / TABELAS */}
        <div className={`flex-1 p-4 md:p-6 overflow-y-auto space-y-6 ${isDark ? 'bg-[#08131A]' : 'bg-slate-100'}`}>
          
          {/* PAINEL PARA FATURAMENTO, VENDAS, TICKET MÉDIO, LUCRO, TAXA DE VENDA */}
          {(metricaSelecionada === 'faturamento' ||
            metricaSelecionada === 'vendas' ||
            metricaSelecionada === 'ticket_medio' ||
            metricaSelecionada === 'lucro' ||
            metricaSelecionada === 'taxa_venda') && (
            <div className={`rounded-3xl p-5 space-y-6 border ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black shadow-xs'}`}>
              
              {/* Título & Abas de Agrupamento Temporal */}
              <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
                <h2 className={`text-base font-black capitalize ${isDark ? 'text-white' : 'text-black'}`}>
                  {metricaSelecionada === 'faturamento' && 'Faturamento'}
                  {metricaSelecionada === 'vendas' && 'Vendas'}
                  {metricaSelecionada === 'ticket_medio' && 'Ticket Médio'}
                  {metricaSelecionada === 'lucro' && 'Lucro Real'}
                  {metricaSelecionada === 'taxa_venda' && 'Taxa de Venda'}
                </h2>

                <div className={`flex items-center gap-1 p-1 rounded-xl border ${isDark ? 'bg-[#08131A] border-slate-700' : 'bg-slate-100 border-2 border-slate-300'}`}>
                  {(['hora', 'dia', 'dia_semana', 'mes'] as TipoAgrupamento[]).map(ag => (
                    <button
                      key={ag}
                      type="button"
                      onClick={() => setAgrupamentoSelecionado(ag)}
                      className={`px-3 py-1 rounded-lg text-xs font-black uppercase transition cursor-pointer ${
                        agrupamentoSelecionado === ag
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : isDark ? 'text-slate-300 hover:text-white' : 'text-black hover:text-emerald-700'
                      }`}
                    >
                      {ag === 'dia_semana' ? 'Dia da Semana' : ag === 'mes' ? 'Mês' : ag}
                    </button>
                  ))}
                </div>
              </div>

              {/* Gráfico de Linha e Área Padrão */}
              {renderLineAreaChart(isDark ? 'escuro' : 'claro')}

              {/* Tabela Detalhada dos Dados Temporais */}
              <div className={`overflow-x-auto border-t pt-4 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className={`border-b text-xs uppercase font-black ${isDark ? 'border-slate-700 text-slate-300 bg-[#08131A]' : 'bg-slate-100 border-slate-300 text-black'}`}>
                      <th className="py-2.5 px-3">
                        {agrupamentoSelecionado === 'hora' && 'Hora'}
                        {agrupamentoSelecionado === 'dia' && 'Dia'}
                        {agrupamentoSelecionado === 'dia_semana' && 'Dia da Semana'}
                        {agrupamentoSelecionado === 'mes' && 'Mês'}
                      </th>
                      <th className="py-2.5 px-3 text-right">
                        Faturamento
                      </th>
                      {(metricaSelecionada === 'faturamento' || metricaSelecionada === 'vendas' || metricaSelecionada === 'ticket_medio') && (
                        <>
                          <th className="py-2.5 px-3 text-right">Vendas</th>
                          <th className="py-2.5 px-3 text-right">Ticket Médio</th>
                        </>
                      )}
                      {metricaSelecionada === 'lucro' && (
                        <th className="py-2.5 px-3 text-right text-emerald-500">Lucro</th>
                      )}
                      {metricaSelecionada === 'taxa_venda' && (
                        <th className="py-2.5 px-3 text-right text-rose-500">Taxa de Venda</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-200'}`}>
                    {dadosAgrupadosTemporais.filter(d => d.faturamento > 0 || d.vendas > 0).length === 0 ? (
                      <tr>
                        <td colSpan={4} className={`text-center py-6 text-sm font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                          Nenhuma venda registrada no período selecionado.
                        </td>
                      </tr>
                    ) : (
                      dadosAgrupadosTemporais.filter(d => d.faturamento > 0 || d.vendas > 0).map((linha, idx) => (
                        <tr
                          key={linha.chave}
                          className={`transition ${
                            isDark
                              ? 'hover:bg-slate-900/50'
                              : idx % 2 === 0 ? 'bg-white hover:bg-emerald-50/40' : 'bg-slate-50 hover:bg-emerald-50/40'
                          }`}
                        >
                          <td className={`py-2.5 px-3 font-black ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                            {linha.rotulo}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-black ${isDark ? 'text-white' : 'text-black'}`}>
                            R$ {linha.faturamento.toFixed(2)}
                          </td>
                          {(metricaSelecionada === 'faturamento' || metricaSelecionada === 'vendas' || metricaSelecionada === 'ticket_medio') && (
                            <>
                              <td className={`py-2.5 px-3 text-right font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                                {linha.vendas}
                              </td>
                              <td className={`py-2.5 px-3 text-right font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                                R$ {linha.ticketMedio.toFixed(2)}
                              </td>
                            </>
                          )}
                          {metricaSelecionada === 'lucro' && (
                            <td className="py-2.5 px-3 text-right font-black text-emerald-500">
                              R$ {linha.lucro.toFixed(2)}
                            </td>
                          )}
                          {metricaSelecionada === 'taxa_venda' && (
                            <td className="py-2.5 px-3 text-right font-black text-rose-500">
                              R$ {linha.taxaVenda.toFixed(2)}
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PAINEL EXCLUSIVO PARA FORMA DE PAGAMENTO (APENAS DISTRIBUIÇÃO CONSOLIDADA) */}
          {metricaSelecionada === 'meio_pagamento' && (
            <div className={`rounded-3xl p-5 space-y-6 border ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black shadow-xs'}`}>
              <div className={`border-b pb-3 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
                <h2 className={`text-base font-black ${isDark ? 'text-white' : 'text-black'}`}>
                  Distribuição Consolidada por Forma de Pagamento
                </h2>
                <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  Participação de cada forma de pagamento nas vendas do período.
                </p>
              </div>

              {/* Gráfico Donut */}
              {renderDonutChart(dadosMeiosPagamento, isDark ? 'escuro' : 'claro')}

              {/* Tabela de Formas de Pagamento */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className={`border-b text-xs uppercase font-black ${isDark ? 'border-slate-700 text-slate-300 bg-[#08131A]' : 'bg-slate-100 border-slate-300 text-black'}`}>
                      <th className="py-2.5 px-3">Forma de Pagamento</th>
                      <th className="py-2.5 px-3 text-center">Qtd. Transações</th>
                      <th className="py-2.5 px-3 text-right">Valor Total</th>
                      <th className="py-2.5 px-3 text-right">Participação (%)</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-200'}`}>
                    {dadosMeiosPagamento.length === 0 ? (
                      <tr>
                        <td colSpan={4} className={`text-center py-6 text-sm font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                          Nenhum pagamento registrado no período.
                        </td>
                      </tr>
                    ) : (
                      dadosMeiosPagamento.map((item, idx) => (
                        <tr
                          key={idx}
                          className={`transition ${
                            isDark
                              ? 'hover:bg-slate-900/50'
                              : idx % 2 === 0 ? 'bg-white hover:bg-emerald-50/40' : 'bg-slate-50 hover:bg-emerald-50/40'
                          }`}
                        >
                          <td className={`py-2.5 px-3 font-black flex items-center gap-2 ${isDark ? 'text-white' : 'text-black'}`}>
                            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.cor }} />
                            <span>{item.nome}</span>
                          </td>
                          <td className={`py-2.5 px-3 text-center font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                            {item.qtd}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-black ${isDark ? 'text-white' : 'text-black'}`}>
                            R$ {item.valor.toFixed(2)}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-black ${isDark ? 'text-white' : 'text-black'}`}>
                            {item.percentual.toFixed(2)}%
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    <tr className={`border-t-2 font-black ${isDark ? 'border-slate-700 text-white bg-[#08131A]' : 'border-slate-300 text-black bg-slate-50'}`}>
                      <td className="py-3 px-3">Total</td>
                      <td className="py-3 px-3 text-center">{dadosMeiosPagamento.reduce((acc, i) => acc + i.qtd, 0)}</td>
                      <td className="py-3 px-3 text-right text-emerald-500 font-black">
                        R$ {dadosMeiosPagamento.reduce((acc, i) => acc + i.valor, 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-right">100%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* PAINEL PARA RANKING DE PRODUTOS */}
          {metricaSelecionada === 'ranking_produtos' && (
            <div className={`rounded-3xl p-5 space-y-6 border ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black shadow-xs'}`}>
              <div className={`border-b pb-3 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
                <h2 className={`text-base font-black ${isDark ? 'text-white' : 'text-black'}`}>Ranking de Produtos</h2>
                <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>Produtos mais vendidos ordenados pelo faturamento gerado.</p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className={`border-b text-xs uppercase font-black ${isDark ? 'border-slate-700 text-slate-300 bg-[#08131A]' : 'bg-slate-100 border-slate-300 text-black'}`}>
                      <th className="py-2.5 px-3 w-12 text-center">#</th>
                      <th className="py-2.5 px-3">Nome</th>
                      <th className="py-2.5 px-3 text-right">Valor</th>
                      <th className="py-2.5 px-3 text-right">Qtd.</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-200'}`}>
                    {rankingProdutos.length === 0 ? (
                      <tr>
                        <td colSpan={4} className={`text-center py-6 text-sm font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                          Nenhum produto vendido no período selecionado.
                        </td>
                      </tr>
                    ) : (
                      rankingProdutos.map((item, idx) => (
                        <tr
                          key={idx}
                          className={`transition ${
                            isDark
                              ? 'hover:bg-slate-900/50'
                              : idx % 2 === 0 ? 'bg-white hover:bg-emerald-50/40' : 'bg-slate-50 hover:bg-emerald-50/40'
                          }`}
                        >
                          <td className={`py-2.5 px-3 text-center font-black ${isDark ? 'text-slate-300' : 'text-black'}`}>
                            {idx + 1}
                          </td>
                          <td className={`py-2.5 px-3 font-black ${isDark ? 'text-white' : 'text-black'}`}>
                            {item.nome}
                          </td>
                          <td className="py-2.5 px-3 text-right font-black text-emerald-500">
                            R$ {item.valor.toFixed(2)}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                            {item.qtd}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PAINEL PARA RANKING DE CLIENTES */}
          {metricaSelecionada === 'ranking_clientes' && (
            <div className={`rounded-3xl p-5 space-y-6 border ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black shadow-xs'}`}>
              <div className={`border-b pb-3 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
                <h2 className={`text-base font-black ${isDark ? 'text-white' : 'text-black'}`}>Ranking de Clientes</h2>
                <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>Clientes com maior volume de compras no período selecionado.</p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className={`border-b text-xs uppercase font-black ${isDark ? 'border-slate-700 text-slate-300 bg-[#08131A]' : 'bg-slate-100 border-slate-300 text-black'}`}>
                      <th className="py-2.5 px-3 w-12 text-center">#</th>
                      <th className="py-2.5 px-3">Nome</th>
                      <th className="py-2.5 px-3 text-right">Valor</th>
                      <th className="py-2.5 px-3 text-right">Compras</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-200'}`}>
                    {rankingClientes.length === 0 ? (
                      <tr>
                        <td colSpan={4} className={`text-center py-6 text-sm font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                          Nenhum cliente registrado no período selecionado.
                        </td>
                      </tr>
                    ) : (
                      rankingClientes.map((item, idx) => (
                        <tr
                          key={idx}
                          className={`transition ${
                            isDark
                              ? 'hover:bg-slate-900/50'
                              : idx % 2 === 0 ? 'bg-white hover:bg-emerald-50/40' : 'bg-slate-50 hover:bg-emerald-50/40'
                          }`}
                        >
                          <td className={`py-2.5 px-3 text-center font-black ${isDark ? 'text-slate-300' : 'text-black'}`}>
                            {idx + 1}
                          </td>
                          <td className={`py-2.5 px-3 font-black ${isDark ? 'text-white' : 'text-black'}`}>
                            {item.nome}
                          </td>
                          <td className="py-2.5 px-3 text-right font-black text-emerald-500">
                            R$ {item.valor.toFixed(2)}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                            {item.compras}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PAINEL PARA VENDAS POR USUÁRIO */}
          {metricaSelecionada === 'vendas_usuario' && (
            <div className={`rounded-3xl p-5 space-y-6 border ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black shadow-xs'}`}>
              <div className={`border-b pb-3 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
                <h2 className={`text-base font-black ${isDark ? 'text-white' : 'text-black'}`}>Vendas por Usuário</h2>
                <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>Desempenho e faturamento por operador, vendedor ou catálogo online.</p>
              </div>

              {/* Gráfico Donut de Usuários */}
              {renderDonutChart(vendasPorUsuario, isDark ? 'escuro' : 'claro')}

              {/* Tabela de Usuários */}
              <div className={`overflow-x-auto border-t pt-4 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className={`border-b text-xs uppercase font-black ${isDark ? 'border-slate-700 text-slate-300 bg-[#08131A]' : 'bg-slate-100 border-slate-300 text-black'}`}>
                      <th className="py-2.5 px-3">Usuário</th>
                      <th className="py-2.5 px-3 text-center">Qtd.</th>
                      <th className="py-2.5 px-3 text-right">Valor</th>
                      <th className="py-2.5 px-3 text-right">%</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-200'}`}>
                    {vendasPorUsuario.length === 0 ? (
                      <tr>
                        <td colSpan={4} className={`text-center py-6 text-sm font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                          Nenhum usuário registrado com vendas.
                        </td>
                      </tr>
                    ) : (
                      vendasPorUsuario.map((item, idx) => (
                        <tr
                          key={idx}
                          className={`transition ${
                            isDark
                              ? 'hover:bg-slate-900/50'
                              : idx % 2 === 0 ? 'bg-white hover:bg-emerald-50/40' : 'bg-slate-50 hover:bg-emerald-50/40'
                          }`}
                        >
                          <td className={`py-2.5 px-3 font-black flex items-center gap-2 ${isDark ? 'text-white' : 'text-black'}`}>
                            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.cor }} />
                            <span>{item.nome}</span>
                          </td>
                          <td className={`py-2.5 px-3 text-center font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                            {item.qtd}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-black ${isDark ? 'text-white' : 'text-black'}`}>
                            R$ {item.valor.toFixed(2)}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-black ${isDark ? 'text-white' : 'text-black'}`}>
                            {item.percentual.toFixed(2)}%
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        </div>
      </div>
      </div>
    </div>
  );
};
