// =============================================================================
// COMPONENTE: ModalSelecionarAgendamentoPdv.tsx
// Modal de Seleção de Horário e Profissional para Serviços no PDV
// =============================================================================

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  X,
  Calendar,
  Clock,
  MapPin,
  UserCheck,
  Check,
  AlertCircle,
  Loader2,
  Building2,
  Home,
  CheckCircle2,
  Search,
  User,
  Plus,
  AlertTriangle,
  Users,
  Info
} from 'lucide-react';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import { useTheme } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { supabase } from '../../lib/supabase';
import {
  agendamentoService,
  formatarDataPtBr,
  type DetalheConflitoHorarioCliente,
  type ItemLoteConflitoClienteInput,
} from '../../services/agendamentoService';
import { ShippingOrchestrator } from '../../services/shippingOrchestrator';
import { ModalNovoCliente } from '../ModalNovoCliente';
import { ModalAtualizarEnderecoCliente } from '../shipping/ModalAtualizarEnderecoCliente';
import { ModalMiniCurriculoProfissional } from './ModalMiniCurriculoProfissional';
import type {
  SlotHorarioDisponivel,
  SlotDisponibilidadeEquipe,
  ServicoEtapaEquipe,
  AlocacaoEtapaSugerida,
  ItemAgendamentoInfo,
  ModalidadeLocalPrestacao
} from '../../types/agendamento';
import type { Produto, UsuarioLoja, Cliente } from '../../types';
import type { ClienteEndereco } from '../../types/shipping';

const somarDiasYmdPdv = (ymd: string, deltaDias: number): string => {
  const p = ymd.split('-').map(Number);
  if (p.length !== 3 || !p[0] || !p[1] || !p[2]) return ymd;
  const d = new Date(p[0], p[1] - 1, p[2] + deltaDias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const diferencaDiasCalendarioYmdPdv = (dataMaiorYmd: string, dataMenorYmd: string): number => {
  const p1 = dataMaiorYmd.split('-').map(Number);
  const p2 = dataMenorYmd.split('-').map(Number);
  if (p1.length !== 3 || p2.length !== 3) return 0;
  const utc1 = Date.UTC(p1[0], p1[1] - 1, p1[2]);
  const utc2 = Date.UTC(p2[0], p2[1] - 1, p2[2]);
  return Math.round((utc1 - utc2) / 86_400_000);
};

const timeStringToMinutesPdv = (hhmm: string): number => {
  const [hStr, mStr] = String(hhmm || '00:00').slice(0, 5).split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
};

const minutesToTimeStringPdv = (totalMin: number): string => {
  const clamped = Math.max(0, Math.round(totalMin));
  const h = Math.floor(clamped / 60) % 24;
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

const isEnderecoCompleto = (end?: ClienteEndereco | null): boolean => {
  if (!end) return false;
  const cepLimpo = (end.cep || '').replace(/\D/g, '');
  return Boolean(
    cepLimpo.length >= 8 &&
    end.logradouro?.trim() &&
    end.numero?.trim() &&
    end.bairro?.trim() &&
    end.cidade?.trim() &&
    end.uf?.trim()
  );
};

const formatarEnderecoSnapshot = (end: ClienteEndereco): string => {
  const linha1 = [end.logradouro, end.numero].filter(Boolean).join(', ');
  const linha2 = [end.complemento, end.bairro].filter(Boolean).join(' - ');
  const linha3 = [end.cidade, end.uf].filter(Boolean).join('/');
  const cepFmt = end.cep ? `CEP ${end.cep}` : '';
  return [linha1, linha2, linha3, cepFmt].filter(Boolean).join(' • ');
};

interface ModalSelecionarAgendamentoPdvProps {
  isOpen: boolean;
  onClose: () => void;
  produto: Produto;
  lojaId: string;
  limiteHorasComboDia?: number;
  cliente?: Cliente | null;
  clientesDisponiveis?: Cliente[];
  onClienteCadastrado?: (novoCliente: Cliente) => void;
  onClienteAtualizado?: (clienteAtualizado: Cliente) => void;
  onSincronizarClienteCarrinho?: (cliente: Cliente) => void;
  agendamentoExistente?: ItemAgendamentoInfo | null;
  onConfirmar: (dadosAgendamento: ItemAgendamentoInfo) => void;
}

export const ModalSelecionarAgendamentoPdv: React.FC<ModalSelecionarAgendamentoPdvProps> = ({
  isOpen,
  onClose,
  produto,
  lojaId,
  limiteHorasComboDia = 6,
  cliente,
  clientesDisponiveis,
  onClienteCadastrado,
  onClienteAtualizado,
  onSincronizarClienteCarrinho,
  agendamentoExistente,
  onConfirmar
}) => {
  useRegisterOverlay(isOpen, onClose, 'modal-selecionar-agendamento-pdv');
  const { isDark } = useTheme();
  const { loja } = useAuth();
  const { itens: itensCarrinhoPdv } = useCart();

  // 0. Identificação do Cliente e Endereços
  const [listaClientes, setListaClientes] = useState<Cliente[]>(clientesDisponiveis || []);
  const [carregandoClientes, setCarregandoClientes] = useState<boolean>(false);
  const [clienteSelecionadoModal, setClienteSelecionadoModal] = useState<Cliente | null>(cliente || null);
  const [nomeClienteAvulso, setNomeClienteAvulso] = useState<string>(agendamentoExistente?.cliente_nome_avulso || '');
  const [whatsappClienteAvulso, setWhatsappClienteAvulso] = useState<string>(agendamentoExistente?.cliente_whatsapp_avulso || '');
  const [buscaCliente, setBuscaCliente] = useState<string>('');
  const [dropdownClientesAberto, setDropdownClientesAberto] = useState<boolean>(false);
  const [modalNovoClienteAberto, setModalNovoClienteAberto] = useState<boolean>(false);

  const [enderecosCliente, setEnderecosCliente] = useState<ClienteEndereco[]>([]);
  const [carregandoEnderecos, setCarregandoEnderecos] = useState<boolean>(false);
  const [enderecoSelecionado, setEnderecoSelecionado] = useState<ClienteEndereco | null>(null);
  const [modalAtualizarEnderecoAberto, setModalAtualizarEnderecoAberto] = useState<boolean>(false);
  const [modalEscolherEnderecoAberto, setModalEscolherEnderecoAberto] = useState<boolean>(false);
  const [conflitoSimultaneoPendente, setConflitoSimultaneoPendente] = useState<{
    detalhe: DetalheConflitoHorarioCliente;
    dadosPendentes: ItemAgendamentoInfo;
    nomeCliente: string;
  } | null>(null);

  useRegisterOverlay(
    modalEscolherEnderecoAberto,
    () => setModalEscolherEnderecoAberto(false),
    'modal-escolher-endereco-agendamento-pdv'
  );
  useRegisterOverlay(
    Boolean(conflitoSimultaneoPendente),
    () => setConflitoSimultaneoPendente(null),
    'modal-confirmar-simultaneo-agendamento-pdv',
    'modal'
  );

  const itensCarrinhoParaValidacao = useMemo<ItemLoteConflitoClienteInput[]>(() => {
    return (itensCarrinhoPdv || [])
      .filter((it) => {
        const ag = it.agendamento;
        if (!ag?.data_agendamento || !ag?.hora_inicio || !ag?.hora_fim) return false;
        if (agendamentoExistente) {
          const mesmoRef = ag === agendamentoExistente;
          const mesmosDados =
            it.produto?.id === produto.id &&
            ag.data_agendamento === agendamentoExistente.data_agendamento &&
            ag.hora_inicio === agendamentoExistente.hora_inicio &&
            ag.hora_fim === agendamentoExistente.hora_fim;
          if (mesmoRef || mesmosDados) return false;
        }
        return true;
      })
      .map((it) => ({
        produtoId: it.produto.id,
        produtoNome: it.produto.nome,
        profissionalId: it.agendamento?.profissional_id || null,
        profissionalNome: it.agendamento?.profissional_nome || null,
        modoAtendimento: it.agendamento?.modo_atendimento || 'individual',
        dataAgendamento: it.agendamento!.data_agendamento,
        horaInicio: it.agendamento!.hora_inicio,
        horaFim: it.agendamento!.hora_fim,
      }));
  }, [itensCarrinhoPdv, agendamentoExistente, produto.id]);

  // 1. Determinação da modalidade de local e modo de atendimento (combos sempre em equipe automática)
  const ehModoEquipe = Boolean(produto.eh_combo || produto.modo_atendimento === 'equipe');
  const localServico = produto.local_prestacao_servico;
  const atendimentoDomicilioLojaAtivo = Boolean(loja?.atendimento_domicilio_ativo);
  const podeNaLoja = localServico !== 'externo';
  const podeEmDomicilio =
    localServico === 'externo' ||
    (localServico === 'ambos' && atendimentoDomicilioLojaAtivo);
  const temMultiplasOpcoesLocal = podeNaLoja && podeEmDomicilio;
  const modalidadeUnica: ModalidadeLocalPrestacao | null = temMultiplasOpcoesLocal
    ? null
    : podeEmDomicilio
      ? 'externo'
      : 'loja';

  const passoProfissional = temMultiplasOpcoesLocal ? 2 : 1;
  const passoData = (temMultiplasOpcoesLocal ? 1 : 0) + (ehModoEquipe ? 1 : 2);
  const passoHorario = passoData + 1;

  const [modalidadeLocal, setModalidadeLocal] = useState<ModalidadeLocalPrestacao>(() => {
    if (modalidadeUnica) return modalidadeUnica;
    if (agendamentoExistente?.modalidade_local) return agendamentoExistente.modalidade_local;
    return 'loja';
  });

  useEffect(() => {
    if (!isOpen) return;
    if (modalidadeUnica) {
      setModalidadeLocal(modalidadeUnica);
    } else if (agendamentoExistente?.modalidade_local) {
      setModalidadeLocal(agendamentoExistente.modalidade_local);
    }
  }, [isOpen, modalidadeUnica, agendamentoExistente?.modalidade_local]);

  // 2. Profissionais habilitados (individual) e etapas/prestadores (equipe)
  const [profissionais, setProfissionais] = useState<UsuarioLoja[]>([]);
  const [carregandoProfissionais, setCarregandoProfissionais] = useState<boolean>(true);
  const [profissionalId, setProfissionalId] = useState<string>(
    agendamentoExistente?.profissional_id || ''
  );
  const [profissionalCurriculo, setProfissionalCurriculo] = useState<UsuarioLoja | null>(null);
  const [etapasEquipe, setEtapasEquipe] = useState<ServicoEtapaEquipe[]>([]);

  // 3. Data do Serviço (e Data do Evento quando aplicável)
  const hojeStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const dataHojeStr = hojeStr();
  const exigeDataEvento = Boolean(produto.requer_data_evento);
  const [dataEvento, setDataEvento] = useState<string>(agendamentoExistente?.data_evento || '');
  const [horaEvento, setHoraEvento] = useState<string>(
    agendamentoExistente?.hora_evento ? String(agendamentoExistente.hora_evento).slice(0, 5) : ''
  );

  const [dataSelecionada, setDataSelecionada] = useState<string>(
    agendamentoExistente?.data_agendamento || hojeStr()
  );

  // 4. Slots calculados (individual e equipe)
  const [slots, setSlots] = useState<SlotHorarioDisponivel[]>([]);
  const [slotsEquipe, setSlotsEquipe] = useState<SlotDisponibilidadeEquipe[]>([]);
  const [carregandoSlots, setCarregandoSlots] = useState<boolean>(false);
  const [slotSelecionado, setSlotSelecionado] = useState<SlotHorarioDisponivel | null>(null);
  const [slotEquipeSelecionado, setSlotEquipeSelecionado] = useState<SlotDisponibilidadeEquipe | null>(null);
  const [horariosPorSequencia, setHorariosPorSequencia] = useState<Record<number, string>>(() => {
    if (agendamentoExistente?.horarios_por_dia) {
      return { ...agendamentoExistente.horarios_por_dia };
    }
    const mapa: Record<number, string> = {};
    if (agendamentoExistente?.alocacoes_equipe) {
      for (const aloc of agendamentoExistente.alocacoes_equipe) {
        const d = Math.max(0, Math.round(Number(aloc.dias_antecedencia || 0)));
        const hi = String(aloc.hora_inicio || '').slice(0, 5);
        if (hi && (!mapa[d] || hi < mapa[d])) {
          mapa[d] = hi;
        }
      }
    }
    return mapa;
  });
  const [sequenciaAtivaDiasAnt, setSequenciaAtivaDiasAnt] = useState<number | null>(null);
  const ultimoPrimeiroDiasAntRef = useRef<number | null>(null);
  const [tetoExpedientePorDiaSemana, setTetoExpedientePorDiaSemana] = useState<Record<number, number>>({});
  const [observacoes, setObservacoes] = useState<string>(agendamentoExistente?.observacoes || '');
  const [validandoConflito, setValidandoConflito] = useState<boolean>(false);
  const [erro, setErro] = useState<string | null>(null);
  const autoAvancouDataPdvRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isOpen) {
      autoAvancouDataPdvRef.current = false;
    }
  }, [isOpen, produto?.id]);

  useEffect(() => {
    if (!isOpen || !lojaId) return;
    let montado = true;
    agendamentoService
      .obterTetoExpedienteSalaoPorDiaSemana(lojaId)
      .then((mapa) => {
        if (montado) setTetoExpedientePorDiaSemana(mapa);
      })
      .catch(() => {
        // Fallback padrão 18:00 tratado em calcularLimiteDiaPdv
      });
    return () => {
      montado = false;
    };
  }, [isOpen, lojaId]);

  const duracao = produto.duracao_estimada_minutos || 30;

  const formatarHorasMinPdv = (minutos: number): string => {
    const m = Math.max(0, Math.round(minutos));
    const h = Math.floor(m / 60);
    const rest = m % 60;
    if (h === 0) return `${rest}min`;
    if (rest === 0) return `${h}h`;
    return `${h}h ${rest}min`;
  };

  const resumoMultiDias = useMemo(() => {
    if (!ehModoEquipe || etapasEquipe.length === 0) {
      return {
        ehMultiDias: false,
        totalDias: 1,
        duracaoTotalReal: duracao,
        dias: [] as Array<{
          diasAnt: number;
          diasAntOriginais: number[];
          rotulo: string;
          duracaoMin: number;
          dataExecucao: string;
        }>
      };
    }

    const dataInicioEfetiva = dataSelecionada < dataHojeStr ? dataHojeStr : dataSelecionada;
    const dataEventoEfetiva =
      exigeDataEvento && dataEvento
        ? dataEvento < dataInicioEfetiva
          ? dataInicioEfetiva
          : dataEvento
        : null;
    const referenciaDia0 = dataEventoEfetiva || dataInicioEfetiva;

    const maxDiasAnt = Math.max(
      ...etapasEquipe.map((e) => Math.max(0, Math.round(Number(e.dias_antecedencia || 0)))),
      0
    );

    // Agrupa por data efetiva de execução e subagrupa por dias_antecedencia original para calcular duração real
    const porDataEfetiva = new Map<string, Map<number, ServicoEtapaEquipe[]>>();
    for (const et of etapasEquipe) {
      const diasAntOrig = Math.max(0, Math.round(Number(et.dias_antecedencia || 0)));
      let dataExecucao = referenciaDia0;
      if (diasAntOrig === maxDiasAnt && maxDiasAnt > 0) {
        dataExecucao = dataInicioEfetiva;
      } else if (diasAntOrig === 0) {
        dataExecucao = referenciaDia0;
      } else {
        const dataCalc = somarDiasYmdPdv(referenciaDia0, -diasAntOrig);
        dataExecucao = dataCalc < dataInicioEfetiva ? dataInicioEfetiva : dataCalc;
      }

      const subgrupos = porDataEfetiva.get(dataExecucao) || new Map<number, ServicoEtapaEquipe[]>();
      const listaSub = subgrupos.get(diasAntOrig) || [];
      listaSub.push(et);
      subgrupos.set(diasAntOrig, listaSub);
      porDataEfetiva.set(dataExecucao, subgrupos);
    }

    const dias = Array.from(porDataEfetiva.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dataExecucao, subgrupos]) => {
        let duracaoDia = 0;
        subgrupos.forEach((lista) => {
          const minOff = Math.min(...lista.map((e) => Math.max(0, Number(e.offset_minutos) || 0)));
          const maxOff = Math.max(...lista.map((e) => Math.max(0, Number(e.offset_minutos) || 0)));
          const spanPorOffset = Math.max(
            ...lista.map(
              (e) =>
                Math.max(0, (Number(e.offset_minutos) || 0) - minOff) +
                Math.max(5, Number(e.duracao_minutos) || 30)
            ),
            0
          );
          const somaEtapas = lista.reduce(
            (acc, e) => acc + Math.max(5, Number(e.duracao_minutos) || 30),
            0
          );
          duracaoDia += maxOff > minOff ? spanPorOffset : somaEtapas;
        });

        const diasAntesReais = Math.max(
          0,
          diferencaDiasCalendarioYmdPdv(referenciaDia0, dataExecucao)
        );
        const rotulo =
          diasAntesReais === 0
            ? 'Dia do Evento'
            : diasAntesReais === 1
              ? '1 dia antes'
              : `${diasAntesReais} dias antes`;

        return {
          diasAnt: diasAntesReais,
          diasAntOriginais: Array.from(subgrupos.keys()),
          rotulo,
          duracaoMin: duracaoDia,
          dataExecucao
        };
      });

    const duracaoTotalReal = dias.reduce((acc, d) => acc + d.duracaoMin, 0);
    const maxDuracaoDia = Math.max(...dias.map((d) => d.duracaoMin), 0);
    const limiteMinDia = Math.max(1, Number(limiteHorasComboDia || 6)) * 60;
    const ehMultiDias =
      dias.length > 1 || maxDuracaoDia > limiteMinDia || (exigeDataEvento && maxDiasAnt > 0);

    return {
      ehMultiDias,
      totalDias: dias.length,
      duracaoTotalReal,
      dias
    };
  }, [
    ehModoEquipe,
    etapasEquipe,
    limiteHorasComboDia,
    duracao,
    dataSelecionada,
    dataHojeStr,
    exigeDataEvento,
    dataEvento
  ]);

  useEffect(() => {
    if (!resumoMultiDias.ehMultiDias || resumoMultiDias.dias.length === 0) {
      ultimoPrimeiroDiasAntRef.current = null;
      setSequenciaAtivaDiasAnt(null);
      return;
    }

    const primeiroAtualDiasAnt = resumoMultiDias.dias[0].diasAnt;
    const primeiroAnteriorDiasAnt = ultimoPrimeiroDiasAntRef.current;
    ultimoPrimeiroDiasAntRef.current = primeiroAtualDiasAnt;

    setSequenciaAtivaDiasAnt((prev) => {
      if (
        primeiroAnteriorDiasAnt !== null &&
        prev === primeiroAnteriorDiasAnt &&
        primeiroAnteriorDiasAnt !== primeiroAtualDiasAnt
      ) {
        return primeiroAtualDiasAnt;
      }
      if (prev !== null && resumoMultiDias.dias.some((d) => d.diasAnt === prev)) {
        return prev;
      }
      return primeiroAtualDiasAnt;
    });

    // Sincroniza chaves de horários quando a data de início desloca diasAnt do primeiro dia
    setHorariosPorSequencia((prev) => {
      const chavesValidas = new Set(resumoMultiDias.dias.map((d) => d.diasAnt));
      const proximo: Record<number, string> = {};
      let mudou = false;

      for (const d of resumoMultiDias.dias) {
        if (prev[d.diasAnt]) {
          proximo[d.diasAnt] = prev[d.diasAnt];
        } else {
          const chaveMigracao =
            d.diasAnt === primeiroAtualDiasAnt &&
            primeiroAnteriorDiasAnt !== null &&
            primeiroAnteriorDiasAnt !== primeiroAtualDiasAnt &&
            prev[primeiroAnteriorDiasAnt]
              ? primeiroAnteriorDiasAnt
              : d.diasAntOriginais.find((orig) => Boolean(prev[orig]));

          if (chaveMigracao !== undefined && prev[chaveMigracao]) {
            proximo[d.diasAnt] = prev[chaveMigracao];
            mudou = true;
          }
        }
      }

      if (!mudou) {
        const chavesPrev = Object.keys(prev).map(Number);
        if (
          chavesPrev.length === Object.keys(proximo).length &&
          chavesPrev.every((k) => chavesValidas.has(k) && prev[k] === proximo[k])
        ) {
          return prev;
        }
      }
      return proximo;
    });
  }, [resumoMultiDias]);

  const recalcularAlocacoesComHorariosPorDia = useCallback(
    (alocacoesBase: AlocacaoEtapaSugerida[], mapaHorarios: Record<number, string>): AlocacaoEtapaSugerida[] => {
      if (!alocacoesBase || alocacoesBase.length === 0) return alocacoesBase;

      const etapasPorId = new Map(etapasEquipe.map((e) => [e.id, e]));
      const porDataEfetiva = new Map<
        string,
        { diaResumo: (typeof resumoMultiDias.dias)[number] | undefined; itens: AlocacaoEtapaSugerida[] }
      >();

      for (const aloc of alocacoesBase) {
        const diasAntOrig = Math.max(0, Math.round(Number(aloc.dias_antecedencia || 0)));
        const diaResumo = resumoMultiDias.dias.find((d) => d.diasAntOriginais.includes(diasAntOrig));
        const chaveData = diaResumo?.dataExecucao || aloc.data_execucao || dataSelecionada;
        const grupo = porDataEfetiva.get(chaveData) || { diaResumo, itens: [] };
        grupo.itens.push(aloc);
        porDataEfetiva.set(chaveData, grupo);
      }

      const resultadoPorChave = new Map<string, AlocacaoEtapaSugerida>();

      porDataEfetiva.forEach(({ diaResumo, itens: grupo }, dataExecEfetiva) => {
        const horaBase = diaResumo ? mapaHorarios[diaResumo.diasAnt] : undefined;
        if (!horaBase) {
          grupo.forEach((aloc) => {
            resultadoPorChave.set(`${aloc.etapa_id}:${aloc.ordem}`, {
              ...aloc,
              data_execucao: dataExecEfetiva,
              ...(diaResumo ? { dias_antecedencia: diaResumo.diasAnt } : {})
            });
          });
          return;
        }

        const baseMin = timeStringToMinutesPdv(horaBase);
        const offsetsEtapas = grupo.map((aloc) => {
          const et = etapasPorId.get(aloc.etapa_id);
          return Math.max(0, Number(et?.offset_minutos ?? aloc.offset_minutos ?? 0));
        });
        const minOff = Math.min(...offsetsEtapas);
        const maxOff = Math.max(...offsetsEtapas);
        const temOffsetsDistintos = maxOff > minOff && new Set(grupo.map((g) => g.dias_antecedencia || 0)).size === 1;

        const iniciosBase = grupo.map((aloc) => timeStringToMinutesPdv(aloc.hora_inicio));
        const minIniBase = Math.min(...iniciosBase);
        const maxIniBase = Math.max(...iniciosBase);
        const temIniciosDistintos =
          maxIniBase > minIniBase && new Set(grupo.map((g) => g.dias_antecedencia || 0)).size === 1;

        const grupoOrdenado = [...grupo].sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
        let cursorSeq = baseMin;

        grupoOrdenado.forEach((aloc) => {
          const dur = Math.max(5, Number(aloc.duracao_minutos || 30));
          let inicioMin = baseMin;
          if (temOffsetsDistintos) {
            const et = etapasPorId.get(aloc.etapa_id);
            const off = Math.max(0, Number(et?.offset_minutos ?? aloc.offset_minutos ?? 0));
            inicioMin = baseMin + Math.max(0, off - minOff);
          } else if (temIniciosDistintos) {
            inicioMin = baseMin + Math.max(0, timeStringToMinutesPdv(aloc.hora_inicio) - minIniBase);
          } else {
            inicioMin = cursorSeq;
            cursorSeq += dur;
          }

          const fimMin = inicioMin + dur;
          resultadoPorChave.set(`${aloc.etapa_id}:${aloc.ordem}`, {
            ...aloc,
            data_execucao: dataExecEfetiva,
            ...(diaResumo ? { dias_antecedencia: diaResumo.diasAnt } : {}),
            hora_inicio: minutesToTimeStringPdv(inicioMin),
            hora_fim: minutesToTimeStringPdv(fimMin)
          });
        });
      });

      return alocacoesBase.map(
        (aloc) => resultadoPorChave.get(`${aloc.etapa_id}:${aloc.ordem}`) || aloc
      );
    },
    [etapasEquipe, resumoMultiDias.dias, dataSelecionada]
  );

  const maiorAntecedenciaIdeal = useMemo(() => {
    if (ehModoEquipe && etapasEquipe.length > 0) {
      return Math.max(...etapasEquipe.map((e) => Math.max(0, Math.round(Number(e.dias_antecedencia || 0)))), 0);
    }
    return Math.max(0, Math.round(Number(produto.dias_antecedencia_padrao || 0)));
  }, [ehModoEquipe, etapasEquipe, produto.dias_antecedencia_padrao]);

  const dataIdealInicio = useMemo(() => {
    if (!dataEvento) return '';
    return maiorAntecedenciaIdeal > 0
      ? somarDiasYmdPdv(dataEvento, -maiorAntecedenciaIdeal)
      : dataEvento;
  }, [dataEvento, maiorAntecedenciaIdeal]);

  const dataInicioSugerida = useMemo(() => {
    if (!dataEvento) return dataHojeStr;
    return dataIdealInicio < dataHojeStr ? dataHojeStr : dataIdealInicio;
  }, [dataEvento, dataIdealInicio, dataHojeStr]);

  const atualizarDataEvento = (novaDataEvento: string) => {
    setDataEvento(novaDataEvento);
    if (!novaDataEvento) return;
    const ideal =
      maiorAntecedenciaIdeal > 0
        ? somarDiasYmdPdv(novaDataEvento, -maiorAntecedenciaIdeal)
        : novaDataEvento;
    setDataSelecionada(ideal < dataHojeStr ? dataHojeStr : ideal);
  };

  // Sincronizar lista de clientes e cliente inicial ao abrir
  useEffect(() => {
    if (!isOpen) return;
    if (clientesDisponiveis && clientesDisponiveis.length > 0) {
      setListaClientes(clientesDisponiveis);
    } else if (lojaId) {
      let montado = true;
      setCarregandoClientes(true);
      void (async () => {
        try {
          const { data, error: erroClientes } = await supabase
            .from('clientes')
            .select('*')
            .eq('loja_id', lojaId)
            .eq('ativo', true)
            .order('nome', { ascending: true });
          if (montado && !erroClientes && data) {
            setListaClientes(data as Cliente[]);
          }
        } finally {
          if (montado) setCarregandoClientes(false);
        }
      })();
      return () => {
        montado = false;
      };
    }
  }, [isOpen, lojaId, clientesDisponiveis]);

  useEffect(() => {
    if (!isOpen) return;
    setNomeClienteAvulso(agendamentoExistente?.cliente_nome_avulso || '');
    setWhatsappClienteAvulso(agendamentoExistente?.cliente_whatsapp_avulso || '');
    if (cliente) {
      setClienteSelecionadoModal(cliente);
      return;
    }
    if (agendamentoExistente?.cliente_id && listaClientes.length > 0) {
      const encontrado = listaClientes.find(c => c.id === agendamentoExistente.cliente_id) || null;
      if (encontrado) setClienteSelecionadoModal(encontrado);
    }
  }, [isOpen, cliente, agendamentoExistente?.cliente_id, agendamentoExistente?.cliente_nome_avulso, agendamentoExistente?.cliente_whatsapp_avulso, listaClientes]);

  const carregarEnderecosDoCliente = useCallback(async (clienteId: string, preferredEnderecoId?: string | null) => {
    if (!clienteId) {
      setEnderecosCliente([]);
      setEnderecoSelecionado(null);
      return;
    }
    setCarregandoEnderecos(true);
    try {
      const lista = await ShippingOrchestrator.listarEnderecosCliente(clienteId);
      setEnderecosCliente(lista);
      const targetId = preferredEnderecoId ?? agendamentoExistente?.cliente_endereco_id ?? null;
      const porId = targetId ? lista.find(e => e.id === targetId && isEnderecoCompleto(e)) : null;
      const primeiroValido = lista.find(e => isEnderecoCompleto(e)) || null;
      setEnderecoSelecionado(porId || primeiroValido || lista[0] || null);
    } catch (err) {
      console.error('Erro ao carregar endereços do cliente:', err);
      setEnderecosCliente([]);
      setEnderecoSelecionado(null);
    } finally {
      setCarregandoEnderecos(false);
    }
  }, [agendamentoExistente?.cliente_endereco_id]);

  useEffect(() => {
    if (!isOpen || !clienteSelecionadoModal?.id) {
      setEnderecosCliente([]);
      setEnderecoSelecionado(null);
      return;
    }
    carregarEnderecosDoCliente(clienteSelecionadoModal.id);
  }, [isOpen, clienteSelecionadoModal?.id, carregarEnderecosDoCliente]);

  const clientesFiltrados = useMemo(() => {
    const termo = buscaCliente.trim().toLowerCase();
    const termoLimpo = termo.replace(/\D/g, '');
    if (!termo) return listaClientes.slice(0, 30);
    return listaClientes.filter((c) => {
      const nomeMatch = (c.nome || '').toLowerCase().includes(termo);
      const tel = (c.whatsapp || c.telefone || '').replace(/\D/g, '');
      const doc = (c.numero_documento || '').replace(/\D/g, '');
      const telMatch = termoLimpo ? tel.includes(termoLimpo) : (c.whatsapp || c.telefone || '').toLowerCase().includes(termo);
      const docMatch = termoLimpo ? doc.includes(termoLimpo) : (c.numero_documento || '').toLowerCase().includes(termo);
      return nomeMatch || telMatch || docMatch;
    }).slice(0, 30);
  }, [listaClientes, buscaCliente]);

  const enderecoValido = isEnderecoCompleto(enderecoSelecionado);

  // Carregar lista de profissionais habilitados (individual) ou roteiro/prestadores (equipe)
  useEffect(() => {
    if (!isOpen || !lojaId || !produto?.id) return;
    let montado = true;
    setCarregandoProfissionais(true);

    if (ehModoEquipe) {
      agendamentoService
        .listarEtapasEquipeServico(lojaId, produto.id)
        .then((etapas) => {
          if (!montado) return;
          setEtapasEquipe(etapas);
        })
        .catch((err) => {
          console.error('Erro ao carregar etapas de equipe no PDV:', err);
        })
        .finally(() => {
          if (montado) setCarregandoProfissionais(false);
        });

      return () => {
        montado = false;
      };
    }

    agendamentoService
      .listarProfissionaisHabilitadosPorServico(lojaId, produto.id)
      .then((profs) => {
        if (!montado) return;
        setProfissionais(profs);
        if (profs.length > 0) {
          if (agendamentoExistente?.profissional_id && profs.some(p => p.id === agendamentoExistente.profissional_id)) {
            setProfissionalId(agendamentoExistente.profissional_id);
          } else {
            setProfissionalId(profs[0].id);
          }
        }
      })
      .catch((err) => {
        console.error('Erro ao listar profissionais do serviço:', err);
      })
      .finally(() => {
        if (montado) setCarregandoProfissionais(false);
      });

    return () => {
      montado = false;
    };
  }, [isOpen, lojaId, produto?.id, ehModoEquipe, agendamentoExistente]);

  // Recalcular slots quando profissional, modo ou data mudarem
  useEffect(() => {
    if (!isOpen || !lojaId || !produto?.id || !dataSelecionada || (exigeDataEvento && !dataEvento)) {
      setSlots([]);
      setSlotsEquipe([]);
      return;
    }

    if (ehModoEquipe) {
      let montado = true;
      setCarregandoSlots(true);
      setErro(null);

      agendamentoService
        .calcularDisponibilidadeEquipe(
          lojaId,
          produto.id,
          dataSelecionada,
          duracao,
          0,
          limiteHorasComboDia,
          exigeDataEvento ? dataEvento : null
        )
        .then((listaEquipe) => {
          if (!montado) return;
          setSlotsEquipe(listaEquipe);

          if (
            listaEquipe.length === 0 &&
            dataSelecionada === dataHojeStr &&
            !agendamentoExistente?.data_agendamento &&
            !exigeDataEvento &&
            !autoAvancouDataPdvRef.current
          ) {
            autoAvancouDataPdvRef.current = true;
            void agendamentoService
              .buscarPrimeiraDataDisponivel({
                lojaId,
                produtoId: produto.id,
                ehModoEquipe: true,
                duracaoMinutos: duracao,
                limiteHorasComboDia,
                diasBusca: 14,
                iniciarEmOffsetDias: 1,
              })
              .then((proximaData) => {
                if (montado && proximaData) {
                  setDataSelecionada(proximaData);
                }
              });
          }

          const horasDisponiveis = new Set(listaEquipe.map((s) => s.hora_inicio));
          setHorariosPorSequencia((prev) => {
            const validado: Record<number, string> = {};
            let alterado = false;
            for (const [k, h] of Object.entries(prev)) {
              if (h && horasDisponiveis.has(h)) {
                validado[Number(k)] = h;
              } else {
                alterado = true;
              }
            }
            return alterado ? validado : prev;
          });

          if (agendamentoExistente?.hora_inicio) {
            const horaAlvo = agendamentoExistente.hora_inicio.slice(0, 5);
            const match = listaEquipe.find((s) => s.hora_inicio === horaAlvo);
            if (match) {
              setSlotEquipeSelecionado(match);
              return;
            }
          }
          setSlotEquipeSelecionado((prev) => {
            if (prev) {
              const mantido = listaEquipe.find((s) => s.hora_inicio === prev.hora_inicio);
              if (mantido) return mantido;
            }
            return null;
          });
        })
        .catch((err) => {
          if (!montado) return;
          console.error('Erro ao calcular disponibilidade de equipe:', err);
          setErro('Não foi possível calcular os horários disponíveis da equipe.');
        })
        .finally(() => {
          if (montado) setCarregandoSlots(false);
        });

      return () => {
        montado = false;
      };
    }

    if (!profissionalId) {
      setSlots([]);
      return;
    }

    let montado = true;
    setCarregandoSlots(true);
    setErro(null);

    agendamentoService
      .calcularSlotsDisponiveis(lojaId, produto.id, profissionalId, dataSelecionada, duracao)
      .then((resultadoSlots) => {
        if (!montado) return;
        setSlots(resultadoSlots);

        if (
          !resultadoSlots.some((s) => s.disponivel) &&
          dataSelecionada === dataHojeStr &&
          !agendamentoExistente?.data_agendamento &&
          !exigeDataEvento &&
          !autoAvancouDataPdvRef.current
        ) {
          autoAvancouDataPdvRef.current = true;
          void agendamentoService
            .buscarPrimeiraDataDisponivel({
              lojaId,
              produtoId: produto.id,
              ehModoEquipe: false,
              profissionalId,
              duracaoMinutos: duracao,
              diasBusca: 14,
              iniciarEmOffsetDias: 1,
            })
            .then((proximaData) => {
              if (montado && proximaData) {
                setDataSelecionada(proximaData);
              }
            });
        }

        // Se tínhamos um slot selecionado anteriormente, tenta mantê-lo se ainda estiver disponível
        if (agendamentoExistente?.hora_inicio) {
          const horaAlvoCurta = agendamentoExistente.hora_inicio.slice(0, 5);
          const match = resultadoSlots.find(
            s => s.hora_inicio === horaAlvoCurta && s.disponivel
          );
          if (match) {
            setSlotSelecionado(match);
            return;
          }
        }
        setSlotSelecionado(null);
      })
      .catch((err) => {
        if (!montado) return;
        console.error('Erro ao calcular slots disponíveis:', err);
        setErro('Não foi possível carregar os horários disponíveis.');
      })
      .finally(() => {
        if (montado) setCarregandoSlots(false);
      });

    return () => {
      montado = false;
    };
  }, [isOpen, lojaId, produto?.id, ehModoEquipe, profissionalId, dataSelecionada, duracao, agendamentoExistente, limiteHorasComboDia, exigeDataEvento, dataEvento]);

  // Atalhos de Data
  const aplicarAtalhoData = (diasAdicionais: number) => {
    const d = new Date();
    d.setDate(d.getDate() + diasAdicionais);
    const str = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (exigeDataEvento && dataEvento && str > dataEvento) {
      setDataSelecionada(dataEvento);
    } else {
      setDataSelecionada(str);
    }
  };

  const profissionalAtivo = profissionais.find(p => p.id === profissionalId);
  const dataEventoValidaParaConfirmar =
    !exigeDataEvento || (Boolean(dataEvento) && dataEvento >= dataHojeStr && dataSelecionada <= dataEvento);

  const diasPendentesMulti = useMemo(() => {
    if (!ehModoEquipe || !resumoMultiDias.ehMultiDias || resumoMultiDias.dias.length === 0) {
      return [];
    }
    return resumoMultiDias.dias.filter((d) => !horariosPorSequencia[d.diasAnt]);
  }, [ehModoEquipe, resumoMultiDias, horariosPorSequencia]);

  const sequenciaAtiva = useMemo(() => {
    if (!ehModoEquipe || !resumoMultiDias.ehMultiDias || resumoMultiDias.dias.length === 0) {
      return null;
    }
    return (
      resumoMultiDias.dias.find((d) => d.diasAnt === sequenciaAtivaDiasAnt) ||
      resumoMultiDias.dias[0]
    );
  }, [ehModoEquipe, resumoMultiDias, sequenciaAtivaDiasAnt]);

  const alocacoesComHorariosCalculados = useMemo(() => {
    if (!slotEquipeSelecionado) return [];
    if (!resumoMultiDias.ehMultiDias) return slotEquipeSelecionado.alocacoesSugeridas;
    return recalcularAlocacoesComHorariosPorDia(
      slotEquipeSelecionado.alocacoesSugeridas,
      horariosPorSequencia
    );
  }, [slotEquipeSelecionado, resumoMultiDias.ehMultiDias, recalcularAlocacoesComHorariosPorDia, horariosPorSequencia]);

  const calcularLimiteDiaPdv = useCallback(
    (dataYmd: string, duracaoMin: number, ehDiaDoEvento: boolean) => {
      const partes = String(dataYmd || '').split('-').map(Number);
      const diaSemana =
        partes.length === 3 && partes[0] && partes[1] && partes[2]
          ? new Date(partes[0], partes[1] - 1, partes[2]).getDay()
          : 1;
      const fimExpedienteMin = tetoExpedientePorDiaSemana[diaSemana] ?? 18 * 60;
      const horaEventoMin =
        exigeDataEvento && ehDiaDoEvento && horaEvento
          ? timeStringToMinutesPdv(horaEvento)
          : null;
      const tetoTerminoMin =
        horaEventoMin !== null ? Math.min(fimExpedienteMin, horaEventoMin) : fimExpedienteMin;
      const limitadoPorEvento = horaEventoMin !== null && horaEventoMin <= fimExpedienteMin;
      const ultimoInicioValidoMin = tetoTerminoMin - duracaoMin;

      return {
        fimExpedienteMin,
        horaEventoMin,
        tetoTerminoMin,
        limitadoPorEvento,
        ultimoInicioValidoMin,
        duracaoMin
      };
    },
    [tetoExpedientePorDiaSemana, exigeDataEvento, horaEvento]
  );

  type ErroBloqueioHorarioPdv = {
    diasAnt?: number;
    rotulo: string;
    horaSelecionada: string;
    duracaoFormatada: string;
    horaFimPrevista: string;
    motivoTeto: string;
    ultimoInicioValidoMin: number;
    ultimoInicioValidoFmt: string | null;
  };

  const {
    errosBloqueantesPorSequencia,
    erroBloqueanteDiaUnico,
    limiteAtivoGrid,
    erroBannerAtivo
  } = useMemo(() => {
    const mapaErrosSeq: Record<number, ErroBloqueioHorarioPdv> = {};

    const construirErro = (
      rotulo: string,
      horaSel: string,
      limite: ReturnType<typeof calcularLimiteDiaPdv>,
      diasAnt?: number
    ): ErroBloqueioHorarioPdv | null => {
      const inicioMin = timeStringToMinutesPdv(horaSel);
      if (inicioMin <= limite.ultimoInicioValidoMin) return null;

      const horaFimPrevista = minutesToTimeStringPdv(inicioMin + limite.duracaoMin);
      const motivoTeto = limite.limitadoPorEvento
        ? `o horário do evento (${minutesToTimeStringPdv(limite.horaEventoMin!)})`
        : `o expediente do salão (${minutesToTimeStringPdv(limite.fimExpedienteMin)})`;

      return {
        diasAnt,
        rotulo,
        horaSelecionada: horaSel,
        duracaoFormatada: formatarHorasMinPdv(limite.duracaoMin),
        horaFimPrevista,
        motivoTeto,
        ultimoInicioValidoMin: limite.ultimoInicioValidoMin,
        ultimoInicioValidoFmt:
          limite.ultimoInicioValidoMin >= 0
            ? minutesToTimeStringPdv(limite.ultimoInicioValidoMin)
            : null
      };
    };

    if (ehModoEquipe && resumoMultiDias.ehMultiDias && resumoMultiDias.dias.length > 0) {
      for (const d of resumoMultiDias.dias) {
        const horaSel = horariosPorSequencia[d.diasAnt];
        if (!horaSel) continue;
        const lim = calcularLimiteDiaPdv(d.dataExecucao, d.duracaoMin, d.diasAnt === 0);
        const errDia = construirErro(d.rotulo, horaSel, lim, d.diasAnt);
        if (errDia) {
          mapaErrosSeq[d.diasAnt] = errDia;
        }
      }

      const seqRef = sequenciaAtiva || resumoMultiDias.dias[0];
      const limGrid = calcularLimiteDiaPdv(
        seqRef.dataExecucao,
        seqRef.duracaoMin,
        seqRef.diasAnt === 0
      );
      const banner =
        (sequenciaAtiva && mapaErrosSeq[sequenciaAtiva.diasAnt]) ||
        Object.values(mapaErrosSeq)[0] ||
        null;

      return {
        errosBloqueantesPorSequencia: mapaErrosSeq,
        erroBloqueanteDiaUnico: null as ErroBloqueioHorarioPdv | null,
        limiteAtivoGrid: limGrid,
        erroBannerAtivo: banner
      };
    }

    const duracaoUnica = ehModoEquipe ? resumoMultiDias.duracaoTotalReal || duracao : duracao;
    const ehDiaEventoUnico = Boolean(exigeDataEvento && dataEvento && dataSelecionada === dataEvento);
    const limUnico = calcularLimiteDiaPdv(dataSelecionada, duracaoUnica, ehDiaEventoUnico);
    const horaUnica = ehModoEquipe
      ? slotEquipeSelecionado?.hora_inicio || ''
      : slotSelecionado?.hora_inicio || '';
    const errUnico = horaUnica ? construirErro('Atendimento', horaUnica, limUnico) : null;

    return {
      errosBloqueantesPorSequencia: mapaErrosSeq,
      erroBloqueanteDiaUnico: errUnico,
      limiteAtivoGrid: limUnico,
      erroBannerAtivo: errUnico
    };
  }, [
    ehModoEquipe,
    resumoMultiDias.ehMultiDias,
    resumoMultiDias.dias,
    resumoMultiDias.duracaoTotalReal,
    horariosPorSequencia,
    sequenciaAtiva,
    calcularLimiteDiaPdv,
    duracao,
    exigeDataEvento,
    dataEvento,
    dataSelecionada,
    slotEquipeSelecionado?.hora_inicio,
    slotSelecionado?.hora_inicio
  ]);

  const temBloqueioHorario =
    Object.keys(errosBloqueantesPorSequencia).length > 0 || Boolean(erroBloqueanteDiaUnico);

  const primeiroSlotValidoParaBanner = useMemo(() => {
    if (!erroBannerAtivo) return null;
    if (ehModoEquipe) {
      return (
        slotsEquipe.find(
          (s) => timeStringToMinutesPdv(s.hora_inicio) <= erroBannerAtivo.ultimoInicioValidoMin
        ) || null
      );
    }
    return (
      slots.find(
        (s) =>
          s.disponivel &&
          timeStringToMinutesPdv(s.hora_inicio) <= erroBannerAtivo.ultimoInicioValidoMin
      ) || null
    );
  }, [erroBannerAtivo, ehModoEquipe, slotsEquipe, slots]);

  const podeConfirmar = ehModoEquipe
    ? Boolean(
        dataEventoValidaParaConfirmar &&
          slotEquipeSelecionado &&
          !temBloqueioHorario &&
          (!resumoMultiDias.ehMultiDias || diasPendentesMulti.length === 0) &&
          (modalidadeLocal !== 'externo' || (clienteSelecionadoModal && enderecoValido))
      )
    : Boolean(
        dataEventoValidaParaConfirmar &&
          slotSelecionado &&
          !temBloqueioHorario &&
          profissionalId &&
          (modalidadeLocal !== 'externo' || (clienteSelecionadoModal && enderecoValido))
      );

  const handleConfirmar = async () => {
    setErro(null);

    if (exigeDataEvento) {
      if (!dataEvento) {
        setErro('Informe a data do evento para prosseguir.');
        return;
      }
      if (dataEvento < dataHojeStr) {
        setErro('A data do evento não pode estar no passado.');
        return;
      }
      if (dataSelecionada > dataEvento) {
        setErro('A data de início não pode ser posterior à data do evento.');
        return;
      }
    }

    if (!dataSelecionada) {
      setErro('Selecione uma data para o serviço.');
      return;
    }
    if (modalidadeLocal === 'externo') {
      if (!clienteSelecionadoModal) {
        setErro('Selecione um cliente para confirmar o atendimento externo.');
        return;
      }
      if (!enderecoSelecionado || !isEnderecoCompleto(enderecoSelecionado)) {
        setErro('O endereço do cliente precisa estar completo para agendar atendimento externo.');
        return;
      }
    }

    if (ehModoEquipe) {
      if (resumoMultiDias.ehMultiDias && diasPendentesMulti.length > 0) {
        setErro(
          `Selecione o horário de início para: ${diasPendentesMulti.map((d) => d.rotulo).join(', ')}.`
        );
        return;
      }
      if (temBloqueioHorario && erroBannerAtivo) {
        setErro(
          erroBannerAtivo.ultimoInicioValidoFmt
            ? `Não é possível atender iniciando às ${erroBannerAtivo.horaSelecionada}: ${erroBannerAtivo.rotulo} exige ${erroBannerAtivo.duracaoFormatada} e terminaria às ${erroBannerAtivo.horaFimPrevista}, ultrapassando ${erroBannerAtivo.motivoTeto}. Selecione um horário até ${erroBannerAtivo.ultimoInicioValidoFmt}.`
            : `A duração de ${erroBannerAtivo.rotulo} (${erroBannerAtivo.duracaoFormatada}) ultrapassa ${erroBannerAtivo.motivoTeto}.`
        );
        return;
      }
      if (!slotEquipeSelecionado) {
        setErro('Selecione um horário para o atendimento em equipe.');
        return;
      }

      const ehMultiDias = Boolean(slotEquipeSelecionado.comboMultiDias || resumoMultiDias.ehMultiDias);
      const listaFinal = ehMultiDias
        ? recalcularAlocacoesComHorariosPorDia(
            slotEquipeSelecionado.alocacoesSugeridas,
            horariosPorSequencia
          )
        : slotEquipeSelecionado.alocacoesSugeridas;
      const etapasPendentes = listaFinal.filter((a) => !a.profissional_id).map((a) => a.nome_etapa);
      const requerGerencia =
        !slotEquipeSelecionado.disponivelCompleto || etapasPendentes.length > 0 || ehMultiDias;
      const primeiraAlocada = listaFinal.find((a) => a.profissional_id);
      const etapasSemProf =
        slotEquipeSelecionado.etapasDescobertas.length > 0
          ? slotEquipeSelecionado.etapasDescobertas
          : etapasPendentes;

      const primeiroDiaMulti = ehMultiDias ? resumoMultiDias.dias[0] : null;
      const horaInicioPrincipal =
        (primeiroDiaMulti && horariosPorSequencia[primeiroDiaMulti.diasAnt]) ||
        slotEquipeSelecionado.hora_inicio;
      const alocsPrimeiroDia = primeiroDiaMulti
        ? listaFinal.filter(
            (a) =>
              a.data_execucao === primeiroDiaMulti.dataExecucao ||
              (!a.data_execucao &&
                Math.max(0, Math.round(Number(a.dias_antecedencia || 0))) ===
                  primeiroDiaMulti.diasAnt)
          )
        : listaFinal;
      const horaFimPrincipal =
        alocsPrimeiroDia.length > 0
          ? alocsPrimeiroDia.reduce(
              (maior, a) => (a.hora_fim > maior ? a.hora_fim : maior),
              alocsPrimeiroDia[0].hora_fim
            )
          : slotEquipeSelecionado.hora_fim;

      const motivosTexto = [
        ...(slotEquipeSelecionado.motivosEscalonamento || []),
        ...(etapasSemProf.length > 0
          ? [
              `Sem profissional livre em ${formatarDataPtBr(dataSelecionada)} às ${horaInicioPrincipal} para: ${etapasSemProf.join(', ')}`
            ]
          : [])
      ]
        .filter(Boolean)
        .join(' | ');

      const dadosEquipe: ItemAgendamentoInfo = {
        profissional_id: primeiraAlocada?.profissional_id || null,
        profissional_nome: requerGerencia
          ? ehMultiDias
            ? 'Equipe (Pré-Agenda Multi-Dias)'
            : 'Equipe (Aguardando Gerência)'
          : listaFinal.map((a) => a.profissional_nome).filter(Boolean).join(' + ') || 'Equipe Especializada',
        modo_atendimento: 'equipe',
        combo_multi_dias: ehMultiDias,
        horarios_por_dia: ehMultiDias ? { ...horariosPorSequencia } : undefined,
        requer_acao_gerencia: requerGerencia,
        motivo_escalonamento: requerGerencia
          ? motivosTexto || 'Aguardando confirmação da equipe responsável.'
          : null,
        alocacoes_equipe: listaFinal,
        data_agendamento: dataSelecionada,
        data_evento: exigeDataEvento ? dataEvento : null,
        hora_evento: exigeDataEvento && horaEvento ? horaEvento : null,
        hora_inicio: horaInicioPrincipal,
        hora_fim: horaFimPrincipal,
        modalidade_local: modalidadeLocal,
        cliente_id: clienteSelecionadoModal?.id || null,
        cliente_nome_avulso: !clienteSelecionadoModal && nomeClienteAvulso.trim() ? nomeClienteAvulso.trim() : null,
        cliente_whatsapp_avulso: whatsappClienteAvulso.trim() || null,
        cliente_endereco_id: modalidadeLocal === 'externo' ? (enderecoSelecionado?.id || null) : null,
        endereco_prestacao_snapshot:
          modalidadeLocal === 'externo' && enderecoSelecionado
            ? formatarEnderecoSnapshot(enderecoSelecionado)
            : null,
        observacoes: observacoes.trim() || null
      };

      const clienteIdValidar = clienteSelecionadoModal?.id || null;
      const clienteFoneValidar =
        clienteSelecionadoModal?.whatsapp ||
        clienteSelecionadoModal?.telefone ||
        whatsappClienteAvulso.trim() ||
        null;

      if (itensCarrinhoParaValidacao.length > 0 || (lojaId && (clienteIdValidar || clienteFoneValidar))) {
        setValidandoConflito(true);
        try {
          const resConflito = await agendamentoService.verificarConflitoHorarioCliente({
            lojaId,
            produtoId: produto.id,
            produtoNome: produto.nome,
            profissionalId: primeiraAlocada?.profissional_id || null,
            profissionalNome: dadosEquipe.profissional_nome,
            modoAtendimento: 'equipe',
            dataAgendamento: dataSelecionada,
            horaInicio: horaInicioPrincipal,
            horaFim: horaFimPrincipal,
            clienteId: clienteIdValidar,
            clienteWhatsapp: clienteFoneValidar,
            itensCarrinho: itensCarrinhoParaValidacao,
          });
          if (resConflito.conflito) {
            if (resConflito.permiteConfirmacaoSimultanea && resConflito.detalhe) {
              setConflitoSimultaneoPendente({
                detalhe: resConflito.detalhe,
                dadosPendentes: dadosEquipe,
                nomeCliente: clienteSelecionadoModal?.nome || nomeClienteAvulso.trim() || 'Este cliente',
              });
              return;
            }
            setErro(resConflito.mensagem || 'Conflito de horário na agenda do cliente.');
            return;
          }
        } finally {
          setValidandoConflito(false);
        }
      }

      if (clienteSelecionadoModal && onSincronizarClienteCarrinho) {
        onSincronizarClienteCarrinho(clienteSelecionadoModal);
      }
      onConfirmar(dadosEquipe);
      onClose();
      return;
    }

    if (!profissionalId || !profissionalAtivo) {
      setErro('Selecione um profissional para o atendimento.');
      return;
    }
    if (!slotSelecionado || !slotSelecionado.disponivel) {
      setErro('Selecione um horário disponível para o agendamento.');
      return;
    }
    if (temBloqueioHorario && erroBannerAtivo) {
      setErro(
        erroBannerAtivo.ultimoInicioValidoFmt
          ? `Não é possível atender iniciando às ${erroBannerAtivo.horaSelecionada}: este dia exige ${erroBannerAtivo.duracaoFormatada} e terminaria às ${erroBannerAtivo.horaFimPrevista}, ultrapassando ${erroBannerAtivo.motivoTeto}. Selecione um horário até ${erroBannerAtivo.ultimoInicioValidoFmt}.`
          : `A duração (${erroBannerAtivo.duracaoFormatada}) ultrapassa ${erroBannerAtivo.motivoTeto}.`
      );
      return;
    }

    const dados: ItemAgendamentoInfo = {
      profissional_id: profissionalId,
      profissional_nome: profissionalAtivo.nome_completo || profissionalAtivo.nome || 'Profissional',
      modo_atendimento: 'individual',
      data_agendamento: dataSelecionada,
      data_evento: exigeDataEvento ? dataEvento : null,
      hora_evento: exigeDataEvento && horaEvento ? horaEvento : null,
      hora_inicio: slotSelecionado.hora_inicio,
      hora_fim: slotSelecionado.hora_fim,
      modalidade_local: modalidadeLocal,
      cliente_id: clienteSelecionadoModal?.id || null,
      cliente_nome_avulso: !clienteSelecionadoModal && nomeClienteAvulso.trim() ? nomeClienteAvulso.trim() : null,
      cliente_whatsapp_avulso: whatsappClienteAvulso.trim() || null,
      cliente_endereco_id: modalidadeLocal === 'externo' ? (enderecoSelecionado?.id || null) : null,
      endereco_prestacao_snapshot:
        modalidadeLocal === 'externo' && enderecoSelecionado
          ? formatarEnderecoSnapshot(enderecoSelecionado)
          : null,
      observacoes: observacoes.trim() || null
    };

    const clienteIdValidarInd = clienteSelecionadoModal?.id || null;
    const clienteFoneValidarInd =
      clienteSelecionadoModal?.whatsapp ||
      clienteSelecionadoModal?.telefone ||
      whatsappClienteAvulso.trim() ||
      null;

    if (itensCarrinhoParaValidacao.length > 0 || (lojaId && (clienteIdValidarInd || clienteFoneValidarInd))) {
      setValidandoConflito(true);
      try {
        const resConflito = await agendamentoService.verificarConflitoHorarioCliente({
          lojaId,
          produtoId: produto.id,
          produtoNome: produto.nome,
          profissionalId,
          profissionalNome: dados.profissional_nome,
          modoAtendimento: 'individual',
          dataAgendamento: dataSelecionada,
          horaInicio: slotSelecionado.hora_inicio,
          horaFim: slotSelecionado.hora_fim,
          clienteId: clienteIdValidarInd,
          clienteWhatsapp: clienteFoneValidarInd,
          itensCarrinho: itensCarrinhoParaValidacao,
        });
        if (resConflito.conflito) {
          if (resConflito.permiteConfirmacaoSimultanea && resConflito.detalhe) {
            setConflitoSimultaneoPendente({
              detalhe: resConflito.detalhe,
              dadosPendentes: dados,
              nomeCliente: clienteSelecionadoModal?.nome || nomeClienteAvulso.trim() || 'Este cliente',
            });
            return;
          }
          setErro(resConflito.mensagem || 'Conflito de horário na agenda do cliente.');
          return;
        }
      } finally {
        setValidandoConflito(false);
      }
    }

    if (clienteSelecionadoModal && onSincronizarClienteCarrinho) {
      onSincronizarClienteCarrinho(clienteSelecionadoModal);
    }

    onConfirmar(dados);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-200 select-none">
      <div
        className={`w-full max-w-2xl max-h-[92vh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden transition-colors ${
          isDark ? 'bg-slate-900 border-slate-700/80 text-white' : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Cabeçalho */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0">
              <Calendar size={22} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Agendar Horário do Serviço
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  {duracao} min
                </span>
              </div>
              <p className="text-base font-medium text-slate-800 dark:text-slate-200 mt-0.5 truncate max-w-md">
                {produto.nome}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        {/* Mensagem de Erro (se houver) */}
        {erro && (
          <div className="mx-4 sm:mx-5 mt-3 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 text-sm font-medium flex items-center gap-2 shrink-0">
            <AlertCircle size={16} className="shrink-0" />
            <span>{erro}</span>
          </div>
        )}

        {/* Conteúdo com Scroll */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1">
          {/* SEÇÃO: Identificação do Cliente */}
          <div className="space-y-2 relative">
            <div className="flex items-center justify-between gap-2">
              <label className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <User size={15} className="text-emerald-600 dark:text-emerald-400" />
                <span>Cliente do Agendamento:</span>
                {modalidadeLocal === 'externo' && (
                  <span className="text-xs font-bold text-amber-700 dark:text-amber-400">
                    (Obrigatório para domicílio)
                  </span>
                )}
              </label>
              <button
                type="button"
                onClick={() => setModalNovoClienteAberto(true)}
                className="hubi-btn-neutral inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-xs font-bold transition cursor-pointer"
              >
                <Plus size={13} />
                <span>Novo Cliente</span>
              </button>
            </div>

            {clienteSelecionadoModal ? (
              <div className={`p-3.5 rounded-xl border flex items-center justify-between gap-2 ${
                isDark
                  ? 'bg-emerald-950/20 border-emerald-500/30 text-white'
                  : 'bg-emerald-50/70 border-emerald-200 text-slate-900'
              }`}>
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">{clienteSelecionadoModal.nome}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                    {clienteSelecionadoModal.whatsapp || clienteSelecionadoModal.telefone || 'Sem WhatsApp'}
                    {clienteSelecionadoModal.numero_documento ? ` • Doc: ${clienteSelecionadoModal.numero_documento}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setClienteSelecionadoModal(null);
                    setBuscaCliente('');
                    setDropdownClientesAberto(true);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:border-emerald-500 transition shrink-0 cursor-pointer"
                >
                  Trocar
                </button>
              </div>
            ) : (
              <div className="relative">
                <div className="relative flex items-center">
                  <Search size={15} className="absolute left-3.5 text-slate-400 pointer-events-none" />
                  <input
                    type="text"
                    value={buscaCliente}
                    onFocus={() => setDropdownClientesAberto(true)}
                    onChange={(e) => {
                      setBuscaCliente(e.target.value);
                      setDropdownClientesAberto(true);
                    }}
                    placeholder="Buscar cliente por nome, WhatsApp ou CPF..."
                    className={`w-full pl-10 pr-8 py-2.5 rounded-xl border text-sm font-semibold focus:outline-none focus:border-emerald-500 ${
                      isDark
                        ? 'bg-slate-900 border-slate-700 text-white placeholder:text-slate-500'
                        : 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-500'
                    }`}
                  />
                  {buscaCliente && (
                    <button
                      type="button"
                      onClick={() => setBuscaCliente('')}
                      className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {dropdownClientesAberto && (
                  <div className={`mt-1.5 rounded-2xl border shadow-xl max-h-48 overflow-y-auto z-30 ${
                    isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'
                  }`}>
                    {carregandoClientes ? (
                      <div className="p-3 text-sm text-slate-400 flex items-center justify-center gap-2">
                        <Loader2 size={15} className="animate-spin text-emerald-500" />
                        <span>Carregando clientes...</span>
                      </div>
                    ) : clientesFiltrados.length === 0 ? (
                      <div className="p-3 text-center text-sm text-slate-600 dark:text-slate-400 space-y-2">
                        <p>Nenhum cliente encontrado.</p>
                        <button
                          type="button"
                          onClick={() => {
                            setDropdownClientesAberto(false);
                            setModalNovoClienteAberto(true);
                          }}
                          className="hubi-btn-neutral inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                        >
                          <Plus size={12} />
                          <span>Cadastrar Novo Cliente</span>
                        </button>
                      </div>
                    ) : (
                      clientesFiltrados.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setClienteSelecionadoModal(c);
                            setBuscaCliente('');
                            setDropdownClientesAberto(false);
                          }}
                          className={`w-full px-3.5 py-2.5 text-left border-b last:border-b-0 flex items-center justify-between gap-2 transition cursor-pointer ${
                            isDark
                              ? 'border-slate-800 hover:bg-slate-800/80'
                              : 'border-slate-100 hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="text-sm font-bold block truncate">{c.nome}</span>
                            <span className="text-xs text-slate-600 dark:text-slate-400 block truncate">
                              {c.whatsapp || c.telefone || 'Sem telefone'}
                              {c.numero_documento ? ` • ${c.numero_documento}` : ''}
                            </span>
                          </div>
                          <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                            Selecionar
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}

            {(!clienteSelecionadoModal || !(clienteSelecionadoModal.whatsapp || clienteSelecionadoModal.telefone)) && (
              <div className={`p-3 rounded-xl border space-y-2 ${
                isDark
                  ? 'bg-slate-800/50 border-slate-700/80'
                  : 'bg-amber-50/70 border-amber-200/80'
              }`}>
                <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                  Contato para Comprovante Automático (WhatsApp — opcional/recomendado)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {!clienteSelecionadoModal && (
                    <input
                      type="text"
                      value={nomeClienteAvulso}
                      onChange={(e) => setNomeClienteAvulso(e.target.value)}
                      placeholder="Nome do cliente (balcão)"
                      className={`w-full px-3 py-2 rounded-xl border text-sm font-medium focus:outline-none focus:border-emerald-500 ${
                        isDark
                          ? 'bg-slate-900 border-slate-700 text-white placeholder:text-slate-500'
                          : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-500'
                      }`}
                    />
                  )}
                  <input
                    type="tel"
                    value={whatsappClienteAvulso}
                    onChange={(e) => setWhatsappClienteAvulso(e.target.value)}
                    placeholder="WhatsApp com DDD (ex: 85999999999)"
                    className={`w-full px-3 py-2 rounded-xl border text-sm font-medium focus:outline-none focus:border-emerald-500 ${
                      !clienteSelecionadoModal ? '' : 'sm:col-span-2'
                    } ${
                      isDark
                        ? 'bg-slate-900 border-slate-700 text-white placeholder:text-slate-500'
                        : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-500'
                    }`}
                  />
                </div>
              </div>
            )}
          </div>

          {/* PASSO 1: Local de Prestação do Serviço */}
          <div className="space-y-2">
            {temMultiplasOpcoesLocal ? (
              <>
                <label className="text-sm font-bold text-black dark:text-slate-100 flex items-center gap-1.5">
                  <MapPin size={15} className="text-emerald-600 dark:text-emerald-400" />
                  <span>1. Onde o serviço será realizado?</span>
                </label>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setModalidadeLocal('loja')}
                    className={`p-3 rounded-xl border text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                      modalidadeLocal === 'loja'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : isDark
                          ? 'bg-slate-900 border-slate-700 text-slate-200 hover:border-slate-500'
                          : 'bg-white border-slate-300 text-black hover:border-slate-400'
                    }`}
                  >
                    <Building2 size={16} />
                    <span>Na Loja</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalidadeLocal('externo')}
                    className={`p-3 rounded-xl border text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                      modalidadeLocal === 'externo'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : isDark
                          ? 'bg-slate-900 border-slate-700 text-slate-200 hover:border-slate-500'
                          : 'bg-white border-slate-300 text-black hover:border-slate-400'
                    }`}
                  >
                    <Home size={16} />
                    <span>Em Domicílio</span>
                  </button>
                </div>
              </>
            ) : (
              <div
                className={`px-3.5 py-2.5 rounded-xl border text-sm font-semibold flex items-center gap-2.5 ${
                  isDark
                    ? 'bg-slate-900 border-slate-800 text-slate-200'
                    : 'bg-white border-slate-200 text-black'
                }`}
              >
                {modalidadeUnica === 'externo' ? (
                  <Home size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <Building2 size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
                <span>
                  {modalidadeUnica === 'externo'
                    ? 'Atendimento realizado no endereço do cliente (domicílio).'
                    : 'Atendimento presencial na própria loja.'}
                </span>
              </div>
            )}

            {/* Endereço caso seja externo (integrado com cadastro do cliente) */}
            {modalidadeLocal === 'externo' && (
              <div className="space-y-2 animate-in fade-in">
                {!clienteSelecionadoModal ? (
                  <div className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-2.5">
                    <AlertCircle size={16} className="shrink-0 text-amber-600 dark:text-amber-400" />
                    <span className="font-semibold">
                      Selecione um cliente acima para verificar o endereço de atendimento.
                    </span>
                  </div>
                ) : carregandoEnderecos ? (
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 text-xs text-slate-500 flex items-center gap-2">
                    <Loader2 size={15} className="animate-spin text-emerald-500 shrink-0" />
                    <span>Verificando endereço cadastrado do cliente...</span>
                  </div>
                ) : !enderecoValido ? (
                  <div className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 space-y-2.5">
                    <div className="flex items-start gap-2.5 text-amber-900 dark:text-amber-200 text-xs">
                      <AlertTriangle size={16} className="shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
                      <span className="font-semibold leading-relaxed">
                        O endereço deste cliente não está cadastrado ou está incompleto. Atualize o endereço para agendar atendimento externo.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setModalAtualizarEnderecoAberto(true)}
                      className="hubi-btn-neutral inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs transition cursor-pointer"
                    >
                      <MapPin size={14} />
                      <span>Atualizar Endereço do Cliente</span>
                    </button>
                  </div>
                ) : (
                  <div className={`p-3.5 rounded-xl border space-y-2 ${
                    isDark
                      ? 'bg-emerald-950/20 border-emerald-500/30 text-white'
                      : 'bg-slate-50 border-emerald-200 text-slate-900'
                  }`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                              Endereço de Atendimento Validado
                            </span>
                            {enderecoSelecionado?.identificador && (
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                                {enderecoSelecionado.identificador}
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mt-0.5 break-words">
                            {enderecoSelecionado ? formatarEnderecoSnapshot(enderecoSelecionado) : ''}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (enderecosCliente.length > 1) {
                            setModalEscolherEnderecoAberto(true);
                          } else {
                            setModalAtualizarEnderecoAberto(true);
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-emerald-500 transition shrink-0 cursor-pointer"
                      >
                        Alterar / Outro Endereço
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* PASSO 2: Seleção do Profissional (ou informativo de equipe automática) */}
          {ehModoEquipe ? (
            <div className="p-4 rounded-2xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 dark:border-emerald-500/30 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-300 text-black border border-emerald-400 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div className="space-y-1 text-sm text-slate-900 dark:text-slate-100">
                <span className="font-bold uppercase tracking-wider block text-xs">
                  Alocação Automática de Equipe ({etapasEquipe.length} etapas)
                </span>
                <p className="leading-relaxed">
                  Informe as datas e escolha os horários abaixo. O sistema escalará automaticamente um profissional habilitado e livre para cada serviço do combo, ou encaminhará à Gerência caso haja conflito de agenda.
                </p>
              </div>
            </div>
          ) : (
          <div className="space-y-2">
            <label className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <UserCheck size={15} className="text-emerald-600 dark:text-emerald-400" />
              <span>{passoProfissional}. Escolha o Profissional / Atendente:</span>
            </label>

            {carregandoProfissionais ? (
              <div className="py-4 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                <Loader2 size={16} className="animate-spin text-emerald-500" />
                <span>Carregando profissionais da loja...</span>
              </div>
            ) : profissionais.length === 0 ? (
              <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-2">
                <AlertCircle size={16} className="shrink-0" />
                <span>Nenhum profissional habilitado encontrado para este serviço.</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {profissionais.map((prof) => {
                  const selecionado = prof.id === profissionalId;
                  const nomeProf = prof.nome_completo || prof.nome || 'Profissional';
                  const iniciais = nomeProf
                    .split(' ')
                    .filter(Boolean)
                    .map((n) => n[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase();
                  const temCurriculoAprovado = Boolean(prof.mini_curriculo?.trim()) && prof.curriculo_aprovado === true;

                  return (
                    <div
                      key={prof.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setProfissionalId(prof.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setProfissionalId(prof.id);
                        }
                      }}
                      className={`p-3 rounded-2xl border text-left transition flex items-center gap-3 cursor-pointer ${
                        selecionado
                          ? 'bg-emerald-500/10 border-emerald-500 text-slate-900 dark:text-white ring-1 ring-emerald-500/40 shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                      }`}
                    >
                      <div className={`w-14 h-14 rounded-xl font-black text-sm flex items-center justify-center shrink-0 border overflow-hidden ${
                        selecionado
                          ? 'bg-emerald-600 text-white border-emerald-500'
                          : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      }`}>
                        {prof.url_foto ? (
                          <img
                            src={prof.url_foto}
                            alt={nomeProf}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          iniciais
                        )}
                      </div>
                      <div className="min-w-0 flex-1 pr-1 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-black truncate">
                            {nomeProf}
                          </span>
                          {temCurriculoAprovado && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setProfissionalCurriculo(prof);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 hover:bg-slate-300 text-black border border-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 dark:text-white dark:border-slate-600 transition cursor-pointer"
                            >
                              <Info className="w-3 h-3" />
                              <span>Ver currículo</span>
                            </button>
                          )}
                        </div>
                        {prof.especialidade_cargo && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                            {prof.especialidade_cargo}
                          </span>
                        )}
                      </div>
                      {selecionado && <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}

          {/* PASSO 3: Data do Evento (quando exigida) + Data de Início livre */}
          {exigeDataEvento && (
            <div className="p-4 rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 space-y-3.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Calendar size={16} className="text-emerald-600 dark:text-emerald-400" />
                  <span>{`${passoData}A. Data do Evento (Obrigatória)`}</span>
                </label>
                {dataEvento && (
                  <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                    {formatarDataPtBr(dataEvento)}
                    {horaEvento ? ` às ${horaEvento}` : ''}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-bold text-slate-900 dark:text-slate-100 block mb-1.5">
                    Data do Evento
                  </label>
                  <input
                    type="date"
                    min={dataHojeStr}
                    value={dataEvento}
                    onChange={(e) => atualizarDataEvento(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-sm font-bold text-slate-900 dark:text-slate-100 block mb-1.5">
                    Horário do Evento (opcional)
                  </label>
                  <input
                    type="time"
                    value={horaEvento}
                    onChange={(e) => setHoraEvento(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {dataEvento && maiorAntecedenciaIdeal > 0 && (
                <div className="p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm leading-relaxed text-slate-900 dark:text-slate-100 flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-1" />
                  <span>
                    <strong>Orientação de prazo ideal:</strong> este serviço recomenda iniciar com{' '}
                    <strong>
                      {maiorAntecedenciaIdeal} {maiorAntecedenciaIdeal === 1 ? 'dia' : 'dias'} de antecedência
                    </strong>{' '}
                    ({formatarDataPtBr(dataIdealInicio)}).{' '}
                    {dataIdealInicio < dataHojeStr
                      ? `Como o evento está próximo, pré-sugerimos iniciar em ${formatarDataPtBr(dataInicioSugerida)} — escolha livremente abaixo sem trava.`
                      : 'Pré-sugerimos a data ideal abaixo, mas a data de início pode ser ajustada livremente.'}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Data do Atendimento / Início */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Calendar size={16} className="text-emerald-600 dark:text-emerald-400" />
                <span>
                  {exigeDataEvento
                    ? `${passoData}B. Data de Início (livre):`
                    : `${passoData}. Data do Serviço:`}
                </span>
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => aplicarAtalhoData(0)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-semibold border transition cursor-pointer ${
                    dataSelecionada === hojeStr()
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-slate-400'
                  }`}
                >
                  Hoje
                </button>
                <button
                  type="button"
                  onClick={() => aplicarAtalhoData(1)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-semibold border transition cursor-pointer ${
                    dataSelecionada === somarDiasYmdPdv(hojeStr(), 1)
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-slate-400'
                  }`}
                >
                  Amanhã
                </button>
                <button
                  type="button"
                  onClick={() => aplicarAtalhoData(2)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-semibold border transition cursor-pointer ${
                    dataSelecionada === somarDiasYmdPdv(hojeStr(), 2)
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-slate-400'
                  }`}
                >
                  +2 dias
                </button>
              </div>
            </div>

            <input
              type="date"
              min={hojeStr()}
              max={exigeDataEvento && dataEvento ? dataEvento : undefined}
              value={dataSelecionada}
              onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                if (exigeDataEvento && dataEvento && v > dataEvento) {
                  setDataSelecionada(dataEvento);
                } else {
                  setDataSelecionada(v < dataHojeStr ? dataHojeStr : v);
                }
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* PASSO 4: Grade de Horários Disponíveis (Slots) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Clock size={16} className="text-emerald-600 dark:text-emerald-400" />
                <span>
                  {ehModoEquipe
                    ? resumoMultiDias.ehMultiDias
                      ? `${passoHorario}. Horários por Dia / Sequência:`
                      : `${passoHorario}. Horário de Início do Pacote:`
                    : `${passoHorario}. Horário do Atendimento:`}
                </span>
              </label>
              {ehModoEquipe && resumoMultiDias.ehMultiDias ? (
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Cronograma Multi-Dias ({resumoMultiDias.totalDias} {resumoMultiDias.totalDias === 1 ? 'dia' : 'dias'} • {formatarHorasMinPdv(resumoMultiDias.duracaoTotalReal)} no total)
                </span>
              ) : (ehModoEquipe ? slotEquipeSelecionado : slotSelecionado) ? (
                <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                  {(ehModoEquipe ? slotEquipeSelecionado : slotSelecionado)?.hora_inicio} às {(ehModoEquipe ? slotEquipeSelecionado : slotSelecionado)?.hora_fim}
                </span>
              ) : null}
            </div>

            {ehModoEquipe && resumoMultiDias.ehMultiDias && resumoMultiDias.dias.length > 0 && (
              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {resumoMultiDias.dias.map((d) => {
                    const ehAtiva = sequenciaAtiva?.diasAnt === d.diasAnt;
                    const horaEscolhida = horariosPorSequencia[d.diasAnt];
                    const erroSeq = errosBloqueantesPorSequencia[d.diasAnt];
                    return (
                      <button
                        key={d.diasAnt}
                        type="button"
                        onClick={() => setSequenciaAtivaDiasAnt(d.diasAnt)}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer flex flex-col gap-1 ${
                          erroSeq
                            ? isDark
                              ? 'bg-rose-950/30 border-rose-500 ring-2 ring-rose-500/40 text-white'
                              : 'bg-rose-50/80 border-rose-500 ring-2 ring-rose-400/40 text-slate-900'
                            : ehAtiva
                            ? isDark
                              ? 'bg-emerald-500/15 border-emerald-400 ring-2 ring-emerald-400/30 text-white'
                              : 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-400/40 text-slate-900'
                            : isDark
                            ? 'bg-slate-800/80 border-slate-700 text-slate-200 hover:border-slate-500'
                            : 'bg-white border-slate-300 text-slate-900 hover:border-slate-400'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold">{d.rotulo}</span>
                          <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-700 text-slate-900 dark:text-slate-100">
                            {formatarHorasMinPdv(d.duracaoMin)}
                          </span>
                        </div>
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                          {formatarDataPtBr(d.dataExecucao)}
                        </span>
                        <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                          {erroSeq ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold bg-rose-100 text-rose-800 dark:bg-rose-500/25 dark:text-rose-200">
                              ✕ {horaEscolhida} • Ajustar horário
                            </span>
                          ) : horaEscolhida ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold bg-emerald-200 text-black dark:bg-emerald-500/25 dark:text-emerald-300">
                              ✓ {horaEscolhida}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">
                              Selecionar horário
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {sequenciaAtiva && (
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    Definindo horário de início para <strong>{sequenciaAtiva.rotulo}</strong> ({formatarDataPtBr(sequenciaAtiva.dataExecucao)} • {formatarHorasMinPdv(sequenciaAtiva.duracaoMin)}):
                  </p>
                )}
              </div>
            )}

            {exigeDataEvento && !dataEvento ? (
              <div className="p-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 text-center text-sm font-semibold text-slate-900 dark:text-slate-100">
                Informe a <strong>Data do Evento</strong> acima para visualizar os horários disponíveis.
              </div>
            ) : carregandoSlots ? (
              <div className="py-8 text-center text-sm text-slate-600 dark:text-slate-300 flex flex-col items-center justify-center gap-2">
                <Loader2 size={22} className="animate-spin text-emerald-500" />
                <span>
                  {ehModoEquipe
                    ? 'Calculando escalação automática da equipe...'
                    : 'Calculando horários livres na agenda...'}
                </span>
              </div>
            ) : ehModoEquipe ? (
              (() => {
                const slotsEquipeValidos = slotsEquipe.filter(
                  (slot) => timeStringToMinutesPdv(slot.hora_inicio) <= limiteAtivoGrid.ultimoInicioValidoMin
                );
                return slotsEquipeValidos.length === 0 ? (
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-center text-sm text-slate-600 dark:text-slate-300 space-y-1">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Nenhum horário disponível para equipe nesta data.
                  </p>
                  <p className="text-xs">
                    Verifique o expediente dos colaboradores ou selecione outro dia acima.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-52 overflow-y-auto p-1">
                    {slotsEquipeValidos.map((slot) => {
                      const ehMulti = resumoMultiDias.ehMultiDias && sequenciaAtiva !== null;
                      const ehSel = ehMulti
                        ? horariosPorSequencia[sequenciaAtiva.diasAnt] === slot.hora_inicio
                        : slotEquipeSelecionado?.hora_inicio === slot.hora_inicio;
                      const slotInviavel =
                        timeStringToMinutesPdv(slot.hora_inicio) > limiteAtivoGrid.ultimoInicioValidoMin;

                      return (
                        <button
                          key={slot.hora_inicio}
                          type="button"
                          disabled={slotInviavel}
                          title={
                            slotInviavel
                              ? 'Horário insuficiente para a duração deste dia'
                              : slot.hora_inicio
                          }
                          onClick={() => {
                            if (slotInviavel) return;
                            if (ehMulti && sequenciaAtiva) {
                              const novoMapa = {
                                ...horariosPorSequencia,
                                [sequenciaAtiva.diasAnt]: slot.hora_inicio
                              };
                              setHorariosPorSequencia(novoMapa);
                              if (
                                !slotEquipeSelecionado ||
                                sequenciaAtiva.diasAnt === resumoMultiDias.dias[0]?.diasAnt
                              ) {
                                setSlotEquipeSelecionado(slot);
                              }
                              const proximoPendente = resumoMultiDias.dias.find(
                                (d) => d.diasAnt !== sequenciaAtiva.diasAnt && !novoMapa[d.diasAnt]
                              );
                              if (proximoPendente) {
                                setSequenciaAtivaDiasAnt(proximoPendente.diasAnt);
                              }
                            } else {
                              setSlotEquipeSelecionado(slot);
                            }
                          }}
                          className={`py-3 px-3 rounded-xl border transition flex items-center justify-center ${
                            slotInviavel
                              ? 'opacity-35 cursor-not-allowed line-through bg-slate-100 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-400'
                              : ehSel
                              ? 'bg-emerald-200 dark:bg-emerald-500/25 text-slate-950 dark:text-emerald-200 border-emerald-500 shadow-sm ring-2 ring-emerald-400/50 cursor-pointer'
                              : isDark
                              ? 'bg-slate-800 border-slate-700 text-slate-100 hover:border-emerald-400 cursor-pointer'
                              : 'bg-white border-slate-300 text-slate-900 hover:border-emerald-500 cursor-pointer'
                          }`}
                        >
                          <span className="font-mono text-base sm:text-lg font-bold">{slot.hora_inicio}</span>
                        </button>
                      );
                    })}
                  </div>

                  {ehModoEquipe && resumoMultiDias.ehMultiDias && diasPendentesMulti.length > 0 && (
                    <div className="p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-sm font-semibold text-slate-800 dark:text-slate-200">
                      Falta selecionar horário para:{' '}
                      <span className="text-amber-700 dark:text-amber-300">
                        {diasPendentesMulti.map((d) => `${d.rotulo} (${formatarDataPtBr(d.dataExecucao)})`).join(', ')}
                      </span>
                    </div>
                  )}

                  {erroBannerAtivo && (
                    <div className="p-3.5 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-100 space-y-2.5">
                      <div className="flex items-start gap-2.5 text-sm font-semibold leading-relaxed">
                        <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                        <span>
                          {erroBannerAtivo.ultimoInicioValidoFmt ? (
                            <>
                              Não é possível atender iniciando às <strong>{erroBannerAtivo.horaSelecionada}</strong>
                              {resumoMultiDias.ehMultiDias ? ` (${erroBannerAtivo.rotulo})` : ''}: este dia exige{' '}
                              <strong>{erroBannerAtivo.duracaoFormatada}</strong> e terminaria às{' '}
                              <strong>{erroBannerAtivo.horaFimPrevista}</strong>, ultrapassando {erroBannerAtivo.motivoTeto}. Selecione um horário até{' '}
                              <strong>{erroBannerAtivo.ultimoInicioValidoFmt}</strong>.
                            </>
                          ) : (
                            <>
                              A duração de <strong>{erroBannerAtivo.rotulo}</strong> ({erroBannerAtivo.duracaoFormatada}) ultrapassa {erroBannerAtivo.motivoTeto}. Ajuste o horário do evento ou divida a carga.
                            </>
                          )}
                        </span>
                      </div>
                      {primeiroSlotValidoParaBanner && (
                        <div>
                          <button
                            type="button"
                            onClick={() => {
                              if (
                                resumoMultiDias.ehMultiDias &&
                                erroBannerAtivo.diasAnt !== undefined
                              ) {
                                setHorariosPorSequencia((prev) => ({
                                  ...prev,
                                  [erroBannerAtivo.diasAnt!]: primeiroSlotValidoParaBanner.hora_inicio
                                }));
                                setSequenciaAtivaDiasAnt(erroBannerAtivo.diasAnt);
                                if (
                                  !slotEquipeSelecionado ||
                                  erroBannerAtivo.diasAnt === resumoMultiDias.dias[0]?.diasAnt
                                ) {
                                  setSlotEquipeSelecionado(primeiroSlotValidoParaBanner as SlotDisponibilidadeEquipe);
                                }
                              } else {
                                setSlotEquipeSelecionado(primeiroSlotValidoParaBanner as SlotDisponibilidadeEquipe);
                              }
                            }}
                            className="px-3.5 py-2 rounded-xl text-sm font-bold border border-rose-400 dark:border-rose-500/50 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-rose-100 dark:hover:bg-slate-700 transition cursor-pointer"
                          >
                            Selecionar {primeiroSlotValidoParaBanner.hora_inicio}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Resumo Somente Leitura da Alocação Automática por Etapa */}
                  {slotEquipeSelecionado && alocacoesComHorariosCalculados.length > 0 && (
                    <div className="p-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {resumoMultiDias.ehMultiDias
                            ? 'Alocação Automática por Etapa'
                            : `Alocação Automática por Etapa (${slotEquipeSelecionado.hora_inicio}–${slotEquipeSelecionado.hora_fim})`}
                        </span>
                        {!slotEquipeSelecionado.disponivelCompleto ? (
                          <span className="px-2.5 py-0.5 rounded-lg bg-amber-200 text-black border border-amber-400 text-xs font-bold">
                            Escalonado para Gerência / Proprietário
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-lg bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-bold">
                            Equipe 100% Alocada
                          </span>
                        )}
                      </div>

                      {slotEquipeSelecionado.comboMultiDias && (
                        <div className="p-3 rounded-xl border border-emerald-300 bg-emerald-50 text-black text-sm flex items-start gap-2 leading-relaxed">
                          <Calendar className="w-4 h-4 text-emerald-700 shrink-0 mt-1" />
                          <span>
                            <strong>Pré-Agenda Multi-Dias:</strong>{' '}
                            {slotEquipeSelecionado.excedeLimiteHorasDia
                              ? `A carga diária ultrapassa ${limiteHorasComboDia}h/dia ou possui etapas com antecedência. `
                              : 'Este combo possui etapas em datas anteriores ao atendimento principal. '}
                            O cronograma será salvo como pré-agenda para confirmação ou ajuste manual na tela de Agenda.
                          </span>
                        </div>
                      )}

                      {!slotEquipeSelecionado.disponivelCompleto && (
                        <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-black text-sm flex items-start gap-2 leading-relaxed">
                          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-1" />
                          <span>
                            Há indisponibilidade automática nesta data/hora ({slotEquipeSelecionado.etapasDescobertas.join(', ')}). A solicitação será encaminhada para confirmação da <strong>Gerência/Proprietário</strong> e você poderá registrar o pedido como pendente de confirmação.
                          </span>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        {alocacoesComHorariosCalculados.map((aloc, idx) => (
                          <div
                            key={aloc.etapa_id}
                            className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <span className="text-sm font-bold text-slate-900 dark:text-white block truncate">
                                {idx + 1}. {aloc.nome_etapa}
                              </span>
                              <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                {(slotEquipeSelecionado.comboMultiDias || resumoMultiDias.ehMultiDias) && aloc.data_execucao && (
                                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-600 text-xs font-bold">
                                    {formatarDataPtBr(aloc.data_execucao)}
                                  </span>
                                )}
                                <span className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-300">
                                  {aloc.hora_inicio} – {aloc.hora_fim} ({aloc.duracao_minutos} min)
                                </span>
                              </div>
                            </div>
                            {aloc.profissional_id && aloc.profissional_nome ? (
                              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-300 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 text-xs font-bold shrink-0">
                                {aloc.profissional_nome}
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-black border border-amber-300 text-xs font-bold shrink-0">
                                Aguardando Gerência
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
              })()
            ) : slots.length === 0 ? (
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-center text-sm text-slate-600 dark:text-slate-300 space-y-1">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  Nenhum horário disponível para esta data.
                </p>
                <p className="text-xs">
                  O profissional pode não ter expediente neste dia da semana ou todos os horários já foram reservados.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-52 overflow-y-auto p-1">
                  {slots.map((slot) => {
                    const ehSelecionado = slotSelecionado?.hora_inicio === slot.hora_inicio;
                    const slotInviavel =
                      timeStringToMinutesPdv(slot.hora_inicio) > limiteAtivoGrid.ultimoInicioValidoMin;
                    const desabilitado = !slot.disponivel || slotInviavel;
                    return (
                      <button
                        key={slot.hora_inicio}
                        type="button"
                        disabled={desabilitado}
                        onClick={() => {
                          if (!desabilitado) setSlotSelecionado(slot);
                        }}
                        title={
                          slotInviavel
                            ? 'Horário insuficiente para a duração deste dia'
                            : slot.disponivel
                            ? `${slot.hora_inicio} às ${slot.hora_fim}`
                            : (slot.motivo_indisponibilidade || 'Indisponível')
                        }
                        className={`py-3 px-3 rounded-xl border transition flex items-center justify-center ${
                          desabilitado
                            ? 'opacity-35 bg-slate-100 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 cursor-not-allowed line-through text-slate-400'
                            : ehSelecionado
                            ? 'bg-emerald-200 dark:bg-emerald-500/25 text-slate-950 dark:text-emerald-200 border-emerald-500 shadow-sm ring-2 ring-emerald-400/50 cursor-pointer'
                            : isDark
                            ? 'bg-slate-800 border-slate-700 text-slate-100 hover:border-emerald-400 cursor-pointer'
                            : 'bg-white border-slate-300 text-slate-900 hover:border-emerald-500 cursor-pointer'
                        }`}
                      >
                        <span className="font-mono text-base sm:text-lg font-bold">{slot.hora_inicio}</span>
                      </button>
                    );
                  })}
                </div>

                {erroBannerAtivo && (
                  <div className="p-3.5 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-100 space-y-2.5">
                    <div className="flex items-start gap-2.5 text-sm font-semibold leading-relaxed">
                      <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <span>
                        {erroBannerAtivo.ultimoInicioValidoFmt ? (
                          <>
                            Não é possível atender iniciando às <strong>{erroBannerAtivo.horaSelecionada}</strong>: este dia exige{' '}
                            <strong>{erroBannerAtivo.duracaoFormatada}</strong> e terminaria às{' '}
                            <strong>{erroBannerAtivo.horaFimPrevista}</strong>, ultrapassando {erroBannerAtivo.motivoTeto}. Selecione um horário até{' '}
                            <strong>{erroBannerAtivo.ultimoInicioValidoFmt}</strong>.
                          </>
                        ) : (
                          <>
                            A duração ({erroBannerAtivo.duracaoFormatada}) ultrapassa {erroBannerAtivo.motivoTeto}.
                          </>
                        )}
                      </span>
                    </div>
                    {primeiroSlotValidoParaBanner && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setSlotSelecionado(primeiroSlotValidoParaBanner as SlotHorarioDisponivel)}
                          className="px-3.5 py-2 rounded-xl text-sm font-bold border border-rose-400 dark:border-rose-500/50 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-rose-100 dark:hover:bg-slate-700 transition cursor-pointer"
                        >
                          Selecionar {primeiroSlotValidoParaBanner.hora_inicio}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* PASSO 5: Observações adicionais */}
          <div className="space-y-1.5 pt-1">
            <label className="text-sm font-bold text-slate-900 dark:text-slate-100 block">
              Observações / Instruções para o Atendimento (Opcional):
            </label>
            <input
              type="text"
              placeholder="Ex: Cliente tem preferência por corte na tesoura"
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {/* Rodapé com Confirmação */}
        <div className="p-4 sm:p-5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/80 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className={`px-4 py-2.5 rounded-xl text-sm font-bold border transition cursor-pointer ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700'
                : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300'
            }`}
          >
            Cancelar
          </button>

          <button
            type="button"
            onClick={handleConfirmar}
            disabled={!podeConfirmar}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-sm font-bold shadow-xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Check size={16} />
            <span>
              {ehModoEquipe && slotEquipeSelecionado && !slotEquipeSelecionado.disponivelCompleto
                ? 'Encaminhar à Gerência / Registrar Pendente'
                : 'Confirmar Horário do Serviço'}
            </span>
          </button>
        </div>
      </div>
    </div>

    {/* Submodal: Cadastrar Novo Cliente */}
    <ModalNovoCliente
      isOpen={modalNovoClienteAberto}
      onClose={() => setModalNovoClienteAberto(false)}
      onClienteCadastrado={(novoCliente) => {
        setListaClientes(prev => [novoCliente, ...prev]);
        setClienteSelecionadoModal(novoCliente);
        setDropdownClientesAberto(false);
        setModalNovoClienteAberto(false);
        onClienteCadastrado?.(novoCliente);
      }}
    />

    {/* Submodal: Escolher Outro Endereço Cadastrado */}
    {modalEscolherEnderecoAberto && clienteSelecionadoModal && (
      <div className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-xs animate-in fade-in">
        <div className={`w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden ${
          isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'
        }`}>
          <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <MapPin size={18} className="text-emerald-500" />
              <h3 className="text-sm font-black">Selecionar Endereço do Cliente</h3>
            </div>
            <button
              type="button"
              onClick={() => setModalEscolherEnderecoAberto(false)}
              className={`p-1.5 rounded-xl transition cursor-pointer ${
                isDark ? 'text-slate-400 hover:text-white' : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
              }`}
            >
              <X size={18} />
            </button>
          </div>
          <div className="p-4 max-h-72 overflow-y-auto space-y-2">
            {enderecosCliente.map((end) => {
              const completo = isEnderecoCompleto(end);
              const ativo = enderecoSelecionado?.id === end.id;
              return (
                <button
                  key={end.id}
                  type="button"
                  disabled={!completo}
                  onClick={() => {
                    setEnderecoSelecionado(end);
                    setModalEscolherEnderecoAberto(false);
                  }}
                  className={`w-full p-3 rounded-xl border text-left transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    ativo
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-500'
                      : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-400">
                      {end.identificador || (end.is_principal ? 'Principal' : 'Endereço')}
                    </span>
                    {!completo && (
                      <span className="text-[10px] font-bold text-amber-600">Incompleto</span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {formatarEnderecoSnapshot(end)}
                  </p>
                </button>
              );
            })}
          </div>
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setModalEscolherEnderecoAberto(false)}
              className={`px-3 py-2 rounded-xl text-xs transition cursor-pointer ${
                isDark ? 'font-bold text-slate-500 hover:bg-slate-800' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'
              }`}
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={() => {
                setModalEscolherEnderecoAberto(false);
                setModalAtualizarEnderecoAberto(true);
              }}
              className="hubi-btn-neutral inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
            >
              <Plus size={14} />
              <span>Editar / Novo Endereço</span>
            </button>
          </div>
        </div>
      </div>
    )}

    {/* Submodal: Atualizar / Cadastrar Endereço do Cliente */}
    {modalAtualizarEnderecoAberto && clienteSelecionadoModal && (
      <ModalAtualizarEnderecoCliente
        aberto={modalAtualizarEnderecoAberto}
        onFechar={() => setModalAtualizarEnderecoAberto(false)}
        cliente={clienteSelecionadoModal}
        enderecoIdAtual={enderecoSelecionado?.id || null}
        onSucesso={(clienteAtualizado, enderecoSalvo) => {
          setClienteSelecionadoModal(clienteAtualizado);
          setListaClientes(prev => prev.map(c => c.id === clienteAtualizado.id ? clienteAtualizado : c));
          onClienteAtualizado?.(clienteAtualizado);
          setModalAtualizarEnderecoAberto(false);
          carregarEnderecosDoCliente(clienteAtualizado.id, enderecoSalvo.id);
        }}
      />
    )}
    {/* Submodal: Mini Currículo do Profissional */}
    <ModalMiniCurriculoProfissional
      isOpen={Boolean(profissionalCurriculo)}
      onClose={() => setProfissionalCurriculo(null)}
      profissional={profissionalCurriculo}
      onSelecionar={(prof) => setProfissionalId(prof.id)}
    />

    {/* Submodal: Confirmação de Atendimento Simultâneo */}
    {conflitoSimultaneoPendente && (
      <div
        className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
        onClick={() => setConflitoSimultaneoPendente(null)}
      >
        <div
          className={`w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150 ${
            isDark
              ? 'bg-[#0f172a] border-slate-700 text-white'
              : 'bg-white border-slate-200 text-black'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="p-5 pb-3 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <AlertTriangle size={20} />
              </div>
              <h3 className={`text-base font-extrabold leading-snug ${isDark ? 'text-white' : 'text-black'}`}>
                Atendimento Simultâneo no Mesmo Horário
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setConflitoSimultaneoPendente(null)}
              aria-label="Fechar"
              className="p-1.5 rounded-xl bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-black dark:text-slate-200 transition cursor-pointer shrink-0"
              title="Fechar"
            >
              <X size={18} />
            </button>
          </div>

          <div className="px-5 pb-5 space-y-3 text-sm leading-relaxed">
            <p className={isDark ? 'text-slate-200' : 'text-black'}>
              O cliente já possui{' '}
              <strong>&quot;{conflitoSimultaneoPendente.detalhe.servicoNome}&quot;</strong> marcado para{' '}
              <strong>{formatarDataPtBr(conflitoSimultaneoPendente.detalhe.dataAgendamento)}</strong> das{' '}
              <strong>{conflitoSimultaneoPendente.detalhe.horaInicio}</strong> às{' '}
              <strong>{conflitoSimultaneoPendente.detalhe.horaFim}</strong> (com{' '}
              <strong>{conflitoSimultaneoPendente.detalhe.profissionalNome}</strong>). Confirma que os dois procedimentos serão realizados ao mesmo tempo por profissionais diferentes?
            </p>
          </div>

          <div className={`px-5 py-3.5 border-t flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 ${
            isDark ? 'border-slate-800 bg-slate-900/50' : 'border-slate-200 bg-slate-50'
          }`}>
            <button
              type="button"
              onClick={() => setConflitoSimultaneoPendente(null)}
              className={`px-4 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                isDark
                  ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                  : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-black'
              }`}
            >
              Escolher outro horário
            </button>
            <button
              type="button"
              onClick={() => {
                const { dadosPendentes } = conflitoSimultaneoPendente;
                setConflitoSimultaneoPendente(null);
                if (clienteSelecionadoModal && onSincronizarClienteCarrinho) {
                  onSincronizarClienteCarrinho(clienteSelecionadoModal);
                }
                onConfirmar({ ...dadosPendentes, atendimentoSimultaneoConfirmado: true });
                onClose();
              }}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs transition cursor-pointer"
            >
              Sim, confirmar simultâneo
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  );
};
