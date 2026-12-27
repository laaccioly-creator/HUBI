import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  Plus,
  BarChart3,
  Loader2,
  Shield,
  Crown,
  ArrowLeft,
  Calendar,
  CalendarDays,
  CalendarOff,
  ListChecks,
  Camera,
  Edit2,
  Trash2,
  Phone
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useFeedbackModal } from '../contexts/FeedbackContext';
import { usePermissions } from '../hooks/usePermissions';
import { UsuarioLoja, MetricasUsuario } from '../types';
import { ModalUsuarioDrawer } from './ModalUsuarioDrawer';
import { ModalExpedienteProfissional } from './agendamento/ModalExpedienteProfissional';
import { ModalServicosProfissional } from './agendamento/ModalServicosProfissional';
import { ModalBloqueioERemanejamentoAgenda } from './agendamento/ModalBloqueioERemanejamentoAgenda';
import { ModalAgendaColaborador } from './agendamento/ModalAgendaColaborador';
import { ModalCameraCapturaMobile } from './ui/ModalCameraCapturaMobile';
import { agendamentoService } from '../services/agendamentoService';
import { usuarioService } from '../services/usuarioService';
import { uploadImagemComprimidaStorage } from '../utils/storageUpload';
import type { CompressResult } from '../utils/imageCompressor';
import { MobileHeader } from './layout/MobileHeader';
import { useTheme } from '../contexts/ThemeContext';
import { formatarMoeda, formatarTelefone } from '../utils/formatters';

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

function renderBadgePerfilColaborador(usuario: UsuarioLoja) {
  const especialidade = usuario.especialidade_cargo?.trim() || '';
  const perfil = String(usuario.perfil || '').trim().toLowerCase(); // 🔴 [ALTERAÇÃO] Normaliza perfil para exibição do badge

  let classesCor = 'bg-teal-500/15 text-teal-800 dark:text-teal-400 border border-teal-500/30 font-bold';
  let fallback = 'PROFISSIONAL';
  let icone: React.ReactNode = null;

  if (perfil === 'owner') {
    classesCor = 'bg-teal-500/15 text-teal-800 dark:text-teal-300 border border-teal-500/30 font-black';
    fallback = 'OWNER';
    icone = <Crown className="w-2.5 h-2.5 shrink-0" />;
  } else if (perfil === 'admin') {
    classesCor = 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-400 border border-emerald-500/30 font-black';
    fallback = 'ADMIN';
    icone = <Shield className="w-2.5 h-2.5 shrink-0" />;
  } else if (perfil === 'gerente') {
    classesCor = 'bg-indigo-500/15 text-indigo-800 dark:text-indigo-400 border border-indigo-500/30 font-bold';
    fallback = 'GERENTE';
  } else if (perfil === 'vendedor') {
    classesCor = 'bg-amber-500/15 text-amber-800 dark:text-amber-400 border border-amber-500/30 font-bold';
    fallback = 'VENDEDOR';
  } else if ((perfil as string) === 'caixa') {
    classesCor = 'bg-sky-500/15 text-sky-800 dark:text-sky-400 border border-sky-500/30 font-bold';
    fallback = 'CAIXA';
  }

  const texto = especialidade || fallback;

  if (icone) {
    return (
      <span
        title={texto}
        className={`inline-flex items-center gap-1 max-w-[180px] text-[10px] ${classesCor} px-2 py-0.5 rounded-full uppercase tracking-wider shrink-0`}
      >
        {icone}
        <span className="truncate">{texto}</span>
      </span>
    );
  }

  return (
    <span
      title={texto}
      className={`inline-block max-w-[180px] truncate text-[10px] ${classesCor} px-2 py-0.5 rounded-full uppercase tracking-wider shrink-0`}
    >
      {texto}
    </span>
  );
}

export const UsuariosGestao: React.FC = () => {
  const navigate = useNavigate();
  const { loja } = useAuth();
  const { isDark } = useTheme();
  const permissions = usePermissions();
  const { confirmar, mostrarSucesso, mostrarErro } = useFeedbackModal();

  useEffect(() => {
    if (!permissions.podeAcessarUsuarios) {
      navigate('/pos');
    }
  }, [permissions.podeAcessarUsuarios, navigate]);

  const [usuarios, setUsuarios] = useState<UsuarioLoja[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [modalDrawerAberto, setModalDrawerAberto] = useState<boolean>(false);
  const [usuarioSelecionadoEdicao, setUsuarioSelecionadoEdicao] = useState<UsuarioLoja | null>(null);
  const [usuarioExpediente, setUsuarioExpediente] = useState<UsuarioLoja | null>(null);
  const [usuarioServicos, setUsuarioServicos] = useState<UsuarioLoja | null>(null);
  const [usuarioBloqueioAgenda, setUsuarioBloqueioAgenda] = useState<UsuarioLoja | null>(null);
  const [usuarioAgendaModal, setUsuarioAgendaModal] = useState<UsuarioLoja | null>(null);
  const [excluindoId, setExcluindoId] = useState<string | null>(null);
  const [contagemServicos, setContagemServicos] = useState<Record<string, number>>({});
  const [hoveredUserId, setHoveredUserId] = useState<string | null>(null);
  const [usuarioFotoAlvo, setUsuarioFotoAlvo] = useState<UsuarioLoja | null>(null);
  const [salvandoFotoId, setSalvandoFotoId] = useState<string | null>(null);
  const [cameraAbertaMobile, setCameraAbertaMobile] = useState<boolean>(false);
  const inputFotoRef = React.useRef<HTMLInputElement | null>(null);

  // Métricas dos últimos 30 dias gerais da loja
  const [totalFaturamento30d, setTotalFaturamento30d] = useState<number>(0);
  const [totalVendas30d, setTotalVendas30d] = useState<number>(0);

  const carregarUsuariosEMetricas = async () => {
    if (!loja?.id) return;
    try {
      setCarregando(true);

      // 1. Carregar todos os usuários da loja
      const { data: usersData, error: usersErr } = await supabase
        .from('usuarios_loja')
        .select('*')
        .eq('loja_id', loja.id)
        .order('criado_em', { ascending: true });

      if (usersErr) throw usersErr;

      // 2. Definir marcos temporais para as métricas
      const agora = new Date();
      
      const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
      
      const inicioOntem = new Date(inicioHoje);
      inicioOntem.setDate(inicioOntem.getDate() - 1);
      const fimOntem = new Date(inicioHoje);

      const diaSemana = agora.getDay();
      const diffParaSegunda = (diaSemana + 6) % 7;
      const inicioSemana = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - diffParaSegunda);

      const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);

      const trintaDiasAtras = new Date();
      trintaDiasAtras.setDate(trintaDiasAtras.getDate() - 30);

      // 3. Buscar pedidos relevantes para calcular estatísticas (Apenas pagos/parcialmente pagos - Item 9)
      const { data: pedidosData } = await supabase
        .from('pedidos')
        .select('id, vendedor_id, valor_total, valor_pago, saldo_devedor, data_venda, criado_em, status')
        .eq('loja_id', loja.id)
        .gte('data_venda', trintaDiasAtras.toISOString())
        .neq('status', 'cancelado')
        .neq('status', 'pendente');

      const obterValorEfetivo = (p: any): number => {
        const statusPag = (p as any).status_pagamento || (Number(p.saldo_devedor) <= 0 && Number(p.valor_pago) > 0 ? 'pago' : Number(p.valor_pago) > 0 ? 'parcialmente_pago' : 'aguardando_pagamento');
        if (statusPag === 'pago') return Number(p.valor_pago || p.valor_total || 0);
        if (statusPag === 'parcialmente_pago') return Number(p.valor_pago || 0);
        return 0;
      };

      const pedidosValidos = (pedidosData || []).filter(p => {
        const st = String(p.status || '').toLowerCase();
        if (st === 'cancelado' || st === 'pendente') return false;

        const statusPag = (p as any).status_pagamento || (Number(p.saldo_devedor) <= 0 && Number(p.valor_pago) > 0 ? 'pago' : Number(p.valor_pago) > 0 ? 'parcialmente_pago' : 'aguardando_pagamento');
        if (statusPag !== 'pago' && statusPag !== 'parcialmente_pago') return false;

        return obterValorEfetivo(p) > 0;
      });
      
      const faturamentoTotalGeral = pedidosValidos.reduce((acc, p) => acc + obterValorEfetivo(p), 0);
      const totalQtdVendas = pedidosValidos.length;

      setTotalFaturamento30d(faturamentoTotalGeral);
      setTotalVendas30d(totalQtdVendas);

      // 4. Calcular métricas detalhadas por colaborador
      const listaComEstatisticas: UsuarioLoja[] = (usersData || []).map((u: any) => {
        const pedidosDoUsuario = pedidosValidos.filter(p => p.vendedor_id === u.id);

        const pedidosHoje = pedidosDoUsuario.filter(p => new Date(p.data_venda || p.criado_em) >= inicioHoje);
        const pedidosOntem = pedidosDoUsuario.filter(p => {
          const d = new Date(p.data_venda || p.criado_em);
          return d >= inicioOntem && d < fimOntem;
        });
        const pedidosSemana = pedidosDoUsuario.filter(p => new Date(p.data_venda || p.criado_em) >= inicioSemana);
        const pedidosMes = pedidosDoUsuario.filter(p => new Date(p.data_venda || p.criado_em) >= inicioMes);

        const fatHoje = pedidosHoje.reduce((acc, p) => acc + obterValorEfetivo(p), 0);
        const fatOntem = pedidosOntem.reduce((acc, p) => acc + obterValorEfetivo(p), 0);
        const fatSemana = pedidosSemana.reduce((acc, p) => acc + obterValorEfetivo(p), 0);
        const fatMes = pedidosMes.reduce((acc, p) => acc + obterValorEfetivo(p), 0);
        const fat30d = pedidosDoUsuario.reduce((acc, p) => acc + obterValorEfetivo(p), 0);
        
        const count30d = pedidosDoUsuario.length;
        const percUser = faturamentoTotalGeral > 0 ? (fat30d / faturamentoTotalGeral) * 100 : 0;

        const metricas: MetricasUsuario = {
          hoje_vendas: pedidosHoje.length,
          hoje_faturamento: fatHoje,
          ontem_vendas: pedidosOntem.length,
          ontem_faturamento: fatOntem,
          semana_vendas: pedidosSemana.length,
          semana_faturamento: fatSemana,
          mes_vendas: pedidosMes.length,
          mes_faturamento: fatMes,
          dias30_vendas: count30d,
          dias30_faturamento: fat30d,
          percentual_participacao_30d: percUser
        };

        return {
          ...u,
          faturamento_30d: fat30d,
          vendas_count_30d: count30d,
          percentual_participacao_30d: percUser,
          metricas
        };
      });

      setUsuarios(listaComEstatisticas);

      try {
        const contagens = await agendamentoService.contarServicosPorProfissional(loja.id);
        setContagemServicos(contagens);
      } catch (errCount) {
        console.error('Erro ao contar serviços por profissional:', errCount);
      }
    } catch (err) {
      console.error('Erro ao carregar usuários e métricas:', err);
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregarUsuariosEMetricas();
  }, [loja?.id]);

  // Estrutura dos dados para o Gráfico de Pizza
  const dadosGraficoUsuarios = useMemo(() => {
    const lista: { id: string; nome: string; valor: number; vendas: number; percentual: number; cor: string }[] = [];

    usuarios.forEach((u, idx) => {
      const fat = Number(u.faturamento_30d) || 0;
      const vendas = Number(u.vendas_count_30d) || 0;
      const perc = Number(u.percentual_participacao_30d) || 0;
      if (fat > 0 || vendas > 0) {
        lista.push({
          id: u.id,
          nome: u.nome_completo,
          valor: fat,
          vendas: vendas,
          percentual: perc,
          cor: CORES_PALETA[idx % CORES_PALETA.length]
        });
      }
    });

    // Checar se há vendas sem vendedor atribuído (ex: catálogo online ou avulso)
    const totalAtribuido = lista.reduce((acc, i) => acc + i.valor, 0);
    const totalVendasAtribuidas = lista.reduce((acc, i) => acc + i.vendas, 0);
    const fatRestante = Math.max(0, totalFaturamento30d - totalAtribuido);
    const vendasRestantes = Math.max(0, totalVendas30d - totalVendasAtribuidas);

    if (fatRestante > 0.01 || vendasRestantes > 0) {
      const percRestante = totalFaturamento30d > 0 ? (fatRestante / totalFaturamento30d) * 100 : 0;
      lista.push({
        id: 'catalogo_ou_balcao',
        nome: 'Catálogo / Venda Direta',
        valor: fatRestante,
        vendas: vendasRestantes,
        percentual: percRestante,
        cor: CORES_PALETA[lista.length % CORES_PALETA.length]
      });
    }

    return lista;
  }, [usuarios, totalFaturamento30d, totalVendas30d]);

  const handleAbrirAdicionar = () => {
    setUsuarioSelecionadoEdicao(null);
    setModalDrawerAberto(true);
  };

  const handleAbrirEdicao = (user: UsuarioLoja) => {
    setUsuarioSelecionadoEdicao(user);
    setModalDrawerAberto(true);
  };

  const formatarIniciais = (nome: string) => {
    if (!nome) return 'US';
    const partes = nome.trim().split(' ');
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
    return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
  };

  const iniciarTrocaFotoRapida = (user: UsuarioLoja, preferirCameraMobile = false) => {
    setUsuarioFotoAlvo(user);
    if (preferirCameraMobile && typeof window !== 'undefined' && window.innerWidth < 768) {
      setCameraAbertaMobile(true);
      return;
    }
    setTimeout(() => {
      if (inputFotoRef.current) {
        inputFotoRef.current.value = '';
        inputFotoRef.current.click();
      }
    }, 0);
  };

  const processarNovaFotoColaborador = async (origem: File | CompressResult) => {
    if (!usuarioFotoAlvo || !loja?.id) return;
    const alvo = usuarioFotoAlvo;
    try {
      setSalvandoFotoId(alvo.id);
      const urlFinal = await uploadImagemComprimidaStorage(loja.id, 'colaboradores', origem, {
        maxDimension: 600,
        quality: 0.82
      });
      await usuarioService.atualizarFotoColaborador(alvo.id, loja.id, urlFinal);
      setUsuarios((prev) =>
        prev.map((item) => (item.id === alvo.id ? { ...item, url_foto: urlFinal } : item))
      );
    } catch (err) {
      console.error('Erro ao atualizar foto do colaborador:', err);
    } finally {
      setSalvandoFotoId(null);
      setUsuarioFotoAlvo(null);
    }
  };

  const handleSelecionarArquivoFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setUsuarioFotoAlvo(null);
      return;
    }
    await processarNovaFotoColaborador(file);
  };

  const obterContatoColaborador = (u: UsuarioLoja): string => {
    if (u.whatsapp_atendimento) return formatarTelefone(u.whatsapp_atendimento);
    if (u.email?.includes('@hubi.app') || u.email?.includes('@hubi.internal')) {
      return formatarTelefone(u.email.split('@')[0]);
    }
    return u.email || '';
  };

  const handleExcluirColaborador = (u: UsuarioLoja) => {
    const perfilColaborador = String(u.perfil || '').trim().toLowerCase(); // 🔴 [INCLUSÃO]
    if (!loja?.id || perfilColaborador === 'owner') return; // 🔴 [ALTERAÇÃO]
    confirmar({
      titulo: 'Excluir Colaborador?',
      mensagem: `Tem certeza que deseja remover "${u.nome_completo}" da equipe desta loja?`,
      textoConfirmar: 'Excluir Colaborador',
      textoCancelar: 'Cancelar',
      onConfirmar: async () => {
        try {
          setExcluindoId(u.id);
          await usuarioService.excluirOperador(u.id, loja.id);
          mostrarSucesso('Colaborador removido da equipe com sucesso.');
          await carregarUsuariosEMetricas();
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Não foi possível excluir o colaborador.';
          mostrarErro(msg);
        } finally {
          setExcluindoId(null);
        }
      }
    });
  };

  // Renderizar Gráfico Donut/Pizza Interativo
  const renderGraficoPizza = (tema: 'claro' | 'escuro' = isDark ? 'escuro' : 'claro') => {
    if (dadosGraficoUsuarios.length === 0 || totalFaturamento30d === 0) {
      return (
        <div className="relative flex items-center justify-center my-2">
          <div className={`w-40 h-40 rounded-full flex items-center justify-center border-4 shadow-inner ${
            isDark ? 'bg-[#08131A] border-slate-700' : 'bg-slate-100 border-2 border-slate-300'
          }`}>
            <div className={`w-24 h-24 rounded-full flex flex-col items-center justify-center text-center p-2 border ${
              isDark ? 'bg-[#000000] border-slate-800' : 'bg-white border-slate-200 shadow-xs'
            }`}>
              <Users className={`w-6 h-6 mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
              <span className={`text-[10px] font-bold ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Sem vendas</span>
            </div>
          </div>
        </div>
      );
    }

    const radius = 56;
    const strokeWidth = 22;
    const circumference = 2 * Math.PI * radius;
    const hoveredItem = dadosGraficoUsuarios.find(u => u.id === hoveredUserId);
    let currentAccumulated = 0;

    return (
      <div className="relative flex flex-col items-center justify-center my-2 select-none w-full">
        <div className="relative w-44 h-44 flex items-center justify-center">
          <svg className="w-full h-full transform -rotate-90" viewBox="0 0 160 160">
            {/* Fundo do círculo */}
            <circle
              cx="80"
              cy="80"
              r={radius}
              fill="transparent"
              stroke={isDark ? '#1E293B' : '#E2E8F0'}
              strokeWidth={strokeWidth}
            />
            {dadosGraficoUsuarios.map((item) => {
              const isHovered = hoveredUserId === item.id;
              const strokeDasharray = `${(item.percentual / 100) * circumference} ${circumference}`;
              const strokeDashoffset = -((currentAccumulated / 100) * circumference);
              currentAccumulated += item.percentual;

              return (
                <circle
                  key={item.id}
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="transparent"
                  stroke={item.cor}
                  strokeWidth={isHovered ? strokeWidth + 2 : strokeWidth}
                  strokeDasharray={strokeDasharray}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-all duration-200 cursor-pointer"
                  style={{
                    filter: isHovered ? 'brightness(1.15)' : 'none',
                    opacity: hoveredUserId && !isHovered ? 0.75 : 1
                  }}
                  onMouseEnter={() => setHoveredUserId(item.id)}
                  onMouseLeave={() => setHoveredUserId(null)}
                />
              );
            })}
          </svg>

          {/* Informações no Centro da Pizza / Donut */}
          <div className="absolute inset-0 flex flex-col items-center justify-center p-3 text-center pointer-events-none transition-all duration-200">
            {hoveredItem ? (
              <div className="animate-in fade-in zoom-in-95 flex flex-col items-center justify-center">
                <span className={`text-[11px] font-black truncate max-w-[110px] ${
                  isDark ? 'text-white' : 'text-black'
                }`} title={hoveredItem.nome}>
                  {hoveredItem.nome}
                </span>
                <span className={`text-base font-black mt-0.5 ${
                  isDark ? 'text-white' : 'text-black'
                }`}>
                  {hoveredItem.percentual.toFixed(1)}%
                </span>
                <span className={`text-[11px] font-black ${
                  isDark ? 'text-emerald-400' : 'text-emerald-600'
                }`}>
                  {formatarMoeda(hoveredItem.valor)}
                </span>
                <span className={`text-[9px] font-bold ${
                  isDark ? 'text-slate-400' : 'text-slate-700'
                }`}>
                  {hoveredItem.vendas} {hoveredItem.vendas === 1 ? 'venda' : 'vendas'}
                </span>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center">
                <Users className={`w-5 h-5 mb-0.5 ${
                  isDark ? 'text-emerald-400' : 'text-emerald-600'
                }`} />
                <span className={`text-[10px] font-bold uppercase tracking-wider ${
                  isDark ? 'text-slate-400' : 'text-slate-600'
                }`}>
                  {totalVendas30d} {totalVendas30d === 1 ? 'VENDA' : 'VENDAS'}
                </span>
                <span className={`text-xs font-black ${
                  isDark ? 'text-white' : 'text-black'
                }`}>100,0%</span>
              </div>
            )}
          </div>
        </div>

        {/* Mini legenda com cores das fatias */}
        <div className="flex flex-wrap items-center justify-center gap-1.5 mt-3 max-w-[290px]">
          {dadosGraficoUsuarios.map((item) => {
            const isHovered = hoveredUserId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setHoveredUserId(item.id)}
                onMouseLeave={() => setHoveredUserId(null)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] transition-all cursor-pointer border ${
                  isDark
                    ? isHovered
                      ? 'bg-[#000000] text-white border-emerald-500 shadow-sm font-black ring-1 ring-emerald-500/40 scale-105'
                      : 'bg-[#000000] text-white border-slate-700 hover:border-slate-600 font-bold'
                    : isHovered
                      ? 'bg-emerald-50 text-black border-2 border-emerald-500 shadow-xs font-black ring-1 ring-emerald-500/40 scale-105'
                      : 'bg-white hover:bg-slate-50 text-black border-2 border-slate-300 hover:border-slate-400 font-bold'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full shrink-0 shadow-2xs" style={{ backgroundColor: item.cor }} />
                <span className="truncate max-w-[90px]">
                  {item.nome.split(' ')[0]}
                </span>
                <span className={isDark ? 'text-white font-black' : 'text-black font-black'}>
                  {item.percentual.toFixed(1)}%
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="h-full w-full overflow-hidden select-none">
      {/* 1. VISÃO MOBILE EXCLUSIVA (TEMA CLARO E ESCURO - PADRÃO VENDER PDV) */}
      <div className={`block md:hidden h-full flex flex-col overflow-y-auto font-sans ${isDark ? 'bg-[#08131A] text-white' : 'bg-slate-100 text-black'}`}>
        {/* Header Superior Mobile Unificado */}
        <MobileHeader
          titulo={`Colaboradores (${usuarios.length})`}
          acoesDireita={
            <button
              type="button"
              onClick={handleAbrirAdicionar}
              className="hubi-btn-cta inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-md border border-emerald-500 transition cursor-pointer active:scale-95"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Novo</span>
            </button>
          }
        />

        {/* Conteúdo Mobile com Scroll */}
        <div className="p-4 space-y-4 flex-1">
          {/* Gráfico Donut de Desempenho em Card */}
          <div className={`p-4 rounded-3xl shadow-sm space-y-2 border ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'}`}>
            <span className={`text-xs font-black block ${isDark ? 'text-white' : 'text-black'}`}>Vendas por Colaborador (30 dias)</span>
            {renderGraficoPizza(isDark ? 'escuro' : 'claro')}
          </div>

          {/* Lista de Colaboradores em Cards */}
          <div className="space-y-2">
            <span className={`text-xs font-black uppercase tracking-wider block px-1 ${isDark ? 'text-slate-400' : 'text-slate-700'}`}>
              Colaboradores Cadastrados ({usuarios.length})
            </span>

            {carregando ? (
              <div className={`text-center py-12 text-sm font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>Carregando equipe...</div>
            ) : (
              usuarios.map((u) => {
                const perfilNormalizado = String(u.perfil || '').trim().toLowerCase(); // 🔴 [INCLUSÃO]
                const isAdmin = perfilNormalizado === 'admin' || perfilNormalizado === 'owner'; // 🔴 [ALTERAÇÃO]
                const fat = Number(u.faturamento_30d) || 0;
                const cor = dadosGraficoUsuarios.find(d => d.id === u.id)?.cor || '#10B981';

                return (
                  <div
                    key={u.id}
                    onClick={() => handleAbrirEdicao(u)}
                    className={`flex flex-col gap-3 p-3.5 rounded-2xl transition cursor-pointer border ${isDark ? 'bg-[#000000] border-slate-700 hover:bg-slate-900 active:bg-slate-800' : 'bg-white border-2 border-slate-300 hover:bg-slate-50 active:bg-slate-100'}`}
                  >
                    {/* Área superior: Foto + Nome/Cargo/Telefone | Faturamento 30d */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            iniciarTrocaFotoRapida(u, true);
                          }}
                          title={u.url_foto ? 'Atualizar Foto' : 'Inserir Foto'}
                          className="w-11 h-11 rounded-xl flex items-center justify-center font-black text-xs text-white shrink-0 shadow-xs border border-white/10 overflow-hidden relative cursor-pointer"
                          style={{ backgroundColor: u.url_foto ? 'transparent' : cor }}
                        >
                          {salvandoFotoId === u.id ? (
                            <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                          ) : u.url_foto ? (
                            <img
                              src={u.url_foto}
                              alt={u.nome_completo}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            formatarIniciais(u.nome_completo)
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className={`font-black text-xs sm:text-sm truncate ${isDark ? 'text-white' : 'text-black'}`}>
                              {u.nome_completo}
                            </span>
                            {isAdmin ? (
                              <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            ) : (
                              <Shield className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                          </div>
                          <div className="flex items-center flex-wrap gap-1.5 mt-1 min-w-0">
                            {renderBadgePerfilColaborador(u)}
                            {(perfilNormalizado === 'owner' || perfilNormalizado === 'admin' || perfilNormalizado === 'gerente' || u.pode_gerenciar_agenda_equipe) && ( // 🔴 [ALTERAÇÃO]
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-emerald-50 text-black border-emerald-300'}`}>
                                Gerencia Agenda / Combos
                              </span>
                            )}
                          </div>
                          <span className={`block text-xs leading-relaxed truncate font-medium mt-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                            {u.whatsapp_atendimento ? formatarTelefone(u.whatsapp_atendimento) : ((u.email?.includes('@hubi.app') || u.email?.includes('@hubi.internal')) ? formatarTelefone(u.email.split('@')[0]) : (u.email || (isAdmin ? 'Administrador' : 'Vendedor')))}
                          </span>
                        </div>
                      </div>

                      <div className="shrink-0 text-right whitespace-nowrap">
                        <span className={`font-black text-xs sm:text-sm block tabular-nums ${isDark ? 'text-white' : 'text-black'}`}>
                          R$ {fat.toFixed(2)}
                        </span>
                        <span className={`text-[11px] font-medium block ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>30 dias</span>
                      </div>
                    </div>

                    {/* Área inferior: Barra horizontal compacta de ações */}
                    <div className={`flex flex-wrap items-center gap-1.5 pt-2.5 border-t ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          iniciarTrocaFotoRapida(u, true);
                        }}
                        disabled={salvandoFotoId === u.id}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap active:scale-95 cursor-pointer disabled:opacity-60 ${
                          isDark
                            ? 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition-colors'
                            : 'bg-transparent border border-slate-200 text-slate-700 hover:bg-emerald-300 hover:border-emerald-400 hover:text-black transition-colors'
                        }`}
                        title={u.url_foto ? 'Atualizar foto do colaborador' : 'Inserir foto do colaborador'}
                      >
                        {salvandoFotoId === u.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Camera className="w-3.5 h-3.5" />
                        )}
                        <span>{u.url_foto ? 'Foto' : 'Inserir'}</span>
                      </button>
                      {u.presta_servicos && (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setUsuarioAgendaModal(u);
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap active:scale-95 cursor-pointer ${
                              isDark
                                ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors'
                                : 'bg-transparent border border-slate-200 text-slate-700 hover:bg-emerald-300 hover:border-emerald-400 hover:text-black transition-colors'
                            }`}
                            title="Consultar Agenda e Horários Livres deste Colaborador"
                          >
                            <CalendarDays className="w-3.5 h-3.5" />
                            <span>Agenda</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setUsuarioExpediente(u);
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap active:scale-95 cursor-pointer ${
                              isDark
                                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors'
                                : 'bg-transparent border border-slate-200 text-slate-700 hover:bg-emerald-300 hover:border-emerald-400 hover:text-black transition-colors'
                            }`}
                            title="Configurar Expediente de Atendimento"
                          >
                            <Calendar className="w-3.5 h-3.5" />
                            <span>Expediente</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setUsuarioServicos(u);
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap active:scale-95 cursor-pointer ${
                              isDark
                                ? 'bg-sky-500/10 text-sky-400 border border-sky-500/20 hover:bg-sky-500/20 transition-colors'
                                : 'bg-transparent border border-slate-200 text-slate-700 hover:bg-emerald-300 hover:border-emerald-400 hover:text-black transition-colors'
                            }`}
                            title="Atribuir Serviços Habilitados"
                          >
                            <ListChecks className="w-3.5 h-3.5" />
                            <span>
                              Serviços{(contagemServicos[u.id] || 0) > 0 ? ` (${contagemServicos[u.id]})` : ''}
                            </span>
                          </button>

                          {permissions.podeGerenciarAgendaEquipe && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setUsuarioBloqueioAgenda(u);
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap active:scale-95 cursor-pointer ${
                                isDark
                                  ? 'bg-transparent text-amber-300 border border-slate-700 hover:bg-amber-500/20 hover:border-amber-500/40 transition-colors'
                                  : 'bg-transparent border border-slate-200 text-slate-700 hover:bg-emerald-300 hover:border-emerald-400 hover:text-black transition-colors'
                              }`}
                              title="Registrar Férias, Ausência, Desligamento ou Remanejar Agenda"
                            >
                              <CalendarOff className="w-3.5 h-3.5" />
                              <span>Ausência</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* 2. VISÃO DESKTOP (TEMA CLARO E ESCURO UNIFICADOS - PADRÃO VENDER PDV) */}
      <div className={`hidden md:flex flex-col h-full overflow-y-auto p-4 sm:p-6 lg:p-8 space-y-6 ${isDark ? 'bg-[#08131A] text-white' : 'bg-slate-100 text-black'}`}>
      
      {/* CABEÇALHO SUPERIOR */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 max-w-7xl mx-auto w-full">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className={`p-2.5 rounded-2xl border transition cursor-pointer shadow-xs ${isDark ? 'bg-[#000000] border-slate-700 hover:bg-slate-800 text-white' : 'bg-white border-2 border-slate-300 hover:bg-slate-100 text-black'}`}
            title="Voltar"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className={`text-2xl sm:text-3xl font-black flex items-center gap-3 ${isDark ? 'text-white' : 'text-black'}`}>
              <span>Gestão de Colaboradores</span>
            </h1>
            <p className={`text-sm leading-relaxed font-medium mt-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
              Gerencie funcionários, vendedores, caixas, técnicos e prestadores de serviço
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleAbrirAdicionar}
            className="hubi-btn-cta inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black shadow-md border border-emerald-500 transition cursor-pointer active:scale-95"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>+ Colaborador</span>
          </button>
        </div>
      </div>

      {/* CONTEÚDO PRINCIPAL (CARD LATERAL DE FATURAMENTO + TABELA) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 max-w-7xl mx-auto w-full items-start">
        
        {/* CARD LATERAL ESQUERDO: FATURAMENTO POR USUÁRIO */}
        <div className="lg:col-span-4">
          <div className={`border rounded-3xl p-6 shadow-sm flex flex-col items-center justify-between min-h-[380px] text-center space-y-4 ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'}`}>
            <div className="w-full text-left space-y-1">
              <h2 className={`text-base font-black ${isDark ? 'text-white' : 'text-black'}`}>Faturamento por usuário</h2>
              <span className={`text-sm leading-relaxed font-semibold block ${isDark ? 'text-slate-300' : 'text-black'}`}>Últimos 30 dias</span>
            </div>

            {/* Gráfico de Pizza / Donut Interativo */}
            {renderGraficoPizza(isDark ? 'escuro' : 'claro')}

            <div className="space-y-1">
              <span className={`text-sm font-black uppercase tracking-wider block ${isDark ? 'text-slate-300' : 'text-black'}`}>
                {totalVendas30d} {totalVendas30d === 1 ? 'VENDA' : 'VENDAS'}
              </span>
              <span className={`text-2xl sm:text-3xl font-black block ${isDark ? 'text-white' : 'text-black'}`}>
                {formatarMoeda(totalFaturamento30d)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => navigate('/analytics')}
              className={`w-full py-2.5 text-xs font-black flex items-center justify-center gap-2 transition cursor-pointer hover:underline border-t pt-4 ${isDark ? 'text-emerald-400 hover:text-emerald-300 border-slate-800' : 'text-emerald-600 hover:text-emerald-700 border-slate-200'}`}
            >
              <BarChart3 className="w-4 h-4" />
              <span>Ver mais estatísticas</span>
            </button>
          </div>
        </div>

        {/* TABELA / LISTA DE COLABORADORES */}
        <div className="lg:col-span-8">
          <div className={`border rounded-3xl p-5 sm:p-6 shadow-sm space-y-4 ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'}`}>
            
            {/* Título da Tabela */}
            <div className={`flex items-center justify-between border-b pb-3 text-xs font-black uppercase tracking-wider px-3 ${isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-700'}`}>
              <div>Colaborador</div>
              <div className="flex items-center gap-6">
                <span>Ações</span>
                <span className="min-w-[80px] text-right">Vendas</span>
              </div>
            </div>

            {/* Linhas da Tabela */}
            {carregando ? (
              <div className={`py-16 flex flex-col items-center justify-center space-y-3 text-sm font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                <Loader2 className="w-7 h-7 animate-spin text-emerald-500" />
                <span>Carregando equipe de usuários...</span>
              </div>
            ) : usuarios.length === 0 ? (
              <div className={`py-16 text-center text-sm font-medium space-y-2 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                <Users className="w-8 h-8 text-slate-400 dark:text-slate-600 mx-auto" />
                <p>Nenhum usuário cadastrado além do proprietário principal.</p>
              </div>
            ) : (
              <div className={`divide-y ${isDark ? 'divide-slate-800/80' : 'divide-slate-200'}`}>
                {usuarios.map((user) => {
                  const fat = Number(user.faturamento_30d) || 0;
                  const count = Number(user.vendas_count_30d) || 0;
                  const perc = Number(user.percentual_participacao_30d) || 0;
                  const corUser = dadosGraficoUsuarios.find(d => d.id === user.id)?.cor || '#64748B';
                  const isHovered = hoveredUserId === user.id;
                  const contatoTexto = obterContatoColaborador(user);
                  const classeBotaoSecundario = isDark
                    ? 'bg-transparent border border-slate-700 text-slate-200 hover:bg-slate-800 hover:border-slate-500 transition-colors'
                    : 'bg-transparent border border-slate-200 text-slate-700 hover:bg-emerald-300 hover:border-emerald-400 hover:text-black transition-colors';

                  return (
                    <div
                      key={user.id}
                      onClick={() => handleAbrirEdicao(user)}
                      onMouseEnter={() => setHoveredUserId(user.id)}
                      onMouseLeave={() => setHoveredUserId(null)}
                      className={`py-3.5 px-3 flex items-start gap-3.5 rounded-2xl transition cursor-pointer group ${
                        isHovered
                          ? (isDark ? 'bg-slate-900 ring-1 ring-emerald-500/40 shadow-sm' : 'bg-slate-50 ring-1 ring-emerald-500/40 shadow-sm')
                          : (isDark ? 'hover:bg-slate-900/60' : 'hover:bg-slate-50/80')
                      }`}
                    >
                      {/* Avatar à esquerda */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          iniciarTrocaFotoRapida(user, false);
                        }}
                        title={user.url_foto ? 'Clique para atualizar a foto' : 'Clique para inserir foto'}
                        className={`w-11 h-11 rounded-full border font-black text-xs flex items-center justify-center shrink-0 transition overflow-hidden cursor-pointer mt-0.5 ${isDark ? 'bg-[#08131A] text-white' : 'bg-slate-100 text-black'}`}
                        style={{ borderColor: isHovered ? corUser : (isDark ? '#475569' : '#CBD5E1') }}
                      >
                        {salvandoFotoId === user.id ? (
                          <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                        ) : user.url_foto ? (
                          <img
                            src={user.url_foto}
                            alt={user.nome_completo}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          formatarIniciais(user.nome_completo)
                        )}
                      </button>

                      {/* Bloco flexível à direita em 2 linhas */}
                      <div className="flex-1 min-w-0 space-y-1.5">
                        {/* Linha 1: Nome + Botões de ação na mesma linha */}
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: corUser }} />
                            <span className={`font-bold text-base truncate transition ${isDark ? 'text-white group-hover:text-emerald-400' : 'text-slate-900 group-hover:text-emerald-700'}`}>
                              {user.nome_completo}
                            </span>

                            {!user.ativo && (
                              <span className="text-[10px] bg-rose-500/15 text-rose-800 dark:text-rose-400 border border-rose-500/30 px-2 py-0.5 rounded-full font-bold uppercase tracking-wider shrink-0">
                                INATIVO
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                iniciarTrocaFotoRapida(user, false);
                              }}
                              disabled={salvandoFotoId === user.id}
                              className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60 ${classeBotaoSecundario}`}
                              title={user.url_foto ? 'Atualizar foto do colaborador' : 'Inserir foto do colaborador'}
                            >
                              {salvandoFotoId === user.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Camera className="w-3.5 h-3.5" />
                              )}
                              <span>{user.url_foto ? 'Foto' : 'Inserir'}</span>
                            </button>

                            {user.presta_servicos && (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setUsuarioAgendaModal(user);
                                  }}
                                  className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${classeBotaoSecundario}`}
                                  title="Consultar Agenda e Horários Livres deste Colaborador"
                                >
                                  <CalendarDays className="w-3.5 h-3.5" />
                                  <span>Agenda</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setUsuarioExpediente(user);
                                  }}
                                  className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${classeBotaoSecundario}`}
                                  title="Configurar Grade de Expediente / Agenda deste Colaborador"
                                >
                                  <Calendar className="w-3.5 h-3.5" />
                                  <span>Expediente</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setUsuarioServicos(user);
                                  }}
                                  className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${classeBotaoSecundario}`}
                                  title="Atribuir Serviços Habilitados em Lote"
                                >
                                  <ListChecks className="w-3.5 h-3.5" />
                                  <span>
                                    Serviços{(contagemServicos[user.id] || 0) > 0 ? ` (${contagemServicos[user.id]})` : ''}
                                  </span>
                                </button>

                                {permissions.podeGerenciarAgendaEquipe && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setUsuarioBloqueioAgenda(user);
                                    }}
                                    className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${classeBotaoSecundario}`}
                                    title="Registrar Férias, Atestado, Folga, Desligamento ou Remanejar Agenda"
                                  >
                                    <CalendarOff className="w-3.5 h-3.5" />
                                    <span>Ausência</span>
                                  </button>
                                )}
                              </>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAbrirEdicao(user);
                              }}
                              className={`h-8 w-8 rounded-lg inline-flex items-center justify-center shrink-0 cursor-pointer ${classeBotaoSecundario}`}
                              title="Editar colaborador"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>

                            {String(user.perfil || '').trim().toLowerCase() !== 'owner' && ( // 🔴 [ALTERAÇÃO]
                              <button
                                type="button"
                                disabled={excluindoId === user.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleExcluirColaborador(user);
                                }}
                                className={`h-8 w-8 rounded-lg inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50 ${
                                  isDark
                                    ? 'bg-transparent border border-slate-700 text-slate-300 hover:bg-rose-500/20 hover:border-rose-500/40 hover:text-rose-300 transition-colors'
                                    : 'bg-transparent border border-slate-200 text-slate-600 hover:bg-rose-100 hover:border-rose-300 hover:text-rose-700 transition-colors'
                                }`}
                                title="Excluir colaborador"
                              >
                                {excluindoId === user.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Linha 2: Função/Cargo + Telefone completo + Resumo de Vendas */}
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex items-center flex-wrap gap-2.5 min-w-0">
                            {renderBadgePerfilColaborador(user)}
                            {(['owner', 'admin', 'gerente'].includes(String(user.perfil || '').trim().toLowerCase()) || user.pode_gerenciar_agenda_equipe) && ( // 🔴 [ALTERAÇÃO]
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-emerald-50 text-black border-emerald-300'}`}>
                                Gerencia Agenda / Combos
                              </span>
                            )}

                            {contatoTexto && (
                              <span className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium whitespace-nowrap ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                <Phone className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
                                <span>{contatoTexto}</span>
                              </span>
                            )}
                          </div>

                          <div className="shrink-0 text-right whitespace-nowrap text-xs font-mono font-bold">
                            {count > 0 || fat > 0 ? (
                              <span className="inline-flex items-center gap-1.5">
                                <span className={isDark ? 'text-slate-200' : 'text-slate-900'}>
                                  {count} {count === 1 ? 'venda' : 'vendas'} • {formatarMoeda(fat)}
                                </span>
                                {perc > 0 && (
                                  <span className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>
                                    ({perc.toFixed(1)}%)
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className={isDark ? 'text-slate-500' : 'text-slate-500'}>-</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

      </div>
      </div>

      {/* DRAWER / PAINEL UNIFICADO DE ADIÇÃO E EDIÇÃO */}
      <ModalUsuarioDrawer
        isOpen={modalDrawerAberto}
        onClose={() => setModalDrawerAberto(false)}
        usuarioEdicao={usuarioSelecionadoEdicao}
        lojaId={loja?.id || ''}
        onSalvo={carregarUsuariosEMetricas}
      />

      {/* MODAL DE CONFIGURAÇÃO DE EXPEDIENTE DO PROFISSIONAL */}
      {usuarioExpediente && loja?.id && (
        <ModalExpedienteProfissional
          isOpen={Boolean(usuarioExpediente)}
          onClose={() => setUsuarioExpediente(null)}
          lojaId={loja.id}
          profissional={usuarioExpediente}
          onSalvo={carregarUsuariosEMetricas}
        />
      )}

      {/* MODAL DE ATRIBUIÇÃO RÁPIDA DE SERVIÇOS EM LOTE */}
      {usuarioServicos && loja?.id && (
        <ModalServicosProfissional
          isOpen={Boolean(usuarioServicos)}
          onClose={() => setUsuarioServicos(null)}
          lojaId={loja.id}
          usuario={usuarioServicos}
          onSalvo={carregarUsuariosEMetricas}
        />
      )}

      {/* MODAL DE FÉRIAS, AUSÊNCIAS E REMANEJAMENTO DE AGENDA */}
      {usuarioBloqueioAgenda && loja && (
        <ModalBloqueioERemanejamentoAgenda
          isOpen={Boolean(usuarioBloqueioAgenda)}
          onClose={() => setUsuarioBloqueioAgenda(null)}
          loja={loja}
          profissionais={usuarios.filter((u) => u.presta_servicos && u.ativo !== false)}
          profissionalInicialId={usuarioBloqueioAgenda.id}
          onConcluido={carregarUsuariosEMetricas}
        />
      )}

      {/* MODAL DE CONSULTA RÁPIDA DA AGENDA DO COLABORADOR */}
      {usuarioAgendaModal && loja?.id && (
        <ModalAgendaColaborador
          aberto={Boolean(usuarioAgendaModal)}
          onClose={() => setUsuarioAgendaModal(null)}
          lojaId={loja.id}
          colaborador={{
            id: usuarioAgendaModal.id,
            nome_completo: usuarioAgendaModal.nome_completo,
            especialidade_cargo: usuarioAgendaModal.especialidade_cargo,
            url_foto: usuarioAgendaModal.url_foto
          }}
        />
      )}

      {/* INPUT HIDDEN DE FOTO RÁPIDA + CÂMERA MOBILE */}
      <input
        ref={inputFotoRef}
        type="file"
        accept="image/*"
        onChange={handleSelecionarArquivoFoto}
        className="hidden"
      />
      <ModalCameraCapturaMobile
        isOpen={cameraAbertaMobile}
        onClose={() => {
          setCameraAbertaMobile(false);
          setUsuarioFotoAlvo(null);
        }}
        onCapturar={async (res) => {
          setCameraAbertaMobile(false);
          await processarNovaFotoColaborador(res);
        }}
        titulo="Foto do Colaborador"
        subtitulo="Centralize o rosto do profissional na moldura"
        overlayId="modal-camera-colaborador-lista"
        maxDimension={600}
        quality={0.82}
      />
    </div>
  );
};
