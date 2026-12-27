import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  Search,
  Plus,
  Phone,
  Trash2,
  MapPin,
  Download,
  CheckCircle2,
  X,
  AlertCircle,
  MessageCircle,
  ArrowUpDown,
  FileText,
  Filter,
  Calendar,
  CreditCard,
  Mail,
  Pencil,
  ArrowLeft,
  Receipt,
  Upload,
  BookOpen,
  Clock,
  Eye
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { usePermissions } from '../hooks/usePermissions';
import { Cliente } from '../types';
import { ModalNovoCliente } from './ModalNovoCliente';
import { ClientePerfilMobile } from './ClientePerfilMobile';
import { MobileHeader } from './layout/MobileHeader';
import { useRegisterOverlay } from '../hooks/useRegisterOverlay';
import { obterDataOperacao, obterDataOperacaoISO, obterDataOperacaoYMD } from '../utils/dataOperacao';
import { ModalHistoricoFiadoCliente } from './ModalHistoricoFiadoCliente';
import { useFeedbackModal } from '../contexts/FeedbackContext';
import { obterInfoVencimentoFiado } from '../utils/statusPedidoUtils';
import { formatarMoeda, formatarTelefone, normalizarTelefoneComDDI } from '../utils/formatters';
import { formatarDataLocal, obterDataLocalYYYYMMDD } from '../utils/dateTime';
import { ModalExtratoCadernetaCliente } from './ModalExtratoCadernetaCliente';
import { ModalDetalhesClienteDesktop } from './ModalDetalhesClienteDesktop';
import { ModalImportarClientes } from './ModalImportarClientes';
import { CadernetaService } from '../services/cadernetaService';
import {
  cadernetaVenceNaData,
  formatarResumoCicloCaderneta,
  obterConfigCicloCliente
} from '../utils/cadernetaCiclo';
import {
  montarMensagemLembreteCaderneta,
  montarMensagemLembreteFiado,
  RegistroLembreteVencimentoHoje,
  whatsappWalletService
} from '../services/whatsappWalletService';

export const ClientesFiado: React.FC = () => {
  const { loja } = useAuth();
  const { isDark } = useTheme();
  const permissions = usePermissions();
  const navigate = useNavigate();
  const { mostrarSucesso, mostrarErro, mostrarAviso } = useFeedbackModal();
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [busca, setBusca] = useState<string>('');
  const [ordemCrescente, setOrdemCrescente] = useState<boolean>(true);

  // Modais e Perfil Mobile
  const [clientePerfilMobile, setClientePerfilMobile] = useState<Cliente | null>(null);
  const [clienteDetalhesDesktop, setClienteDetalhesDesktop] = useState<Cliente | null>(null);
  const [modalNovoCliente, setModalNovoCliente] = useState<boolean>(false);
  const [modalImportarAberto, setModalImportarAberto] = useState<boolean>(false);
  const [clienteEditar, setClienteEditar] = useState<Cliente | null>(null);
  const [clienteHistoricoFiado, setClienteHistoricoFiado] = useState<Cliente | null>(null);
  const [clienteExtratoCaderneta, setClienteExtratoCaderneta] = useState<Cliente | null>(null);
  const [filtroApenasFiado, setFiltroApenasFiado] = useState<boolean>(false);
  const [filtroStatus, setFiltroStatus] = useState<'todos' | 'fiado' | 'vencido' | 'caderneta'>('todos');
  const [vencidosClienteIds, setVencidosClienteIds] = useState<Set<string>>(new Set());
  const [vencidosPorCliente, setVencidosPorCliente] = useState<Record<string, number>>({});
  const [aVencerPorCliente, setAVencerPorCliente] = useState<Record<string, number>>({});
  const [fiadoVenceHojePorCliente, setFiadoVenceHojePorCliente] = useState<
    Record<string, { valor: number; numerosPedidos: number[] }>
  >({});
  const [lembretesEnviadosHoje, setLembretesEnviadosHoje] = useState<
    Record<string, RegistroLembreteVencimentoHoje>
  >({});

  const [clienteQuitar, setClienteQuitar] = useState<Cliente | null>(null);
  const [valorAbatimento, setValorAbatimento] = useState<string>('');
  const [processandoQuitacao, setProcessandoQuitacao] = useState<boolean>(false);

  const [clienteDetalhes, setClienteDetalhes] = useState<Cliente | null>(null);
  const [clienteExcluir, setClienteExcluir] = useState<Cliente | null>(null);
  const [excluindo, setExcluindo] = useState<boolean>(false);

  useRegisterOverlay(Boolean(clientePerfilMobile), () => setClientePerfilMobile(null), 'cliente-perfil-mobile');
  useRegisterOverlay(Boolean(clienteDetalhes), () => setClienteDetalhes(null), 'modal-cliente-detalhes', 'modal');
  useRegisterOverlay(Boolean(clienteExcluir), () => setClienteExcluir(null), 'modal-cliente-excluir', 'modal');
  useRegisterOverlay(Boolean(clienteQuitar), () => setClienteQuitar(null), 'modal-cliente-quitar-fiado', 'modal');

  const carregarFiadosVencidos = async () => {
    if (!loja?.id) return;
    try {
      const hojeYmd = obterDataOperacaoYMD();
      const [{ data: peds }, mapaLembretes] = await Promise.all([
        supabase
          .from('pedidos')
          .select(`
            id,
            numero_pedido,
            cliente_id,
            data_venda,
            criado_em,
            data_vencimento_fiado,
            saldo_devedor,
            fiado_quitado,
            valor_total,
            valor_pago,
            pagamentos:pagamentos_pedido(
              eh_pagamento_fiado,
              forma_pagamento:formas_pagamento(*)
            )
          `)
          .eq('loja_id', loja.id)
          .neq('status', 'cancelado'),
        whatsappWalletService.obterLembretesVencimentoEnviadosHoje(loja.id, hojeYmd)
      ]);

      setLembretesEnviadosHoje(mapaLembretes);

      if (peds) {
        const vSet = new Set<string>();
        const vMap: Record<string, number> = {};
        const avMap: Record<string, number> = {};
        const hojeMap: Record<string, { valor: number; numerosPedidos: number[] }> = {};

        peds.forEach((p: any) => {
          if (!p.cliente_id) return;
          const fiadoNaoQuitado = p.fiado_quitado === false;
          const saldo = Number(p.saldo_devedor ?? (Number(p.valor_total || 0) - Number(p.valor_pago || 0)));
          const temLinhaFiado = (p.pagamentos || []).some((pag: any) => pag.eh_pagamento_fiado || pag.forma_pagamento?.tipo === 'fiado');
          if (fiadoNaoQuitado && (temLinhaFiado || saldo > 0)) {
            const valorEmAberto = saldo > 0 ? saldo : Number(p.valor_total || 0);
            const info = obterInfoVencimentoFiado(p);
            const vencYmd = p.data_vencimento_fiado
              ? String(p.data_vencimento_fiado).slice(0, 10)
              : '';
            if (vencYmd === hojeYmd && valorEmAberto > 0) {
              if (!hojeMap[p.cliente_id]) {
                hojeMap[p.cliente_id] = { valor: 0, numerosPedidos: [] };
              }
              hojeMap[p.cliente_id].valor += valorEmAberto;
              if (p.numero_pedido) {
                hojeMap[p.cliente_id].numerosPedidos.push(Number(p.numero_pedido));
              }
            }
            if (info.estaVencido) {
              vSet.add(p.cliente_id);
              vMap[p.cliente_id] = (vMap[p.cliente_id] || 0) + valorEmAberto;
            } else {
              avMap[p.cliente_id] = (avMap[p.cliente_id] || 0) + valorEmAberto;
            }
          }
        });

        setVencidosClienteIds(vSet);
        setVencidosPorCliente(vMap);
        setAVencerPorCliente(avMap);
        setFiadoVenceHojePorCliente(hojeMap);
      }
    } catch (err) {
      console.warn('Erro ao carregar fiados vencidos:', err);
    }
  };

  const handleEnviarLembreteManualHoje = async (
    e: React.MouseEvent,
    cliente: Cliente,
    tipoCredito: 'caderneta' | 'fiado',
    valorCobrado: number,
    numerosPedidos: number[] = []
  ) => {
    e.stopPropagation();
    if (!loja?.id) return;

    const fone = cliente.whatsapp || cliente.telefone || '';
    if (!fone) {
      mostrarAviso('Este cliente não possui telefone ou WhatsApp cadastrado.');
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

    setLembretesEnviadosHoje((prev) => ({
      ...prev,
      [cliente.id]: {
        clienteId: cliente.id,
        tipoCredito,
        dataVencimento: hojeYmd,
        valorCobrado,
        modoEnvio: 'manual_link',
        enviadoEm: new Date().toISOString(),
      },
    }));
  };

  const carregarClientes = async () => {
    if (!loja?.id) return;
    try {
      setCarregando(true);
      const [{ data, error }, mapaSaldosCaderneta] = await Promise.all([
        supabase
          .from('clientes')
          .select('*')
          .eq('loja_id', loja.id)
          .order('nome', { ascending: ordemCrescente }),
        CadernetaService.calcularSaldosReaisCadernetaPorLoja(loja.id)
      ]);

      if (error) throw error;
      if (data) {
        // 1. Reconciliação de saldos reais da caderneta
        const clientesComSaldo = data.map((c: Cliente) => {
          const saldoBanco = Number(c.saldo_devedor_caderneta || 0);
          const saldoCalculado = Number(mapaSaldosCaderneta[c.id] || 0);
          const saldoReal = Math.max(saldoBanco, saldoCalculado);
          if (Math.abs(saldoReal - saldoBanco) > 0.01) {
            supabase
              .from('clientes')
              .update({ saldo_devedor_caderneta: saldoReal })
              .eq('loja_id', loja.id)
              .eq('id', c.id)
              .then(() => {});
          }
          return {
            ...c,
            saldo_devedor_caderneta: saldoReal
          };
        });

        // 2. Higienização e unificação de cadastros duplicados pelo mesmo celular/WhatsApp
        const gruposPorTelefone = new Map<string, Cliente[]>();
        const clientesSemTelefone: Cliente[] = [];

        for (const cli of clientesComSaldo) {
          const telBruto = cli.whatsapp || cli.telefone || '';
          const telChave = normalizarTelefoneComDDI(telBruto);
          if (telChave && telChave.length >= 10) {
            const lista = gruposPorTelefone.get(telChave) || [];
            lista.push(cli);
            gruposPorTelefone.set(telChave, lista);
          } else {
            clientesSemTelefone.push(cli);
          }
        }

        // Tenta mesclar registros órfãos sem telefone com registros principais existentes
        const clientesFinaisSemTelefone: Cliente[] = [];
        for (const semTel of clientesSemTelefone) {
          const nomeNormSemTel = (semTel.nome || '').trim().toLowerCase();
          const emailSemTel = (semTel.email || '').trim().toLowerCase();

          let grupoEncontradoKey: string | null = null;
          for (const [key, grupo] of gruposPorTelefone.entries()) {
            const temMatch = grupo.some(g => {
              const gNome = (g.nome || '').trim().toLowerCase();
              const gEmail = (g.email || '').trim().toLowerCase();
              return (
                (emailSemTel && !emailSemTel.endsWith('@hubi.app') && gEmail === emailSemTel) ||
                (nomeNormSemTel.length > 3 && (gNome === nomeNormSemTel || gNome.includes(nomeNormSemTel) || nomeNormSemTel.includes(gNome)))
              );
            });
            if (temMatch) {
              grupoEncontradoKey = key;
              break;
            }
          }

          if (grupoEncontradoKey) {
            gruposPorTelefone.get(grupoEncontradoKey)!.push(semTel);
          } else {
            clientesFinaisSemTelefone.push(semTel);
          }
        }

        const clientesUnificados: Cliente[] = [...clientesFinaisSemTelefone];

        for (const [, grupo] of gruposPorTelefone.entries()) {
          if (grupo.length === 1) {
            clientesUnificados.push(grupo[0]);
            continue;
          }

          // Ordena para escolher o registro principal (prioriza quem tem saldo, permissão, senha_hash ou cadastro mais antigo)
          const ordenados = [...grupo].sort((a, b) => {
            const scoreA =
              (Number(a.saldo_devedor_caderneta || 0) > 0 || Number(a.saldo_devedor_fiado || 0) > 0 ? 100 : 0) +
              (a.senha_hash ? 50 : 0) +
              (a.permite_caderneta || a.permite_fiado ? 25 : 0) +
              (a.endereco_logradouro || a.endereco_principal ? 10 : 0);
            const scoreB =
              (Number(b.saldo_devedor_caderneta || 0) > 0 || Number(b.saldo_devedor_fiado || 0) > 0 ? 100 : 0) +
              (b.senha_hash ? 50 : 0) +
              (b.permite_caderneta || b.permite_fiado ? 25 : 0) +
              (b.endereco_logradouro || b.endereco_principal ? 10 : 0);
            if (scoreB !== scoreA) return scoreB - scoreA;
            return new Date(a.criado_em || 0).getTime() - new Date(b.criado_em || 0).getTime();
          });

          const principal = { ...ordenados[0] };
          const duplicados = ordenados.slice(1);
          const idsDuplicados = duplicados.map(d => d.id);

          let somaCaderneta = Number(principal.saldo_devedor_caderneta || 0);
          let somaFiado = Number(principal.saldo_devedor_fiado || 0);

          for (const dup of duplicados) {
            somaCaderneta += Number(dup.saldo_devedor_caderneta || 0);
            somaFiado += Number(dup.saldo_devedor_fiado || 0);
            if (!principal.senha_hash && dup.senha_hash) principal.senha_hash = dup.senha_hash;
            if (!principal.email && dup.email) principal.email = dup.email;
            if (!principal.numero_documento && dup.numero_documento) principal.numero_documento = dup.numero_documento;
            if (!principal.endereco_principal && dup.endereco_principal) principal.endereco_principal = dup.endereco_principal;
            if (!principal.endereco_cep && dup.endereco_cep) principal.endereco_cep = dup.endereco_cep;
            if (!principal.endereco_logradouro && dup.endereco_logradouro) principal.endereco_logradouro = dup.endereco_logradouro;
            if (!principal.endereco_numero && dup.endereco_numero) principal.endereco_numero = dup.endereco_numero;
            if (!principal.endereco_bairro && dup.endereco_bairro) principal.endereco_bairro = dup.endereco_bairro;
            if (!principal.endereco_cidade && dup.endereco_cidade) principal.endereco_cidade = dup.endereco_cidade;
            if (!principal.endereco_estado && dup.endereco_estado) principal.endereco_estado = dup.endereco_estado;
            if (dup.permite_caderneta) principal.permite_caderneta = true;
            if (dup.permite_fiado) principal.permite_fiado = true;
            if (Number(dup.limite_caderneta || 0) > Number(principal.limite_caderneta || 0)) {
              principal.limite_caderneta = dup.limite_caderneta;
            }
            if (Number(dup.limite_credito || 0) > Number(principal.limite_credito || 0)) {
              principal.limite_credito = dup.limite_credito;
            }
          }

          principal.saldo_devedor_caderneta = Number(somaCaderneta.toFixed(2));
          principal.saldo_devedor_fiado = Number(somaFiado.toFixed(2));
          clientesUnificados.push(principal);

          // Migra vínculos no banco em background e remove os duplicados
          (async () => {
            try {
              await supabase
                .from('pedidos')
                .update({ cliente_id: principal.id })
                .eq('loja_id', loja.id)
                .in('cliente_id', idsDuplicados);
              await supabase
                .from('caderneta_lancamentos')
                .update({ cliente_id: principal.id })
                .eq('loja_id', loja.id)
                .in('cliente_id', idsDuplicados);
              await supabase
                .from('clientes')
                .update({
                  saldo_devedor_caderneta: principal.saldo_devedor_caderneta,
                  saldo_devedor_fiado: principal.saldo_devedor_fiado,
                  permite_caderneta: principal.permite_caderneta,
                  permite_fiado: principal.permite_fiado,
                  limite_caderneta: principal.limite_caderneta,
                  limite_credito: principal.limite_credito,
                  whatsapp: normalizarTelefoneComDDI(principal.whatsapp || principal.telefone) || principal.whatsapp || null,
                  telefone: normalizarTelefoneComDDI(principal.telefone || principal.whatsapp) || principal.telefone || null,
                  email: principal.email && !principal.email.endsWith('@hubi.app') ? principal.email : null,
                  numero_documento: principal.numero_documento || null,
                  endereco_principal: principal.endereco_principal || null
                })
                .eq('loja_id', loja.id)
                .eq('id', principal.id);
              await supabase
                .from('clientes')
                .delete()
                .eq('loja_id', loja.id)
                .in('id', idsDuplicados);
            } catch (eUnif) {
              console.warn('Aviso ao unificar clientes duplicados:', eUnif);
            }
          })();
        }

        clientesUnificados.sort((a, b) =>
          ordemCrescente
            ? (a.nome || '').localeCompare(b.nome || 'pt-BR')
            : (b.nome || '').localeCompare(a.nome || 'pt-BR')
        );
        setClientes(clientesUnificados);
      }
    } catch (err) {
      console.error('Erro ao carregar clientes:', err);
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregarClientes();
    carregarFiadosVencidos();
  }, [loja?.id, ordemCrescente]);

  const handleClienteCadastrado = (clienteSalvo: Cliente) => {
    setClientes(prev => {
      const index = prev.findIndex(c => c.id === clienteSalvo.id);
      if (index >= 0) {
        const updated = [...prev];
        updated[index] = clienteSalvo;
        return updated;
      }
      return [clienteSalvo, ...prev];
    });
  };

  // Excluir Cliente
  const handleConfirmarExclusao = async () => {
    if (!clienteExcluir || !loja?.id) return;
    try {
      setExcluindo(true);
      const { error } = await supabase
        .from('clientes')
        .delete()
        .eq('id', clienteExcluir.id)
        .eq('loja_id', loja.id);

      if (error) throw error;

      setClientes(prev => prev.filter(c => c.id !== clienteExcluir.id));
      setClienteExcluir(null);
      mostrarSucesso('Cliente excluído com sucesso.');
    } catch (err: any) {
      mostrarErro(err.message, 'Erro ao excluir cliente');
    } finally {
      setExcluindo(false);
    }
  };

  // Quitar Débito de Fiado
  const handleQuitarFiado = async () => {
    if (!loja?.id || !clienteQuitar || !valorAbatimento) return;
    const valor = Number(valorAbatimento);
    if (isNaN(valor) || valor <= 0) return;

    try {
      setProcessandoQuitacao(true);
      const novoSaldo = Math.max(0, Number(clienteQuitar.saldo_devedor_fiado) - valor);

      const { error: erroCli } = await supabase
        .from('clientes')
        .update({ saldo_devedor_fiado: novoSaldo })
        .eq('id', clienteQuitar.id)
        .eq('loja_id', loja.id);

      if (erroCli) throw erroCli;

      await supabase.from('transacoes_financeiras').insert([
        {
          loja_id: loja.id,
          tipo: 'ENTRADA',
          categoria: 'Quitação de Fiado',
          descricao: `Recebimento de Fiado - Cliente: ${clienteQuitar.nome}`,
          valor: valor,
          data_vencimento: obterDataOperacaoYMD(),
          data_pagamento: obterDataOperacaoISO(),
          status: 'pago'
        }
      ]);

      setClientes(prev =>
        prev.map(c => (c.id === clienteQuitar.id ? { ...c, saldo_devedor_fiado: novoSaldo } : c))
      );

      const phoneDestino = clienteQuitar.whatsapp || clienteQuitar.telefone;
      if (phoneDestino) {
        const msg = `🧾 *COMPROVANTE DE PAGAMENTO DE FIADO - ${loja.nome_fantasia}*\n\nOlá, *${clienteQuitar.nome}*!\nConfirmamos o recebimento de *R$ ${valor.toFixed(2)}* referente à quitação do seu débito.\n\n💰 *Novo Saldo Devedor Restante:* R$ ${novoSaldo.toFixed(2)}\n\nAgradecemos a sua preferência! ✨`;
        const phone = normalizarTelefoneComDDI(phoneDestino);
        window.open(`https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(msg)}`, '_blank');
      }

      setClienteQuitar(null);
      setValorAbatimento('');
      mostrarSucesso(`Quitação de R$ ${valor.toFixed(2)} registrada com sucesso!`);
    } catch (err: any) {
      mostrarErro(err.message, 'Erro ao registrar quitação');
    } finally {
      setProcessandoQuitacao(false);
    }
  };

  // Exportar Lista de Clientes para CSV
  const handleExportarCsv = () => {
    if (clientes.length === 0) {
      mostrarAviso('Nenhum cliente disponível para exportação.');
      return;
    }

    const headers = [
      'Nome',
      'Documento (CPF/CNPJ)',
      'Telefone 1',
      'Telefone 2',
      'WhatsApp',
      'E-mail',
      'Saldo Devedor (R$)',
      'Limite Crédito (R$)',
      'Permite Fiado',
      'Data Aniversário',
      'Endereço Completo',
      'Observações'
    ];

    const formatMoedaCsv = (val: number | string | null | undefined) => {
      return Number(val || 0).toFixed(2).replace('.', ',');
    };

    const rows = clientes.map(c => [
      `"${c.nome.replace(/"/g, '""')}"`,
      `"${c.numero_documento || ''}"`,
      `"${c.telefone || ''}"`,
      `"${c.telefone2 || ''}"`,
      `"${c.whatsapp || ''}"`,
      `"${c.email || ''}"`,
      `"${formatMoedaCsv(c.saldo_devedor_fiado)}"`,
      `"${formatMoedaCsv(c.limite_credito)}"`,
      `"${c.permite_fiado ? 'Sim' : 'Não'}"`,
      `"${c.data_aniversario || ''}"`,
      `"${(c.endereco_principal || '').replace(/"/g, '""')}"`,
      `"${(c.observacoes || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map(r => r.join(';'))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `clientes_rubi_${obterDataLocalYYYYMMDD()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Obter Iniciais do Nome para o Avatar
  const getIniciais = (nomeCompleto: string) => {
    const partes = nomeCompleto.trim().split(' ').filter(Boolean);
    if (partes.length === 0) return 'CL';
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
    return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
  };

  const { totalFiadoVencido, totalFiadoAVencer } = useMemo(() => {
    let vencido = 0;
    let aVencer = 0;
    clientes.forEach(c => {
      const saldo = Number(c.saldo_devedor_fiado || 0);
      if (saldo > 0) {
        const v = Math.min(saldo, vencidosPorCliente[c.id] || 0);
        const av = Math.max(0, saldo - v);
        vencido += v;
        aVencer += av;
      }
    });
    return { totalFiadoVencido: vencido, totalFiadoAVencer: aVencer };
  }, [clientes, vencidosPorCliente]);

  const cadernetaAtivaLoja = Boolean(loja?.caderneta_ativa ?? loja?.configuracoes_extras?.pagamentos?.caderneta_ativa);
  const fiadoAtivoLoja = !cadernetaAtivaLoja && (
    (loja?.configuracoes_extras?.pagamentos?.permitir_fiado ?? true) !== false
  );
  const creditoAtivoLoja = cadernetaAtivaLoja || fiadoAtivoLoja;
  const desktopColSpan = 3 + (fiadoAtivoLoja ? 2 : cadernetaAtivaLoja ? 1 : 0);
  const gridColsKpiMobile =
    fiadoAtivoLoja
      ? 'grid-cols-3'
      : cadernetaAtivaLoja
      ? 'grid-cols-2'
      : 'grid-cols-1';
  const totalClientesComFiado = clientes.filter(c => Number(c.saldo_devedor_fiado || 0) > 0).length;
  const totalClientesVencidos = clientes.filter(c => Number(c.saldo_devedor_fiado || 0) > 0 && ((vencidosPorCliente[c.id] || 0) > 0 || vencidosClienteIds.has(c.id))).length;
  const totalClientesCaderneta = clientes.filter(c => Boolean(c.permite_caderneta) || Number(c.saldo_devedor_caderneta || 0) > 0).length;
  const totalClientesComDebitoCaderneta = clientes.filter(c => Number(c.saldo_devedor_caderneta || 0) > 0).length;
  const totalSaldoDevedorCaderneta = clientes.reduce((acc, c) => acc + Number(c.saldo_devedor_caderneta || 0), 0);

  // Filtragem de clientes pela busca e pelos cards/botão (TODOS / FIADO / VENCIDO / CADERNETA)
  const clientesFiltrados = clientes.filter(c => {
    const saldo = Number(c.saldo_devedor_fiado || 0);
    const saldoCad = Number(c.saldo_devedor_caderneta || 0);
    const vencidoCli = Math.min(saldo, vencidosPorCliente[c.id] || 0);
    const aVencerCli = Math.max(0, saldo - vencidoCli);

    if (filtroStatus === 'fiado' && aVencerCli <= 0) {
      return false;
    }
    if (filtroStatus === 'vencido' && vencidoCli <= 0) {
      return false;
    }
    if (filtroStatus === 'caderneta' && !c.permite_caderneta && saldoCad <= 0) {
      return false;
    }
    if (filtroApenasFiado && (cadernetaAtivaLoja ? saldoCad <= 0 : saldo <= 0)) {
      return false;
    }
    const termo = busca.toLowerCase().trim();
    if (!termo) return true;
    return (
      c.nome.toLowerCase().includes(termo) ||
      (c.whatsapp && c.whatsapp.includes(termo)) ||
      (c.telefone && c.telefone.includes(termo)) ||
      (c.telefone2 && c.telefone2.includes(termo)) ||
      (c.numero_documento && c.numero_documento.includes(termo)) ||
      (c.email && c.email.toLowerCase().includes(termo))
    );
  }).sort((a, b) =>
    ordemCrescente ? a.nome.localeCompare(b.nome, 'pt-BR') : b.nome.localeCompare(a.nome, 'pt-BR')
  );

  if (clientePerfilMobile) {
    return (
      <ClientePerfilMobile
        cliente={clientePerfilMobile}
        onVoltar={() => setClientePerfilMobile(null)}
        onClienteAtualizado={(c) => {
          setClientePerfilMobile(c);
          handleClienteCadastrado(c);
          carregarFiadosVencidos();
        }}
        onClienteExcluido={(id) => {
          setClientes(prev => prev.filter(c => c.id !== id));
          setClientePerfilMobile(null);
          carregarFiadosVencidos();
        }}
      />
    );
  }

  return (
    <div className="h-full w-full overflow-hidden select-none">
      {/* 1. VISÃO MOBILE EXCLUSIVA (CANÔNICA TEMA CLARO E TEMA ESCURO) */}
      <div className={`block md:hidden h-full flex flex-col overflow-hidden ${isDark ? 'bg-[#08131A] text-white' : 'bg-slate-100 text-black'}`}>
        {/* Header Superior Mobile Unificado */}
        <MobileHeader
          titulo={`Clientes (${clientes.length})`}
          acoesDireita={
            <div className="flex items-center gap-1.5">
              {/* Botão (CADERNETA / FIADO) */}
              {creditoAtivoLoja && (
              <button
                type="button"
                onClick={() => {
                  const alvo = cadernetaAtivaLoja ? 'caderneta' : 'fiado';
                  setFiltroStatus(prev => prev === alvo ? 'todos' : alvo);
                  setFiltroApenasFiado(false);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer border ${
                  (cadernetaAtivaLoja ? filtroStatus === 'caderneta' : filtroStatus === 'fiado')
                    ? 'bg-emerald-600/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40 shadow-xs'
                    : isDark
                    ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
                title={cadernetaAtivaLoja ? 'Filtrar clientes da Caderneta' : 'Filtrar clientes com fiado em aberto'}
              >
                <BookOpen className="w-3.5 h-3.5 text-emerald-500" />
                <span>{cadernetaAtivaLoja ? 'Caderneta' : 'Fiado'}</span>
                {(cadernetaAtivaLoja ? totalClientesComDebitoCaderneta : totalClientesComFiado) > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-600 dark:text-emerald-300">
                    {cadernetaAtivaLoja ? totalClientesComDebitoCaderneta : totalClientesComFiado}
                  </span>
                )}
              </button>
              )}

              {/* Botão Ordenação A-Z Mobile */}
              <button
                type="button"
                onClick={() => setOrdemCrescente((prev) => !prev)}
                className={`hubi-btn-neutral p-2 rounded-xl border text-xs font-semibold transition cursor-pointer flex items-center justify-center ${
                  isDark
                    ? 'bg-[#000000] border-slate-700 text-slate-300 hover:text-white'
                    : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-black'
                }`}
                title="Alternar Ordem Alfabética"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
              </button>

              {/* Botão Exportar CSV Mobile */}
              {permissions.podeExportarRelatorios && (
                <button
                  type="button"
                  onClick={handleExportarCsv}
                  className={`hubi-btn-neutral p-2 rounded-xl border text-xs font-semibold transition cursor-pointer flex items-center justify-center ${
                    isDark
                      ? 'bg-[#000000] border-slate-700 text-slate-300 hover:text-white'
                      : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-black'
                  }`}
                  title="Exportar Clientes CSV"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Botão Importar Mobile */}
              <button
                type="button"
                onClick={() => setModalImportarAberto(true)}
                className={`hubi-btn-neutral p-2 rounded-xl border text-xs font-semibold transition cursor-pointer flex items-center justify-center ${
                  isDark
                    ? 'bg-[#000000] border-slate-700 text-slate-300 hover:text-white'
                    : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-black'
                }`}
                title="Importar Clientes em Lote"
              >
                <Upload className="w-3.5 h-3.5" />
              </button>

              {/* Botão + Novo */}
              <button
                type="button"
                onClick={() => {
                  setClienteEditar(null);
                  setModalNovoCliente(true);
                }}
                className="hubi-btn-cta inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition active:scale-95 cursor-pointer border border-emerald-500"
                title="Cadastrar Novo Cliente"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Novo</span>
              </button>
            </div>
          }
        />

        {/* Campo de Busca Integrado */}
        <div className={`p-3 border-b shrink-0 ${isDark ? 'bg-[#000000] border-slate-700' : 'bg-white border-slate-300'}`}>
          <div className="relative">
            <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
            <input
              type="text"
              placeholder="Buscar por nome ou telefone..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className={`w-full rounded-xl pl-9 pr-8 py-2 text-xs transition focus:outline-none focus:ring-1 focus:ring-emerald-500 font-semibold ${
                isDark
                  ? 'bg-[#000000] border border-slate-700 text-white placeholder:text-slate-400 focus:border-emerald-500'
                  : 'bg-slate-100 border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-600'
              }`}
            />
            {busca && (
              <button
                onClick={() => setBusca('')}
                className={`absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-black'}`}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Resumo de Débito / Fiado: Indicadores de Topo */}
        <div className={`p-3 grid ${gridColsKpiMobile} gap-2 shrink-0 ${isDark ? 'bg-[#08131A]' : 'bg-slate-100'}`}>
          {/* Card 1: Clientes */}
          <div
            onClick={() => {
              setFiltroStatus('todos');
              setFiltroApenasFiado(false);
            }}
            className={`p-2.5 rounded-2xl border transition cursor-pointer flex ${creditoAtivoLoja ? 'flex-col justify-between' : 'items-center justify-between'} ${
              filtroStatus === 'todos'
                ? isDark
                  ? 'bg-[#000000] border-2 border-slate-400 shadow-sm'
                  : 'bg-white border-2 border-slate-400 shadow-sm'
                : isDark
                ? 'bg-[#000000] border border-slate-700 hover:border-slate-600'
                : 'bg-white border-2 border-slate-300 hover:border-slate-400'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className={`text-xs font-bold uppercase truncate ${isDark ? 'text-slate-300' : 'text-black'}`}>
                {creditoAtivoLoja ? 'Clientes' : 'Total de Clientes'}
              </span>
              {creditoAtivoLoja && filtroStatus === 'todos' && (
                <span className={`w-1.5 h-1.5 rounded-full ${isDark ? 'bg-white' : 'bg-black'}`}></span>
              )}
            </div>
            <p className={`text-xs sm:text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>
              {clientes.length}
            </p>
          </div>

          {/* Card 2: Fiado (somatório a vencer) */}
          {fiadoAtivoLoja && (
          <div
            onClick={() => {
              const novo = filtroStatus === 'fiado' ? 'todos' : 'fiado';
              setFiltroStatus(novo);
              setFiltroApenasFiado(false);
            }}
            className={`p-2.5 rounded-2xl border transition cursor-pointer flex flex-col justify-between ${
              filtroStatus === 'fiado'
                ? isDark
                  ? 'bg-[#000000] border-2 border-amber-400 text-amber-400 shadow-sm'
                  : 'bg-amber-50 border-2 border-amber-500 text-amber-900 shadow-sm'
                : isDark
                ? 'bg-[#000000] border border-slate-700 hover:border-amber-500/50 text-amber-400'
                : 'bg-white border-2 border-slate-300 hover:border-amber-400 text-amber-700'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase truncate">Fiado</span>
              {filtroStatus === 'fiado' && (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
              )}
            </div>
            <p className="text-xs sm:text-sm font-black truncate">
              R$ {totalFiadoAVencer.toFixed(2)}
            </p>
          </div>
          )}

          {/* Card 3: Vencido (somatório vencidos e não pagos) */}
          {fiadoAtivoLoja && (
          <div
            onClick={() => {
              const novo = filtroStatus === 'vencido' ? 'todos' : 'vencido';
              setFiltroStatus(novo);
              setFiltroApenasFiado(false);
            }}
            className={`p-2.5 rounded-2xl border transition cursor-pointer flex flex-col justify-between ${
              filtroStatus === 'vencido'
                ? isDark
                  ? 'bg-[#000000] border-2 border-rose-400 text-rose-400 shadow-sm'
                  : 'bg-rose-50 border-2 border-rose-500 text-rose-900 shadow-sm'
                : isDark
                ? 'bg-[#000000] border border-slate-700 hover:border-rose-500/50 text-rose-400'
                : 'bg-white border-2 border-slate-300 hover:border-rose-400 text-rose-700'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase truncate">Vencido</span>
              {filtroStatus === 'vencido' && (
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
              )}
            </div>
            <p className="text-xs sm:text-sm font-black truncate">
              R$ {totalFiadoVencido.toFixed(2)}
            </p>
          </div>
          )}

          {/* Card 4: Caderneta (Visível se ativa na loja) */}
          {cadernetaAtivaLoja && (
            <div
              onClick={() => {
                const novo = filtroStatus === 'caderneta' ? 'todos' : 'caderneta';
                setFiltroStatus(novo);
                setFiltroApenasFiado(false);
              }}
              className={`p-2.5 rounded-2xl border transition cursor-pointer flex flex-col justify-between ${
                filtroStatus === 'caderneta'
                  ? isDark
                    ? 'bg-[#000000] border-2 border-emerald-500 text-emerald-400 shadow-sm'
                    : 'bg-emerald-50 border-2 border-emerald-600 text-emerald-900 shadow-sm'
                  : isDark
                  ? 'bg-[#000000] border border-slate-700 hover:border-emerald-500/50 text-emerald-400'
                  : 'bg-white border-2 border-slate-300 hover:border-emerald-500 text-emerald-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase truncate">Caderneta</span>
                {filtroStatus === 'caderneta' && (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                )}
              </div>
              <p className="text-xs sm:text-sm font-black truncate">
                R$ {totalSaldoDevedorCaderneta.toFixed(2)}
              </p>
            </div>
          )}
        </div>

        {/* Lista de Clientes em Cards */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {carregando ? (
            <div className={`text-center py-16 text-sm leading-relaxed font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>Carregando clientes...</div>
          ) : clientesFiltrados.length === 0 ? (
            <div className={`text-center py-16 text-sm leading-relaxed font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>Nenhum cliente encontrado.</div>
          ) : (
            clientesFiltrados.map((cliente) => {
              const emDebito = Number(cliente.saldo_devedor_fiado || 0) > 0;
              const emDebitoCaderneta = Number(cliente.saldo_devedor_caderneta || 0) > 0;
              const estaVencido = emDebito && vencidosClienteIds.has(cliente.id);
              const phoneWhatsapp = cliente.whatsapp || cliente.telefone;

              return (
                <div
                  key={cliente.id}
                  onClick={() => setClientePerfilMobile(cliente)}
                  className={`p-3 rounded-2xl transition cursor-pointer space-y-2 shadow-xs ${
                    isDark
                      ? 'bg-[#000000] border border-slate-700 hover:bg-slate-900/60 active:bg-slate-900'
                      : 'bg-white border-2 border-slate-300 hover:bg-slate-50 active:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-9 h-9 rounded-full font-bold text-xs flex items-center justify-center shrink-0 ${
                        isDark
                          ? 'bg-[#000000] text-emerald-400 border border-emerald-500/50'
                          : 'bg-emerald-50 text-emerald-800 border-2 border-emerald-300'
                      }`}>
                        {getIniciais(cliente.nome)}
                      </div>
                      <div className="min-w-0">
                        <span className={`font-bold block truncate text-sm ${isDark ? 'text-white' : 'text-black'}`}>
                          {cliente.nome}
                        </span>
                        {phoneWhatsapp && (
                          <span className={`text-sm leading-relaxed block truncate font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                            {formatarTelefone(phoneWhatsapp)}
                          </span>
                        )}
                        {cadernetaAtivaLoja && (Boolean(cliente.permite_caderneta) || emDebitoCaderneta) && (
                          <span className={`text-[11px] font-semibold block truncate ${isDark ? 'text-emerald-400/90' : 'text-emerald-700'}`}>
                            {formatarResumoCicloCaderneta(obterConfigCicloCliente(cliente, loja))}
                          </span>
                        )}
                        {(() => {
                          const dataOp = obterDataOperacao();
                          const venceCadHoje =
                            cadernetaAtivaLoja &&
                            emDebitoCaderneta &&
                            Boolean(cliente.permite_caderneta) &&
                            cadernetaVenceNaData(cliente, loja, dataOp);
                          const infoFiadoHoje = fiadoAtivoLoja ? fiadoVenceHojePorCliente[cliente.id] : undefined;
                          const venceHoje = venceCadHoje || Boolean(infoFiadoHoje);
                          if (!venceHoje) return null;

                          const enviadoHoje = lembretesEnviadosHoje[cliente.id];
                          if (enviadoHoje) {
                            return (
                              <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Lembrete enviado hoje</span>
                              </span>
                            );
                          }
                          if (!phoneWhatsapp) return null;
                          return (
                            <button
                              type="button"
                              onClick={(ev) =>
                                handleEnviarLembreteManualHoje(
                                  ev,
                                  cliente,
                                  venceCadHoje ? 'caderneta' : 'fiado',
                                  venceCadHoje
                                    ? Number(cliente.saldo_devedor_caderneta || 0)
                                    : Number(infoFiadoHoje?.valor || 0),
                                  infoFiadoHoje?.numerosPedidos || []
                                )
                              }
                              className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 transition cursor-pointer"
                              title="Vence hoje! Enviar lembrete gratuito via WhatsApp"
                            >
                              <MessageCircle className="w-3 h-3 text-emerald-600" />
                              <span>Enviar lembrete hoje</span>
                            </button>
                          );
                        })()}
                      </div>
                    </div>

                    {creditoAtivoLoja && (
                    <div className="text-right shrink-0 flex flex-col items-end gap-1">
                      {cadernetaAtivaLoja && emDebitoCaderneta ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setClienteExtratoCaderneta(cliente);
                          }}
                          className="text-right px-2 py-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 transition cursor-pointer"
                        >
                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold block">Caderneta • Extrato</span>
                          <span className={`font-black text-xs sm:text-sm font-mono ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {formatarMoeda(cliente.saldo_devedor_caderneta || 0)}
                          </span>
                        </button>
                      ) : cadernetaAtivaLoja && cliente.permite_caderneta ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setClienteExtratoCaderneta(cliente);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold hover:bg-emerald-500/20 transition cursor-pointer"
                        >
                          <BookOpen className="w-3 h-3" />
                          <span>Caderneta</span>
                        </button>
                      ) : fiadoAtivoLoja && emDebito ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setClienteHistoricoFiado(cliente);
                          }}
                          className="text-right cursor-pointer"
                        >
                          <div className="flex items-center justify-end gap-1">
                            {estaVencido && (
                              <span className={`px-1.5 py-0.2 rounded text-[9px] font-black ${
                                isDark
                                  ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                                  : 'bg-rose-50 text-rose-800 border border-rose-300'
                              }`}>
                                Vencido
                              </span>
                            )}
                            <span className="text-[10px] text-amber-500 font-bold block">Valor Fiado</span>
                          </div>
                          <span className={`font-black text-xs sm:text-sm ${estaVencido ? 'text-rose-500' : 'text-amber-500'}`}>
                            R$ {Number(cliente.saldo_devedor_fiado).toFixed(2)}
                          </span>
                        </button>
                      ) : (
                        <span className={`text-sm font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>Em dia</span>
                      )}
                    </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 2. VISÃO DESKTOP (UNIFICADA COM DESIGN SYSTEM) */}
      <div className={`hidden md:flex flex-col h-full overflow-hidden font-sans ${isDark ? 'bg-[#08131A] text-white' : 'bg-slate-100 text-black'}`}>
        {/* ========================================================================= */}
        {/* HEADER DA TELA (ESTILO EXATO DA IMAGEM DO KYTE)                           */}
        {/* ========================================================================= */}
        <div className={`p-4 sm:p-6 lg:px-8 border-b space-y-4 ${isDark ? 'border-slate-700 bg-[#08131A]' : 'border-slate-300 bg-slate-100'}`}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Título Principal */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className={`p-2.5 rounded-2xl border transition cursor-pointer ${
                isDark
                  ? 'bg-[#000000] border-slate-700 hover:bg-slate-900 text-white'
                  : 'bg-white border-2 border-slate-300 hover:bg-slate-50 text-black'
              }`}
              title="Voltar"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className={`text-2xl sm:text-3xl font-black tracking-tight flex items-center gap-2.5 ${isDark ? 'text-white' : 'text-black'}`}>
                <span>Clientes</span>
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                  isDark
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                }`}>
                  {clientes.length}
                </span>
              </h1>
            </div>
          </div>

          {/* Barra de Ações: Busca + Exportar + Novo Cliente */}
          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
            {/* Input de Busca estilo Kyte */}
            <div className="relative flex-1 sm:w-72">
              <input
                type="text"
                placeholder="Procure por nome"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className={`w-full border rounded-full pl-4 pr-9 py-2 text-xs font-medium transition shadow-inner focus:outline-none focus:border-emerald-500 ${
                  isDark
                    ? 'bg-[#000000] border-slate-700 text-white placeholder:text-slate-500'
                    : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400'
                }`}
              />
              <Search className={`w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-400' : 'text-slate-600'}`} />
            </div>

            {/* Botão Exportar (Apenas se autorizado) */}
            {permissions.podeExportarRelatorios && (
              <button
                type="button"
                onClick={handleExportarCsv}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer shadow-sm shrink-0 ${
                  isDark
                    ? 'bg-[#000000] hover:bg-slate-900 border-slate-700 text-white'
                    : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black'
                }`}
                title="Exportar Lista em CSV"
              >
                <Download className={`w-4 h-4 ${isDark ? 'text-slate-400' : 'text-slate-700'}`} />
                <span>Exportar</span>
              </button>
            )}

            {/* Botão Importar */}
            <button
              type="button"
              onClick={() => setModalImportarAberto(true)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer shadow-sm shrink-0 ${
                isDark
                  ? 'bg-[#000000] hover:bg-slate-900 border-slate-700 text-white'
                  : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black'
              }`}
              title="Importar Clientes em Lote (WhatsApp / CSV / Google)"
            >
              <Upload className={`w-4 h-4 ${isDark ? 'text-slate-400' : 'text-slate-700'}`} />
              <span>Importar</span>
            </button>

            {/* Botão + Cliente */}
            <button
              type="button"
              onClick={() => {
                setClienteEditar(null);
                setModalNovoCliente(true);
              }}
              className="hubi-btn-cta inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs border border-emerald-500 shadow-sm shadow-emerald-600/20 transition cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>+ Cliente</span>
            </button>

            {/* Botão Contextual (FIADO ou CADERNETA) do lado do botão + Cliente */}
            {creditoAtivoLoja && (
            <button
              type="button"
              onClick={() => setFiltroApenasFiado(prev => !prev)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition cursor-pointer shrink-0 border ${
                filtroApenasFiado
                  ? isDark
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400 font-bold'
                    : 'bg-emerald-50 border-emerald-300 text-emerald-700 font-bold'
                  : isDark
                    ? 'bg-[#000000] hover:bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                    : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-700'
              }`}
              title={cadernetaAtivaLoja ? 'Listar apenas clientes que possuem caderneta em aberto' : 'Listar apenas clientes que possuem fiado em aberto'}
            >
              <Filter className="w-4 h-4" />
              <span>{cadernetaAtivaLoja ? 'Caderneta' : 'Fiado'} ({cadernetaAtivaLoja ? totalClientesComDebitoCaderneta : totalClientesComFiado})</span>
            </button>
            )}
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* TABELA EM LISTA (ESTILO EXATO DO KYTE COM AVATAR, TELEFONE, SALDO, AÇÕES) */}
      {/* ========================================================================= */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:px-8">
        <div className={`border-2 rounded-2xl shadow-sm overflow-hidden ${isDark ? 'bg-[#08131A] border-slate-400' : 'bg-slate-100 border-slate-300'}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              {/* Cabeçalho da Tabela */}
              <thead>
                <tr className={`border-b text-[11px] font-black uppercase tracking-wider ${isDark ? 'border-slate-700 text-white bg-[#000000]' : 'border-b-2 border-slate-300 text-black bg-slate-200/80'}`}>
                  <th
                    className={`py-3.5 px-4 sm:px-6 cursor-pointer transition select-none ${isDark ? 'hover:text-emerald-400' : 'hover:text-emerald-700'}`}
                    onClick={() => setOrdemCrescente(!ordemCrescente)}
                  >
                    <div className="flex items-center gap-1.5">
                      <span>Nome</span>
                      <ArrowUpDown className={`w-3.5 h-3.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`} />
                    </div>
                  </th>
                  <th className="py-3.5 px-4">Celular/WhatsApp</th>
                  {cadernetaAtivaLoja && (
                    <th className="py-3.5 px-4">Valor Caderneta</th>
                  )}
                  {fiadoAtivoLoja && (
                    <>
                      <th className="py-3.5 px-4">Valor Fiado</th>
                      <th className="py-3.5 px-4">Valor Vencido</th>
                    </>
                  )}
                  <th className="py-3.5 px-4 text-right">Ações</th>
                </tr>
              </thead>

              {/* Corpo da Tabela */}
              <tbody className={`divide-y text-sm ${isDark ? 'divide-slate-800 bg-[#000000]' : 'divide-slate-200 bg-white'}`}>
                {carregando ? (
                  <tr>
                    <td colSpan={desktopColSpan} className={`py-16 text-center text-sm leading-relaxed font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                      Carregando clientes...
                    </td>
                  </tr>
                ) : clientesFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={desktopColSpan} className="py-16 text-center">
                      <div className="flex flex-col items-center justify-center space-y-2">
                        <Users className={`w-8 h-8 opacity-40 ${isDark ? 'text-slate-400' : 'text-black'}`} />
                        <p className={`text-sm leading-relaxed font-bold ${isDark ? 'text-slate-200' : 'text-black'}`}>Nenhum cliente cadastrado.</p>
                        <button
                          type="button"
                          onClick={() => {
                            setClienteEditar(null);
                            setModalNovoCliente(true);
                          }}
                          className={`text-sm font-black underline cursor-pointer ${isDark ? 'text-emerald-400 hover:text-emerald-300' : 'text-emerald-700 hover:text-emerald-800'}`}
                        >
                          Clique aqui para cadastrar seu primeiro cliente
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  clientesFiltrados.map((cliente) => {
                    const saldoFiadoCli = Number(cliente.saldo_devedor_fiado || 0);
                    const emDebito = saldoFiadoCli > 0;
                    const vencidoFiadoCli = Math.min(saldoFiadoCli, vencidosPorCliente[cliente.id] || 0);
                    const aVencerFiadoCli = Math.max(0, saldoFiadoCli - vencidoFiadoCli);
                    const emDebitoCaderneta = Number(cliente.saldo_devedor_caderneta || 0) > 0;
                    const phoneWhatsapp =
                      cliente.whatsapp ||
                      (cliente.telefone_is_whatsapp ? cliente.telefone : cliente.telefone);

                    return (
                      <tr
                        key={cliente.id}
                        className={`transition duration-150 group ${isDark ? 'hover:bg-slate-900/60' : 'hover:bg-slate-50'}`}
                      >
                        {/* Coluna 1: Avatar + Nome */}
                        <td className="py-3 px-4 sm:px-6">
                          <div className="flex items-center gap-3">
                            {/* Avatar com Iniciais */}
                            <div className={`w-9 h-9 rounded-full font-bold text-xs flex items-center justify-center shrink-0 shadow-sm transition ${
                              isDark
                                ? 'bg-[#000000] border border-slate-700 text-white group-hover:border-emerald-500/40 group-hover:text-emerald-400'
                                : 'bg-white border-2 border-slate-300 text-black group-hover:border-emerald-600 group-hover:text-emerald-700'
                            }`}>
                              {getIniciais(cliente.nome)}
                            </div>
                            <div className="min-w-0">
                              <span
                                onClick={() => {
                                  if (cadernetaAtivaLoja && (emDebitoCaderneta || cliente.permite_caderneta)) {
                                    setClienteExtratoCaderneta(cliente);
                                  } else if (fiadoAtivoLoja && emDebito) {
                                    setClienteHistoricoFiado(cliente);
                                  } else if (window.innerWidth < 1024) {
                                    setClientePerfilMobile(cliente);
                                  } else {
                                    setClienteEditar(cliente);
                                    setModalNovoCliente(true);
                                  }
                                }}
                                className={`font-black block truncate text-xs sm:text-sm cursor-pointer transition ${isDark ? 'text-white group-hover:text-emerald-400' : 'text-black group-hover:text-emerald-700'}`}
                                title={cadernetaAtivaLoja ? "Clique para abrir extrato da caderneta ou perfil" : fiadoAtivoLoja && emDebito ? "Clique para ver histórico de compras fiado e receber" : "Clique para ver perfil do cliente"}
                              >
                                {cliente.nome}
                              </span>
                              {cadernetaAtivaLoja && (Boolean(cliente.permite_caderneta) || emDebitoCaderneta) && (
                                <span className={`text-[11px] font-semibold block truncate ${isDark ? 'text-emerald-400/90' : 'text-emerald-700'}`}>
                                  {formatarResumoCicloCaderneta(obterConfigCicloCliente(cliente, loja))}
                                </span>
                              )}
                              {(() => {
                                const dataOp = obterDataOperacao();
                                const venceCadHoje =
                                  cadernetaAtivaLoja &&
                                  emDebitoCaderneta &&
                                  Boolean(cliente.permite_caderneta) &&
                                  cadernetaVenceNaData(cliente, loja, dataOp);
                                const infoFiadoHoje = fiadoAtivoLoja ? fiadoVenceHojePorCliente[cliente.id] : undefined;
                                const venceHoje = venceCadHoje || Boolean(infoFiadoHoje);
                                if (!venceHoje) return null;

                                const enviadoHoje = lembretesEnviadosHoje[cliente.id];
                                if (enviadoHoje) {
                                  return (
                                    <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>Lembrete enviado hoje</span>
                                    </span>
                                  );
                                }
                                if (!phoneWhatsapp) return null;
                                return (
                                  <button
                                    type="button"
                                    onClick={(ev) =>
                                      handleEnviarLembreteManualHoje(
                                        ev,
                                        cliente,
                                        venceCadHoje ? 'caderneta' : 'fiado',
                                        venceCadHoje
                                          ? Number(cliente.saldo_devedor_caderneta || 0)
                                          : Number(infoFiadoHoje?.valor || 0),
                                        infoFiadoHoje?.numerosPedidos || []
                                      )
                                    }
                                    className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 transition cursor-pointer"
                                    title="Vence hoje! Enviar lembrete gratuito via WhatsApp"
                                  >
                                    <MessageCircle className="w-3 h-3 text-emerald-600" />
                                    <span>Enviar lembrete hoje</span>
                                  </button>
                                );
                              })()}
                            </div>
                          </div>
                        </td>

                        {/* Coluna 2: Celular/WhatsApp */}
                        <td className="py-3 px-4">
                          {phoneWhatsapp ? (
                            <a
                              href={`https://api.whatsapp.com/send?phone=${normalizarTelefoneComDDI(phoneWhatsapp)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`inline-flex items-center gap-1.5 font-bold hover:underline transition ${isDark ? 'text-slate-200 hover:text-emerald-400' : 'text-black hover:text-emerald-700'}`}
                            >
                              <MessageCircle className={`w-3.5 h-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                              <span>{formatarTelefone(phoneWhatsapp)}</span>
                            </a>
                          ) : (
                            <span className={isDark ? 'text-slate-400 font-bold' : 'text-black font-bold'}>-</span>
                          )}
                        </td>

                        {/* Colunas Contextuais: VALOR CADERNETA ou VALOR FIADO + VALOR VENCIDO */}
                        {cadernetaAtivaLoja && (
                          <td className="py-3 px-4 font-bold">
                            {emDebitoCaderneta ? (
                              <button
                                type="button"
                                onClick={() => setClienteExtratoCaderneta(cliente)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl transition cursor-pointer text-xs font-black font-mono shadow-xs active:scale-95 ${
                                  isDark
                                    ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-amber-400'
                                    : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-amber-700'
                                }`}
                                title="Abrir Extrato e Pagamento da Caderneta"
                              >
                                <span>{formatarMoeda(cliente.saldo_devedor_caderneta || 0)}</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setClienteExtratoCaderneta(cliente)}
                                className={`font-mono font-bold cursor-pointer hover:underline ${isDark ? 'text-slate-400 hover:text-slate-200' : 'text-black hover:text-emerald-700'}`}
                                title="Ver Extrato da Caderneta"
                              >
                                R$ 0,00
                              </button>
                            )}
                          </td>
                        )}

                        {fiadoAtivoLoja && (
                          <>
                            <td className="py-3 px-4 font-bold">
                              {aVencerFiadoCli > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => setClienteHistoricoFiado(cliente)}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl transition cursor-pointer text-xs font-black font-mono shadow-xs active:scale-95 ${
                                    isDark
                                      ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-amber-400'
                                      : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-amber-700'
                                  }`}
                                  title="Clique para abrir histórico de fiado a vencer e receber"
                                >
                                  <span>{formatarMoeda(aVencerFiadoCli)}</span>
                                </button>
                              ) : (
                                <span className={`font-mono font-bold ${isDark ? 'text-slate-400' : 'text-black'}`}>R$ 0,00</span>
                              )}
                            </td>

                            <td className="py-3 px-4 font-bold">
                              {vencidoFiadoCli > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => setClienteHistoricoFiado(cliente)}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl transition cursor-pointer text-xs font-black font-mono shadow-xs active:scale-95 ${
                                    isDark
                                      ? 'bg-[#000000] hover:bg-slate-900 border border-rose-500/40 text-rose-400'
                                      : 'bg-rose-50 hover:bg-rose-100 border-2 border-rose-300 text-rose-700'
                                  }`}
                                  title="Clique para abrir histórico de fiado vencido e receber"
                                >
                                  <span>{formatarMoeda(vencidoFiadoCli)}</span>
                                </button>
                              ) : (
                                <span className={`font-mono font-bold ${isDark ? 'text-slate-400' : 'text-black'}`}>R$ 0,00</span>
                              )}
                            </td>
                          </>
                        )}

                        {/* Coluna 5: Ações (Detalhes / Ver Caderneta/Fiado / Ver Endereço / Alterar) */}
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Botão Detalhes do Cliente (Desktop) */}
                            <button
                              type="button"
                              onClick={() => setClienteDetalhesDesktop(cliente)}
                              className={`p-1.5 rounded-lg transition cursor-pointer ${
                                isDark
                                  ? 'text-emerald-400 hover:bg-emerald-500/15'
                                  : 'text-emerald-700 hover:bg-emerald-100'
                              }`}
                              title="Detalhes do Cliente"
                              aria-label="Detalhes do Cliente"
                            >
                              <Eye className="w-4 h-4" />
                            </button>

                            {/* Botão Ver Caderneta se a modalidade for Caderneta */}
                            {cadernetaAtivaLoja && (Boolean(cliente.permite_caderneta) || emDebitoCaderneta) && (
                              <button
                                type="button"
                                onClick={() => setClienteExtratoCaderneta(cliente)}
                                className="p-1.5 rounded-lg text-amber-500 hover:bg-amber-500/20 transition cursor-pointer"
                                title="Ver Extrato da Caderneta e Abater"
                              >
                                <Receipt className="w-4 h-4" />
                              </button>
                            )}

                            {/* Botão Ver Fiado se a modalidade for Fiado e houver débito */}
                            {fiadoAtivoLoja && emDebito && (
                              <button
                                type="button"
                                onClick={() => setClienteHistoricoFiado(cliente)}
                                className="p-1.5 rounded-lg text-amber-400 hover:bg-amber-500/20 transition cursor-pointer"
                                title="Ver Histórico de Fiado e Receber"
                              >
                                <FileText className="w-4 h-4" />
                              </button>
                            )}

                            {/* Botão Ver Endereço / Detalhes */}
                            {(cliente.endereco_principal || cliente.endereco_cidade) && (
                              <button
                                type="button"
                                onClick={() => setClienteDetalhes(cliente)}
                                className={`p-1.5 rounded-lg transition cursor-pointer ${
                                  isDark
                                    ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                                    : 'text-slate-600 hover:text-black hover:bg-slate-200'
                                }`}
                                title="Ver Endereço e Detalhes"
                              >
                                <MapPin className="w-4 h-4" />
                              </button>
                            )}

                            {/* Botão Alterar / Editar Cliente */}
                            <button
                              type="button"
                              onClick={() => {
                                setClienteEditar(cliente);
                                setModalNovoCliente(true);
                              }}
                              className={`p-1.5 rounded-lg transition cursor-pointer ${
                                isDark
                                  ? 'text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10'
                                  : 'text-slate-600 hover:text-emerald-700 hover:bg-emerald-100'
                              }`}
                              title="Alterar / Editar Dados do Cliente"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      </div>

      {/* ========================================================================= */}
      {/* MODAL DETALHES DO CLIENTE / ENDEREÇO                                      */}
      {/* ========================================================================= */}
      {clienteDetalhes && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className={`border-2 rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl ${
            isDark ? 'bg-[#08131A] border-slate-400 text-white' : 'bg-slate-100 border-slate-300 text-black'
          }`}>
            <div className={`flex items-center justify-between border-b pb-3 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-full font-black flex items-center justify-center ${
                  isDark ? 'bg-[#000000] border border-slate-700 text-emerald-400' : 'bg-white border-2 border-slate-300 text-emerald-700'
                }`}>
                  {getIniciais(clienteDetalhes.nome)}
                </div>
                <div>
                  <h3 className={`font-black text-base ${isDark ? 'text-white' : 'text-black'}`}>{clienteDetalhes.nome}</h3>
                  <span className={`text-sm leading-relaxed capitalize font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Tabela: {clienteDetalhes.tabela_preco_padrao || 'Varejo'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setClienteDetalhes(null)}
                className={`hubi-btn-close-x p-1.5 rounded-xl border transition shadow-sm cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
                title="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className={`p-4 rounded-2xl border space-y-2.5 text-sm leading-relaxed ${
              isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
            }`}>
              {clienteDetalhes.numero_documento && (
                <div className="flex items-center gap-2 font-medium">
                  <FileText className={`w-4 h-4 ${isDark ? 'text-slate-400' : 'text-black'}`} />
                  <span>CPF/CNPJ: {clienteDetalhes.numero_documento}</span>
                </div>
              )}

              {clienteDetalhes.email && !clienteDetalhes.email.endsWith('@hubi.app') && (
                <div className="flex items-center gap-2 font-medium">
                  <Mail className={`w-4 h-4 ${isDark ? 'text-slate-400' : 'text-black'}`} />
                  <span>{clienteDetalhes.email}</span>
                </div>
              )}

              {clienteDetalhes.telefone && (
                <div className="flex items-center gap-2 font-bold">
                  <Phone className={isDark ? 'text-emerald-400' : 'text-emerald-600'} />
                  <span>Telefone 1: {clienteDetalhes.telefone}</span>
                </div>
              )}

              {clienteDetalhes.telefone2 && (
                <div className="flex items-center gap-2 font-medium">
                  <Phone className={`w-4 h-4 ${isDark ? 'text-slate-400' : 'text-black'}`} />
                  <span>Telefone 2: {clienteDetalhes.telefone2}</span>
                </div>
              )}

              {clienteDetalhes.data_aniversario && (
                <div className="flex items-center gap-2 font-bold">
                  <Calendar className="w-4 h-4 text-amber-500" />
                  <span>
                    Aniversário:{' '}
                    {new Date(clienteDetalhes.data_aniversario).toLocaleDateString('pt-BR', {
                      timeZone: 'UTC'
                    })}
                  </span>
                </div>
              )}

              <div className={`pt-2 border-t space-y-1 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                <span className={`font-black block ${isDark ? 'text-white' : 'text-black'}`}>Endereço Completo:</span>
                <div className={`flex items-start gap-2 text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  <MapPin className={`w-4 h-4 shrink-0 mt-1 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                  <span>
                    {clienteDetalhes.endereco_principal ||
                      `${clienteDetalhes.endereco_logradouro || ''}, ${clienteDetalhes.endereco_numero || 'S/N'} - ${clienteDetalhes.endereco_bairro || ''}, ${clienteDetalhes.endereco_cidade || ''} - ${clienteDetalhes.endereco_estado || ''}`}
                  </span>
                </div>
              </div>

              {clienteDetalhes.observacoes && (
                <div className={`pt-2 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                  <span className={`font-black block mb-0.5 ${isDark ? 'text-white' : 'text-black'}`}>Observações:</span>
                  <p className={`text-sm leading-relaxed italic ${isDark ? 'text-slate-300' : 'text-black'}`}>"{clienteDetalhes.observacoes}"</p>
                </div>
              )}
            </div>

            {fiadoAtivoLoja && (() => {
              const saldoDet = Number(clienteDetalhes.saldo_devedor_fiado || 0);
              const vencidoDet = Math.min(saldoDet, vencidosPorCliente[clienteDetalhes.id] || 0);
              const aVencerDet = Math.max(0, saldoDet - vencidoDet);

              return (
                <div className="grid grid-cols-2 gap-2.5">
                  {/* Card Valor Fiado */}
                  <button
                    type="button"
                    disabled={aVencerDet === 0}
                    onClick={() => {
                      if (aVencerDet > 0) {
                        const c = clienteDetalhes;
                        setClienteDetalhes(null);
                        setClienteHistoricoFiado(c);
                      }
                    }}
                    className={`p-3 rounded-2xl border transition text-left shadow-xs ${
                      aVencerDet > 0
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
                      R$ {aVencerDet.toFixed(2)}
                    </div>
                    <span className="text-[9px] font-bold block mt-0.5 text-amber-500">
                      {aVencerDet > 0 ? 'A vencer →' : 'Em dia'}
                    </span>
                  </button>

                  {/* Card Valor Vencido */}
                  <button
                    type="button"
                    disabled={vencidoDet === 0}
                    onClick={() => {
                      if (vencidoDet > 0) {
                        const c = clienteDetalhes;
                        setClienteDetalhes(null);
                        setClienteHistoricoFiado(c);
                      }
                    }}
                    className={`p-3 rounded-2xl border transition text-left shadow-xs ${
                      vencidoDet > 0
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
                      R$ {vencidoDet.toFixed(2)}
                    </div>
                    <span className="text-[9px] font-bold block mt-0.5 text-rose-500">
                      {vencidoDet > 0 ? 'Expirou vencimento →' : 'Tudo em dia'}
                    </span>
                  </button>
                </div>
              );
            })()}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  const c = clienteDetalhes;
                  setClienteDetalhes(null);
                  setClienteEditar(c);
                  setModalNovoCliente(true);
                }}
                className="hubi-btn-cta flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs border border-emerald-500 shadow-sm transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Editar Dados</span>
              </button>
              <button
                type="button"
                onClick={() => setClienteDetalhes(null)}
                className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  isDark
                    ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-white'
                    : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black'
                }`}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL CONFIRMAÇÃO DE EXCLUSÃO                                            */}
      {/* ========================================================================= */}
      {clienteExcluir && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className={`border-2 rounded-3xl w-full max-w-sm p-6 space-y-4 shadow-2xl text-center ${
            isDark ? 'bg-[#08131A] border-slate-400 text-white' : 'bg-slate-100 border-slate-300 text-black'
          }`}>
            <div className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto ${
              isDark ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' : 'bg-rose-100 text-rose-700 border-2 border-rose-300'
            }`}>
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className={`font-black text-base ${isDark ? 'text-white' : 'text-black'}`}>Excluir Cliente</h3>
              <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                Tem certeza que deseja remover o cadastro de <strong className={isDark ? 'text-white' : 'text-black'}>{clienteExcluir.nome}</strong>?
              </p>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setClienteExcluir(null)}
                className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  isDark
                    ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-white'
                    : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black'
                }`}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={excluindo}
                onClick={handleConfirmarExclusao}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition disabled:opacity-50 cursor-pointer shadow-sm"
              >
                {excluindo ? 'Removendo...' : 'Sim, Excluir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL NOVO / EDITAR CLIENTE                                               */}
      {/* ========================================================================= */}
      <ModalNovoCliente
        isOpen={modalNovoCliente}
        onClose={() => {
          setModalNovoCliente(false);
          setClienteEditar(null);
        }}
        onClienteCadastrado={handleClienteCadastrado}
        clienteEditar={clienteEditar}
      />

      {/* ========================================================================= */}
      {/* MODAL QUITAR FIADO                                                        */}
      {/* ========================================================================= */}
      {clienteQuitar && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className={`border-2 rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl ${
            isDark ? 'bg-[#08131A] border-slate-400 text-white' : 'bg-slate-100 border-slate-300 text-black'
          }`}>
            <div className={`flex items-center justify-between border-b pb-3 ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
              <div>
                <h3 className={`font-black text-base ${isDark ? 'text-white' : 'text-black'}`}>Quitar / Abater Fiado</h3>
                <p className={`text-sm leading-relaxed font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>{clienteQuitar.nome}</p>
              </div>
              <button
                type="button"
                onClick={() => setClienteQuitar(null)}
                className={`hubi-btn-close-x p-1.5 rounded-xl border transition shadow-sm cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
                title="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className={`p-4 rounded-2xl border text-center space-y-1 ${
              isDark ? 'bg-[#000000] border-slate-700' : 'bg-white border-2 border-slate-300'
            }`}>
              <span className={`text-sm leading-relaxed font-bold block ${isDark ? 'text-slate-300' : 'text-black'}`}>Saldo Devedor Atual</span>
              <span className="text-2xl font-black text-amber-500 font-mono">
                R$ {Number(clienteQuitar.saldo_devedor_fiado).toFixed(2)}
              </span>
            </div>

            <div className="space-y-1">
              <label className={`text-sm font-black block ${isDark ? 'text-white' : 'text-black'}`}>Valor a Abater (R$):</label>
              <input
                type="number"
                step="0.01"
                value={valorAbatimento}
                onChange={(e) => setValorAbatimento(e.target.value)}
                className={`w-full rounded-xl px-4 py-2.5 text-base font-black text-center focus:outline-none ${
                  isDark
                    ? 'bg-[#000000] border border-emerald-500 text-emerald-400'
                    : 'bg-white border-2 border-emerald-600 text-emerald-700'
                }`}
              />
            </div>

            <button
              disabled={processandoQuitacao}
              onClick={handleQuitarFiado}
              className="hubi-btn-cta w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-md border border-emerald-500 flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{processandoQuitacao ? 'Gravando...' : 'Confirmar e Enviar Recibo WhatsApp'}</span>
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL HISTÓRICO DE FIADO DO CLIENTE                                       */}
      {/* ========================================================================= */}
      {clienteHistoricoFiado && (
        <ModalHistoricoFiadoCliente
          isOpen={!!clienteHistoricoFiado}
          onClose={() => setClienteHistoricoFiado(null)}
          cliente={clienteHistoricoFiado}
          onClienteAtualizado={(cliAtualizado) => {
            handleClienteCadastrado(cliAtualizado);
            setClienteHistoricoFiado(cliAtualizado);
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL EXTRATO E GESTÃO DA CADERNETA DE MERCADINHO                          */}
      {/* ========================================================================= */}
      {clienteExtratoCaderneta && (
        <ModalExtratoCadernetaCliente
          isOpen={!!clienteExtratoCaderneta}
          onClose={() => setClienteExtratoCaderneta(null)}
          cliente={clienteExtratoCaderneta}
          onAtualizado={() => {
            carregarClientes();
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL DETALHES E HISTÓRICO COMPLETO DO CLIENTE (DESKTOP)                  */}
      {/* ========================================================================= */}
      {clienteDetalhesDesktop && (
        <ModalDetalhesClienteDesktop
          cliente={clienteDetalhesDesktop}
          onClose={() => setClienteDetalhesDesktop(null)}
          onEditarCliente={(cli) => {
            setClienteDetalhesDesktop(null);
            setClienteEditar(cli);
            setModalNovoCliente(true);
          }}
          onClienteAtualizado={(cliAtualizado) => {
            handleClienteCadastrado(cliAtualizado);
            setClienteDetalhesDesktop(cliAtualizado);
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL IMPORTAÇÃO DE CLIENTES EM LOTE                                      */}
      {/* ========================================================================= */}
      {modalImportarAberto && (
        <ModalImportarClientes
          isOpen={modalImportarAberto}
          onClose={() => setModalImportarAberto(false)}
          onSucesso={() => {
            carregarClientes();
          }}
        />
      )}
    </div>
  );
};
