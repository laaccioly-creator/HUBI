import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Calendar,
  Clock,
  MapPin,
  User,
  CheckCircle2,
  AlertCircle,
  CalendarCheck,
  CalendarX,
  MessageCircle,
  Download,
  ExternalLink,
  Loader2,
  ArrowLeft,
  Store,
  Scissors,
  Check,
  RefreshCw,
  Info,
  Users
} from 'lucide-react';
import { logger } from '../services/loggerService';
import {
  agendamentoService,
  extrairDataExecucaoDeAlocacao,
  formatarDataPtBr,
  minutesToTimeString,
  timeStringToMinutes
} from '../services/agendamentoService';
import { supabase } from '../lib/supabase';
import type {
  AgendamentoPublicoDetalhes,
  SlotHorarioDisponivel
} from '../types/agendamento';
import type { UsuarioLoja } from '../types';
import { formatarMoeda } from '../utils/formatters';
import { formatarDataLocal, obterDataLocalYYYYMMDD } from '../utils/dateTime';

interface DadosLojaComplementar {
  url_logo?: string | null;
  endereco_logradouro?: string | null;
  endereco_numero?: string | null;
  endereco_bairro?: string | null;
  endereco_cidade?: string | null;
  cor_primaria?: string | null;
}

type AgendamentoPublicoComExtras = AgendamentoPublicoDetalhes & {
  loja_logo?: string | null;
  cor_primaria?: string | null;
  endereco_completo?: string | null;
  servico_nome?: string | null;
  duracao_estimada_minutos?: number | null;
  produto?: { nome?: string | null; duracao_estimada_minutos?: number | null } | null;
  servico?: { nome?: string | null; duracao_estimada_minutos?: number | null } | null;
};

function formatarTelefoneBr(valor?: string | null): string {
  if (!valor) return '';
  const digitos = valor.replace(/\D/g, '');
  const local = digitos.startsWith('55') && digitos.length >= 12 ? digitos.slice(2) : digitos;
  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  }
  if (local.length === 10) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  }
  return valor;
}

export const ConfirmarAgendamentoPublico: React.FC = () => {
  const { token } = useParams<{ token: string }>();

  // Forçar Tema Claro Puro na rota pública de confirmação (independente do tema salvo)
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
      body.style.backgroundColor = '#f8fafc';
      body.style.color = '#0f172a';
    };

    aplicarLightMode();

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

  const [loading, setLoading] = useState<boolean>(true);
  const [erro, setErro] = useState<string | null>(null);
  const [agendamento, setAgendamento] = useState<AgendamentoPublicoDetalhes | null>(null);
  const [agendamentosPedido, setAgendamentosPedido] = useState<AgendamentoPublicoDetalhes[]>([]);
  const [lojaInfo, setLojaInfo] = useState<DadosLojaComplementar | null>(null);
  const [profissionaisHabilitados, setProfissionaisHabilitados] = useState<UsuarioLoja[]>([]);
  const [processandoAcao, setProcessandoAcao] = useState<boolean>(false);
  const [mensagemSucesso, setMensagemSucesso] = useState<string | null>(null);

  // Estados de Remarcação Interativa
  const [remarcando, setRemarcando] = useState<boolean>(false);
  const [novaData, setNovaData] = useState<string>('');
  const [novaHora, setNovaHora] = useState<string>('');
  const [profissionalRemarcacaoId, setProfissionalRemarcacaoId] = useState<string>('');
  const [slotsDisponiveis, setSlotsDisponiveis] = useState<SlotHorarioDisponivel[]>([]);
  const [carregandoSlots, setCarregandoSlots] = useState<boolean>(false);

  // Estados de Cancelamento
  const [cancelando, setCancelando] = useState<boolean>(false);
  const [motivoCancelamento, setMotivoCancelamento] = useState<string>('');

  const selecionarItemPedido = useCallback(async (item: AgendamentoPublicoDetalhes) => {
    setAgendamento(item as AgendamentoPublicoComExtras);
    setProfissionalRemarcacaoId(item.profissional_id);
    setRemarcando(false);
    setCancelando(false);
    setNovaData('');
    setNovaHora('');
    try {
      const profs = await agendamentoService.listarProfissionaisHabilitadosPorServico(
        item.loja_id,
        item.produto_id
      );
      setProfissionaisHabilitados(profs);
    } catch (errProfs) {
      console.warn('Erro ao listar profissionais habilitados:', errProfs);
    }
  }, []);

  const carregarDados = useCallback(async (tokenSelecionadoAtual?: string | null) => {
    if (!token) {
      setErro('Token de agendamento não informado ou inválido.');
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setErro(null);
      const listaPedido = await agendamentoService.obterAgendamentosDoPedidoPorTokenPublico(token);
      const tokenPref = tokenSelecionadoAtual || token;
      const dados =
        listaPedido.find((it) => it.token_confirmacao === tokenPref) ||
        listaPedido.find((it) => it.token_confirmacao === token) ||
        listaPedido[0] ||
        null;

      if (!dados) {
        setErro('Agendamento não encontrado. O link pode ter expirado ou o código é inválido.');
        setAgendamento(null);
        setAgendamentosPedido([]);
        return;
      }

      setAgendamentosPedido(listaPedido);
      const dadosExtras = dados as AgendamentoPublicoComExtras;
      setAgendamento(dadosExtras);
      if (dados.loja_id) {
        logger.definirContexto({ lojaId: dados.loja_id });
      }
      setProfissionalRemarcacaoId(dados.profissional_id);
      if (dadosExtras.loja_logo || dadosExtras.cor_primaria) {
        setLojaInfo((prev) => ({
          ...prev,
          url_logo: dadosExtras.loja_logo ?? prev?.url_logo ?? null,
          cor_primaria: dadosExtras.cor_primaria ?? prev?.cor_primaria ?? null
        }));
      }

      // Busca dados complementares da loja (logo e endereço físico)
      try {
        const { data: storeData } = await supabase
          .from('lojas')
          .select('url_logo, endereco_logradouro, endereco_numero, endereco_bairro, endereco_cidade, cor_primaria')
          .eq('id', dados.loja_id)
          .single();

        if (storeData) {
          setLojaInfo(storeData);
        }
      } catch (errStore) {
        console.warn('Erro ao carregar dados complementares da loja:', errStore);
      }

      // Busca lista de outros colaboradores habilitados para o serviço
      try {
        const profs = await agendamentoService.listarProfissionaisHabilitadosPorServico(
          dados.loja_id,
          dados.produto_id
        );
        setProfissionaisHabilitados(profs);
      } catch (errProfs) {
        console.warn('Erro ao listar profissionais habilitados:', errProfs);
      }
    } catch (e: unknown) {
      logger.error('ConfirmarAgendamentoPublico', 'carregar_agendamento', e);
      setErro('Não foi possível carregar os detalhes do agendamento. Tente novamente mais tarde.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    carregarDados();
  }, [carregarDados]);

  const agendamentoExtras = agendamento as AgendamentoPublicoComExtras | null;

  const nomeServico =
    agendamentoExtras?.produto_nome ||
    agendamentoExtras?.servico_nome ||
    agendamentoExtras?.produto?.nome ||
    agendamentoExtras?.servico?.nome ||
    'Serviço Agendado';

  const duracaoServico = Number(
    agendamentoExtras?.duracao_minutos ||
      agendamentoExtras?.duracao_estimada_minutos ||
      agendamentoExtras?.produto?.duracao_estimada_minutos ||
      agendamentoExtras?.servico?.duracao_estimada_minutos ||
      30
  );

  const antecedenciaMinimaHoras = Math.max(
    0,
    Number(agendamento?.antecedencia_minima_remarcacao_horas ?? 2)
  );

  // Recalcular slots disponíveis para remarcação quando a data ou profissional mudar
  useEffect(() => {
    if (!remarcando || !novaData || !agendamento) return;

    let cancelado = false;
    const buscarSlots = async () => {
      try {
        setCarregandoSlots(true);
        setNovaHora('');
        const profId = profissionalRemarcacaoId || agendamento.profissional_id;
        const slots = await agendamentoService.calcularSlotsDisponiveis(
          agendamento.loja_id,
          agendamento.produto_id,
          profId,
          novaData,
          duracaoServico,
          agendamento.id,
          0
        );
        if (!cancelado) {
          setSlotsDisponiveis(slots);
        }
      } catch (err) {
        console.warn('Erro ao carregar horários disponíveis para remarcação:', err);
        if (!cancelado) setSlotsDisponiveis([]);
      } finally {
        if (!cancelado) setCarregandoSlots(false);
      }
    };

    buscarSlots();
    return () => {
      cancelado = true;
    };
  }, [remarcando, novaData, profissionalRemarcacaoId, agendamento, duracaoServico, antecedenciaMinimaHoras]);

  // Ação 1: Confirmar Presença (único ou todos do mesmo pedido)
  const handleConfirmarPresenca = async () => {
    const tokenAlvo = agendamento?.token_confirmacao || token;
    if (!tokenAlvo) return;
    try {
      setProcessandoAcao(true);
      setErro(null);

      const pendentesPedido = agendamentosPedido.filter(
        (it) => it.status_agendamento === 'agendado' || it.status_agendamento === 'pre_agendado'
      );

      if (pendentesPedido.length > 1) {
        let confirmadosQtd = 0;
        let primeiraFalha: string | null = null;
        for (const item of pendentesPedido) {
          const resItem = await agendamentoService.processarAcaoCliente({
            p_token: item.token_confirmacao,
            p_acao: 'confirmar'
          });
          if (resItem.sucesso) {
            confirmadosQtd += 1;
          } else if (!primeiraFalha) {
            primeiraFalha = resItem.mensagem || 'Não foi possível confirmar um dos serviços.';
          }
        }
        if (confirmadosQtd > 0) {
          setMensagemSucesso(
            confirmadosQtd === pendentesPedido.length
              ? `Presença confirmada para todos os ${confirmadosQtd} serviços do pedido! O estabelecimento já foi notificado.`
              : `${confirmadosQtd} serviço(s) confirmado(s) com sucesso.`
          );
          await carregarDados(tokenAlvo);
        } else {
          setErro(primeiraFalha || 'Não foi possível confirmar os agendamentos.');
        }
        return;
      }

      const res = await agendamentoService.processarAcaoCliente({
        p_token: tokenAlvo,
        p_acao: 'confirmar'
      });

      if (res.sucesso) {
        setMensagemSucesso('Sua presença foi confirmada com sucesso! O estabelecimento já foi notificado.');
        await carregarDados(tokenAlvo);
      } else {
        setErro(res.mensagem || 'Não foi possível confirmar o agendamento.');
      }
    } catch (e: unknown) {
      logger.error('ConfirmarAgendamentoPublico', 'confirmar_presenca', e, { loja_id: agendamento?.loja_id });
      setErro('Falha de comunicação ao confirmar presença. Tente novamente.');
    } finally {
      setProcessandoAcao(false);
    }
  };

  // Ação 2: Concluir Remarcação
  const handleConfirmarRemarcacao = async () => {
    const tokenAlvo = agendamento?.token_confirmacao || token;
    if (!tokenAlvo || !novaData || !novaHora) {
      setErro('Por favor, selecione uma data e um horário livre para remarcar.');
      return;
    }

    const agoraMs = Date.now();
    const inicioOriginalMs = agendamento ? Date.parse(agendamento.data_hora_inicio) : NaN;
    if (Number.isFinite(inicioOriginalMs) && inicioOriginalMs <= agoraMs) {
      setErro(
        'O horário deste atendimento já passou. Entre em contato com o estabelecimento pelo WhatsApp para solicitar o reagendamento.'
      );
      return;
    }

    if (
      antecedenciaMinimaHoras > 0 &&
      Number.isFinite(inicioOriginalMs) &&
      inicioOriginalMs - agoraMs < antecedenciaMinimaHoras * 60 * 60 * 1000
    ) {
      setErro(
        `A remarcação online só é permitida com no mínimo ${antecedenciaMinimaHoras} hora(s) de antecedência antes do horário marcado. Entre em contato com o estabelecimento pelo WhatsApp.`
      );
      return;
    }

    const novoInicioMs = new Date(`${novaData}T${novaHora.slice(0, 5)}:00-03:00`).getTime();
    if (Number.isNaN(novoInicioMs) || novoInicioMs <= agoraMs) {
      setErro('A nova data e horário devem ser no futuro.');
      return;
    }

    try {
      setProcessandoAcao(true);
      setErro(null);

      if (agendamento) {
        const durMin = Number(agendamento.duracao_minutos || 30);
        const horaIniCurta = novaHora.slice(0, 5);
        const horaFimCalc = minutesToTimeString(timeStringToMinutes(horaIniCurta) + durMin);
        const resConflito = await agendamentoService.validarConflitosAgendaCliente({
          lojaId: agendamento.loja_id,
          produtoId: agendamento.produto_id,
          dataAgendamento: novaData,
          horaInicio: horaIniCurta,
          horaFim: horaFimCalc,
          clienteId: agendamento.cliente_id || null,
          clienteWhatsapp: agendamento.cliente_whatsapp || null,
          ignorarAgendamentoId: agendamento.id
        });
        if (resConflito.conflito) {
          setErro(resConflito.mensagem || 'Conflito de horário na agenda do cliente.');
          return;
        }
      }

      const profId = profissionalRemarcacaoId || agendamento?.profissional_id;
      const res = await agendamentoService.processarAcaoCliente({
        p_token: tokenAlvo,
        p_acao: 'remarcar',
        p_nova_data: novaData,
        p_nova_hora_inicio: novaHora,
        p_novo_profissional_id: profId
      });

      if (res.sucesso) {
        setMensagemSucesso('Agendamento remarcado com sucesso! O horário anterior foi liberado.');
        setRemarcando(false);
        setNovaData('');
        setNovaHora('');
        await carregarDados(tokenAlvo);
      } else {
        setErro(res.mensagem || 'Não foi possível remarcar o atendimento.');
      }
    } catch (e: unknown) {
      logger.error('ConfirmarAgendamentoPublico', 'remarcar_agendamento', e, { loja_id: agendamento?.loja_id });
      setErro('Falha de comunicação ao remarcar agendamento. Tente novamente.');
    } finally {
      setProcessandoAcao(false);
    }
  };

  // Ação 3: Concluir Cancelamento
  const handleConfirmarCancelamento = async () => {
    const tokenAlvo = agendamento?.token_confirmacao || token;
    if (!tokenAlvo) return;
    try {
      setProcessandoAcao(true);
      setErro(null);
      const res = await agendamentoService.processarAcaoCliente({
        p_token: tokenAlvo,
        p_acao: 'cancelar',
        p_motivo: motivoCancelamento || 'Cancelado pelo cliente pela página pública'
      });

      if (res.sucesso) {
        setMensagemSucesso('Agendamento cancelado com sucesso. O horário foi liberado.');
        setCancelando(false);
        await carregarDados(tokenAlvo);
      } else {
        setErro(res.mensagem || 'Não foi possível cancelar o agendamento.');
      }
    } catch (e: unknown) {
      logger.error('ConfirmarAgendamentoPublico', 'cancelar_agendamento', e, { loja_id: agendamento?.loja_id });
      setErro('Falha de comunicação ao cancelar agendamento. Tente novamente.');
    } finally {
      setProcessandoAcao(false);
    }
  };

  // Google Calendar URL
  const linkGoogleCalendar = useMemo(() => {
    if (!agendamento) return '#';
    try {
      const dataInicio = new Date(agendamento.data_hora_inicio);
      const dataFim = new Date(agendamento.data_hora_fim);

      const formatIsoUtc = (date: Date) =>
        date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

      const titulo = encodeURIComponent(`${nomeServico} - ${agendamento.loja_nome}`);
      const detalhes = encodeURIComponent(
        `Atendimento com ${agendamento.profissional_nome}.\nServiço: ${nomeServico}\nLocal: ${
          agendamento.modalidade_local === 'loja'
            ? [lojaInfo?.endereco_logradouro, lojaInfo?.endereco_numero, lojaInfo?.endereco_bairro, lojaInfo?.endereco_cidade].filter(Boolean).join(', ') || 'Na Loja'
            : agendamento.endereco_prestacao_snapshot || 'A Domicílio'
        }`
      );
      const local = encodeURIComponent(
        agendamento.modalidade_local === 'loja'
          ? [lojaInfo?.endereco_logradouro, lojaInfo?.endereco_numero, lojaInfo?.endereco_cidade].filter(Boolean).join(', ') || agendamento.loja_nome
          : agendamento.endereco_prestacao_snapshot || 'Endereço do Cliente'
      );

      return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${titulo}&dates=${formatIsoUtc(
        dataInicio
      )}/${formatIsoUtc(dataFim)}&details=${detalhes}&location=${local}`;
    } catch {
      return '#';
    }
  }, [agendamento, lojaInfo, nomeServico]);

  // Download do arquivo .ICS (Apple Calendar / Outlook)
  const handleDownloadIcs = () => {
    if (!agendamento) return;
    try {
      const dataInicio = new Date(agendamento.data_hora_inicio);
      const dataFim = new Date(agendamento.data_hora_fim);

      const formatIsoUtc = (date: Date) =>
        date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

      const enderecoLojaStr = [lojaInfo?.endereco_logradouro, lojaInfo?.endereco_numero, lojaInfo?.endereco_bairro, lojaInfo?.endereco_cidade].filter(Boolean).join(', ');
      const localEfetivo = agendamento.modalidade_local === 'loja'
        ? (enderecoLojaStr || agendamento.loja_nome)
        : (agendamento.endereco_prestacao_snapshot || 'A Domicílio');

      const eventosIcs: string[] = [];
      if (agendamento.alocacoes_equipe && agendamento.alocacoes_equipe.length > 0) {
        agendamento.alocacoes_equipe.forEach((al, idx) => {
          const dtIniEt = new Date(al.data_hora_inicio);
          const dtFimEt = new Date(al.data_hora_fim);
          const profNomeEt = al.profissional_nome || 'Equipe da Loja';
          eventosIcs.push(
            [
              'BEGIN:VEVENT',
              `UID:${agendamento.id}-${al.alocacao_id || idx}@rubi.ia.br`,
              `DTSTAMP:${formatIsoUtc(new Date())}`,
              `DTSTART:${formatIsoUtc(dtIniEt)}`,
              `DTEND:${formatIsoUtc(dtFimEt)}`,
              `SUMMARY:${nomeServico} (${al.nome_etapa}) - ${agendamento.loja_nome}`,
              `DESCRIPTION:Etapa: ${al.nome_etapa}\\nProfissional: ${profNomeEt}\\nLocal: ${localEfetivo}`,
              `LOCATION:${localEfetivo}`,
              'STATUS:CONFIRMED',
              'END:VEVENT'
            ].join('\r\n')
          );
        });
      } else {
        eventosIcs.push(
          [
            'BEGIN:VEVENT',
            `UID:${agendamento.id}@rubi.ia.br`,
            `DTSTAMP:${formatIsoUtc(new Date())}`,
            `DTSTART:${formatIsoUtc(dataInicio)}`,
            `DTEND:${formatIsoUtc(dataFim)}`,
            `SUMMARY:${nomeServico} - ${agendamento.loja_nome}`,
            `DESCRIPTION:Profissional: ${agendamento.profissional_nome}\\nLocal: ${localEfetivo}`,
            `LOCATION:${localEfetivo}`,
            'STATUS:CONFIRMED',
            'END:VEVENT'
          ].join('\r\n')
        );
      }

      const icsContent = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Rubi//Agendamento Omnichannel//PT',
        ...eventosIcs,
        'END:VCALENDAR'
      ].join('\r\n');

      const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `agendamento_${agendamento.data_agendamento}_${agendamento.hora_inicio.replace(/:/g, '')}.ics`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.warn('Erro ao gerar arquivo .ics:', e);
    }
  };

  // Link para conversa direta com a loja no WhatsApp
  const linkWhatsAppLoja = useMemo(() => {
    if (!agendamento || !agendamento.loja_whatsapp) return '#';
    const numLimpo = agendamento.loja_whatsapp.replace(/\D/g, '');
    const numFinal = numLimpo.startsWith('55') ? numLimpo : `55${numLimpo}`;
    const inicioOrigMs = Date.parse(agendamento.data_hora_inicio);
    const emAberto =
      agendamento.status_agendamento === 'agendado' ||
      agendamento.status_agendamento === 'confirmado';
    const vencido = emAberto && Number.isFinite(inicioOrigMs) && inicioOrigMs <= Date.now();
    const dataFormatada = formatarDataPtBr(agendamento.data_agendamento);
    const horaFormatada = (agendamento.hora_inicio || '').slice(0, 5);
    const txt = encodeURIComponent(
      vencido
        ? `Olá, ${agendamento.loja_nome}! Meu agendamento de *${nomeServico}* do dia *${dataFormatada} às ${horaFormatada}* já passou e gostaria de solicitar um novo horário.`
        : `Olá, ${agendamento.loja_nome}! Gostaria de tirar uma dúvida sobre o meu agendamento de *${nomeServico}* no dia *${dataFormatada} às ${horaFormatada}*.`
    );
    return `https://wa.me/${numFinal}?text=${txt}`;
  }, [agendamento, nomeServico]);

  // Carrossel de datas para remarcação (próximos 14 dias)
  const diasDisponiveisRemarcacao = useMemo(() => {
    const lista: { data: string; diaSemana: string; diaMes: string }[] = [];
    const hojeYmd = obterDataLocalYYYYMMDD();
    const [anoH, mesH, diaH] = hojeYmd.split('-').map(Number);
    for (let i = 0; i < 14; i++) {
      const d = new Date(anoH, mesH - 1, diaH + i, 12, 0, 0);
      const ano = d.getFullYear();
      const mes = String(d.getMonth() + 1).padStart(2, '0');
      const dia = String(d.getDate()).padStart(2, '0');
      const dataStr = `${ano}-${mes}-${dia}`;

      const nomeDia = formatarDataLocal(dataStr, { weekday: 'short' }).replace('.', '');
      const diaMes = `${dia}/${mes}`;

      lista.push({
        data: dataStr,
        diaSemana: i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : nomeDia.toUpperCase(),
        diaMes
      });
    }
    return lista;
  }, []);

  if (loading) {
    return (
      <div
        data-theme="light"
        className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center p-4"
      >
        <Loader2 className="w-10 h-10 text-emerald-600 animate-spin mb-3" />
        <p className="text-sm text-slate-500 font-medium">Carregando detalhes do agendamento...</p>
      </div>
    );
  }

  if (erro && !agendamento) {
    return (
      <div
        data-theme="light"
        className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center p-4"
      >
        <div className="max-w-md w-full bg-white border border-slate-200/90 rounded-2xl p-6 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-200">
            <AlertCircle className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">Agendamento Indisponível</h2>
          <p className="text-sm text-slate-500 leading-relaxed">{erro}</p>
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-800 font-semibold text-xs transition border border-slate-200"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar ao Início</span>
          </Link>
        </div>
      </div>
    );
  }

  if (!agendamento) return null;

  const status = agendamento.status_agendamento;
  const emAberto = status === 'agendado' || status === 'confirmado';
  const inicioOriginalMs = Date.parse(agendamento.data_hora_inicio);
  const agoraMs = Date.now();
  const agendamentoVencido =
    emAberto && Number.isFinite(inicioOriginalMs) && inicioOriginalMs <= agoraMs;
  const foraDoPrazoAntecedencia =
    emAberto &&
    !agendamentoVencido &&
    antecedenciaMinimaHoras > 0 &&
    Number.isFinite(inicioOriginalMs) &&
    inicioOriginalMs - agoraMs < antecedenciaMinimaHoras * 60 * 60 * 1000;

  const podeRemarcar =
    emAberto &&
    !agendamentoVencido &&
    !foraDoPrazoAntecedencia &&
    agendamento.qtd_remarcacoes < (agendamento.limite_remarcacoes_cliente || 2);

  const podeCancelar = emAberto && !agendamentoVencido;

  const enderecoLojaCompleto =
    [
      lojaInfo?.endereco_logradouro,
      lojaInfo?.endereco_numero,
      lojaInfo?.endereco_bairro,
      lojaInfo?.endereco_cidade
    ]
      .filter(Boolean)
      .join(', ') ||
    agendamentoExtras?.endereco_completo ||
    '';

  const logoLoja = lojaInfo?.url_logo || agendamentoExtras?.loja_logo || null;
  const horaInicioFormatada = (agendamento.hora_inicio || '').slice(0, 5);
  const horaFimFormatada = (agendamento.hora_fim || '').slice(0, 5);

  return (
    <div
      data-theme="light"
      className="min-h-screen bg-slate-50 text-slate-900 antialiased py-6 px-4 sm:px-6"
    >
      <div className="max-w-lg mx-auto space-y-4">
        {/* Topo / Identidade Visual da Loja */}
        <header className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {logoLoja ? (
              <img
                src={logoLoja}
                alt={agendamento.loja_nome}
                className="w-11 h-11 rounded-xl object-cover border border-slate-200 bg-slate-50 shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shrink-0">
                <Store className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-lg font-extrabold text-slate-900 truncate leading-tight">
                {agendamento.loja_nome || 'Estabelecimento'}
              </h1>
              <p className="text-xs font-medium text-slate-500">Comprovante de Agendamento</p>
            </div>
          </div>

          {/* Badge de Status */}
          <span
            className={`shrink-0 text-xs font-bold px-3 py-1.5 rounded-full border ${
              agendamentoVencido
                ? 'bg-amber-100 text-rose-900 border-amber-400'
                : status === 'confirmado'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : status === 'concluido'
                ? 'bg-blue-50 text-blue-700 border-blue-200'
                : status === 'em_atendimento'
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200 animate-pulse'
                : status === 'cancelado' || status === 'nao_compareceu'
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            {agendamentoVencido
              ? 'Horário Vencido • Não realizado'
              : status === 'confirmado'
              ? '✓ Presença Confirmada'
              : status === 'concluido'
              ? 'Concluído'
              : status === 'em_atendimento'
              ? 'Em Atendimento'
              : status === 'cancelado'
              ? 'Cancelado'
              : status === 'nao_compareceu'
              ? 'Não Compareceu'
              : 'Aguardando Confirmação'}
          </span>
        </header>

        {/* Feedback de Mensagem */}
        {mensagemSucesso && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-2.5 text-xs text-emerald-800 shadow-xs">
            <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" />
            <span className="flex-1 leading-relaxed font-semibold">{mensagemSucesso}</span>
          </div>
        )}

        {erro && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-2.5 text-xs text-rose-800 shadow-xs">
            <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
            <span className="flex-1 leading-relaxed font-medium">{erro}</span>
          </div>
        )}

        {/* Lista Consolidada quando houver Múltiplos Serviços no Mesmo Pedido */}
        {agendamentosPedido.length > 1 && (
          <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <Scissors className="w-3.5 h-3.5 text-emerald-600" />
                Serviços Agendados neste Pedido ({agendamentosPedido.length})
              </span>
              <span className="text-xs font-extrabold text-emerald-700">
                Total: {formatarMoeda(agendamentosPedido.reduce((acc, it) => acc + Number(it.preco_venda_varejo || 0), 0))}
              </span>
            </div>
            <div className="space-y-2">
              {agendamentosPedido.map((item) => {
                const selecionado = item.id === agendamento.id;
                const stItem = item.status_agendamento;
                const hiItem = (item.hora_inicio || '').slice(0, 5);
                const hfItem = (item.hora_fim || '').slice(0, 5);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selecionarItemPedido(item)}
                    className={`w-full text-left p-3 rounded-xl border transition cursor-pointer flex items-center justify-between gap-3 ${
                      selecionado
                        ? 'bg-emerald-50/70 border-emerald-500 shadow-xs'
                        : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {item.produto_nome || 'Serviço Agendado'}
                      </p>
                      <p className="text-xs text-slate-600">
                        {formatarDataPtBr(item.data_agendamento)} • {hiItem} às {hfItem} • {item.profissional_nome || 'Profissional'}
                      </p>
                    </div>
                    <div className="shrink-0 flex flex-col items-end gap-1">
                      <span className="text-xs font-bold text-emerald-700">
                        {formatarMoeda(Number(item.preco_venda_varejo || 0))}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          stItem === 'confirmado'
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : stItem === 'cancelado'
                            ? 'bg-rose-100 text-rose-800 border-rose-300'
                            : 'bg-amber-100 text-amber-800 border-amber-300'
                        }`}
                      >
                        {stItem === 'confirmado'
                          ? 'Confirmado'
                          : stItem === 'cancelado'
                          ? 'Cancelado'
                          : stItem === 'concluido'
                          ? 'Concluído'
                          : 'Aguardando'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500">
              Toque em um serviço acima caso queira remarcar ou cancelar individualmente.
            </p>
          </div>
        )}

        {/* Card Principal de Resumo do Atendimento */}
        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-5 space-y-4">
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
              <Scissors className="w-3.5 h-3.5 text-emerald-600" />
              Serviço Contratado
            </span>
            <h2 className="text-xl font-extrabold text-slate-900 leading-snug">
              {nomeServico}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-bold text-emerald-600">
                {formatarMoeda(Number(agendamento.preco_venda_varejo || 0))}
              </span>
              <span className="text-slate-400">•</span>
              <span className="text-slate-600 font-medium">
                Duração Estimada: {duracaoServico} min
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-200/80">
            {/* Data e Horário */}
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 space-y-1">
              <span className="text-[11px] text-slate-500 font-semibold flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                {agendamento.data_evento ? 'Início & Horário' : 'Data & Horário'}
              </span>
              <p className="text-sm font-bold text-slate-900 capitalize">
                {formatarDataPtBr(agendamento.data_agendamento)}
              </p>
              <p className="text-xs text-emerald-600 font-bold flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {horaInicioFormatada} às {horaFimFormatada}
              </p>
              {agendamento.data_evento && (
                <p className="text-xs font-extrabold text-black pt-1 border-t border-slate-200 mt-1">
                  Evento: {formatarDataPtBr(agendamento.data_evento)}
                  {agendamento.hora_evento ? ` às ${String(agendamento.hora_evento).slice(0, 5)}` : ''}
                </p>
              )}
            </div>

            {/* Profissional Responsável */}
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 space-y-1">
              <span className="text-[11px] text-slate-500 font-semibold flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-emerald-600" />
                Profissional Responsável
              </span>
              <p className="text-sm font-bold text-slate-900 truncate">
                {agendamento.profissional_nome || 'Equipe da Loja'}
              </p>
              {agendamento.especialidade_cargo && (
                <p className="text-xs text-slate-500 truncate">
                  {agendamento.especialidade_cargo}
                </p>
              )}
            </div>
          </div>

          {/* Cronograma de Etapas do Combo (Multi-Dias / Equipe) */}
          {agendamento.alocacoes_equipe && agendamento.alocacoes_equipe.length > 0 && (
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-extrabold text-black flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-emerald-700" />
                  Cronograma de Etapas do Combo ({agendamento.alocacoes_equipe.length})
                </span>
                {agendamento.combo_multi_dias && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-[10px] font-bold">
                    Multi-Dias
                  </span>
                )}
              </div>

              {agendamento.requer_acao_gerencia && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-black text-xs flex items-start gap-2">
                  <Clock className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
                  <span>
                    Nossa equipe está finalizando a organização dos horários detalhados de cada etapa e confirmará tudo pelo WhatsApp em breve.
                  </span>
                </div>
              )}

              <div className="space-y-2">
                {Array.from(
                  [...agendamento.alocacoes_equipe]
                    .sort(
                      (a, b) =>
                        (a.data_execucao || extrairDataExecucaoDeAlocacao(a.data_hora_inicio, agendamento.data_agendamento)).localeCompare(
                          b.data_execucao || extrairDataExecucaoDeAlocacao(b.data_hora_inicio, agendamento.data_agendamento)
                        ) ||
                        a.data_hora_inicio.localeCompare(b.data_hora_inicio)
                    )
                    .reduce((acc, al) => {
                      const dt =
                        al.data_execucao ||
                        extrairDataExecucaoDeAlocacao(al.data_hora_inicio, agendamento.data_agendamento);
                      const arr = acc.get(dt) || [];
                      arr.push(al);
                      acc.set(dt, arr);
                      return acc;
                    }, new Map<string, typeof agendamento.alocacoes_equipe>())
                ).map(([dtExec, etapasDia]) => (
                  <div key={dtExec} className="bg-white border border-slate-200 rounded-xl p-3 space-y-1.5">
                    <div className="text-xs font-extrabold text-black">
                      📅 {formatarDataPtBr(dtExec)}
                    </div>
                    {etapasDia.map((al) => {
                      const dIni = new Date(al.data_hora_inicio);
                      const dFim = new Date(al.data_hora_fim);
                      const hiFmt = Number.isNaN(dIni.getTime())
                        ? '--:--'
                        : `${String(dIni.getHours()).padStart(2, '0')}:${String(dIni.getMinutes()).padStart(2, '0')}`;
                      const hfFmt = Number.isNaN(dFim.getTime())
                        ? '--:--'
                        : `${String(dFim.getHours()).padStart(2, '0')}:${String(dFim.getMinutes()).padStart(2, '0')}`;
                      return (
                        <div key={al.alocacao_id} className="flex items-center justify-between gap-2 text-xs flex-wrap">
                          <span className="font-semibold text-slate-900">
                            • {hiFmt}–{hfFmt} — {al.nome_etapa}
                          </span>
                          <span className="text-[11px] font-bold text-emerald-800">
                            {al.profissional_nome || 'A definir pela equipe'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Local de Prestação */}
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 space-y-1">
            <span className="text-[11px] text-slate-500 font-semibold flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-emerald-600" />
              Local de Execução
            </span>
            <p className="text-sm font-bold text-slate-900">
              {agendamento.modalidade_local === 'loja'
                ? '🏪 Atendimento Presencial na Loja'
                : '🏠 Atendimento a Domicílio (No seu endereço)'}
            </p>
            <p className="text-sm text-slate-600 leading-relaxed pt-0.5">
              {agendamento.modalidade_local === 'loja'
                ? enderecoLojaCompleto || 'Consulte o endereço diretamente com o estabelecimento.'
                : agendamento.endereco_prestacao_snapshot || 'Endereço fornecido no momento do agendamento.'}
            </p>
          </div>

          {/* Dados do Cliente */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-3 border-t border-slate-200/80">
            <span className="text-slate-500">
              Cliente:{' '}
              <strong className="font-semibold text-slate-900">
                {agendamento.cliente_nome || 'Não informado'}
              </strong>
            </span>
            {agendamento.cliente_whatsapp && (
              <span className="text-slate-500">
                WhatsApp:{' '}
                <strong className="font-semibold text-slate-900">
                  {formatarTelefoneBr(agendamento.cliente_whatsapp)}
                </strong>
              </span>
            )}
          </div>

          {/* Histórico / Aviso de Remarcações */}
          {agendamento.qtd_remarcacoes > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-center gap-2 text-xs text-amber-800">
              <Info className="w-4 h-4 shrink-0 text-amber-600" />
              <span>
                Este agendamento já foi remarcado {agendamento.qtd_remarcacoes} vez(es). (Limite de {agendamento.limite_remarcacoes_cliente || 2} permitida(s))
              </span>
            </div>
          )}
        </div>

        {/* Aviso para Agendamento Vencido / Fora do Prazo de Antecedência */}
        {agendamentoVencido ? (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-3 shadow-xs">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-extrabold text-slate-900">
                  Este horário já passou
                </h3>
                <p className="text-xs text-slate-700 leading-relaxed">
                  Como o horário previsto ({formatarDataPtBr(agendamento.data_agendamento)} às {horaInicioFormatada}) já venceu, a confirmação, o cancelamento e a remarcação automática não estão mais disponíveis por este link. Fale diretamente com o estabelecimento pelo WhatsApp para solicitar um novo horário.
                </p>
              </div>
            </div>
            {agendamento.loja_whatsapp && (
              <a
                href={linkWhatsAppLoja}
                target="_blank"
                rel="noreferrer"
                className="w-full h-11 px-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold text-sm border border-emerald-200 transition flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Falar com {agendamento.loja_nome} no WhatsApp</span>
              </a>
            )}
            {agendamento.loja_slug && (
              <Link
                to={`/catalog/${agendamento.loja_slug}`}
                className="w-full h-11 px-4 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-sm shadow-sm transition-all flex items-center justify-center gap-2"
              >
                <Store className="w-4 h-4" />
                <span>Catálogo Online</span>
              </Link>
            )}
          </div>
        ) : (
          <>
            {/* 3 BOTÕES DE AÇÃO PRINCIPAIS */}
            <div className="space-y-2.5">
              {/* BOTÃO 1: Confirmar Presença (Apenas se pendente de confirmação) */}
              {status === 'agendado' && (
                <button
                  type="button"
                  disabled={processandoAcao}
                  onClick={handleConfirmarPresenca}
                  className="w-full h-12 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-bold text-sm shadow-sm transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {processandoAcao ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <>
                      <CalendarCheck className="w-5 h-5" />
                      <span>
                        {agendamentosPedido.filter((it) => it.status_agendamento === 'agendado' || it.status_agendamento === 'pre_agendado').length > 1
                          ? 'Confirmar Todos os Serviços'
                          : 'Confirmar Presença'}
                      </span>
                    </>
                  )}
                </button>
              )}

              {/* Aviso de prazo de antecedência encerrado para auto-remarcação */}
              {foraDoPrazoAntecedencia && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                  <p className="font-bold">
                    Prazo de remarcação automática encerrado
                  </p>
                  <p className="leading-relaxed">
                    A remarcação online é permitida até {antecedenciaMinimaHoras}h antes do horário marcado ({horaInicioFormatada}). Para alterar seu horário, entre em contato pelo WhatsApp abaixo.
                  </p>
                </div>
              )}

              {/* BOTÃO 2 & CTA CATÁLOGO ONLINE */}
              {((podeRemarcar && !remarcando) || agendamento.loja_slug) && (
                <div
                  className={`grid gap-3 ${
                    podeRemarcar && !remarcando && agendamento.loja_slug
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : 'grid-cols-1'
                  }`}
                >
                  {podeRemarcar && !remarcando && (
                    <button
                      type="button"
                      onClick={() => {
                        const hojeStr = diasDisponiveisRemarcacao[0]?.data || '';
                        const dataAgendamentoNaJanela = diasDisponiveisRemarcacao.some(
                          (d) => d.data === agendamento.data_agendamento
                        );
                        const dataInicial =
                          agendamento.data_agendamento &&
                          agendamento.data_agendamento > hojeStr &&
                          dataAgendamentoNaJanela
                            ? agendamento.data_agendamento
                            : hojeStr;
                        setErro(null);
                        setMensagemSucesso(null);
                        setRemarcando(true);
                        setNovaData(dataInicial);
                      }}
                      className="w-full h-11 px-4 rounded-xl bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 font-semibold text-sm shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Clock className="w-4 h-4 text-amber-600" />
                      <span>Remarcar Horário</span>
                    </button>
                  )}

                  {agendamento.loja_slug && (
                    <Link
                      to={`/catalog/${agendamento.loja_slug}`}
                      className="w-full h-11 px-4 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-sm shadow-sm transition-all flex items-center justify-center gap-2"
                    >
                      <Store className="w-4 h-4" />
                      <span>Catálogo Online</span>
                    </Link>
                  )}
                </div>
              )}

              {/* BOTÃO 3: Cancelar Atendimento */}
              {podeCancelar && !cancelando && (
                <div className="pt-1 text-center">
                  <button
                    type="button"
                    onClick={() => setCancelando(true)}
                    className="text-sm font-semibold text-rose-600 hover:text-rose-700 hover:underline transition cursor-pointer"
                  >
                    Não poderei comparecer? Cancelar agendamento
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {/* SELETOR INTERATIVO DE REMARCAÇÃO */}
        {podeRemarcar && remarcando && (
          <div className="bg-white border border-amber-200 rounded-2xl p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600" />
                <span>Remarcação de Horário</span>
              </h3>
              <button
                type="button"
                onClick={() => setRemarcando(false)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Fechar
              </button>
            </div>

            {/* Passo A: Profissional Habilitado */}
            {profissionaisHabilitados.length > 1 && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-600">1. Selecione o Profissional</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {profissionaisHabilitados.map((prof) => {
                    const ativo = profissionalRemarcacaoId === prof.id;
                    return (
                      <button
                        key={prof.id}
                        type="button"
                        onClick={() => setProfissionalRemarcacaoId(prof.id)}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center gap-2 ${
                          ativo
                            ? 'bg-emerald-50 border-emerald-500 text-slate-900'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <User className="w-4 h-4 text-emerald-600 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-900 truncate">{prof.nome_completo}</p>
                          {prof.especialidade_cargo && (
                            <p className="text-[11px] text-slate-500 truncate">{prof.especialidade_cargo}</p>
                          )}
                        </div>
                        {ativo && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Passo B: Seletor de Nova Data */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-600">
                {profissionaisHabilitados.length > 1 ? '2. Selecione a Nova Data' : '1. Selecione a Nova Data'}
              </label>
              <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-none">
                {diasDisponiveisRemarcacao.map((item) => {
                  const selecionado = novaData === item.data;
                  return (
                    <button
                      key={item.data}
                      type="button"
                      onClick={() => setNovaData(item.data)}
                      className={`shrink-0 px-3 py-2 rounded-xl border text-center transition cursor-pointer min-w-[70px] ${
                        selecionado
                          ? 'bg-emerald-600 text-white font-bold border-emerald-600 shadow-sm'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span className="block text-[10px] uppercase">{item.diaSemana}</span>
                      <span className="block text-xs font-bold">{item.diaMes}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Passo C: Horários Livres Calculados em Tempo Real */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <label className="text-xs font-bold text-slate-600">
                  {profissionaisHabilitados.length > 1 ? '3. Selecione o Novo Horário' : '2. Selecione o Novo Horário'}
                </label>
              </div>
              {carregandoSlots ? (
                <div className="py-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                  <span>Consultando horários livres...</span>
                </div>
              ) : slotsDisponiveis.filter((s) => s.disponivel).length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  Nenhum horário livre encontrado para esta data. Selecione outro dia acima.
                </p>
              ) : (
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-2 max-h-44 overflow-y-auto pr-1">
                  {slotsDisponiveis
                    .filter((s) => s.disponivel)
                    .map((slot) => {
                      const ativo = novaHora === slot.hora_inicio;
                      return (
                        <button
                          key={slot.hora_inicio}
                          type="button"
                          onClick={() => setNovaHora(slot.hora_inicio)}
                          className={`py-2 px-1 rounded-xl text-xs font-bold border transition cursor-pointer text-center ${
                            ativo
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-emerald-400 hover:bg-emerald-50'
                          }`}
                        >
                          {slot.hora_inicio.slice(0, 5)}
                        </button>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Confirmação da Remarcação */}
            <button
              type="button"
              disabled={
                processandoAcao ||
                !novaHora ||
                !slotsDisponiveis.some((s) => s.disponivel && s.hora_inicio === novaHora)
              }
              onClick={handleConfirmarRemarcacao}
              className="w-full h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm"
            >
              {processandoAcao ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <span>
                  Confirmar Novo Horário ({novaHora ? `${formatarDataPtBr(novaData)} às ${novaHora.slice(0, 5)}` : 'Selecione acima'})
                </span>
              )}
            </button>
          </div>
        )}

        {/* DIÁLOGO DE CANCELAMENTO */}
        {podeCancelar && cancelando && (
          <div className="bg-white border border-rose-200 rounded-2xl p-5 space-y-3 shadow-sm">
            <h3 className="font-bold text-sm text-rose-700 flex items-center gap-2">
              <CalendarX className="w-4 h-4 text-rose-600" />
              <span>Confirmar Cancelamento do Agendamento</span>
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tem certeza que deseja cancelar? Seu horário será liberado imediatamente para outros clientes.
            </p>
            <input
              type="text"
              placeholder="Motivo do cancelamento (opcional)..."
              value={motivoCancelamento}
              onChange={(e) => setMotivoCancelamento(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
            />
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCancelando(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer transition"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={processandoAcao}
                onClick={handleConfirmarCancelamento}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {processandoAcao ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>Sim, Cancelar</span>}
              </button>
            </div>
          </div>
        )}

        {/* INTEGRAÇÃO COM CALENDÁRIOS (Google Agenda e .ICS) */}
        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-4 space-y-3">
          <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-emerald-600" />
            Adicionar à Minha Agenda
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <a
              href={linkGoogleCalendar}
              target="_blank"
              rel="noreferrer"
              className="py-2.5 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 border border-slate-200 transition"
            >
              <ExternalLink className="w-3.5 h-3.5 text-blue-600" />
              <span>Google Agenda</span>
            </a>
            <button
              type="button"
              onClick={handleDownloadIcs}
              className="py-2.5 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 border border-slate-200 transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-600" />
              <span>Apple / Outlook (.ics)</span>
            </button>
          </div>
        </div>

        {/* Falar no WhatsApp com a Loja */}
        {!agendamentoVencido && agendamento.loja_whatsapp && (
          <a
            href={linkWhatsAppLoja}
            target="_blank"
            rel="noreferrer"
            className="w-full h-11 px-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold text-sm border border-emerald-200 transition flex items-center justify-center gap-2"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Falar com {agendamento.loja_nome} no WhatsApp</span>
          </a>
        )}
      </div>
    </div>
  );
};
