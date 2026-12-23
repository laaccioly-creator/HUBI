// =============================================================================
// COMPONENTE: ModalAgendarServicoCatalogo.tsx
// Modal Mobile-First para Agendamento de Serviços no Catálogo Online PWA
// =============================================================================

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Calendar,
  Clock,
  User,
  MapPin,
  Building2,
  Home,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Sparkles,
  AlertCircle,
  AlertTriangle,
  Scissors,
  Users,
  Info
} from 'lucide-react';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import { useTheme } from '../../contexts/ThemeContext';
import {
  agendamentoService,
  formatarDataPtBr,
  type DetalheConflitoHorarioCliente,
  type ItemLoteConflitoClienteInput,
} from '../../services/agendamentoService';
import { ModalMiniCurriculoProfissional } from '../agendamento/ModalMiniCurriculoProfissional';
import type {
  ItemAgendamentoInfo,
  ModalidadeLocalPrestacao,
  SlotHorarioDisponivel,
  SlotDisponibilidadeEquipe,
  ServicoEtapaEquipe
} from '../../types/agendamento';
import type { Produto, UsuarioLoja } from '../../types';

const formatarHorasMin = (minutos: number): string => {
  const m = Math.max(0, Math.round(minutos));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest}min`;
  if (rest === 0) return `${h}h`;
  return `${h}h ${rest}min`;
};

const obterHojeYmdCatalogo = (): string => {
  const hoje = new Date();
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
};

const somarDiasYmdCatalogo = (ymd: string, deltaDias: number): string => {
  const p = ymd.split('-').map(Number);
  if (p.length !== 3 || !p[0] || !p[1] || !p[2]) return ymd;
  const d = new Date(p[0], p[1] - 1, p[2] + deltaDias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const timeStringToMinutesCatalogo = (hhmm: string): number => {
  const [hStr, mStr] = String(hhmm || '00:00').slice(0, 5).split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
};

const minutesToTimeStringCatalogo = (totalMin: number): string => {
  const clamped = Math.max(0, Math.round(totalMin));
  const h = Math.floor(clamped / 60) % 24;
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

const obterDiaSemanaCatalogo = (ymd: string): number => {
  const p = String(ymd || '').split('-').map(Number);
  if (p.length !== 3 || !p[0] || !p[1] || !p[2]) return 1;
  return new Date(p[0], p[1] - 1, p[2]).getDay();
};

export interface ModalAgendarServicoCatalogoProps {
  isOpen: boolean;
  onClose: () => void;
  produto: Produto;
  lojaId: string;
  profissionalInicialId?: string | null;
  limiteHorasComboDia?: number;
  clienteId?: string | null;
  clienteWhatsapp?: string | null;
  itensCarrinhoExistentes?: Array<{
    produtoId: string;
    produtoNome?: string | null;
    agendamento?: ItemAgendamentoInfo | null;
  }>;
  onConfirmarAgendamento: (dadosAgendamento: ItemAgendamentoInfo) => void;
}

export const ModalAgendarServicoCatalogo: React.FC<ModalAgendarServicoCatalogoProps> = ({
  isOpen,
  onClose,
  produto,
  lojaId,
  profissionalInicialId,
  limiteHorasComboDia = 6,
  clienteId,
  clienteWhatsapp,
  itensCarrinhoExistentes,
  onConfirmarAgendamento
}) => {
  useRegisterOverlay(isOpen, onClose, 'modal-agendar-servico-catalogo');
  const { isDark } = useTheme();

  // 1. Determinação da modalidade inicial e modo de atendimento (combos sempre em equipe automática)
  const ehModoEquipe = Boolean(produto.eh_combo || produto.modo_atendimento === 'equipe');
  const permiteEscalonamentoGerencia = produto.eh_combo ? true : produto.permite_escalonamento_gerencia !== false;
  const localConfigurado = produto.local_prestacao_servico || 'loja';
  const permiteLoja = localConfigurado === 'loja' || localConfigurado === 'ambos';
  const permiteDomicilio = localConfigurado === 'externo' || localConfigurado === 'ambos';
  const podeEscolherLocal = permiteLoja && permiteDomicilio;

  const [modalidadeLocal, setModalidadeLocal] = useState<ModalidadeLocalPrestacao>(
    !permiteLoja && permiteDomicilio ? 'externo' : 'loja'
  );

  useEffect(() => {
    if (!isOpen) return;
    setModalidadeLocal(!permiteLoja && permiteDomicilio ? 'externo' : 'loja');
  }, [isOpen, produto?.id, permiteLoja, permiteDomicilio]);

  const passoProfissional = podeEscolherLocal ? 2 : 1;
  const passoData = (podeEscolherLocal ? 1 : 0) + (ehModoEquipe ? 0 : 1) + 1;
  const passoHorario = passoData + 1;

  // 2. Profissionais habilitados (apenas modo individual)
  const [profissionais, setProfissionais] = useState<UsuarioLoja[]>([]);
  const [profissionalSelecionado, setProfissionalSelecionado] = useState<UsuarioLoja | null>(null);
  const [profissionalCurriculo, setProfissionalCurriculo] = useState<UsuarioLoja | null>(null);
  const [carregandoProfissionais, setCarregandoProfissionais] = useState<boolean>(true);

  // 3. Data do Evento (opcional por serviço) e Data de Início escolhida
  const dataHojeStr = obterHojeYmdCatalogo();
  const exigeDataEvento = Boolean(produto.requer_data_evento);
  const [dataEvento, setDataEvento] = useState<string>('');
  const [horaEvento, setHoraEvento] = useState<string>('');
  const [dataSelecionada, setDataSelecionada] = useState<string>(() => obterHojeYmdCatalogo());

  // 4. Slots de Horário (individual e equipe)
  const [slots, setSlots] = useState<SlotHorarioDisponivel[]>([]);
  const [slotSelecionado, setSlotSelecionado] = useState<SlotHorarioDisponivel | null>(null);
  const [slotsEquipe, setSlotsEquipe] = useState<SlotDisponibilidadeEquipe[]>([]);
  const [slotEquipeSelecionado, setSlotEquipeSelecionado] = useState<SlotDisponibilidadeEquipe | null>(null);
  const [etapasCombo, setEtapasCombo] = useState<ServicoEtapaEquipe[]>([]);
  const [tetoExpedientePorDiaSemana, setTetoExpedientePorDiaSemana] = useState<Record<number, number>>({});
  const [carregandoSlots, setCarregandoSlots] = useState<boolean>(false);
  const [observacoesCliente, setObservacoesCliente] = useState<string>('');
  const [conflitoSimultaneoPendente, setConflitoSimultaneoPendente] = useState<{
    detalhe: DetalheConflitoHorarioCliente;
    dadosPendentes: ItemAgendamentoInfo;
  } | null>(null);

  useRegisterOverlay(
    Boolean(conflitoSimultaneoPendente),
    () => setConflitoSimultaneoPendente(null),
    'modal-confirmar-simultaneo-agendamento-catalogo',
    'modal'
  );

  const carouselRef = useRef<HTMLDivElement>(null);
  const autoAvancouDataRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isOpen) {
      autoAvancouDataRef.current = false;
      setDataSelecionada(obterHojeYmdCatalogo());
    }
  }, [isOpen, produto?.id]);

  useEffect(() => {
    if (!isOpen || !lojaId) return;
    let ativo = true;
    agendamentoService
      .obterTetoExpedienteSalaoPorDiaSemana(lojaId)
      .then((mapa) => {
        if (ativo) setTetoExpedientePorDiaSemana(mapa);
      })
      .catch(() => {
        // Fallback padrão 18:00 tratado no cálculo de limite
      });
    return () => {
      ativo = false;
    };
  }, [isOpen, lojaId]);

  // Carrega etapas do combo para identificar imediatamente cronograma multi-dias / duração por dia
  useEffect(() => {
    if (!isOpen || !ehModoEquipe || !lojaId || !produto?.id) {
      setEtapasCombo([]);
      return;
    }
    let ativo = true;
    agendamentoService
      .listarEtapasEquipeServico(lojaId, produto.id)
      .then((lista) => {
        if (ativo) setEtapasCombo(lista);
      })
      .catch(() => {
        if (ativo) setEtapasCombo([]);
      });
    return () => {
      ativo = false;
    };
  }, [isOpen, ehModoEquipe, lojaId, produto?.id]);

  const resumoMultiDias = useMemo(() => {
    if (!ehModoEquipe || etapasCombo.length === 0) {
      return {
        ehMultiDias: false,
        totalDias: 1,
        duracaoTotalReal: produto.duracao_estimada_minutos || 30,
        maxDuracaoDia: produto.duracao_estimada_minutos || 30,
        dias: [] as Array<{ diasAnt: number; rotulo: string; duracaoMin: number }>
      };
    }

    const porDia = new Map<number, ServicoEtapaEquipe[]>();
    for (const et of etapasCombo) {
      const d = Math.max(0, Math.round(Number(et.dias_antecedencia || 0)));
      const arr = porDia.get(d) || [];
      arr.push(et);
      porDia.set(d, arr);
    }

    const dias = Array.from(porDia.entries())
      .sort(([a], [b]) => b - a)
      .map(([diasAnt, lista]) => {
        const minOff = Math.min(...lista.map((e) => Math.max(0, Number(e.offset_minutos) || 0)));
        const duracaoMin = Math.max(
          ...lista.map(
            (e) =>
              Math.max(0, (Number(e.offset_minutos) || 0) - minOff) +
              Math.max(5, Number(e.duracao_minutos) || 30)
          ),
          0
        );
        const rotulo =
          diasAnt === 0
            ? 'Dia do Evento'
            : diasAnt === 1
              ? '1 dia antes'
              : `${diasAnt} dias antes`;
        return { diasAnt, rotulo, duracaoMin };
      });

    const duracaoTotalReal = dias.reduce((acc, d) => acc + d.duracaoMin, 0);
    const maxDuracaoDia = Math.max(...dias.map((d) => d.duracaoMin), 0);
    const limiteMinDia = Math.max(1, Number(limiteHorasComboDia || 6)) * 60;
    const ehMultiDias = dias.length > 1 || maxDuracaoDia > limiteMinDia;

    return {
      ehMultiDias,
      totalDias: dias.length,
      duracaoTotalReal,
      maxDuracaoDia,
      dias
    };
  }, [ehModoEquipe, etapasCombo, limiteHorasComboDia, produto.duracao_estimada_minutos]);

  const maiorAntecedenciaIdeal = useMemo(() => {
    if (ehModoEquipe && etapasCombo.length > 0) {
      return Math.max(...etapasCombo.map((e) => Math.max(0, Math.round(Number(e.dias_antecedencia || 0)))), 0);
    }
    return Math.max(0, Math.round(Number(produto.dias_antecedencia_padrao || 0)));
  }, [ehModoEquipe, etapasCombo, produto.dias_antecedencia_padrao]);

  const dataIdealInicio = useMemo(() => {
    if (!dataEvento) return '';
    return maiorAntecedenciaIdeal > 0
      ? somarDiasYmdCatalogo(dataEvento, -maiorAntecedenciaIdeal)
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
        ? somarDiasYmdCatalogo(novaDataEvento, -maiorAntecedenciaIdeal)
        : novaDataEvento;
    const sugerida = ideal < dataHojeStr ? dataHojeStr : ideal;
    setDataSelecionada(sugerida);
  };

  // Carrega profissionais habilitados para o serviço (modo individual)
  useEffect(() => {
    if (!isOpen || !lojaId || !produto?.id) return;
    if (ehModoEquipe) {
      setProfissionais([]);
      setProfissionalSelecionado(null);
      setCarregandoProfissionais(false);
      return;
    }
    let ativo = true;
    setCarregandoProfissionais(true);

    agendamentoService
      .listarProfissionaisHabilitadosPorServico(lojaId, produto.id)
      .then((lista) => {
        if (ativo) {
          setProfissionais(lista);
          if (lista.length > 0) {
            const pre = profissionalInicialId
              ? lista.find((p) => p.id === profissionalInicialId)
              : null;
            setProfissionalSelecionado(pre || lista[0]);
          } else {
            setProfissionalSelecionado(null);
          }
        }
      })
      .catch((err) => {
        console.error('Erro ao carregar colaboradores do serviço no catálogo:', err);
      })
      .finally(() => {
        if (ativo) setCarregandoProfissionais(false);
      });

    return () => {
      ativo = false;
    };
  }, [isOpen, lojaId, produto?.id, ehModoEquipe, profissionalInicialId]);

  // Carrega slots disponíveis quando profissional, modo ou data mudam
  useEffect(() => {
    if (!isOpen || !lojaId || !produto?.id || !dataSelecionada || (exigeDataEvento && !dataEvento)) {
      setSlots([]);
      setSlotSelecionado(null);
      setSlotsEquipe([]);
      setSlotEquipeSelecionado(null);
      return;
    }

    if (ehModoEquipe) {
      let ativo = true;
      setCarregandoSlots(true);
      setSlotEquipeSelecionado(null);
      const duracao = produto.duracao_estimada_minutos || 60;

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
          if (!ativo) return;
          setSlotsEquipe(listaEquipe);
          if (
            listaEquipe.length === 0 &&
            dataSelecionada === dataHojeStr &&
            !exigeDataEvento &&
            !autoAvancouDataRef.current
          ) {
            autoAvancouDataRef.current = true;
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
                if (ativo && proximaData) {
                  setDataSelecionada(proximaData);
                }
              });
          }
        })
        .catch((err) => {
          console.error('Erro ao calcular disponibilidade da equipe no catálogo:', err);
        })
        .finally(() => {
          if (ativo) setCarregandoSlots(false);
        });

      return () => {
        ativo = false;
      };
    }

    if (!profissionalSelecionado?.id) {
      setSlots([]);
      setSlotSelecionado(null);
      return;
    }

    let ativo = true;
    setCarregandoSlots(true);
    setSlotSelecionado(null);

    const duracao = produto.duracao_estimada_minutos || 30;

    agendamentoService
      .calcularSlotsDisponiveis(lojaId, produto.id, profissionalSelecionado.id, dataSelecionada, duracao)
      .then((listaSlots) => {
        if (!ativo) return;
        setSlots(listaSlots);
        if (
          !listaSlots.some((s) => s.disponivel) &&
          dataSelecionada === dataHojeStr &&
          !exigeDataEvento &&
          !autoAvancouDataRef.current
        ) {
          autoAvancouDataRef.current = true;
          void agendamentoService
            .buscarPrimeiraDataDisponivel({
              lojaId,
              produtoId: produto.id,
              ehModoEquipe: false,
              profissionalId: profissionalSelecionado.id,
              duracaoMinutos: duracao,
              diasBusca: 14,
              iniciarEmOffsetDias: 1,
            })
            .then((proximaData) => {
              if (ativo && proximaData) {
                setDataSelecionada(proximaData);
              }
            });
        }
      })
      .catch((err) => {
        console.error('Erro ao calcular horários livres no catálogo:', err);
      })
      .finally(() => {
        if (ativo) setCarregandoSlots(false);
      });

    return () => {
      ativo = false;
    };
  }, [isOpen, lojaId, produto?.id, produto.duracao_estimada_minutos, ehModoEquipe, profissionalSelecionado?.id, dataSelecionada, limiteHorasComboDia, exigeDataEvento, dataEvento]);

  // Gera lista dos próximos 14 dias para o carrossel horizontal
  const diasCarrossel = useMemo(() => {
    const diasSemanaNomes = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const mesesNomes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const lista = [];
    const hoje = new Date();

    for (let i = 0; i < 14; i++) {
      const d = new Date(hoje);
      d.setDate(d.getDate() + i);
      const dataIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      lista.push({
        iso: dataIso,
        diaNumero: String(d.getDate()).padStart(2, '0'),
        diaSemana: i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : diasSemanaNomes[d.getDay()],
        mes: mesesNomes[d.getMonth()]
      });
    }
    return lista;
  }, []);

  const duracaoMinutos = produto.duracao_estimada_minutos || 30;

  type ErroBloqueioCatalogo = {
    horaSelecionada: string;
    duracaoFormatada: string;
    horaFimPrevista: string;
    motivoTeto: string;
    ultimoInicioValidoMin: number;
    ultimoInicioValidoFmt: string | null;
  };

  const { limitePrincipalCatalogo, validarSlotEquipeCatalogo } = useMemo(() => {
    const fimExpPrincipal = tetoExpedientePorDiaSemana[obterDiaSemanaCatalogo(dataSelecionada)] ?? 18 * 60;
    const horaEvMin = exigeDataEvento && horaEvento ? timeStringToMinutesCatalogo(horaEvento) : null;
    const ehDiaEventoPrincipal = Boolean(
      exigeDataEvento && dataEvento && dataSelecionada === dataEvento
    );
    const duracaoPrincipal = ehModoEquipe
      ? resumoMultiDias.ehMultiDias && resumoMultiDias.dias.length > 0
        ? resumoMultiDias.dias[0].duracaoMin
        : resumoMultiDias.duracaoTotalReal || duracaoMinutos
      : duracaoMinutos;

    const tetoPrincipal =
      ehDiaEventoPrincipal && horaEvMin !== null
        ? Math.min(fimExpPrincipal, horaEvMin)
        : fimExpPrincipal;
    const limitadoPorEvPrincipal =
      ehDiaEventoPrincipal && horaEvMin !== null && horaEvMin <= fimExpPrincipal;
    const ultimoInicioPrincipal = tetoPrincipal - duracaoPrincipal;

    const avaliarSlotEquipe = (slot: SlotDisponibilidadeEquipe): ErroBloqueioCatalogo | null => {
      const iniMin = timeStringToMinutesCatalogo(slot.hora_inicio);
      if (iniMin > ultimoInicioPrincipal) {
        const fimPrev = iniMin + duracaoPrincipal;
        return {
          horaSelecionada: slot.hora_inicio,
          duracaoFormatada: formatarHorasMin(duracaoPrincipal),
          horaFimPrevista: minutesToTimeStringCatalogo(fimPrev),
          motivoTeto: limitadoPorEvPrincipal
            ? `o horário do evento (${minutesToTimeStringCatalogo(horaEvMin!)})`
            : `o expediente do salão (${minutesToTimeStringCatalogo(fimExpPrincipal)})`,
          ultimoInicioValidoMin: ultimoInicioPrincipal,
          ultimoInicioValidoFmt:
            ultimoInicioPrincipal >= 0
              ? minutesToTimeStringCatalogo(ultimoInicioPrincipal)
              : null
        };
      }

      if (slot.alocacoesSugeridas && slot.alocacoesSugeridas.length > 0) {
        const porData = new Map<string, typeof slot.alocacoesSugeridas>();
        for (const al of slot.alocacoesSugeridas) {
          const dt = al.data_execucao || dataSelecionada;
          const arr = porData.get(dt) || [];
          arr.push(al);
          porData.set(dt, arr);
        }

        for (const [dt, alocsDia] of porData.entries()) {
          const fimExpDia = tetoExpedientePorDiaSemana[obterDiaSemanaCatalogo(dt)] ?? 18 * 60;
          const ehDiaEv = Boolean(exigeDataEvento && dataEvento && dt === dataEvento);
          const tetoDia =
            ehDiaEv && horaEvMin !== null ? Math.min(fimExpDia, horaEvMin) : fimExpDia;
          const limEvDia = ehDiaEv && horaEvMin !== null && horaEvMin <= fimExpDia;
          const minIniDia = Math.min(...alocsDia.map((a) => timeStringToMinutesCatalogo(a.hora_inicio)));
          const maxFimDia = Math.max(...alocsDia.map((a) => timeStringToMinutesCatalogo(a.hora_fim)));
          const durDia = Math.max(0, maxFimDia - minIniDia);
          if (maxFimDia > tetoDia) {
            const ultimoIniDia = tetoDia - durDia;
            return {
              horaSelecionada: minutesToTimeStringCatalogo(minIniDia),
              duracaoFormatada: formatarHorasMin(durDia),
              horaFimPrevista: minutesToTimeStringCatalogo(maxFimDia),
              motivoTeto: limEvDia
                ? `o horário do evento (${minutesToTimeStringCatalogo(horaEvMin!)})`
                : `o expediente do salão (${minutesToTimeStringCatalogo(fimExpDia)})`,
              ultimoInicioValidoMin: ultimoIniDia,
              ultimoInicioValidoFmt:
                ultimoIniDia >= 0 ? minutesToTimeStringCatalogo(ultimoIniDia) : null
            };
          }
        }
      }

      return null;
    };

    return {
      limitePrincipalCatalogo: {
        fimExpPrincipal,
        horaEvMin,
        limitadoPorEvPrincipal,
        duracaoPrincipal,
        ultimoInicioPrincipal
      },
      validarSlotEquipeCatalogo: avaliarSlotEquipe
    };
  }, [
    tetoExpedientePorDiaSemana,
    dataSelecionada,
    exigeDataEvento,
    horaEvento,
    dataEvento,
    ehModoEquipe,
    resumoMultiDias.ehMultiDias,
    resumoMultiDias.dias,
    resumoMultiDias.duracaoTotalReal,
    duracaoMinutos
  ]);

  const erroBloqueanteCatalogo = useMemo((): ErroBloqueioCatalogo | null => {
    if (ehModoEquipe) {
      if (!slotEquipeSelecionado) return null;
      return validarSlotEquipeCatalogo(slotEquipeSelecionado);
    }
    if (!slotSelecionado) return null;
    const iniMin = timeStringToMinutesCatalogo(slotSelecionado.hora_inicio);
    if (iniMin <= limitePrincipalCatalogo.ultimoInicioPrincipal) return null;
    return {
      horaSelecionada: slotSelecionado.hora_inicio,
      duracaoFormatada: formatarHorasMin(limitePrincipalCatalogo.duracaoPrincipal),
      horaFimPrevista: minutesToTimeStringCatalogo(iniMin + limitePrincipalCatalogo.duracaoPrincipal),
      motivoTeto: limitePrincipalCatalogo.limitadoPorEvPrincipal
        ? `o horário do evento (${minutesToTimeStringCatalogo(limitePrincipalCatalogo.horaEvMin!)})`
        : `o expediente do salão (${minutesToTimeStringCatalogo(limitePrincipalCatalogo.fimExpPrincipal)})`,
      ultimoInicioValidoMin: limitePrincipalCatalogo.ultimoInicioPrincipal,
      ultimoInicioValidoFmt:
        limitePrincipalCatalogo.ultimoInicioPrincipal >= 0
          ? minutesToTimeStringCatalogo(limitePrincipalCatalogo.ultimoInicioPrincipal)
          : null
    };
  }, [
    ehModoEquipe,
    slotEquipeSelecionado,
    slotSelecionado,
    validarSlotEquipeCatalogo,
    limitePrincipalCatalogo
  ]);

  const primeiroSlotValidoCatalogo = useMemo(() => {
    if (!erroBloqueanteCatalogo) return null;
    if (ehModoEquipe) {
      return (
        slotsEquipe.find((s) => {
          const ehSlotMulti = Boolean(s.comboMultiDias || resumoMultiDias.ehMultiDias);
          const bloqueadoBase =
            !ehSlotMulti && !s.disponivelCompleto && !permiteEscalonamentoGerencia && !produto.eh_combo;
          return !bloqueadoBase && validarSlotEquipeCatalogo(s) === null;
        }) || null
      );
    }
    return (
      slots.find(
        (s) =>
          s.disponivel &&
          timeStringToMinutesCatalogo(s.hora_inicio) <= limitePrincipalCatalogo.ultimoInicioPrincipal
      ) || null
    );
  }, [
    erroBloqueanteCatalogo,
    ehModoEquipe,
    slotsEquipe,
    slots,
    resumoMultiDias.ehMultiDias,
    permiteEscalonamentoGerencia,
    produto.eh_combo,
    validarSlotEquipeCatalogo,
    limitePrincipalCatalogo.ultimoInicioPrincipal
  ]);

  const handleConfirmar = async () => {
    if (exigeDataEvento) {
      if (!dataEvento) {
        alert('Informe a data do evento para continuar.');
        return;
      }
      if (dataEvento < dataHojeStr) {
        alert('A data do evento não pode estar no passado.');
        return;
      }
      if (dataSelecionada > dataEvento) {
        alert('A data de início escolhida não pode ser posterior à data do evento.');
        return;
      }
    }
    if (erroBloqueanteCatalogo) {
      alert(
        erroBloqueanteCatalogo.ultimoInicioValidoFmt
          ? `Não é possível atender iniciando às ${erroBloqueanteCatalogo.horaSelecionada}: este dia exige ${erroBloqueanteCatalogo.duracaoFormatada} e terminaria às ${erroBloqueanteCatalogo.horaFimPrevista}, ultrapassando ${erroBloqueanteCatalogo.motivoTeto}. Selecione um horário até ${erroBloqueanteCatalogo.ultimoInicioValidoFmt}.`
          : `A duração (${erroBloqueanteCatalogo.duracaoFormatada}) ultrapassa ${erroBloqueanteCatalogo.motivoTeto}.`
      );
      return;
    }
    if (ehModoEquipe) {
      if (!slotEquipeSelecionado) {
        alert('Selecione um horário para o atendimento.');
        return;
      }
      if (!slotEquipeSelecionado.disponivelCompleto && !permiteEscalonamentoGerencia) {
        alert('A equipe não possui disponibilidade completa neste horário. Selecione um horário Disponível.');
        return;
      }
      const primeiraAlocada = slotEquipeSelecionado.alocacoesSugeridas.find((a) => a.profissional_id);
      const ehMultiDias = Boolean(slotEquipeSelecionado.comboMultiDias);
      const requerGerencia = !slotEquipeSelecionado.disponivelCompleto || ehMultiDias;
      const motivosTexto = [
        ...(slotEquipeSelecionado.motivosEscalonamento || []),
        ...(!slotEquipeSelecionado.disponivelCompleto && slotEquipeSelecionado.etapasDescobertas.length > 0
          ? [
              `Sem profissional livre em ${formatarDataPtBr(dataSelecionada)} às ${slotEquipeSelecionado.hora_inicio} para: ${slotEquipeSelecionado.etapasDescobertas.join(', ')}`
            ]
          : [])
      ]
        .filter(Boolean)
        .join(' | ');

      const horarioIniEfetivo = slotEquipeSelecionado.hora_inicio;
      const horarioFimEfetivo = slotEquipeSelecionado.hora_fim;
      const dadosEquipe: ItemAgendamentoInfo = {
        profissional_id: primeiraAlocada?.profissional_id || null,
        profissional_nome: requerGerencia
          ? ehMultiDias
            ? 'Equipe (Cronograma Multi-Dias em Pré-Agenda)'
            : 'Equipe (Confirmação prioritária da gerência)'
          : 'Equipe Especializada',
        modo_atendimento: 'equipe',
        combo_multi_dias: ehMultiDias,
        requer_acao_gerencia: requerGerencia,
        motivo_escalonamento: requerGerencia
          ? motivosTexto || 'Aguardando confirmação da coordenação da equipe.'
          : null,
        alocacoes_equipe: slotEquipeSelecionado.alocacoesSugeridas,
        data_agendamento: dataSelecionada,
        data_evento: exigeDataEvento ? dataEvento : null,
        hora_evento: exigeDataEvento && horaEvento ? horaEvento : null,
        hora_inicio: slotEquipeSelecionado.hora_inicio,
        hora_fim: slotEquipeSelecionado.hora_fim,
        modalidade_local: modalidadeLocal,
        observacoes: observacoesCliente.trim() || null
      };

      const itensCarrinhoCheck: ItemLoteConflitoClienteInput[] = (itensCarrinhoExistentes || [])
        .filter((it) => Boolean(it.agendamento?.data_agendamento && it.agendamento?.hora_inicio && it.agendamento?.hora_fim))
        .map((it) => ({
          produtoId: it.produtoId,
          produtoNome: it.produtoNome,
          profissionalId: it.agendamento!.profissional_id || null,
          profissionalNome: it.agendamento!.profissional_nome,
          modoAtendimento: it.agendamento!.modo_atendimento || 'individual',
          dataAgendamento: it.agendamento!.data_agendamento,
          horaInicio: it.agendamento!.hora_inicio,
          horaFim: it.agendamento!.hora_fim
        }));

      if (itensCarrinhoCheck.length > 0 || (lojaId && (clienteId || clienteWhatsapp))) {
        const resConflito = await agendamentoService.verificarConflitoHorarioCliente({
          lojaId,
          produtoId: produto.id,
          produtoNome: produto.nome,
          profissionalId: primeiraAlocada?.profissional_id || null,
          profissionalNome: dadosEquipe.profissional_nome,
          modoAtendimento: 'equipe',
          dataAgendamento: dataSelecionada,
          horaInicio: horarioIniEfetivo,
          horaFim: horarioFimEfetivo,
          clienteId,
          clienteWhatsapp,
          itensCarrinho: itensCarrinhoCheck,
        });
        if (resConflito.conflito) {
          if (resConflito.permiteConfirmacaoSimultanea && resConflito.detalhe) {
            setConflitoSimultaneoPendente({
              detalhe: resConflito.detalhe,
              dadosPendentes: dadosEquipe,
            });
            return;
          }
          alert(resConflito.mensagem || 'Conflito na agenda do cliente.');
          return;
        }
      }

      onConfirmarAgendamento(dadosEquipe);
      onClose();
      return;
    }

    if (!profissionalSelecionado) {
      alert('Selecione um profissional para o atendimento.');
      return;
    }
    if (!slotSelecionado) {
      alert('Selecione um horário disponível para o atendimento.');
      return;
    }

    const dadosInd: ItemAgendamentoInfo = {
      profissional_id: profissionalSelecionado.id,
      profissional_nome: profissionalSelecionado.nome_completo,
      modo_atendimento: 'individual',
      data_agendamento: dataSelecionada,
      data_evento: exigeDataEvento ? dataEvento : null,
      hora_evento: exigeDataEvento && horaEvento ? horaEvento : null,
      hora_inicio: slotSelecionado.hora_inicio,
      hora_fim: slotSelecionado.hora_fim,
      modalidade_local: modalidadeLocal,
      observacoes: observacoesCliente.trim() || null
    };

    const itensCarrinhoInd: ItemLoteConflitoClienteInput[] = (itensCarrinhoExistentes || [])
      .filter((it) => Boolean(it.agendamento?.data_agendamento && it.agendamento?.hora_inicio && it.agendamento?.hora_fim))
      .map((it) => ({
        produtoId: it.produtoId,
        produtoNome: it.produtoNome,
        profissionalId: it.agendamento!.profissional_id || null,
        profissionalNome: it.agendamento!.profissional_nome,
        modoAtendimento: it.agendamento!.modo_atendimento || 'individual',
        dataAgendamento: it.agendamento!.data_agendamento,
        horaInicio: it.agendamento!.hora_inicio,
        horaFim: it.agendamento!.hora_fim
      }));

    if (itensCarrinhoInd.length > 0 || (lojaId && (clienteId || clienteWhatsapp))) {
      const resConflitoInd = await agendamentoService.verificarConflitoHorarioCliente({
        lojaId,
        produtoId: produto.id,
        produtoNome: produto.nome,
        profissionalId: profissionalSelecionado.id,
        profissionalNome: profissionalSelecionado.nome_completo,
        modoAtendimento: 'individual',
        dataAgendamento: dataSelecionada,
        horaInicio: slotSelecionado.hora_inicio,
        horaFim: slotSelecionado.hora_fim,
        clienteId,
        clienteWhatsapp,
        itensCarrinho: itensCarrinhoInd,
      });
      if (resConflitoInd.conflito) {
        if (resConflitoInd.permiteConfirmacaoSimultanea && resConflitoInd.detalhe) {
          setConflitoSimultaneoPendente({
            detalhe: resConflitoInd.detalhe,
            dadosPendentes: dadosInd,
          });
          return;
        }
        alert(resConflitoInd.mensagem || 'Conflito na agenda do cliente.');
        return;
      }
    }

    onConfirmarAgendamento(dadosInd);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in">
      <div className={`w-full sm:max-w-xl max-h-[92vh] sm:rounded-3xl rounded-t-3xl border flex flex-col shadow-2xl overflow-hidden transition-all animate-in slide-in-from-bottom-6 sm:zoom-in-95 duration-200 ${
        isDark ? 'bg-[#0B0F17] border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
      }`}>
        
        {/* CABEÇALHO DO MODAL */}
        <div className={`p-4 sm:p-5 border-b shrink-0 flex items-center justify-between ${
          isDark ? 'border-slate-800/80 bg-slate-900/60' : 'border-slate-200 bg-slate-50'
        }`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="text-xs uppercase font-bold text-emerald-700 dark:text-emerald-400 tracking-wider block">
                Agendamento de Serviço
              </span>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-950 dark:text-white truncate">
                {produto.nome}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={`p-2 rounded-xl transition cursor-pointer ${
              isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* CORPO DO MODAL (ROLÁVEL) */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5">
          
          {/* PASSO 1: LOCAL DE PRESTAÇÃO */}
          {podeEscolherLocal ? (
            <div>
              <label className="text-sm sm:text-base font-bold uppercase text-slate-950 dark:text-white tracking-wide block mb-2">
                1. Onde você deseja o atendimento?
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalidadeLocal('loja')}
                  className={`p-3.5 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between ${
                    modalidadeLocal === 'loja'
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-900 dark:text-emerald-300 ring-2 ring-emerald-500/30'
                      : isDark
                      ? 'border-slate-800 bg-slate-900/60 hover:bg-slate-800 text-slate-200'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <Building2 className="w-5 h-5" />
                    {modalidadeLocal === 'loja' && <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
                  </div>
                  <span className="text-base font-bold block">Atendimento Presencial na Loja</span>
                  <span className="text-xs sm:text-sm text-slate-800 dark:text-slate-200">Atendimento no estabelecimento</span>
                </button>

                <button
                  type="button"
                  onClick={() => setModalidadeLocal('externo')}
                  className={`p-3.5 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between ${
                    modalidadeLocal === 'externo'
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-900 dark:text-emerald-300 ring-2 ring-emerald-500/30'
                      : isDark
                      ? 'border-slate-800 bg-slate-900/60 hover:bg-slate-800 text-slate-200'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <Home className="w-5 h-5" />
                    {modalidadeLocal === 'externo' && <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
                  </div>
                  <span className="text-base font-bold block">Atendimento em Domicílio</span>
                  <span className="text-xs sm:text-sm text-slate-800 dark:text-slate-200">No endereço de sua escolha</span>
                </button>
              </div>
            </div>
          ) : (
            <div className={`p-3.5 rounded-2xl border flex items-center gap-3 ${
              isDark ? 'bg-slate-900/50 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}>
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                {permiteLoja && !permiteDomicilio ? <Building2 className="w-5 h-5" /> : <Home className="w-5 h-5" />}
              </div>
              <div>
                <span className="text-base font-bold text-slate-950 dark:text-white block">
                  {permiteLoja && !permiteDomicilio
                    ? 'Atendimento exclusivamente presencial na loja'
                    : 'Atendimento exclusivamente em domicílio'}
                </span>
                <span className="text-sm text-slate-800 dark:text-slate-200 block">
                  {permiteLoja && !permiteDomicilio
                    ? 'Este serviço é realizado apenas em nosso endereço físico.'
                    : 'Este serviço é realizado no endereço informado por você.'}
                </span>
              </div>
            </div>
          )}

          {/* PASSO 2: SELEÇÃO DE PROFISSIONAL (OU INFORMATIVO DE EQUIPE AUTOMÁTICA) */}
          {ehModoEquipe ? (
            <div className={`p-4 rounded-2xl border flex items-start gap-3 ${
              isDark
                ? 'bg-emerald-500/10 border-emerald-500/30 text-slate-100'
                : 'bg-emerald-50 border-emerald-300 text-slate-950'
            }`}>
              <div className="w-9 h-9 rounded-xl bg-emerald-300 text-black border border-emerald-400 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <span className="text-sm sm:text-base font-extrabold uppercase tracking-wide text-slate-950 dark:text-white block">
                  Atendimento em Equipe Especializada
                </span>
                <p className="text-sm leading-relaxed text-slate-900 dark:text-slate-100">
                  {resumoMultiDias.ehMultiDias
                    ? 'Por se tratar de um combo especial em múltiplos dias / duração estendida, nossa equipe já pré-montará seu cronograma e confirmará todos os horários pelo WhatsApp antes de liberar o pagamento.'
                    : 'Atendimento em equipe especializada — nossa coordenação alocará os profissionais conforme o roteiro do combo. Basta escolher o dia e o horário de início desejado abaixo.'}
                </p>
                {resumoMultiDias.ehMultiDias && resumoMultiDias.dias.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {resumoMultiDias.dias.map((d) => (
                      <span
                        key={d.diasAnt}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-xs sm:text-sm font-semibold"
                      >
                        {d.rotulo}: <strong className="text-slate-950 dark:text-white">{d.duracaoMin} min</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div>
              <label className="text-sm sm:text-base font-bold uppercase text-slate-950 dark:text-white tracking-wide block mb-2">
                {passoProfissional}. Com qual profissional?
              </label>

            {carregandoProfissionais ? (
              <div className="py-6 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                <span>Carregando profissionais disponíveis...</span>
              </div>
            ) : profissionais.length === 0 ? (
              <div className="p-3.5 rounded-2xl border border-dashed border-amber-500/40 text-center text-xs text-amber-500">
                Nenhum colaborador com agenda aberta cadastrado para este serviço.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {profissionais.map((prof) => {
                  const isSel = profissionalSelecionado?.id === prof.id;
                  const iniciais = prof.nome_completo
                    .split(' ')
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
                      onClick={() => setProfissionalSelecionado(prof)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setProfissionalSelecionado(prof);
                        }
                      }}
                      className={`p-3 rounded-2xl border text-left transition cursor-pointer flex items-center gap-3 ${
                        isSel
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400 ring-2 ring-emerald-500/30'
                          : isDark
                          ? 'border-slate-800 bg-slate-900/60 hover:bg-slate-800 text-slate-300'
                          : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
                      }`}
                    >
                      <div className={`w-14 h-14 rounded-xl font-black text-sm flex items-center justify-center shrink-0 border overflow-hidden ${
                        isSel
                          ? 'bg-emerald-600 text-white border-emerald-500'
                          : isDark
                          ? 'bg-slate-800 border-slate-700 text-slate-300'
                          : 'bg-white border-slate-300 text-slate-700'
                      }`}>
                        {prof.url_foto ? (
                          <img
                            src={prof.url_foto}
                            alt={prof.nome_completo}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          iniciais
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-bold text-slate-950 dark:text-white truncate">
                            {prof.nome_completo}
                          </span>
                          {temCurriculoAprovado && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setProfissionalCurriculo(prof);
                              }}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                                isDark
                                  ? 'bg-slate-800 hover:bg-slate-700 text-emerald-300 border-slate-700'
                                  : 'bg-slate-200 hover:bg-slate-300 text-black border-slate-300'
                              }`}
                            >
                              <Info className="w-3 h-3" />
                              <span>Ver currículo</span>
                            </button>
                          )}
                        </div>
                        {prof.especialidade_cargo && (
                          <span className="text-xs text-slate-700 dark:text-slate-300 truncate block">
                            {prof.especialidade_cargo}
                          </span>
                        )}
                      </div>
                      {isSel && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}

          {/* PASSO 3: DATA DO EVENTO (SE EXIGIDA) + DATA DE INÍCIO LIVRE */}
          {exigeDataEvento && (
            <div className={`p-4 rounded-2xl border space-y-3 ${
              isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-sm sm:text-base font-bold uppercase tracking-wide text-slate-950 dark:text-white flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{`${passoData}A. Data do Evento (Obrigatória)`}</span>
                </label>
                {dataEvento && (
                  <span className={`text-sm font-extrabold ${isDark ? 'text-white' : 'text-slate-950'}`}>
                    {formatarDataPtBr(dataEvento)}
                    {horaEvento ? ` às ${horaEvento}` : ''}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-bold text-slate-900 dark:text-slate-100 block mb-1">
                    Qual é o dia do evento?
                  </label>
                  <input
                    type="date"
                    min={dataHojeStr}
                    value={dataEvento}
                    onChange={(e) => atualizarDataEvento(e.target.value)}
                    className={`w-full px-3 py-2 rounded-xl border text-base font-semibold focus:outline-none focus:border-emerald-500 ${
                      isDark
                        ? 'bg-slate-950 border-slate-700 text-white'
                        : 'bg-white border-slate-300 text-slate-950'
                    }`}
                  />
                </div>
                <div>
                  <label className="text-sm font-bold text-slate-900 dark:text-slate-100 block mb-1">
                    Horário do Evento (opcional)
                  </label>
                  <input
                    type="time"
                    value={horaEvento}
                    onChange={(e) => setHoraEvento(e.target.value)}
                    className={`w-full px-3 py-2 rounded-xl border text-base font-semibold focus:outline-none focus:border-emerald-500 ${
                      isDark
                        ? 'bg-slate-950 border-slate-700 text-white'
                        : 'bg-white border-slate-300 text-slate-950'
                    }`}
                  />
                </div>
              </div>

              {dataEvento && maiorAntecedenciaIdeal > 0 && (
                <div className={`p-3 rounded-xl border text-sm leading-relaxed flex items-start gap-2.5 ${
                  isDark
                    ? 'bg-slate-950/60 border-slate-800 text-slate-100'
                    : 'bg-white border-slate-200 text-slate-900'
                }`}>
                  <Info className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-1" />
                  <span>
                    <strong className="text-slate-950 dark:text-white">Orientação de prazo ideal:</strong> este serviço recomenda iniciar com{' '}
                    <strong className="text-slate-950 dark:text-white">
                      {maiorAntecedenciaIdeal} {maiorAntecedenciaIdeal === 1 ? 'dia' : 'dias'} de antecedência
                    </strong>{' '}
                    ({formatarDataPtBr(dataIdealInicio)}).{' '}
                    {dataIdealInicio < dataHojeStr
                      ? `Como o seu evento está mais próximo, pré-sugerimos iniciar a partir de hoje (${formatarDataPtBr(dataInicioSugerida)}), e você pode ajustar livremente abaixo.`
                      : 'Pré-sugerimos a data ideal abaixo, mas você tem total liberdade para escolher outra data de início.'}
                  </span>
                </div>
              )}
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
              <label className="text-sm sm:text-base font-bold uppercase tracking-wide text-slate-950 dark:text-white">
                {exigeDataEvento
                  ? `${passoData}B. Escolha livre da Data de Início`
                  : `${passoData}. Escolha o dia`}
              </label>
              <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                {formatarDataPtBr(dataSelecionada)}
              </span>
            </div>

            {exigeDataEvento && (
              <div className="mb-2.5">
                <input
                  type="date"
                  min={dataHojeStr}
                  max={dataEvento || undefined}
                  value={dataSelecionada}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (!v) return;
                    if (dataEvento && v > dataEvento) {
                      setDataSelecionada(dataEvento);
                    } else {
                      setDataSelecionada(v < dataHojeStr ? dataHojeStr : v);
                    }
                  }}
                  className={`w-full px-3 py-2 rounded-xl border text-base font-semibold focus:outline-none focus:border-emerald-500 ${
                    isDark
                      ? 'bg-slate-900 border-slate-700 text-white'
                      : 'bg-white border-slate-300 text-slate-950'
                  }`}
                />
              </div>
            )}

            {/* Carrossel de Dias */}
            <div
              ref={carouselRef}
              className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none snap-x"
            >
              {diasCarrossel
                .filter((diaItem) => !exigeDataEvento || !dataEvento || diaItem.iso <= dataEvento)
                .map((diaItem) => {
                const isSel = diaItem.iso === dataSelecionada;
                return (
                  <button
                    key={diaItem.iso}
                    type="button"
                    onClick={() => setDataSelecionada(diaItem.iso)}
                    className={`min-w-[66px] py-2.5 px-2 rounded-2xl border text-center transition cursor-pointer snap-start shrink-0 flex flex-col items-center justify-center ${
                      isSel
                        ? 'bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-600/20'
                        : isDark
                        ? 'bg-slate-900 border-slate-800 text-slate-200 hover:bg-slate-800'
                        : 'bg-slate-50 border-slate-200 text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <span className="text-xs font-bold opacity-90 block uppercase">
                      {diaItem.diaSemana}
                    </span>
                    <span className="text-base font-black my-0.5 block leading-tight">
                      {diaItem.diaNumero}
                    </span>
                    <span className="text-[11px] font-semibold opacity-80 block uppercase">
                      {diaItem.mes}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* PASSO 4: HORÁRIOS DISPONÍVEIS */}
          <div>
            <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
              <label className="text-sm sm:text-base font-bold uppercase text-slate-950 dark:text-white tracking-wide flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{ehModoEquipe ? `${passoHorario}. Horário de Início` : `${passoHorario}. Horário Disponível`}</span>
              </label>
              <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 text-right">
                {ehModoEquipe && resumoMultiDias.ehMultiDias ? (
                  <strong className={isDark ? 'text-white' : 'text-slate-950'}>
                    Cronograma Multi-Dias ({resumoMultiDias.totalDias} {resumoMultiDias.totalDias === 1 ? 'dia' : 'dias'} • {formatarHorasMin(resumoMultiDias.duracaoTotalReal)} no total)
                  </strong>
                ) : (
                  <>
                    ⏱️ Duração:{' '}
                    <strong className={isDark ? 'text-white' : 'text-slate-950'}>
                      {duracaoMinutos} min
                    </strong>
                  </>
                )}
              </span>
            </div>

            {exigeDataEvento && !dataEvento ? (
              <div className={`p-4 rounded-2xl border text-center text-xs font-semibold ${
                isDark
                  ? 'text-slate-200 bg-slate-800 border-slate-700'
                  : 'text-black bg-slate-50 border-slate-200'
              }`}>
                Informe a <strong>Data do Evento</strong> acima para visualizarmos os horários disponíveis.
              </div>
            ) : carregandoSlots ? (
              <div className="py-8 text-center text-xs text-slate-400 flex flex-col items-center justify-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-emerald-500" />
                <span>
                  {ehModoEquipe
                    ? 'Verificando disponibilidade automática da equipe...'
                    : 'Buscando horários livres com o profissional...'}
                </span>
              </div>
            ) : ehModoEquipe ? (
              (() => {
                const slotsEquipeValidos = slotsEquipe.filter((slot) => validarSlotEquipeCatalogo(slot) === null);
                return slotsEquipeValidos.length === 0 ? (
                <div className={`p-4 rounded-2xl border text-center text-xs font-semibold ${
                  isDark
                    ? 'text-slate-200 bg-slate-800 border border-slate-700'
                    : 'text-black bg-slate-100 border border-slate-300'
                }`}>
                  Nenhum horário disponível para equipe em {formatarDataPtBr(dataSelecionada)}. Selecione outro dia acima.
                </div>
              ) : (
                <div className="space-y-3">
                  <div className={`grid ${resumoMultiDias.ehMultiDias ? 'grid-cols-3 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3'} gap-2 max-h-52 overflow-y-auto p-1`}>
                    {slotsEquipeValidos.map((slot) => {
                      const isSel = slotEquipeSelecionado?.hora_inicio === slot.hora_inicio;
                      const ehSlotMultiDias = Boolean(slot.comboMultiDias || resumoMultiDias.ehMultiDias);
                      const slotInviavel = validarSlotEquipeCatalogo(slot) !== null;
                      const bloqueado =
                        slotInviavel ||
                        (!ehSlotMultiDias &&
                          !slot.disponivelCompleto &&
                          !permiteEscalonamentoGerencia &&
                          !produto.eh_combo);
                      return (
                        <button
                          key={slot.hora_inicio}
                          type="button"
                          disabled={bloqueado}
                          title={
                            slotInviavel
                              ? 'Horário insuficiente para a duração deste dia'
                              : undefined
                          }
                          onClick={() => {
                            if (!bloqueado) setSlotEquipeSelecionado(slot);
                          }}
                          className={`${ehSlotMultiDias ? 'py-2.5 px-3 text-sm font-bold' : 'py-2.5 px-2.5 text-xs font-bold'} rounded-xl border transition flex flex-col items-center justify-center ${
                            bloqueado
                              ? 'opacity-35 cursor-not-allowed bg-slate-100 dark:bg-slate-900/30 border-slate-300 dark:border-slate-800 text-slate-500 line-through'
                              : isSel
                              ? 'bg-emerald-300 text-black border-emerald-400 shadow-sm ring-2 ring-emerald-400/50 cursor-pointer'
                              : slot.disponivelCompleto || ehSlotMultiDias
                              ? isDark
                                ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-white cursor-pointer'
                                : 'bg-white hover:bg-emerald-50 border-slate-300 text-black cursor-pointer'
                              : isDark
                              ? 'bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/30 text-amber-300 cursor-pointer'
                              : 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-black cursor-pointer'
                          }`}
                        >
                          <span className={ehSlotMultiDias ? 'text-sm font-bold tabular-nums' : 'text-sm font-extrabold tabular-nums'}>
                            {slot.hora_inicio}
                          </span>
                          {!ehSlotMultiDias && (
                            <>
                              <span className="text-xs opacity-85">às {slot.hora_fim}</span>
                              <span className={`mt-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                                slot.disponivelCompleto
                                  ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                  : 'bg-amber-200 text-black border border-amber-400'
                              }`}>
                                {slot.disponivelCompleto
                                  ? 'Disponível'
                                  : 'Sob consulta / Escala'}
                              </span>
                            </>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {slotEquipeSelecionado && slotEquipeSelecionado.comboMultiDias && (
                    <div className="p-3.5 rounded-xl border border-emerald-300 dark:border-emerald-500/40 bg-white dark:bg-slate-900/80 text-slate-900 dark:text-slate-100 text-sm space-y-3 shadow-xs">
                      <div className="flex items-start gap-2.5">
                        <Calendar className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-1" />
                        <span className="text-sm font-semibold leading-relaxed text-slate-900 dark:text-slate-100">
                          Sua solicitação de combo multi-dias foi pré-montada. Nossa equipe revisará e confirmará os horários exatos de cada etapa pelo WhatsApp antes de liberar o pagamento.
                        </span>
                      </div>
                      <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-700">
                        {Array.from(
                          slotEquipeSelecionado.alocacoesSugeridas.reduce((acc, al) => {
                            const dt = al.data_execucao || dataSelecionada;
                            const lista = acc.get(dt) || [];
                            lista.push(al);
                            acc.set(dt, lista);
                            return acc;
                          }, new Map<string, typeof slotEquipeSelecionado.alocacoesSugeridas>())
                        )
                          .sort(([a], [b]) => a.localeCompare(b))
                          .map(([dt, etapasDia]) => (
                            <div
                              key={dt}
                              className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-2"
                            >
                              <div className="text-sm sm:text-base font-extrabold text-slate-950 dark:text-white">
                                📅 {formatarDataPtBr(dt)}
                              </div>
                              <div className="space-y-2">
                                {etapasDia.map((al) => (
                                  <div key={al.etapa_id} className="flex items-center justify-between gap-3">
                                    <span className="truncate text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100">
                                      • {al.nome_etapa}
                                    </span>
                                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                                      {al.hora_inicio}–{al.hora_fim}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}

                  {slotEquipeSelecionado && !slotEquipeSelecionado.disponivelCompleto && (
                    <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-black text-xs flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <span>
                        Este horário exige ajuste de escala da nossa equipe. Seu pedido será enviado para confirmação prioritária da gerência.
                      </span>
                    </div>
                  )}

                  {erroBloqueanteCatalogo && (
                    <div className="p-3.5 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-100 space-y-2">
                      <div className="flex items-start gap-2 text-xs sm:text-sm font-semibold leading-relaxed">
                        <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                        <span>
                          {erroBloqueanteCatalogo.ultimoInicioValidoFmt ? (
                            <>
                              Não é possível atender iniciando às <strong>{erroBloqueanteCatalogo.horaSelecionada}</strong>: este dia exige{' '}
                              <strong>{erroBloqueanteCatalogo.duracaoFormatada}</strong> e terminaria às{' '}
                              <strong>{erroBloqueanteCatalogo.horaFimPrevista}</strong>, ultrapassando {erroBloqueanteCatalogo.motivoTeto}. Selecione um horário até{' '}
                              <strong>{erroBloqueanteCatalogo.ultimoInicioValidoFmt}</strong>.
                            </>
                          ) : (
                            <>
                              A duração ({erroBloqueanteCatalogo.duracaoFormatada}) ultrapassa {erroBloqueanteCatalogo.motivoTeto}.
                            </>
                          )}
                        </span>
                      </div>
                      {primeiroSlotValidoCatalogo && (
                        <button
                          type="button"
                          onClick={() => setSlotEquipeSelecionado(primeiroSlotValidoCatalogo as SlotDisponibilidadeEquipe)}
                          className="px-3 py-1.5 rounded-xl text-xs font-bold border border-rose-400 dark:border-rose-500/50 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-rose-100 dark:hover:bg-slate-700 transition cursor-pointer"
                        >
                          Selecionar {primeiroSlotValidoCatalogo.hora_inicio}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
              })()
            ) : slots.length === 0 ? (
              <div className={`p-4 rounded-2xl border text-center text-xs font-semibold ${
                isDark
                  ? 'text-slate-200 bg-slate-800 border border-slate-700'
                  : 'text-slate-800 bg-slate-100 border border-slate-300'
              }`}>
                Nenhum horário livre para este profissional em {formatarDataPtBr(dataSelecionada)}. Selecione outro dia acima.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto p-1">
                  {slots.map((slot) => {
                    const isSel = slotSelecionado?.hora_inicio === slot.hora_inicio;
                    const slotInviavel =
                      timeStringToMinutesCatalogo(slot.hora_inicio) >
                      limitePrincipalCatalogo.ultimoInicioPrincipal;
                    const desabilitado = !slot.disponivel || slotInviavel;
                    return (
                      <button
                        key={slot.hora_inicio}
                        type="button"
                        disabled={desabilitado}
                        onClick={() => {
                          if (!desabilitado) setSlotSelecionado(slot);
                        }}
                        className={`py-2 px-2 rounded-xl border text-xs font-bold transition flex flex-col items-center justify-center ${
                          desabilitado
                            ? 'opacity-30 cursor-not-allowed bg-slate-900/30 border-slate-800 text-slate-500 line-through'
                            : isSel
                            ? 'bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-600/20 cursor-pointer'
                            : isDark
                            ? 'bg-slate-900 hover:bg-slate-850 border-slate-800 text-slate-200 cursor-pointer'
                            : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800 cursor-pointer'
                        }`}
                        title={
                          slotInviavel
                            ? 'Horário insuficiente para a duração deste dia'
                            : slot.motivo_indisponibilidade
                        }
                      >
                        <span className="text-sm font-extrabold tabular-nums">{slot.hora_inicio}</span>
                        <span className="text-xs opacity-85">às {slot.hora_fim}</span>
                      </button>
                    );
                  })}
                </div>

                {erroBloqueanteCatalogo && (
                  <div className="p-3.5 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-100 space-y-2">
                    <div className="flex items-start gap-2 text-xs sm:text-sm font-semibold leading-relaxed">
                      <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <span>
                        {erroBloqueanteCatalogo.ultimoInicioValidoFmt ? (
                          <>
                            Não é possível atender iniciando às <strong>{erroBloqueanteCatalogo.horaSelecionada}</strong>: este dia exige{' '}
                            <strong>{erroBloqueanteCatalogo.duracaoFormatada}</strong> e terminaria às{' '}
                            <strong>{erroBloqueanteCatalogo.horaFimPrevista}</strong>, ultrapassando {erroBloqueanteCatalogo.motivoTeto}. Selecione um horário até{' '}
                            <strong>{erroBloqueanteCatalogo.ultimoInicioValidoFmt}</strong>.
                          </>
                        ) : (
                          <>
                            A duração ({erroBloqueanteCatalogo.duracaoFormatada}) ultrapassa {erroBloqueanteCatalogo.motivoTeto}.
                          </>
                        )}
                      </span>
                    </div>
                    {primeiroSlotValidoCatalogo && (
                      <button
                        type="button"
                        onClick={() => setSlotSelecionado(primeiroSlotValidoCatalogo as SlotHorarioDisponivel)}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold border border-rose-400 dark:border-rose-500/50 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-rose-100 dark:hover:bg-slate-700 transition cursor-pointer"
                      >
                        Selecionar {primeiroSlotValidoCatalogo.hora_inicio}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* OBSERVAÇÕES PARA O ATENDIMENTO */}
          <div>
            <label className="text-sm sm:text-base font-bold uppercase text-slate-950 dark:text-white tracking-wide block mb-1.5">
              Observações ou Preferências (opcional)
            </label>
            <textarea
              rows={2}
              placeholder="Ex: Preferência de corte, modelo do equipamento ou detalhe para o profissional..."
              value={observacoesCliente}
              onChange={(e) => setObservacoesCliente(e.target.value)}
              className={`w-full px-3.5 py-2.5 rounded-2xl border text-sm focus:outline-none focus:border-emerald-500 resize-none ${
                isDark ? 'bg-slate-900 border-slate-800 text-white placeholder-slate-400' : 'bg-slate-50 border-slate-200 text-slate-950 placeholder-slate-500'
              }`}
            />
          </div>

        </div>

        {/* RODAPÉ COM RESUMO & CONFIRMAÇÃO */}
        <div className={`p-4 sm:p-5 border-t shrink-0 flex flex-col gap-2.5 ${
          isDark ? 'border-slate-800 bg-[#0F172A]' : 'border-slate-200 bg-white'
        }`}>
          {ehModoEquipe && slotEquipeSelecionado ? (
            <div className="flex items-center justify-between gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <span className="truncate">
                📅 {formatarDataPtBr(dataSelecionada)} às {slotEquipeSelecionado.hora_inicio} • {slotEquipeSelecionado.disponivelCompleto ? 'Equipe Especializada' : 'Confirmação prioritária da gerência'}
              </span>
              <span className="text-sm font-extrabold text-emerald-700 dark:text-emerald-400 shrink-0">
                {modalidadeLocal === 'loja' ? 'Na Loja' : 'A Domicílio'}
              </span>
            </div>
          ) : slotSelecionado && profissionalSelecionado && (
            <div className="flex items-center justify-between gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <span className="truncate">
                📅 {formatarDataPtBr(dataSelecionada)} às {slotSelecionado.hora_inicio} • {profissionalSelecionado.nome_completo}
              </span>
              <span className="text-sm font-extrabold text-emerald-700 dark:text-emerald-400 shrink-0">
                {modalidadeLocal === 'loja' ? 'Na Loja' : 'A Domicílio'}
              </span>
            </div>
          )}

          <button
            type="button"
            disabled={
              Boolean(erroBloqueanteCatalogo) ||
              (exigeDataEvento && (!dataEvento || dataSelecionada > dataEvento)) ||
              (ehModoEquipe ? !slotEquipeSelecionado : (!slotSelecionado || !profissionalSelecionado))
            }
            onClick={handleConfirmar}
            className={`w-full py-3.5 rounded-2xl font-extrabold text-base uppercase tracking-wide flex items-center justify-center gap-2 transition shadow-sm active:scale-98 ${
              Boolean(erroBloqueanteCatalogo) ||
              (exigeDataEvento && (!dataEvento || dataSelecionada > dataEvento)) ||
              (ehModoEquipe ? !slotEquipeSelecionado : (!slotSelecionado || !profissionalSelecionado))
                ? 'bg-slate-200 text-slate-500 border border-slate-300 cursor-not-allowed opacity-50 dark:bg-slate-800 dark:border-slate-700'
                : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 cursor-pointer'
            }`}
          >
            <CheckCircle2 className="w-5 h-5" />
            <span>
              {ehModoEquipe &&
              slotEquipeSelecionado &&
              !slotEquipeSelecionado.disponivelCompleto &&
              !slotEquipeSelecionado.comboMultiDias &&
              !resumoMultiDias.ehMultiDias
                ? 'Solicitar Horário à Gerência'
                : 'Confirmar e Agendar Horário'}
            </span>
          </button>
        </div>

      </div>

      <ModalMiniCurriculoProfissional
        isOpen={Boolean(profissionalCurriculo)}
        onClose={() => setProfissionalCurriculo(null)}
        profissional={profissionalCurriculo}
        onSelecionar={(prof) => setProfissionalSelecionado(prof)}
      />

      {/* Submodal: Confirmação de Atendimento Simultâneo */}
      {conflitoSimultaneoPendente && (
        <div
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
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
                  <AlertTriangle className="w-5 h-5" />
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
                <X className="w-4 h-4" />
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
                  onConfirmarAgendamento({ ...dadosPendentes, atendimentoSimultaneoConfirmado: true });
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
    </div>
  );
};
