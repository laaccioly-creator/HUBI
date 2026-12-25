import React, { useState, useEffect, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Trash2,
  Phone,
  MessageCircle,
  Search,
  Plus,
  Minus,
  Check,
  X,
  FileText,
  Clock,
  DollarSign,
  Receipt,
  User,
  AlertCircle,
  Calendar,
  Lock,
  ArrowRight,
  CreditCard,
  Banknote,
  Zap,
  BookOpen,
  Save,
  Loader2
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { usePermissions } from '../hooks/usePermissions';
import { useRegisterOverlay } from '../hooks/useRegisterOverlay';
import { Cliente, CicloCaderneta, Pedido, MovimentacaoSaldoCliente, TabelaPreco } from '../types';
import { extrairEnderecoEstruturado } from './ModalNovoCliente';
import { obterDataOperacao, obterDataOperacaoISO, obterDataOperacaoYMD } from '../utils/dataOperacao';
import { caixaService } from '../services/caixaService';
import { useFeedbackModal } from '../contexts/FeedbackContext';
import { ModalHistoricoFiadoCliente } from './ModalHistoricoFiadoCliente';
import { ModalExtratoCadernetaCliente } from './ModalExtratoCadernetaCliente';
import { obterInfoVencimentoFiado } from '../utils/statusPedidoUtils';
import { normalizarTelefoneComDDI } from '../utils/formatters';
import { formatarDataLocal, formatarHoraLocal, obterDataLocalYYYYMMDD } from '../utils/dateTime';
import { CadernetaService } from '../services/cadernetaService';
import {
  cadernetaVenceNaData,
  DIAS_SEMANA_CADERNETA,
  obterConfigCicloCliente,
  sugerirSegundoDiaQuinzenal
} from '../utils/cadernetaCiclo';
import {
  montarMensagemLembreteCaderneta,
  montarMensagemLembreteFiado,
  RegistroLembreteVencimentoHoje,
  whatsappWalletService
} from '../services/whatsappWalletService';

interface ClientePerfilMobileProps {
  cliente: Cliente;
  onVoltar: () => void;
  onClienteAtualizado: (cliente: Cliente) => void;
  onClienteExcluido?: (clienteId: string) => void;
}

type TabCliente = 'dados' | 'vendas' | 'pedidos' | 'conta';

export const ClientePerfilMobile: React.FC<ClientePerfilMobileProps> = ({
  cliente,
  onVoltar,
  onClienteAtualizado,
  onClienteExcluido
}) => {
  const { loja, usuario } = useAuth();
  const { isDark } = useTheme();
  const permissions = usePermissions();
  const { confirmar, mostrarSucesso, mostrarErro, mostrarAviso } = useFeedbackModal();

  const [abaAtiva, setAbaAtiva] = useState<TabCliente>('dados');
  const [salvando, setSalvando] = useState<boolean>(false);

  // Estados de formulário da aba DADOS
  const [nome, setNome] = useState(cliente.nome || '');
  const [whatsapp, setWhatsapp] = useState(cliente.whatsapp || cliente.telefone || '');
  const endExtraido = (!cliente.endereco_logradouro && !cliente.endereco_cidade && cliente.endereco_principal)
    ? extrairEnderecoEstruturado(cliente.endereco_principal)
    : null;

  const [enderecoLogradouro, setEnderecoLogradouro] = useState(cliente.endereco_logradouro || endExtraido?.rua || cliente.endereco_principal || '');
  const [enderecoNumero, setEnderecoNumero] = useState(cliente.endereco_numero || endExtraido?.numero || '');
  const [enderecoComplemento, setEnderecoComplemento] = useState(cliente.endereco_complemento || endExtraido?.complemento || '');
  const [enderecoBairro, setEnderecoBairro] = useState(cliente.endereco_bairro || endExtraido?.bairro || '');
  const [enderecoCidade, setEnderecoCidade] = useState(cliente.endereco_cidade || endExtraido?.cidade || '');
  const [enderecoEstado, setEnderecoEstado] = useState(cliente.endereco_estado || endExtraido?.estado || '');
  const [enderecoCep, setEnderecoCep] = useState(cliente.endereco_cep || endExtraido?.cep || '');
  const [carregandoCep, setCarregandoCep] = useState<boolean>(false);
  
  // Opcionais (TELA14)
  const [mostrarOpcionais, setMostrarOpcionais] = useState<boolean>(false);
  const [mostrarModalEndereco, setMostrarModalEndereco] = useState<boolean>(false);
  const [dataAniversario, setDataAniversario] = useState(cliente.data_aniversario || '');
  const [telefone, setTelefone] = useState(cliente.telefone2 || '');
  const [numeroDocumento, setNumeroDocumento] = useState(cliente.numero_documento || '');
  const [observacoes, setObservacoes] = useState(cliente.observacoes || '');
  const [ativo, setAtivo] = useState<boolean>((cliente as any).ativo !== false);
  const [tabelaPreco, setTabelaPreco] = useState<TabelaPreco>((cliente.tabela_preco_padrao as TabelaPreco) || 'varejo');

  const cadernetaAtivaLoja = Boolean(
    loja?.caderneta_ativa ??
    loja?.configuracoes_extras?.pagamentos?.caderneta_ativa
  );

  const fiadoAtivoLoja = !cadernetaAtivaLoja && (
    (loja?.configuracoes_extras?.pagamentos?.permitir_fiado ?? true) !== false
  );

  const [permiteFiado, setPermiteFiado] = useState(fiadoAtivoLoja && Boolean(cliente.permite_fiado));
  const [limiteCredito, setLimiteCredito] = useState(
    cliente.limite_credito !== undefined && cliente.limite_credito !== null && Number(cliente.limite_credito) > 0
      ? String(cliente.limite_credito)
      : ''
  );
  const [permiteCaderneta, setPermiteCaderneta] = useState<boolean>(cadernetaAtivaLoja && Boolean(cliente.permite_caderneta));
  const [limiteCaderneta, setLimiteCaderneta] = useState<string>(
    cliente.limite_caderneta !== undefined && cliente.limite_caderneta !== null && Number(cliente.limite_caderneta) > 0
      ? String(cliente.limite_caderneta)
      : ''
  );
  const cfgCicloInicial = obterConfigCicloCliente(cliente, loja);
  const [cicloCaderneta, setCicloCaderneta] = useState<CicloCaderneta>(cfgCicloInicial.ciclo);
  const [diaVencimentoCaderneta, setDiaVencimentoCaderneta] = useState<string>(
    String(cfgCicloInicial.diaVencimento1)
  );
  const [diaSemanaCaderneta, setDiaSemanaCaderneta] = useState<number>(cfgCicloInicial.diaSemana);
  const [diaVencimento2Caderneta, setDiaVencimento2Caderneta] = useState<string>(
    String(cfgCicloInicial.diaVencimento2)
  );
  const [saldoDevedorCaderneta, setSaldoDevedorCaderneta] = useState<number>(
    Number(cliente.saldo_devedor_caderneta || 0)
  );
  const [modalExtratoCadernetaAberto, setModalExtratoCadernetaAberto] = useState<boolean>(false);

  const [snapshotInicial, setSnapshotInicial] = useState<string>(() =>
    JSON.stringify({
      nome: cliente.nome || '',
      whatsapp: cliente.whatsapp || cliente.telefone || '',
      enderecoLogradouro: cliente.endereco_logradouro || endExtraido?.rua || cliente.endereco_principal || '',
      enderecoNumero: cliente.endereco_numero || endExtraido?.numero || '',
      enderecoComplemento: cliente.endereco_complemento || endExtraido?.complemento || '',
      enderecoBairro: cliente.endereco_bairro || endExtraido?.bairro || '',
      enderecoCidade: cliente.endereco_cidade || endExtraido?.cidade || '',
      enderecoEstado: cliente.endereco_estado || endExtraido?.estado || '',
      enderecoCep: cliente.endereco_cep || endExtraido?.cep || '',
      dataAniversario: cliente.data_aniversario || '',
      telefone: cliente.telefone2 || '',
      numeroDocumento: cliente.numero_documento || '',
      observacoes: cliente.observacoes || '',
      ativo: (cliente as any).ativo !== false,
      tabelaPreco: (cliente.tabela_preco_padrao as TabelaPreco) || 'varejo',
      permiteFiado: Boolean(cliente.permite_fiado),
      limiteCredito: cliente.limite_credito !== undefined && cliente.limite_credito !== null && Number(cliente.limite_credito) > 0
        ? String(cliente.limite_credito)
        : '',
      permiteCaderneta: Boolean(cliente.permite_caderneta),
      limiteCaderneta: cliente.permite_caderneta
        ? (cliente.limite_caderneta !== undefined && cliente.limite_caderneta !== null && Number(cliente.limite_caderneta) > 0
          ? String(cliente.limite_caderneta)
          : '')
        : '',
      cicloCaderneta: cliente.permite_caderneta ? cfgCicloInicial.ciclo : 'mensal',
      diaVencimentoCaderneta: cliente.permite_caderneta
        ? String(cfgCicloInicial.diaVencimento1)
        : '',
      diaSemanaCaderneta: cliente.permite_caderneta ? cfgCicloInicial.diaSemana : 5,
      diaVencimento2Caderneta: cliente.permite_caderneta
        ? String(cfgCicloInicial.diaVencimento2)
        : ''
    })
  );

  const snapshotAtual = useMemo(() => {
    return JSON.stringify({
      nome,
      whatsapp,
      enderecoLogradouro,
      enderecoNumero,
      enderecoComplemento,
      enderecoBairro,
      enderecoCidade,
      enderecoEstado,
      enderecoCep,
      dataAniversario,
      telefone,
      numeroDocumento,
      observacoes,
      ativo,
      tabelaPreco,
      permiteFiado,
      limiteCredito: permiteFiado ? limiteCredito : '',
      permiteCaderneta,
      limiteCaderneta: permiteCaderneta ? limiteCaderneta : '',
      cicloCaderneta: permiteCaderneta ? cicloCaderneta : 'mensal',
      diaVencimentoCaderneta: permiteCaderneta ? diaVencimentoCaderneta : '',
      diaSemanaCaderneta: permiteCaderneta ? diaSemanaCaderneta : 5,
      diaVencimento2Caderneta: permiteCaderneta ? diaVencimento2Caderneta : ''
    });
  }, [
    nome,
    whatsapp,
    enderecoLogradouro,
    enderecoNumero,
    enderecoComplemento,
    enderecoBairro,
    enderecoCidade,
    enderecoEstado,
    enderecoCep,
    dataAniversario,
    telefone,
    numeroDocumento,
    observacoes,
    ativo,
    tabelaPreco,
    permiteFiado,
    limiteCredito,
    permiteCaderneta,
    limiteCaderneta,
    cicloCaderneta,
    diaVencimentoCaderneta,
    diaSemanaCaderneta,
    diaVencimento2Caderneta
  ]);

  const temAlteracoesForm = snapshotAtual !== snapshotInicial;

  const handleVoltar = () => {
    if (temAlteracoesForm) {
      confirmar({
        titulo: 'Descartar Alterações?',
        mensagem: 'Você tem alterações não salvas no perfil deste cliente. Deseja sair e descartar as alterações?',
        textoConfirmar: 'Descartar e Sair',
        textoCancelar: 'Continuar Editando',
        onConfirmar: () => onVoltar()
      });
    } else {
      onVoltar();
    }
  };

  // Estados da aba VENDAS e PEDIDOS
  const [pedidosCliente, setPedidosCliente] = useState<Pedido[]>([]);
  const [carregandoPedidos, setCarregandoPedidos] = useState<boolean>(false);
  const [buscaVendas, setBuscaVendas] = useState<string>('');
  const [buscaPedidos, setBuscaPedidos] = useState<string>('');
  const [modalHistoricoFiadoAberto, setModalHistoricoFiadoAberto] = useState<boolean>(false);

  // Estados da aba CONTA / CRÉDITOS (TELA13)
  const [saldoCredito, setSaldoCredito] = useState<number>(Number(cliente.saldo_credito || 0));
  const [saldoDevedorFiado, setSaldoDevedorFiado] = useState<number>(Number(cliente.saldo_devedor_fiado || 0));
  const [lembreteHoje, setLembreteHoje] = useState<RegistroLembreteVencimentoHoje | null>(null);
  const [modalQuitarFiado, setModalQuitarFiado] = useState<boolean>(false);
  const [valorQuitarStr, setValorQuitarStr] = useState<string>('');
  const [formaQuitar, setFormaQuitar] = useState<string>('dinheiro');
  const [obsQuitar, setObsQuitar] = useState<string>('');
  const [processandoQuitar, setProcessandoQuitar] = useState<boolean>(false);

  const [modalAjusteSaldo, setModalAjusteSaldo] = useState<boolean>(false);
  const [etapaAjuste, setEtapaAjuste] = useState<'valor' | 'observacao'>('valor');
  const [tipoAjuste, setTipoAjuste] = useState<'adicionar' | 'subtrair'>('adicionar');
  const [valorAjusteStr, setValorAjusteStr] = useState<string>('');
  const [observacaoAjuste, setObservacaoAjuste] = useState<string>('');
  const [processandoAjuste, setProcessandoAjuste] = useState<boolean>(false);

  const handleConfirmarQuitarFiado = async () => {
    if (!cliente.id || !loja?.id) return;
    const valorNum = parseFloat(valorQuitarStr.replace(',', '.')) || 0;
    if (valorNum <= 0) {
      mostrarAviso('Informe um valor válido para abater.');
      return;
    }

    try {
      setProcessandoQuitar(true);
      const novoSaldo = Math.max(0, Number(saldoDevedorFiado) - valorNum);
      const novoLimite = Number(cliente.limite_credito || 0) + valorNum;

      // 1. Atualiza na tabela clientes (saldo devedor E devolve limite de crédito)
      const { error: errCli } = await supabase
        .from('clientes')
        .update({
          saldo_devedor_fiado: novoSaldo,
          limite_credito: novoLimite
        })
        .eq('id', cliente.id)
        .eq('loja_id', loja.id);

      if (errCli) throw errCli;

      // 2. Insere na tabela transacoes_financeiras
      const dataIsoOp = obterDataOperacaoISO();
      const dataYmdOp = obterDataOperacaoYMD();
      try {
        await supabase.from('transacoes_financeiras').insert([{
          loja_id: loja.id,
          tipo: 'ENTRADA',
          categoria: 'Recuperação de Crédito / Fiado',
          descricao: `Quitação Fiado: ${nome || cliente.nome}`,
          valor: valorNum,
          forma_pagamento: formaQuitar,
          status: 'pago',
          data_vencimento: dataYmdOp,
          data_pagamento: dataIsoOp,
          observacoes: `Abatimento fiado. ${obsQuitar}`.trim()
        }]);
      } catch (errFin) {
        console.warn('Aviso ao registrar transação financeira da quitação:', errFin);
      }

      // 3. REGRA DE CAIXA: Registrar na sessão de caixa ativa
      try {
        await caixaService.registrarVendaPedido({
          lojaId: loja.id,
          pedido: {
            id: 'quit_fiado_' + Date.now(),
            numero_pedido: 888888,
            valor_total: valorNum
          } as any,
          pagamentos: [{
            forma_nome: formaQuitar,
            forma_tipo: formaQuitar,
            valor: valorNum
          }],
          usuarioId: usuario?.id || '',
          dataPagamentoIso: dataIsoOp
        });
      } catch (errCaixa) {
        console.warn('Aviso ao registrar quitação no caixa:', errCaixa);
      }

      setSaldoDevedorFiado(novoSaldo);
      setModalQuitarFiado(false);
      setValorQuitarStr('');
      setObsQuitar('');
      onClienteAtualizado({
        ...cliente,
        saldo_devedor_fiado: novoSaldo,
        limite_credito: novoLimite
      });
      mostrarSucesso(`Abatimento de R$ ${valorNum.toFixed(2)} realizado com sucesso! Limite de crédito restabelecido.`);
    } catch (err: any) {
      console.error('Erro ao quitar fiado:', err);
      mostrarErro('Não foi possível registrar o abatimento de fiado.');
    } finally {
      setProcessandoQuitar(false);
    }
  };

  // Extrato de Movimentações
  const [modalExtrato, setModalExtrato] = useState<boolean>(false);
  const [movimentacoes, setMovimentacoes] = useState<MovimentacaoSaldoCliente[]>([]);
  const [carregandoExtrato, setCarregandoExtrato] = useState<boolean>(false);

  useRegisterOverlay(modalAjusteSaldo, () => setModalAjusteSaldo(false), 'modal-ajuste-saldo-cliente-mobile', 'modal');
  useRegisterOverlay(modalExtrato, () => setModalExtrato(false), 'modal-extrato-creditos-cliente-mobile', 'modal');
  useRegisterOverlay(modalQuitarFiado, () => setModalQuitarFiado(false), 'modal-quitar-fiado-cliente-mobile', 'modal');
  useRegisterOverlay(mostrarModalEndereco, () => setMostrarModalEndereco(false), 'modal-endereco-cliente-mobile', 'modal');

  useEffect(() => {
    if (!loja?.id || !cliente.id) return;
    CadernetaService.obterResumoCliente(loja.id, cliente.id)
      .then((resumo) => {
        if (resumo) {
          setSaldoDevedorCaderneta(Number(resumo.saldoDevedor || 0));
        }
      })
      .catch(() => {});
  }, [loja?.id, cliente.id]);

  const consultarCepModal = async (cepValor: string) => {
    const cepLimpo = cepValor.replace(/\D/g, '');
    if (cepLimpo.length !== 8) return;
    try {
      setCarregandoCep(true);
      const res = await fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`);
      const data = await res.json();
      if (!data.erro) {
        if (data.logradouro) setEnderecoLogradouro(data.logradouro);
        if (data.bairro) setEnderecoBairro(data.bairro);
        if (data.localidade) setEnderecoCidade(data.localidade);
        if (data.uf) setEnderecoEstado(data.uf.toUpperCase());
      }
    } catch {
      // ignora erro de rede do ViaCEP
    } finally {
      setCarregandoCep(false);
    }
  };

  // Carregar pedidos do cliente ao montar
  const carregarPedidos = async () => {
    if (!cliente.id || !loja?.id) return;
    try {
      setCarregandoPedidos(true);
      const { data } = await supabase
        .from('pedidos')
        .select(`
          *,
          itens:itens_pedido(*),
          itens_pedido(*),
          pagamentos:pagamentos_pedido(
            *,
            forma_pagamento:formas_pagamento(*)
          )
        `)
        .eq('cliente_id', cliente.id)
        .eq('loja_id', loja.id)
        .order('data_venda', { ascending: false });
      if (data) setPedidosCliente(data);
    } catch (err) {
      console.warn('Erro ao carregar pedidos do cliente:', err);
    } finally {
      setCarregandoPedidos(false);
    }
  };

  useEffect(() => {
    carregarPedidos();
    if (cliente.id && loja?.id) {
      const hojeYmd = obterDataOperacaoYMD();
      void whatsappWalletService
        .obterLembretesVencimentoEnviadosHoje(loja.id, hojeYmd)
        .then((mapa) => {
          setLembreteHoje(mapa[cliente.id] || null);
        });
    }
  }, [cliente.id, loja?.id]);

  const fiadoVencendoHojeInfo = useMemo(() => {
    const hojeYmd = obterDataOperacaoYMD();
    let valor = 0;
    const numerosPedidos: number[] = [];
    for (const p of pedidosCliente) {
      if (p.status === 'cancelado' || p.fiado_quitado) continue;
      const stPag = String(p.status_pagamento || '').toLowerCase();
      const saldo = Number(p.saldo_devedor ?? 0);
      const vencYmd = p.data_vencimento_fiado ? String(p.data_vencimento_fiado).slice(0, 10) : '';
      if ((stPag === 'fiado' || saldo > 0) && saldo > 0 && vencYmd === hojeYmd) {
        valor += saldo;
        if (p.numero_pedido) numerosPedidos.push(Number(p.numero_pedido));
      }
    }
    return { venceHoje: valor > 0, valor, numerosPedidos };
  }, [pedidosCliente]);

  const handleEnviarLembreteManualCliente = async (
    tipoCredito: 'caderneta' | 'fiado',
    valorCobrado: number,
    numerosPedidos: number[] = []
  ) => {
    if (!loja?.id || !cliente.id) return;
    const fone = cliente.whatsapp || cliente.telefone || whatsapp || '';
    if (!fone) {
      mostrarAviso('Este cliente não possui WhatsApp ou telefone cadastrado.');
      return;
    }

    const dataOp = obterDataOperacao();
    const hojeYmd = obterDataOperacaoYMD();
    const dataHojeBR = formatarDataLocal(dataOp, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });

    const mensagem =
      tipoCredito === 'caderneta'
        ? montarMensagemLembreteCaderneta({
            nomeCliente: cliente.nome,
            dataHojeBR,
            nomeLoja: loja.nome_fantasia,
            valor: valorCobrado,
          })
        : montarMensagemLembreteFiado({
            nomeCliente: cliente.nome,
            dataHojeBR,
            numerosPedidos,
            nomeLoja: loja.nome_fantasia,
            valor: valorCobrado,
          });

    const link = whatsappWalletService.construirLinkManualWhatsApp(fone, mensagem);
    window.open(link, '_blank', 'noopener,noreferrer');

    await whatsappWalletService.registrarLembreteManualEnviado({
      lojaId: loja.id,
      clienteId: cliente.id,
      tipoCredito,
      dataVencimentoYmd: hojeYmd,
      valorCobrado,
    });

    setLembreteHoje({
      clienteId: cliente.id,
      tipoCredito,
      dataVencimento: hojeYmd,
      valorCobrado,
      modoEnvio: 'manual_link',
      enviadoEm: new Date().toISOString(),
    });
  };

  // Carregar extrato de créditos
  const carregarExtratoCreditos = async () => {
    if (!cliente.id || !loja?.id) return;
    try {
      setCarregandoExtrato(true);
      const { data, error } = await supabase
        .from('movimentacoes_saldo_cliente')
        .select('*')
        .eq('cliente_id', cliente.id)
        .eq('loja_id', loja.id)
        .order('criado_em', { ascending: false });
      if (!error && data) {
        setMovimentacoes(data);
      }
    } catch (err) {
      console.warn('Extrato de movimentações não pôde ser carregado:', err);
    } finally {
      setCarregandoExtrato(false);
    }
  };

  // Salvar Dados do Cliente
  const handleSalvarDados = async () => {
    if (!nome.trim()) {
      mostrarAviso('Informe o nome do cliente.');
      return;
    }

    try {
      setSalvando(true);
      const limiteNum = (fiadoAtivoLoja && permiteFiado) ? (parseFloat(limiteCredito.replace(',', '.')) || 0) : 0;
      const limiteCadNum = (cadernetaAtivaLoja && permiteCaderneta) ? (parseFloat(limiteCaderneta.replace(',', '.')) || 0) : 0;
      const diaVencCadNum = (cadernetaAtivaLoja && permiteCaderneta && cicloCaderneta !== 'semanal')
        ? Math.min(31, Math.max(1, parseInt(diaVencimentoCaderneta, 10) || 10))
        : null;
      const diaVenc2CadNum = (cadernetaAtivaLoja && permiteCaderneta && cicloCaderneta === 'quinzenal')
        ? Math.min(31, Math.max(1, parseInt(diaVencimento2Caderneta, 10) || 25))
        : null;
      const whatsNorm = normalizarTelefoneComDDI(whatsapp.trim());
      const tel2Norm = normalizarTelefoneComDDI(telefone.trim());
      const payload: Record<string, any> = {
        nome: nome.trim(),
        whatsapp: whatsNorm || whatsapp.trim(),
        telefone: whatsNorm || whatsapp.trim(),
        telefone2: tel2Norm || telefone.trim(),
        email: cliente.email || null,
        numero_documento: numeroDocumento.trim() || null,
        data_aniversario: dataAniversario || null,
        observacoes: observacoes.trim() || null,
        ativo,
        tabela_preco_padrao: tabelaPreco,
        permite_fiado: fiadoAtivoLoja ? permiteFiado : false,
        limite_credito: limiteNum,
        permite_caderneta: cadernetaAtivaLoja ? permiteCaderneta : false,
        limite_caderneta: limiteCadNum,
        ciclo_caderneta: (cadernetaAtivaLoja && permiteCaderneta) ? cicloCaderneta : null,
        dia_semana_caderneta: (cadernetaAtivaLoja && permiteCaderneta && cicloCaderneta === 'semanal') ? diaSemanaCaderneta : null,
        dia_vencimento_caderneta: diaVencCadNum,
        dia_vencimento_2_caderneta: diaVenc2CadNum,
        endereco_logradouro: enderecoLogradouro.trim() || null,
        endereco_numero: enderecoNumero.trim() || null,
        endereco_complemento: enderecoComplemento.trim() || null,
        endereco_bairro: enderecoBairro.trim() || null,
        endereco_cidade: enderecoCidade.trim() || null,
        endereco_estado: enderecoEstado.trim() || null,
        endereco_cep: enderecoCep.trim() || null,
        endereco_principal: `${enderecoLogradouro} ${enderecoNumero} ${enderecoComplemento} ${enderecoBairro}`.replace(/\s+/g, ' ').trim() || null
      };

      let { data, error } = await supabase
        .from('clientes')
        .update(payload)
        .eq('id', cliente.id)
        .eq('loja_id', loja?.id || cliente.loja_id)
        .select()
        .single();

      if (
        error &&
        (error.code === '42703' || error.code === 'PGRST204' || error.message?.includes('column')) &&
        (error.message?.includes('ciclo_caderneta') ||
          error.message?.includes('dia_semana_caderneta') ||
          error.message?.includes('dia_vencimento_2_caderneta'))
      ) {
        delete payload.ciclo_caderneta;
        delete payload.dia_semana_caderneta;
        delete payload.dia_vencimento_2_caderneta;
        const retry = await supabase
          .from('clientes')
          .update(payload)
          .eq('id', cliente.id)
          .eq('loja_id', loja?.id || cliente.loja_id)
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error) throw error;

      const atualizado = data || { ...cliente, ...payload };
      onClienteAtualizado(atualizado);
      setSnapshotInicial(snapshotAtual);
      mostrarSucesso('Dados do cliente atualizados com sucesso!');
    } catch (err: any) {
      console.error('Erro ao salvar cliente:', err);
      mostrarErro('Não foi possível salvar os dados do cliente.');
    } finally {
      setSalvando(false);
    }
  };

  // Executar Ajuste de Saldo de Crédito
  const handleConfirmarAjusteSaldo = async () => {
    const valor = parseFloat(valorAjusteStr.replace(',', '.')) || 0;
    if (valor <= 0) {
      mostrarAviso('Informe um valor válido maior que zero.');
      return;
    }
    if (!loja?.id) return;

    const saldoAnterior = saldoCredito;
    const novoSaldo = tipoAjuste === 'adicionar' ? saldoAnterior + valor : Math.max(0, saldoAnterior - valor);

    try {
      setProcessandoAjuste(true);

      // 1. Atualizar saldo no cliente
      const { error: errCli } = await supabase
        .from('clientes')
        .update({ saldo_credito: novoSaldo })
        .eq('id', cliente.id)
        .eq('loja_id', loja.id);

      if (errCli) {
        console.warn('Aviso: atualizando estado local do saldo.');
      }

      // 2. Registrar movimentação no extrato
      try {
        await supabase.from('movimentacoes_saldo_cliente').insert([{
          loja_id: loja.id,
          cliente_id: cliente.id,
          tipo: tipoAjuste,
          valor: valor,
          saldo_anterior: saldoAnterior,
          saldo_posterior: novoSaldo,
          observacao: observacaoAjuste.trim() || (tipoAjuste === 'adicionar' ? 'Crédito manual' : 'Subtração manual'),
          usuario_id: usuario?.id
        }]);
      } catch (e) {
        console.warn('Registro de movimentação em histórico indisponível:', e);
      }

      setSaldoCredito(novoSaldo);
      const clienteAtualizado = { ...cliente, saldo_credito: novoSaldo };
      onClienteAtualizado(clienteAtualizado);

      setModalAjusteSaldo(false);
      setEtapaAjuste('valor');
      setValorAjusteStr('');
      setObservacaoAjuste('');
      mostrarSucesso(`Saldo ajustado com sucesso! Novo saldo: R$ ${novoSaldo.toFixed(2)}`);
    } catch (err: any) {
      console.error('Erro ao ajustar saldo:', err);
      mostrarErro('Não foi possível ajustar o saldo do cliente.');
    } finally {
      setProcessandoAjuste(false);
    }
  };

  // Filtragem de Vendas (apenas concluídas)
  const vendasFiltradas = useMemo(() => {
    const concluidos = pedidosCliente.filter(p => p.status === 'concluido');
    if (!buscaVendas.trim()) return concluidos;
    const t = buscaVendas.toLowerCase().trim();
    return concluidos.filter(p => {
      const its = p.itens || p.itens_pedido || [];
      return String(p.numero_pedido).includes(t) || its.some((i: any) => i.nome_produto?.toLowerCase().includes(t));
    });
  }, [pedidosCliente, buscaVendas]);

  // Filtragem de Pedidos (todos, exceto concluídos e cancelados)
  const pedidosFiltrados = useMemo(() => {
    const naoConcluidos = pedidosCliente.filter(p => p.status !== 'concluido' && p.status !== 'cancelado');
    if (!buscaPedidos.trim()) return naoConcluidos;
    const t = buscaPedidos.toLowerCase().trim();
    return naoConcluidos.filter(p => {
      const its = p.itens || p.itens_pedido || [];
      return String(p.numero_pedido).includes(t) || its.some((i: any) => i.nome_produto?.toLowerCase().includes(t));
    });
  }, [pedidosCliente, buscaPedidos]);

  // Cálculo do valor vencido (> 30 dias)
  const valorVencido = useMemo(() => {
    let total = 0;
    pedidosCliente.forEach((p: any) => {
      if (p.status === 'cancelado') return;
      const fiadoNaoQuitado = p.fiado_quitado === false;
      const saldo = Number(p.saldo_devedor ?? (Number(p.valor_total || 0) - Number(p.valor_pago || 0)));
      const temLinhaFiado = (p.pagamentos || []).some((pag: any) => pag.eh_pagamento_fiado || pag.forma_pagamento?.tipo === 'fiado');
      if (fiadoNaoQuitado && (temLinhaFiado || saldo > 0)) {
        const info = obterInfoVencimentoFiado(p);
        if (info.estaVencido) {
          total += (saldo > 0 ? saldo : Number(p.valor_total || 0));
        }
      }
    });
    return saldoDevedorFiado > 0 ? Math.min(saldoDevedorFiado, total) : total;
  }, [pedidosCliente, saldoDevedorFiado]);

  // Cálculo do valor fiado a vencer (em dia)
  const valorFiadoAVencer = useMemo(() => {
    return Math.max(0, Number(saldoDevedorFiado || 0) - valorVencido);
  }, [saldoDevedorFiado, valorVencido]);

  const [filtroHistoricoFiado, setFiltroHistoricoFiado] = useState<'todos' | 'vencidos' | 'a_vencer'>('todos');

  const totalVendasPeriodo = useMemo(() => {
    return vendasFiltradas.reduce((acc, p) => acc + Number(p.valor_total || 0), 0);
  }, [vendasFiltradas]);

  const totalPedidosPeriodo = useMemo(() => {
    return pedidosFiltrados.reduce((acc, p) => acc + Number(p.valor_total || 0), 0);
  }, [pedidosFiltrados]);

  return (
    <div className={`fixed inset-0 z-50 flex flex-col animate-in slide-in-from-right duration-150 select-none ${
      isDark ? 'bg-[#08131A] text-white' : 'bg-slate-100 text-black'
    }`}>
      {/* 1. Header Superior (TELA10) */}
      <div className={`h-14 border-b px-4 flex items-center justify-between shrink-0 ${
        isDark ? 'border-slate-700 bg-[#08131A]' : 'border-slate-300 bg-slate-100'
      }`}>
        <div className="flex items-center gap-2 max-w-[280px]">
          <button
            type="button"
            onClick={handleVoltar}
            className={`p-1.5 rounded-xl border transition cursor-pointer ${
              isDark
                ? 'bg-[#000000] border-slate-700 hover:bg-slate-900 text-white'
                : 'bg-white border-2 border-slate-300 hover:bg-slate-50 text-black'
            }`}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h2 className={`font-black text-sm uppercase truncate ${isDark ? 'text-white' : 'text-black'}`}>
            {cliente.nome}
          </h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {abaAtiva === 'dados' && (
            <button
              type="button"
              onClick={handleSalvarDados}
              disabled={!temAlteracoesForm || salvando}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition whitespace-nowrap flex items-center gap-1.5 ${
                temAlteracoesForm && !salvando
                  ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
              }`}
            >
              {salvando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{salvando ? 'Salvando...' : 'Salvar Alterações'}</span>
            </button>
          )}
          {onClienteExcluido && permissions.ehAdmin && (
            <button
              type="button"
              onClick={() => {
                if (!loja?.id) return;
                confirmar({
                  titulo: 'Excluir Cliente?',
                  mensagem: `Deseja realmente excluir o cliente "${cliente.nome}"? Esta ação não pode ser desfeita.`,
                  textoConfirmar: 'Sim, Excluir',
                  textoCancelar: 'Cancelar',
                  onConfirmar: async () => {
                    try {
                      const { error } = await supabase
                        .from('clientes')
                        .delete()
                        .eq('id', cliente.id)
                        .eq('loja_id', loja.id);
                      if (error) throw error;
                      mostrarSucesso('Cliente removido com sucesso.');
                      onClienteExcluido(cliente.id);
                    } catch (err) {
                      console.error('Erro ao excluir cliente:', err);
                      mostrarErro('Não foi possível excluir o cliente. Verifique se há pedidos vinculados.');
                    }
                  }
                });
              }}
              className={`p-2 transition cursor-pointer rounded-xl ${
                isDark ? 'text-slate-400 hover:text-red-400 hover:bg-slate-900' : 'text-slate-500 hover:text-red-600 hover:bg-slate-200'
              }`}
              title="Excluir Cliente"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* 2. Barra de Abas (DADOS | VENDAS | PEDIDOS | CONTA) */}
      <div className={`px-4 border-b flex items-center justify-between shrink-0 text-xs font-black uppercase tracking-wider ${
        isDark ? 'border-slate-700 bg-[#08131A]' : 'border-slate-300 bg-slate-100'
      }`}>
        <button
          type="button"
          onClick={() => setAbaAtiva('dados')}
          className={`py-3 border-b-2 transition flex-1 text-center cursor-pointer ${
            abaAtiva === 'dados'
              ? 'border-emerald-500 text-emerald-500 font-black'
              : `border-transparent ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-black'}`
          }`}
        >
          DADOS
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva('vendas')}
          className={`py-3 border-b-2 transition flex-1 text-center cursor-pointer ${
            abaAtiva === 'vendas'
              ? 'border-emerald-500 text-emerald-500 font-black'
              : `border-transparent ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-black'}`
          }`}
        >
          VENDAS
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva('pedidos')}
          className={`py-3 border-b-2 transition flex-1 text-center cursor-pointer ${
            abaAtiva === 'pedidos'
              ? 'border-emerald-500 text-emerald-500 font-black'
              : `border-transparent ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-black'}`
          }`}
        >
          PEDIDOS
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva('conta')}
          className={`py-3 border-b-2 transition flex-1 text-center cursor-pointer ${
            abaAtiva === 'conta'
              ? 'border-emerald-500 text-emerald-500 font-black'
              : `border-transparent ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-black'}`
          }`}
        >
          CONTA
        </button>
      </div>

      {/* 3. Conteúdo da Aba */}
      <div className="flex-1 overflow-y-auto">
        {/* ================================================================= */}
        {/* ABA 1: DADOS (TELA10 & TELA14) */}
        {/* ================================================================= */}
        {abaAtiva === 'dados' && (
          <div className="p-4 space-y-4 max-w-md mx-auto">
            {/* Avatar e WhatsApp Shortcut */}
            <div className="flex flex-col items-center justify-center py-2 space-y-2">
              <div className={`w-20 h-20 rounded-full border flex items-center justify-center font-bold ${
                isDark ? 'bg-[#000000] border-slate-700 text-slate-400' : 'bg-white border-2 border-slate-300 text-slate-600'
              }`}>
                <User className="w-10 h-10 stroke-1" />
              </div>

              {whatsapp && (
                <a
                  href={`https://wa.me/${normalizarTelefoneComDDI(whatsapp)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="hubi-btn-cta p-2 px-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition shadow-xs flex items-center gap-1.5 text-xs border border-emerald-500"
                >
                  <MessageCircle className="w-4 h-4 fill-current" />
                  <span>WhatsApp</span>
                </a>
              )}
            </div>

            {/* Campos Principais */}
            <div className={`p-4 rounded-2xl border space-y-3 ${
              isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
            }`}>
              <div>
                <label className={`text-[11px] font-black block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>Nome</label>
                <input
                  type="text"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  className={`w-full border-b py-1.5 text-xs font-bold focus:outline-none focus:border-emerald-500 transition ${
                    isDark ? 'bg-transparent border-slate-700 text-white' : 'bg-transparent border-slate-300 text-black'
                  }`}
                />
              </div>

              <div>
                <label className={`text-[11px] font-black block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>Celular/WhatsApp</label>
                <div className={`flex items-center gap-2 border-b py-1.5 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
                  <span className="text-sm">🇧🇷</span>
                  <input
                    type="text"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    className={`w-full bg-transparent text-xs font-bold focus:outline-none ${isDark ? 'text-white' : 'text-black'}`}
                    placeholder="5588988808161"
                  />
                </div>
              </div>

              {/* Botão de Endereço */}
              <button
                type="button"
                onClick={() => setMostrarModalEndereco(true)}
                className={`w-full py-2.5 flex items-center justify-between border-b text-xs font-bold transition ${
                  isDark ? 'border-slate-700 text-white hover:text-emerald-400' : 'border-slate-300 text-black hover:text-emerald-700'
                }`}
              >
                <span>{enderecoLogradouro ? `${enderecoLogradouro}, ${enderecoNumero}` : 'Endereço (opcional)'}</span>
                <ChevronRight className={`w-4 h-4 ${isDark ? 'text-slate-400' : 'text-slate-600'}`} />
              </button>

              {/* Acordeão de Opcionais (TELA14) */}
              <div className={`pt-2 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                <button
                  type="button"
                  onClick={() => setMostrarOpcionais(!mostrarOpcionais)}
                  className={`w-full py-2 flex items-center justify-between text-xs font-black transition ${
                    isDark ? 'text-white' : 'text-black'
                  }`}
                >
                  <span>Opcionais</span>
                  {mostrarOpcionais ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>

                {mostrarOpcionais && (
                  <div className="space-y-3 pt-2 animate-in fade-in">
                    <div>
                      <label className={`text-[11px] font-black block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>Data de aniversário</label>
                      <input
                        type="date"
                        value={dataAniversario}
                        onChange={(e) => setDataAniversario(e.target.value)}
                        className={`w-full border-b py-1.5 text-xs font-bold focus:outline-none focus:border-emerald-500 transition ${
                          isDark ? 'bg-transparent border-slate-700 text-white' : 'bg-transparent border-slate-300 text-black'
                        }`}
                      />
                    </div>

                    <div>
                      <label className={`text-[11px] font-black block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>Telefone Fixo</label>
                      <input
                        type="text"
                        placeholder="Telefone secundário"
                        value={telefone}
                        onChange={(e) => setTelefone(e.target.value)}
                        className={`w-full border-b py-1.5 text-xs font-bold focus:outline-none focus:border-emerald-500 transition ${
                          isDark ? 'bg-transparent border-slate-700 text-white placeholder:text-slate-500' : 'bg-transparent border-slate-300 text-black placeholder:text-slate-400'
                        }`}
                      />
                    </div>

                    <div>
                      <label className={`text-[11px] font-black block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>CPF/CNPJ</label>
                      <input
                        type="text"
                        placeholder="Documento"
                        value={numeroDocumento}
                        onChange={(e) => setNumeroDocumento(e.target.value)}
                        className={`w-full border-b py-1.5 text-xs font-bold focus:outline-none focus:border-emerald-500 transition ${
                          isDark ? 'bg-transparent border-slate-700 text-white placeholder:text-slate-500' : 'bg-transparent border-slate-300 text-black placeholder:text-slate-400'
                        }`}
                      />
                    </div>

                    <div>
                      <label className={`text-[11px] font-black block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>Observação</label>
                      <textarea
                        rows={2}
                        placeholder="Observações internas..."
                        value={observacoes}
                        onChange={(e) => setObservacoes(e.target.value)}
                        className={`w-full rounded-xl p-2 text-xs font-medium focus:outline-none focus:border-emerald-500 transition resize-none ${
                          isDark
                            ? 'bg-[#000000] border border-slate-700 text-white placeholder:text-slate-500'
                            : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400'
                        }`}
                      />
                    </div>

                    <div>
                      <label className={`text-[11px] font-black block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>Tabela de Preço Padrão</label>
                      <select
                        value={tabelaPreco}
                        onChange={(e) => setTabelaPreco(e.target.value as TabelaPreco)}
                        className={`w-full rounded-xl p-2 text-xs font-bold focus:outline-none focus:border-emerald-500 transition ${
                          isDark
                            ? 'bg-[#000000] border border-slate-700 text-white'
                            : 'bg-white border-2 border-slate-300 text-black'
                        }`}
                      >
                        <option value="varejo">Varejo (Padrão)</option>
                        <option value="atacado">Atacado</option>
                        <option value="autoatacado">Distribuidor / Autoatacado</option>
                      </select>
                    </div>

                    {permissions.ehAdmin && (
                      <div className={`flex items-center justify-between pt-2 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                        <div>
                          <span className={`text-sm font-black block ${isDark ? 'text-white' : 'text-black'}`}>Cadastro Ativo</span>
                          <span className={`text-sm leading-relaxed font-medium block ${isDark ? 'text-slate-300' : 'text-black'}`}>
                            {ativo ? 'Liberado para compras' : 'Inativo no sistema'}
                          </span>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ativo}
                            onChange={(e) => setAtivo(e.target.checked)}
                            className="sr-only peer"
                          />
                          <div className={`w-11 h-6 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600 ${
                            isDark ? 'bg-slate-800 after:border-slate-700' : 'bg-slate-300 after:border-slate-300'
                          }`}></div>
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Permitir Fiado Switch (Apenas se Fiado estiver ativo na loja) */}
              {fiadoAtivoLoja && (
                <>
                  <div className={`flex items-center justify-between py-3 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                    <div>
                      <span className={`text-sm font-black block ${isDark ? 'text-white' : 'text-black'}`}>Permitir fiado</span>
                      <span className={`text-sm leading-relaxed font-medium block ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        {permiteFiado ? 'Vendas a prazo liberadas' : 'Apenas pagamentos à vista'}
                      </span>
                    </div>
                    <label className={`relative inline-flex items-center ${permissions.podeAtivarFiado ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'}`}>
                      <input
                        type="checkbox"
                        disabled={!permissions.podeAtivarFiado}
                        checked={permiteFiado}
                        onChange={(e) => {
                          if (!permissions.podeAtivarFiado) return;
                          setPermiteFiado(e.target.checked);
                        }}
                        className="sr-only peer"
                      />
                      <div className={`w-11 h-6 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600 ${
                        isDark ? 'bg-slate-800 after:border-slate-700' : 'bg-slate-300 after:border-slate-300'
                      }`}></div>
                    </label>
                  </div>

                  {/* Limite de Crédito / Fiado: exibido quando permitir fiado estiver ativo */}
                  {permiteFiado && (
                    <div className={`pt-1 pb-3 border-t animate-in fade-in slide-in-from-top-2 duration-200 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                      <div className={`border rounded-2xl p-3 space-y-1.5 ${
                        isDark
                          ? 'bg-[#000000] border-emerald-500/40 text-white'
                          : 'bg-emerald-50/50 border-2 border-emerald-300 text-black'
                      }`}>
                        <label className={`text-sm font-black flex items-center justify-between gap-2 ${isDark ? 'text-white' : 'text-black'}`}>
                          <span>Limite de Crédito / Fiado (R$) *</span>
                          <span className={`text-xs font-bold ${isDark ? 'text-emerald-400' : 'text-emerald-800'}`}>Teto máximo de débito</span>
                        </label>
                        <div className="relative">
                          <span className={`absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-black ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>R$</span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="500,00"
                            value={limiteCredito}
                            onChange={(e) => setLimiteCredito(e.target.value)}
                            className={`w-full rounded-xl pl-10 pr-3 py-2 text-sm font-black focus:outline-none transition ${
                              isDark
                                ? 'bg-[#000000] border border-emerald-500 text-emerald-400 placeholder:text-slate-600'
                                : 'bg-white border-2 border-emerald-600 text-emerald-800 placeholder:text-slate-400'
                            }`}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* Permitir Caderneta de Mercadinho Switch (Apenas se Caderneta ativa na loja) */}
              {cadernetaAtivaLoja && (
                <>
                  <div className={`flex items-center justify-between py-3 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                    <div>
                      <span className={`text-sm font-black flex items-center gap-1.5 ${isDark ? 'text-white' : 'text-black'}`}>
                        <BookOpen className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Habilitar Caderneta de Mercadinho</span>
                      </span>
                      <span className={`text-sm leading-relaxed font-medium block ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        {permiteCaderneta ? 'Conta corrente contínua ativa no PDV e Catálogo' : 'Caderneta desabilitada para este cliente'}
                      </span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permiteCaderneta}
                        onChange={(e) => setPermiteCaderneta(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className={`w-11 h-6 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600 ${
                        isDark ? 'bg-slate-800 after:border-slate-700' : 'bg-slate-300 after:border-slate-300'
                      }`}></div>
                    </label>
                  </div>

                  {permiteCaderneta && (
                    <div className={`pt-1 pb-3 border-t animate-in fade-in slide-in-from-top-2 duration-200 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                      <div className={`border rounded-2xl p-3 space-y-2.5 ${
                        isDark
                          ? 'bg-[#000000] border-emerald-500/40 text-white'
                          : 'bg-emerald-50/50 border-2 border-emerald-300 text-black'
                      }`}>
                        <div className="space-y-2.5">
                          <div>
                            <label className={`text-sm font-black block mb-1 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                              Limite da Caderneta (R$)
                            </label>
                            <div className="relative">
                              <span className={`absolute left-3 top-1/2 -translate-y-1/2 text-xs font-black ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>R$</span>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                placeholder="500,00"
                                value={limiteCaderneta}
                                onChange={(e) => setLimiteCaderneta(e.target.value)}
                                className={`w-full rounded-xl pl-8 pr-2.5 py-2 text-xs font-black focus:outline-none transition ${
                                  isDark
                                    ? 'bg-[#000000] border border-emerald-500 text-emerald-400 placeholder:text-slate-600'
                                    : 'bg-white border-2 border-emerald-600 text-emerald-800 placeholder:text-slate-400'
                                }`}
                              />
                            </div>
                          </div>

                          <div>
                            <label className={`text-sm font-black block mb-1 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                              Frequência de Fechamento
                            </label>
                            <div className="grid grid-cols-3 gap-1.5">
                              {([
                                { id: 'semanal', label: 'Semanal' },
                                { id: 'quinzenal', label: 'Quinzenal' },
                                { id: 'mensal', label: 'Mensal' }
                              ] as const).map((opc) => (
                                <button
                                  key={opc.id}
                                  type="button"
                                  onClick={() => {
                                    setCicloCaderneta(opc.id);
                                    if (opc.id === 'quinzenal') {
                                      const dia1 = parseInt(diaVencimentoCaderneta, 10) || 15;
                                      setDiaVencimento2Caderneta(
                                        String(sugerirSegundoDiaQuinzenal(dia1))
                                      );
                                    }
                                  }}
                                  className={`py-2 px-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                    cicloCaderneta === opc.id
                                      ? 'bg-emerald-300 border-emerald-400 text-black'
                                      : isDark
                                      ? 'bg-[#000000] border-slate-700 text-slate-200'
                                      : 'bg-white border-2 border-slate-300 text-black'
                                  }`}
                                >
                                  {opc.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {cicloCaderneta === 'semanal' && (
                            <div>
                              <label className={`text-sm font-black block mb-1 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                                Dia da Semana do Acerto
                              </label>
                              <select
                                value={diaSemanaCaderneta}
                                onChange={(e) => setDiaSemanaCaderneta(Number(e.target.value))}
                                className={`w-full rounded-xl px-3 py-2 text-xs font-black focus:outline-none transition ${
                                  isDark
                                    ? 'bg-[#000000] border border-slate-700 text-white focus:border-emerald-500'
                                    : 'bg-white border-2 border-slate-300 text-black focus:border-emerald-600'
                                }`}
                              >
                                {DIAS_SEMANA_CADERNETA.map((d) => (
                                  <option key={d.valor} value={d.valor}>
                                    {d.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          {cicloCaderneta === 'quinzenal' && (
                            <div className="grid grid-cols-2 gap-2.5">
                              <div>
                                <label className={`text-xs font-black block mb-1 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                                  1º Dia do Mês
                                </label>
                                <select
                                  value={diaVencimentoCaderneta}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setDiaVencimentoCaderneta(val);
                                    const num = parseInt(val, 10) || 15;
                                    setDiaVencimento2Caderneta(
                                      String(sugerirSegundoDiaQuinzenal(num))
                                    );
                                  }}
                                  className={`w-full rounded-xl px-2.5 py-2 text-xs font-black focus:outline-none transition ${
                                    isDark
                                      ? 'bg-[#000000] border border-slate-700 text-white focus:border-emerald-500'
                                      : 'bg-white border-2 border-slate-300 text-black focus:border-emerald-600'
                                  }`}
                                >
                                  {Array.from({ length: 31 }, (_, i) => i + 1).map((dia) => (
                                    <option key={dia} value={String(dia)}>
                                      Todo dia {dia}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className={`text-xs font-black block mb-1 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                                  2º Dia do Mês
                                </label>
                                <select
                                  value={diaVencimento2Caderneta}
                                  onChange={(e) => setDiaVencimento2Caderneta(e.target.value)}
                                  className={`w-full rounded-xl px-2.5 py-2 text-xs font-black focus:outline-none transition ${
                                    isDark
                                      ? 'bg-[#000000] border border-slate-700 text-white focus:border-emerald-500'
                                      : 'bg-white border-2 border-slate-300 text-black focus:border-emerald-600'
                                  }`}
                                >
                                  {Array.from({ length: 31 }, (_, i) => i + 1).map((dia) => (
                                    <option key={dia} value={String(dia)}>
                                      Todo dia {dia}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          )}

                          {cicloCaderneta === 'mensal' && (
                            <div>
                              <label className={`text-sm font-black block mb-1 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                                Dia Fixo de Fechamento/Acerto
                              </label>
                              <select
                                value={diaVencimentoCaderneta}
                                onChange={(e) => setDiaVencimentoCaderneta(e.target.value)}
                                className={`w-full rounded-xl px-3 py-2 text-xs font-black focus:outline-none transition ${
                                  isDark
                                    ? 'bg-[#000000] border border-slate-700 text-white focus:border-emerald-500'
                                    : 'bg-white border-2 border-slate-300 text-black focus:border-emerald-600'
                                }`}
                              >
                                {Array.from({ length: 31 }, (_, i) => i + 1).map((dia) => (
                                  <option key={dia} value={String(dia)}>
                                    Todo dia {dia} do mês
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <div>
                            <span className={`text-sm font-bold block ${isDark ? 'text-slate-200' : 'text-black'}`}>
                              Saldo Devedor na Caderneta
                            </span>
                            <span className={`text-sm font-black font-mono ${isDark ? 'text-white' : 'text-slate-900'}`}>
                              R$ {saldoDevedorCaderneta.toFixed(2)}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setModalExtratoCadernetaAberto(true)}
                            className="hubi-btn-cta px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>Ver Extrato</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Blocos de Valor Fiado e Valor Vencido */}
            {fiadoAtivoLoja && (
            <div className="pt-2">
              <div className="grid grid-cols-2 gap-2.5">
                {/* Bloco Valor Fiado */}
                <button
                  type="button"
                  disabled={valorFiadoAVencer === 0}
                  onClick={() => {
                    if (valorFiadoAVencer > 0) {
                      setFiltroHistoricoFiado('a_vencer');
                      setModalHistoricoFiadoAberto(true);
                    }
                  }}
                  className={`p-3 rounded-2xl border transition text-left shadow-xs ${
                    valorFiadoAVencer > 0
                      ? isDark
                        ? 'bg-[#000000] border-amber-500/40 hover:bg-slate-900 active:scale-[0.98] cursor-pointer'
                        : 'bg-white border-2 border-amber-300 hover:bg-amber-50 active:scale-[0.98] cursor-pointer'
                      : isDark
                        ? 'bg-[#000000] border-slate-700 opacity-60 cursor-default'
                        : 'bg-white border-2 border-slate-300 opacity-60 cursor-default'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-500">
                      Valor Fiado
                    </span>
                    <Receipt className="w-3.5 h-3.5 text-amber-500" />
                  </div>
                  <div className="text-base font-black truncate text-amber-500 font-mono">
                    R$ {valorFiadoAVencer.toFixed(2)}
                  </div>
                  <span className="text-[9px] font-bold block mt-0.5 text-amber-500">
                    {valorFiadoAVencer > 0 ? 'A vencer →' : 'Em dia'}
                  </span>
                </button>

                {/* Bloco Valor Vencido */}
                <button
                  type="button"
                  disabled={valorVencido === 0}
                  onClick={() => {
                    if (valorVencido > 0) {
                      setFiltroHistoricoFiado('vencidos');
                      setModalHistoricoFiadoAberto(true);
                    }
                  }}
                  className={`p-3 rounded-2xl border transition text-left shadow-xs ${
                    valorVencido > 0
                      ? isDark
                        ? 'bg-[#000000] border-rose-500/40 hover:bg-slate-900 active:scale-[0.98] cursor-pointer'
                        : 'bg-white border-2 border-rose-300 hover:bg-rose-50 active:scale-[0.98] cursor-pointer'
                      : isDark
                        ? 'bg-[#000000] border-slate-700 opacity-60 cursor-default'
                        : 'bg-white border-2 border-slate-300 opacity-60 cursor-default'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] font-black uppercase tracking-wider truncate text-rose-500">
                      Valor Vencido
                    </span>
                    <Clock className="w-3.5 h-3.5 text-rose-500" />
                  </div>
                  <div className="text-base font-black truncate text-rose-500 font-mono">
                    R$ {valorVencido.toFixed(2)}
                  </div>
                  <span className="text-[9px] font-bold block mt-0.5 text-rose-500">
                    {valorVencido > 0 ? 'Expirou vencimento →' : 'Tudo em dia'}
                  </span>
                </button>
              </div>
            </div>
            )}

          </div>
        )}

        {/* ================================================================= */}
        {/* ABA 2: VENDAS (TELA11) - APENAS CONCLUÍDAS */}
        {/* ================================================================= */}
        {abaAtiva === 'vendas' && (
          <div className="flex flex-col h-full">
            <div className={`p-3 border-b ${isDark ? 'border-slate-700 bg-[#08131A]' : 'border-slate-300 bg-slate-100'}`}>
              <div className="relative">
                <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-400' : 'text-slate-600'}`} />
                <input
                  type="text"
                  placeholder="Item, cliente ou código"
                  value={buscaVendas}
                  onChange={(e) => setBuscaVendas(e.target.value)}
                  className={`w-full rounded-xl pl-9 pr-3 py-2 text-xs font-medium focus:outline-none transition ${
                    isDark
                      ? 'bg-[#000000] border border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                      : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-600'
                  }`}
                />
              </div>
            </div>

            <div className="flex-1 p-4 space-y-3">
              {vendasFiltradas.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center space-y-3">
                  <div className={`w-16 h-16 rounded-2xl flex items-center justify-center font-bold ${
                    isDark ? 'bg-[#000000] border border-slate-700 text-slate-500' : 'bg-slate-200 border-2 border-slate-300 text-slate-500'
                  }`}>
                    <Receipt className="w-8 h-8 stroke-1" />
                  </div>
                  <p className={`text-sm leading-relaxed font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>Sem vendas concluídas para este cliente</p>
                </div>
              ) : (
                vendasFiltradas.map((pedido) => (
                  <div key={pedido.id} className={`p-3.5 rounded-2xl border space-y-1 shadow-xs ${
                    isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
                  }`}>
                    <div className="flex items-center justify-between text-xs font-black">
                      <span className="font-mono">R$ {Number(pedido.valor_total).toFixed(2)}</span>
                      <span className={`text-sm leading-relaxed font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        {formatarDataLocal(pedido.data_venda)}
                      </span>
                    </div>
                    <p className={`text-sm leading-relaxed font-medium truncate ${isDark ? 'text-slate-300' : 'text-black'}`}>
                      {(pedido.itens || pedido.itens_pedido)?.map((i: any) => `${i.quantidade}x ${i.nome_produto}`).join(', ')}
                    </p>
                  </div>
                ))
              )}
            </div>

            {/* Rodapé da Aba Vendas */}
            <div className={`p-3 border-t flex items-center justify-between text-sm shrink-0 ${
              isDark ? 'bg-[#08131A] border-slate-700 text-white' : 'bg-slate-200 border-slate-300 text-black'
            }`}>
              <span className={`font-bold leading-relaxed ${isDark ? 'text-slate-300' : 'text-black'}`}>Total em vendas concluídas</span>
              <span className="font-black text-emerald-500 font-mono">
                R$ {totalVendasPeriodo.toFixed(2)} em {vendasFiltradas.length} venda(s)
              </span>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* ABA 3: PEDIDOS (TELA12) - TODOS EXCETO CONCLUÍDOS */}
        {/* ================================================================= */}
        {abaAtiva === 'pedidos' && (
          <div className="flex flex-col h-full">
            <div className={`p-3 border-b ${isDark ? 'border-slate-700 bg-[#08131A]' : 'border-slate-300 bg-slate-100'}`}>
              <div className="relative">
                <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-400' : 'text-slate-600'}`} />
                <input
                  type="text"
                  placeholder="Item, cliente ou código"
                  value={buscaPedidos}
                  onChange={(e) => setBuscaPedidos(e.target.value)}
                  className={`w-full rounded-xl pl-9 pr-3 py-2 text-xs font-medium focus:outline-none transition ${
                    isDark
                      ? 'bg-[#000000] border border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                      : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-600'
                  }`}
                />
              </div>
            </div>

            <div className="flex-1 p-4 space-y-3">
              {pedidosFiltrados.length === 0 ? (
                <div className={`text-center py-20 text-sm leading-relaxed font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  Nenhum pedido em andamento para este cliente.
                </div>
              ) : (
                pedidosFiltrados.map((pedido) => {
                  const its = pedido.itens || pedido.itens_pedido || [];
                  return (
                    <div key={pedido.id} className={`p-3.5 rounded-2xl border space-y-1 shadow-xs ${
                      isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
                    }`}>
                      <div className="flex items-center justify-between text-xs font-black">
                        <div className="flex items-center gap-1.5 font-mono">
                          <Clock className={`w-3.5 h-3.5 ${isDark ? 'text-slate-400' : 'text-black'}`} />
                          <span>R$ {Number(pedido.valor_total).toFixed(2)}</span>
                        </div>
                        <span className={`text-sm leading-relaxed font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                          {formatarHoraLocal(pedido.data_venda, { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      <p className={`text-sm leading-relaxed font-medium truncate ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        {its.length} itens: {its.map((i: any) => `${i.quantidade}x ${i.nome_produto}`).join(', ')}
                      </p>
                      <div className="flex items-center justify-between text-sm leading-relaxed font-black">
                        <span className={isDark ? 'text-slate-300' : 'text-black'}>#{pedido.numero_pedido}</span>
                        <span className="text-emerald-600 dark:text-emerald-400 uppercase">{pedido.status}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Rodapé da Aba Pedidos */}
            <div className={`p-3 border-t flex items-center justify-between text-sm shrink-0 ${
              isDark ? 'bg-[#08131A] border-slate-700 text-white' : 'bg-slate-200 border-slate-300 text-black'
            }`}>
              <span className={`font-bold leading-relaxed ${isDark ? 'text-slate-300' : 'text-black'}`}>Total em pedidos ativos</span>
              <span className="font-black text-emerald-500 font-mono">
                R$ {totalPedidosPeriodo.toFixed(2)} em {pedidosFiltrados.length} pedido(s)
              </span>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* ================================================================= */}
        {/* ABA 4: CONTA / CRÉDITOS E FIADO (TELA13) */}
        {/* ================================================================= */}
        {abaAtiva === 'conta' && (
          <div className="flex flex-col justify-between h-full p-4 overflow-y-auto space-y-4">
            <div className="space-y-4">
              {/* CARD 0: CADERNETA DE MERCADINHO */}
              {(permiteCaderneta || saldoDevedorCaderneta > 0 || Boolean(loja?.caderneta_ativa ?? loja?.configuracoes_extras?.pagamentos?.caderneta_ativa)) && (
                <div className={`p-4 rounded-3xl border-2 text-center space-y-3 ${
                  isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-slate-300 text-black'
                }`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-sm font-black uppercase tracking-wider flex items-center gap-1.5 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                      <BookOpen className="w-4 h-4 text-emerald-500" />
                      <span>Caderneta de Mercadinho</span>
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                      saldoDevedorCaderneta > 0
                        ? isDark
                          ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                          : 'bg-amber-100 text-amber-800 border-amber-300'
                        : isDark
                          ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                          : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    }`}>
                      {saldoDevedorCaderneta > 0 ? '● Saldo em Aberto' : '● Em Dia'}
                    </span>
                  </div>

                  <div>
                    <span className={`text-sm leading-relaxed uppercase tracking-wider font-bold block ${isDark ? 'text-slate-300' : 'text-black'}`}>
                      Saldo Devedor na Caderneta
                    </span>
                    <div className={`text-3xl sm:text-4xl font-black tracking-tight font-mono ${isDark ? 'text-white' : 'text-slate-900'}`}>
                      R$ {saldoDevedorCaderneta.toFixed(2)}
                    </div>
                    <span className={`text-sm leading-relaxed font-medium block mt-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                      Limite Disponível: R$ {Math.max(0, (parseFloat(limiteCaderneta.replace(',', '.')) || 0) - saldoDevedorCaderneta).toFixed(2)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setModalExtratoCadernetaAberto(true)}
                    className="hubi-btn-cta w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md border border-emerald-500 flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>{saldoDevedorCaderneta > 0 ? 'Ver Extrato / Receber Pagamento' : 'Abrir Extrato da Caderneta'}</span>
                  </button>

                  {saldoDevedorCaderneta > 0 && cadernetaVenceNaData(cliente, loja, obterDataOperacao()) && (
                    lembreteHoje && lembreteHoje.tipoCredito === 'caderneta' ? (
                      <div className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-bold">
                        <Check className="w-3.5 h-3.5" />
                        <span>Lembrete enviado hoje</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleEnviarLembreteManualCliente('caderneta', saldoDevedorCaderneta)}
                        className="w-full py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <MessageCircle className="w-4 h-4 text-emerald-600" />
                        <span>Enviar lembrete hoje (WhatsApp)</span>
                      </button>
                    )
                  )}
                </div>
              )}

              {/* CARD 1: DÍVIDA A PRAZO (FIADO) - Exibido se Fiado ativo na loja ou se houver saldo pendente */}
              {(fiadoAtivoLoja || saldoDevedorFiado > 0) && (
                <div className={`p-4 rounded-3xl border-2 text-center space-y-3 ${
                  isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-slate-300 text-black'
                }`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-sm font-black uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-black'}`}>
                      Conta a Prazo (Fiado)
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                      saldoDevedorFiado > 0
                        ? isDark
                          ? 'bg-rose-500/20 text-rose-400 border-rose-500/30'
                          : 'bg-rose-100 text-rose-800 border-rose-300'
                        : isDark
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                          : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    }`}>
                      {saldoDevedorFiado > 0 ? '● Débito Pendente' : '● Em Dia'}
                    </span>
                  </div>

                  <div>
                    <span className={`text-sm leading-relaxed uppercase tracking-wider font-bold block ${isDark ? 'text-slate-300' : 'text-black'}`}>
                      Saldo Devedor
                    </span>
                    <div className={`text-3xl sm:text-4xl font-black tracking-tight font-mono ${
                      saldoDevedorFiado > 0 ? 'text-rose-500' : isDark ? 'text-white' : 'text-black'
                    }`}>
                      R$ {saldoDevedorFiado.toFixed(2)}
                    </div>
                  </div>

                  {saldoDevedorFiado > 0 && (
                    <div className="space-y-2">
                      {fiadoVencendoHojeInfo.venceHoje && (
                        lembreteHoje && lembreteHoje.tipoCredito === 'fiado' ? (
                          <div className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-bold">
                            <Check className="w-3.5 h-3.5" />
                            <span>Lembrete enviado hoje</span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              handleEnviarLembreteManualCliente(
                                'fiado',
                                fiadoVencendoHojeInfo.valor,
                                fiadoVencendoHojeInfo.numerosPedidos
                              )
                            }
                            className="w-full py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                          >
                            <MessageCircle className="w-4 h-4 text-emerald-600" />
                            <span>Enviar lembrete hoje (WhatsApp)</span>
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setFiltroHistoricoFiado('todos');
                          setModalHistoricoFiadoAberto(true);
                        }}
                        className="hubi-btn-cta w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-md border border-emerald-500 flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer"
                      >
                        <FileText className="w-4 h-4" />
                        <span>Ver Compras Fiado / Receber por Pedido</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setValorQuitarStr(saldoDevedorFiado.toFixed(2));
                          setFormaQuitar('dinheiro');
                          setObsQuitar('');
                          setModalQuitarFiado(true);
                        }}
                        className={`hubi-btn-neutral w-full py-2.5 rounded-2xl border font-semibold text-xs flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer ${
                          isDark
                            ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                            : 'bg-slate-100 hover:bg-slate-200 text-black border-slate-300'
                        }`}
                      >
                        <DollarSign className="w-4 h-4" />
                        <span>Abater / Quitar Saldo Direto</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* CARD 2: SALDO DE CRÉDITOS (PRÉ-PAGO / ADIANTAMENTOS) */}
              <div className={`p-4 rounded-3xl border-2 text-center space-y-3 ${
                isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-slate-300 text-black'
              }`}>
                <div className="flex items-center justify-between">
                  <span className={`text-[10px] font-black uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    Créditos na Loja
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                    isDark
                      ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                      : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                  }`}>
                    Adiantamentos
                  </span>
                </div>

                <div>
                  <span className={`text-xs uppercase tracking-wider font-bold block ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    Saldo Disponível
                  </span>
                  <div className="text-3xl sm:text-4xl font-black text-emerald-500 tracking-tight font-mono">
                    R$ {saldoCredito.toFixed(2)}
                  </div>
                </div>

                <div className="space-y-2 pt-1 w-full max-w-xs mx-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setTipoAjuste('adicionar');
                      setEtapaAjuste('valor');
                      setModalAjusteSaldo(true);
                    }}
                    className="hubi-btn-cta w-full py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-md border border-emerald-500 transition cursor-pointer active:scale-95"
                  >
                    Adicionar créditos
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEtapaAjuste('valor');
                      setModalAjusteSaldo(true);
                    }}
                    className={`text-[11px] font-black hover:underline block mx-auto pt-0.5 cursor-pointer ${
                      isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-black'
                    }`}
                  >
                    Ajuste de saldo
                  </button>
                </div>
              </div>
            </div>

            {/* Botão Extrato da Conta */}
            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  carregarExtratoCreditos();
                  setModalExtrato(true);
                }}
                className={`w-full py-3 rounded-2xl border-2 font-black text-xs flex items-center justify-center gap-2 transition cursor-pointer ${
                  isDark
                    ? 'bg-[#000000] hover:bg-slate-900 border-slate-700 text-white'
                    : 'bg-white hover:bg-slate-50 border-slate-300 text-black'
                }`}
              >
                <Receipt className="w-4 h-4" />
                <span>Extrato da conta</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* MODAL AJUSTE DE SALDO (PASSO A PASSO TELA13) */}
      {/* ================================================================= */}
      {modalAjusteSaldo && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className={`border-2 rounded-3xl p-5 w-full max-w-xs space-y-4 shadow-2xl animate-in zoom-in-95 ${
            isDark ? 'bg-[#08131A] border-slate-400 text-white' : 'bg-slate-100 border-slate-300 text-black'
          }`}>
            <div className={`flex items-center justify-between border-b pb-2 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
              <h3 className={`font-black text-sm ${isDark ? 'text-white' : 'text-black'}`}>Ajuste de Saldo</h3>
              <button
                type="button"
                onClick={() => setModalAjusteSaldo(false)}
                className={`hubi-btn-close-x p-1.5 rounded-xl border transition shadow-sm cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
                title="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {etapaAjuste === 'valor' ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTipoAjuste('adicionar')}
                    className={`flex-1 py-2 rounded-xl text-xs font-black transition border cursor-pointer ${
                      tipoAjuste === 'adicionar'
                        ? 'bg-emerald-600 text-white border-emerald-500'
                        : isDark
                          ? 'bg-[#000000] border-slate-700 text-white'
                          : 'bg-white border-2 border-slate-300 text-black'
                    }`}
                  >
                    + Adicionar
                  </button>
                  <button
                    type="button"
                    onClick={() => setTipoAjuste('subtrair')}
                    className={`flex-1 py-2 rounded-xl text-xs font-black transition border cursor-pointer ${
                      tipoAjuste === 'subtrair'
                        ? 'bg-rose-600 text-white border-rose-500'
                        : isDark
                          ? 'bg-[#000000] border-slate-700 text-white'
                          : 'bg-white border-2 border-slate-300 text-black'
                    }`}
                  >
                    - Subtrair
                  </button>
                </div>

                <div>
                  <label className={`text-[11px] font-black block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>Valor (R$)</label>
                  <input
                    type="text"
                    placeholder="0,00"
                    value={valorAjusteStr}
                    onChange={(e) => setValorAjusteStr(e.target.value)}
                    className={`w-full rounded-xl p-3 text-lg font-black text-center focus:outline-none transition ${
                      isDark
                        ? 'bg-[#000000] border border-slate-700 text-white placeholder:text-slate-600 focus:border-emerald-500'
                        : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-600'
                    }`}
                    autoFocus
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const num = parseFloat(valorAjusteStr.replace(',', '.')) || 0;
                    if (num <= 0) {
                      mostrarAviso('Informe um valor maior que zero.');
                      return;
                    }
                    setEtapaAjuste('observacao');
                  }}
                  className="hubi-btn-cta w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs flex items-center justify-center gap-1 shadow-md border border-emerald-500 transition cursor-pointer"
                >
                  <span>Avançar</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className={`p-3 rounded-2xl text-xs space-y-1 border ${
                  isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
                }`}>
                  <div className="flex justify-between">
                    <span className={isDark ? 'text-slate-400' : 'text-slate-600'}>Operação:</span>
                    <span className="font-black uppercase">{tipoAjuste}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className={isDark ? 'text-slate-400' : 'text-slate-600'}>Valor:</span>
                    <span className="font-mono font-black text-emerald-500">R$ {parseFloat(valorAjusteStr.replace(',', '.')).toFixed(2)}</span>
                  </div>
                </div>

                <div>
                  <label className={`text-[11px] font-black block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>
                    Observação para sua equipe
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Ex: Cashback por promoção, bônus..."
                    value={observacaoAjuste}
                    onChange={(e) => setObservacaoAjuste(e.target.value)}
                    className={`w-full rounded-xl p-2.5 text-xs font-medium focus:outline-none transition resize-none ${
                      isDark
                        ? 'bg-[#000000] border border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                        : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-600'
                    }`}
                    autoFocus
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEtapaAjuste('valor')}
                    className={`flex-1 py-3 rounded-2xl font-bold text-xs transition cursor-pointer ${
                      isDark
                        ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-white'
                        : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black'
                    }`}
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmarAjusteSaldo}
                    disabled={processandoAjuste}
                    className="hubi-btn-cta flex-1 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-md border border-emerald-500 transition disabled:opacity-50 cursor-pointer"
                  >
                    {processandoAjuste ? 'Ajustando...' : 'Confirmar'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL EXTRATO DA CONTA */}
      {/* ================================================================= */}
      {modalExtrato && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className={`border-2 rounded-3xl p-5 w-full max-w-sm space-y-3 shadow-2xl animate-in zoom-in-95 max-h-[85vh] flex flex-col ${
            isDark ? 'bg-[#08131A] border-slate-400 text-white' : 'bg-slate-100 border-slate-300 text-black'
          }`}>
            <div className={`flex items-center justify-between border-b pb-2 shrink-0 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
              <h3 className={`font-black text-sm ${isDark ? 'text-white' : 'text-black'}`}>Extrato de Créditos</h3>
              <button
                type="button"
                onClick={() => setModalExtrato(false)}
                className={`hubi-btn-close-x p-1.5 rounded-xl border transition shadow-sm cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
                title="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className={`flex-1 overflow-y-auto divide-y space-y-2 ${isDark ? 'divide-slate-800' : 'divide-slate-200'}`}>
              {carregandoExtrato ? (
                <div className={`text-center py-8 text-xs font-bold ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Carregando histórico...</div>
              ) : movimentacoes.length === 0 ? (
                <div className={`text-center py-8 text-xs font-bold ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  Nenhuma movimentação de crédito registrada.
                </div>
              ) : (
                movimentacoes.map((m) => (
                  <div key={m.id} className="pt-2 first:pt-0 space-y-0.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className={`font-black font-mono ${m.tipo === 'adicionar' ? 'text-emerald-500' : 'text-rose-500'}`}>
                        {m.tipo === 'adicionar' ? '+' : '-'} R$ {Number(m.valor).toFixed(2)}
                      </span>
                      <span className={`text-[10px] font-bold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {formatarDataLocal(m.criado_em || '')}
                      </span>
                    </div>
                    {m.observacao && (
                      <p className={`text-[11px] font-medium ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>{m.observacao}</p>
                    )}
                    <span className={`text-[9px] font-mono block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Saldo após: R$ {Number(m.saldo_posterior || 0).toFixed(2)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL QUITAR / ABATER FIADO MOBILE */}
      {/* ================================================================= */}
      {modalQuitarFiado && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in">
          <div className={`border-2 rounded-t-3xl sm:rounded-3xl p-5 w-full max-w-sm space-y-4 shadow-2xl animate-in slide-in-from-bottom duration-150 ${
            isDark ? 'bg-[#08131A] border-slate-400 text-white' : 'bg-slate-100 border-slate-300 text-black'
          }`}>
            <div className={`flex items-center justify-between border-b pb-2 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
              <div className="flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-500" />
                <h3 className={`font-black text-sm ${isDark ? 'text-white' : 'text-black'}`}>Quitar / Abater Fiado</h3>
              </div>
              <button
                type="button"
                onClick={() => setModalQuitarFiado(false)}
                className={`hubi-btn-close-x p-1.5 rounded-xl border transition shadow-sm cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
                title="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className={`p-3 rounded-2xl flex items-center justify-between text-xs border ${
              isDark ? 'bg-[#000000] border-rose-500/40 text-white' : 'bg-white border-2 border-rose-300 text-black'
            }`}>
              <span className={`font-black ${isDark ? 'text-white' : 'text-black'}`}>Dívida Total Pendente:</span>
              <span className="font-mono font-black text-rose-500 text-base">R$ {saldoDevedorFiado.toFixed(2)}</span>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className={`text-[11px] font-black uppercase ${isDark ? 'text-white' : 'text-black'}`}>Valor a Abater (R$)</label>
                  <button
                    type="button"
                    onClick={() => setValorQuitarStr(saldoDevedorFiado.toFixed(2))}
                    className="text-[10px] text-emerald-500 font-black hover:underline cursor-pointer"
                  >
                    Quitar Tudo
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="0,00"
                  value={valorQuitarStr}
                  onChange={(e) => setValorQuitarStr(e.target.value)}
                  className={`w-full rounded-xl px-3 py-2.5 text-base font-black text-center focus:outline-none transition ${
                    isDark
                      ? 'bg-[#000000] border border-slate-700 text-white focus:border-emerald-500'
                      : 'bg-white border-2 border-slate-300 text-black focus:border-emerald-600'
                  }`}
                />
              </div>

              <div>
                <label className={`text-[11px] font-black uppercase block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>Forma de Pagamento</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { id: 'dinheiro', rotulo: 'Dinheiro', icone: Banknote },
                    { id: 'pix', rotulo: 'Pix', icone: Zap },
                    { id: 'cartao_debito', rotulo: 'Débito', icone: CreditCard },
                    { id: 'cartao_credito', rotulo: 'Crédito', icone: CreditCard }
                  ].map(f => {
                    const Icon = f.icone;
                    const sel = formaQuitar === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFormaQuitar(f.id)}
                        className={`p-2 rounded-xl border text-xs font-black flex items-center gap-1.5 transition cursor-pointer ${
                          sel
                            ? 'bg-emerald-600 border-emerald-500 text-white shadow-xs'
                            : isDark
                              ? 'bg-[#000000] border-slate-700 text-white hover:bg-slate-900'
                              : 'bg-white border-2 border-slate-300 text-black hover:bg-slate-50'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{f.rotulo}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className={`text-[11px] font-black uppercase block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>Observações (Opcional)</label>
                <input
                  type="text"
                  placeholder="Ex: Pago pelo WhatsApp..."
                  value={obsQuitar}
                  onChange={(e) => setObsQuitar(e.target.value)}
                  className={`w-full rounded-xl px-3 py-2 text-xs font-medium focus:outline-none transition ${
                    isDark
                      ? 'bg-[#000000] border border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                      : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-600'
                  }`}
                />
              </div>

              <button
                type="button"
                disabled={processandoQuitar}
                onClick={handleConfirmarQuitarFiado}
                className="hubi-btn-cta w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-md border border-emerald-500 transition active:scale-95 disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>{processandoQuitar ? 'Processando...' : 'Confirmar Abatimento'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL DE EDIÇÃO DE ENDEREÇO */}
      {/* ================================================================= */}
      {mostrarModalEndereco && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className={`border-2 rounded-3xl p-5 w-full max-w-sm space-y-3 shadow-2xl animate-in zoom-in-95 ${
            isDark ? 'bg-[#08131A] border-slate-400 text-white' : 'bg-slate-100 border-slate-300 text-black'
          }`}>
            <div className={`flex items-center justify-between border-b pb-2 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
              <h3 className={`font-black text-sm ${isDark ? 'text-white' : 'text-black'}`}>Endereço de Entrega</h3>
              <button
                type="button"
                onClick={() => setMostrarModalEndereco(false)}
                className={`hubi-btn-close-x p-1.5 rounded-xl border transition shadow-sm cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
                title="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className={`text-[10px] font-black block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>
                    CEP {carregandoCep && '(...)'}
                  </label>
                  <input
                    type="text"
                    value={enderecoCep}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEnderecoCep(val);
                      if (val.replace(/\D/g, '').length === 8) {
                        consultarCepModal(val);
                      }
                    }}
                    placeholder="00000-000"
                    className={`w-full rounded-xl p-2.5 text-xs font-medium focus:outline-none transition ${
                      isDark
                        ? 'bg-[#000000] border border-slate-700 text-white focus:border-emerald-500'
                        : 'bg-white border-2 border-slate-300 text-black focus:border-emerald-600'
                    }`}
                  />
                </div>
                <div className="col-span-2">
                  <label className={`text-[10px] font-black block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>Rua / Logradouro</label>
                  <input
                    type="text"
                    value={enderecoLogradouro}
                    onChange={(e) => setEnderecoLogradouro(e.target.value)}
                    className={`w-full rounded-xl p-2.5 text-xs font-medium focus:outline-none transition ${
                      isDark
                        ? 'bg-[#000000] border border-slate-700 text-white focus:border-emerald-500'
                        : 'bg-white border-2 border-slate-300 text-black focus:border-emerald-600'
                    }`}
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className={`text-[10px] font-black block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>Número</label>
                  <input
                    type="text"
                    value={enderecoNumero}
                    onChange={(e) => setEnderecoNumero(e.target.value)}
                    className={`w-full rounded-xl p-2.5 text-xs font-medium focus:outline-none transition ${
                      isDark
                        ? 'bg-[#000000] border border-slate-700 text-white focus:border-emerald-500'
                        : 'bg-white border-2 border-slate-300 text-black focus:border-emerald-600'
                    }`}
                  />
                </div>
                <div className="col-span-2">
                  <label className={`text-[10px] font-black block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>Complemento</label>
                  <input
                    type="text"
                    value={enderecoComplemento}
                    onChange={(e) => setEnderecoComplemento(e.target.value)}
                    placeholder="Apto, Bloco, Casa..."
                    className={`w-full rounded-xl p-2.5 text-xs font-medium focus:outline-none transition ${
                      isDark
                        ? 'bg-[#000000] border border-slate-700 text-white focus:border-emerald-500'
                        : 'bg-white border-2 border-slate-300 text-black focus:border-emerald-600'
                    }`}
                  />
                </div>
              </div>
              <div>
                <label className={`text-[10px] font-black block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>Bairro</label>
                <input
                  type="text"
                  value={enderecoBairro}
                  onChange={(e) => setEnderecoBairro(e.target.value)}
                  className={`w-full rounded-xl p-2.5 text-xs font-medium focus:outline-none transition ${
                    isDark
                      ? 'bg-[#000000] border border-slate-700 text-white focus:border-emerald-500'
                      : 'bg-white border-2 border-slate-300 text-black focus:border-emerald-600'
                  }`}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={`text-[10px] font-black block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>Cidade</label>
                  <input
                    type="text"
                    value={enderecoCidade}
                    onChange={(e) => setEnderecoCidade(e.target.value)}
                    className={`w-full rounded-xl p-2.5 text-xs font-medium focus:outline-none transition ${
                      isDark
                        ? 'bg-[#000000] border border-slate-700 text-white focus:border-emerald-500'
                        : 'bg-white border-2 border-slate-300 text-black focus:border-emerald-600'
                    }`}
                  />
                </div>
                <div>
                  <label className={`text-[10px] font-black block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>Estado (UF)</label>
                  <select
                    value={enderecoEstado}
                    onChange={(e) => setEnderecoEstado(e.target.value)}
                    className={`w-full rounded-xl p-2.5 text-xs font-medium focus:outline-none transition ${
                      isDark
                        ? 'bg-[#000000] border border-slate-700 text-white focus:border-emerald-500'
                        : 'bg-white border-2 border-slate-300 text-black focus:border-emerald-600'
                    }`}
                  >
                    <option value="">UF</option>
                    {['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'].map((uf) => (
                      <option key={uf} value={uf}>{uf}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMostrarModalEndereco(false)}
              className="hubi-btn-cta w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-md border border-emerald-500 transition cursor-pointer"
            >
              Concluir
            </button>
          </div>
        </div>
      )}

      {/* Modal de Histórico de Fiado Detalhado */}
      <ModalHistoricoFiadoCliente
        isOpen={modalHistoricoFiadoAberto}
        onClose={() => setModalHistoricoFiadoAberto(false)}
        cliente={cliente}
        filtroInicial={filtroHistoricoFiado}
        onClienteAtualizado={(c) => {
          setSaldoDevedorFiado(Number(c.saldo_devedor_fiado || 0));
          onClienteAtualizado(c);
          carregarPedidos();
        }}
      />

      {/* Modal de Extrato e Quitação da Caderneta de Mercadinho */}
      <ModalExtratoCadernetaCliente
        isOpen={modalExtratoCadernetaAberto}
        onClose={() => setModalExtratoCadernetaAberto(false)}
        cliente={{
          ...cliente,
          permite_caderneta: permiteCaderneta,
          limite_caderneta: parseFloat(limiteCaderneta.replace(',', '.')) || 0,
          saldo_devedor_caderneta: saldoDevedorCaderneta,
          ciclo_caderneta: cicloCaderneta,
          dia_semana_caderneta: cicloCaderneta === 'semanal' ? diaSemanaCaderneta : null,
          dia_vencimento_caderneta: parseInt(diaVencimentoCaderneta, 10) || 10,
          dia_vencimento_2_caderneta:
            cicloCaderneta === 'quinzenal' ? parseInt(diaVencimento2Caderneta, 10) || 25 : null
        }}
        onAtualizado={async () => {
          if (!cliente.id || !loja?.id) return;
          const { data } = await supabase
            .from('clientes')
            .select('*')
            .eq('id', cliente.id)
            .eq('loja_id', loja.id)
            .single();
          if (data) {
            setSaldoDevedorCaderneta(Number(data.saldo_devedor_caderneta || 0));
            setSaldoDevedorFiado(Number(data.saldo_devedor_fiado || 0));
            onClienteAtualizado(data as Cliente);
          }
          carregarPedidos();
        }}
      />
    </div>
  );
};
