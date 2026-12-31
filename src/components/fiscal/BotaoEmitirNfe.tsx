import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  Printer,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { logger } from '../../services/loggerService';
import { Loja, Pedido } from '../../types';
import { DocumentoFiscal } from '../../services/fiscal/fiscalTypes';
import { danfeImpressaoService } from '../../services/fiscal/danfeImpressaoService';
import {
  CampoDestinatarioNfe,
  DadosDestinatarioNfe,
  extrairErroEdgeFunctionFiscal,
  formatarErroFiscalAmigavel,
  MENSAGEM_ERRO_FISCAL_GENERICA,
  somenteDigitosFiscais,
  validarDestinatarioNfe,
} from '../../services/fiscal/fiscalErrorParser';
import { useTheme } from '../../contexts/ThemeContext';
import { ModalConfiguracaoFiscalPendente } from './ModalConfiguracaoFiscalPendente';

interface BotaoEmitirNfeProps {
  pedido: Pedido;
  loja: Loja;
  compacto?: boolean;
  onFecharRecibo?: () => void;
  onErroFiscal?: (mensagem: string | null) => void;
  onConfigPendente?: (mensagem: string, pendencias?: string[]) => void;
}

const TOOLTIP_NFE =
  'NF-e (Nota Fiscal Eletrônica) — modelo completo para empresas (CNPJ), envios por transportadora ou quando o cliente solicita nota fiscal.';

export const BotaoEmitirNfe: React.FC<BotaoEmitirNfeProps> = ({
  pedido,
  loja,
  compacto = false,
  onFecharRecibo,
  onErroFiscal,
  onConfigPendente,
}) => {
  const { isDark } = useTheme();
  const [documento, setDocumento] = useState<DocumentoFiscal | null>(null);
  const [verificando, setVerificando] = useState<boolean>(true);
  const [emitindo, setEmitindo] = useState<boolean>(false);
  const [baixandoTipo, setBaixandoTipo] = useState<'danfe' | 'xml' | null>(null);

  const [modalDestAberto, setModalDestAberto] = useState<boolean>(false);
  const [salvandoEEmitindo, setSalvandoEEmitindo] = useState<boolean>(false);
  const [erroModalDest, setErroModalDest] = useState<string | null>(null);
  const [buscandoCep, setBuscandoCep] = useState<boolean>(false);
  const [camposFaltantes, setCamposFaltantes] = useState<Set<CampoDestinatarioNfe>>(new Set());
  const [formDest, setFormDest] = useState<DadosDestinatarioNfe>({
    nome: '',
    numero_documento: '',
    indicador_ie: 9,
    inscricao_estadual: '',
    endereco_cep: '',
    endereco_logradouro: '',
    endereco_numero: '',
    endereco_complemento: '',
    endereco_bairro: '',
    endereco_cidade: '',
    endereco_estado: '',
  });

  const [modalConfigPendente, setModalConfigPendente] = useState<{
    aberto: boolean;
    mensagem: string;
    pendencias?: string[];
    ehConfigPendente: boolean;
  }>({ aberto: false, mensagem: '', ehConfigPendente: true });

  useEffect(() => {
    setErroModalDest(null);
    setModalDestAberto(false);
    setModalConfigPendente({
      aberto: false,
      mensagem: '',
      pendencias: undefined,
      ehConfigPendente: true,
    });
    if (!loja?.modulo_fiscal_ativo || !loja?.id || !pedido?.id) {
      setVerificando(false);
      return;
    }

    let ativo = true;
    const consultarExistente = async () => {
      try {
        const { data } = await supabase
          .from('documentos_fiscais')
          .select('*')
          .eq('loja_id', loja.id)
          .eq('pedido_id', pedido.id)
          .eq('tipo_documento', 'NFE')
          .eq('status', 'autorizada')
          .order('criado_em', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (ativo && data) {
          setDocumento(data as DocumentoFiscal);
        }
      } catch {
        // Silencioso para não bloquear o recibo
      } finally {
        if (ativo) setVerificando(false);
      }
    };

    void consultarExistente();
    return () => {
      ativo = false;
    };
  }, [loja?.id, loja?.modulo_fiscal_ativo, pedido?.id]);

  if (!loja?.modulo_fiscal_ativo) {
    return null;
  }

  const reportarErro = (msg: string | null) => {
    if (onErroFiscal) {
      onErroFiscal(msg);
      return;
    }
    if (!msg) {
      setModalConfigPendente({
        aberto: false,
        mensagem: '',
        pendencias: undefined,
        ehConfigPendente: true,
      });
      return;
    }
    setModalConfigPendente({
      aberto: true,
      mensagem: msg,
      pendencias: undefined,
      ehConfigPendente: false,
    });
  };

  const carregarDadosDestinatario = async (): Promise<DadosDestinatarioNfe> => {
    let baseCli: Partial<NonNullable<Pedido['cliente']>> = {
      ...(pedido.cliente || {}),
    };

    if (pedido.cliente_id) {
      const { data: cliDb } = await supabase
        .from('clientes')
        .select(
          'id, nome, numero_documento, inscricao_estadual, indicador_ie, endereco_cep, endereco_logradouro, endereco_numero, endereco_complemento, endereco_bairro, endereco_cidade, endereco_estado'
        )
        .eq('id', pedido.cliente_id)
        .eq('loja_id', loja.id)
        .maybeSingle();

      if (cliDb) {
        baseCli = { ...baseCli, ...cliDb };
      }

      if (!baseCli.endereco_logradouro) {
        const { data: endPrincipal } = await supabase
          .from('cliente_enderecos')
          .select('cep, logradouro, numero, complemento, bairro, cidade, uf')
          .eq('cliente_id', pedido.cliente_id)
          .order('is_principal', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (endPrincipal) {
          baseCli = {
            ...baseCli,
            endereco_cep: baseCli.endereco_cep || endPrincipal.cep || '',
            endereco_logradouro: baseCli.endereco_logradouro || endPrincipal.logradouro || '',
            endereco_numero: baseCli.endereco_numero || endPrincipal.numero || '',
            endereco_complemento: baseCli.endereco_complemento || endPrincipal.complemento || '',
            endereco_bairro: baseCli.endereco_bairro || endPrincipal.bairro || '',
            endereco_cidade: baseCli.endereco_cidade || endPrincipal.cidade || '',
            endereco_estado: baseCli.endereco_estado || endPrincipal.uf || '',
          };
        }
      }
    }

    const docDigitos = somenteDigitosFiscais(baseCli.numero_documento);
    const indRaw = Number(baseCli.indicador_ie ?? 9);
    const indicadorIe: 1 | 2 | 9 =
      indRaw === 1 || indRaw === 2 || indRaw === 9 ? indRaw : 9;

    return {
      nome: String(baseCli.nome || pedido.cliente_nome_avulso || '').trim(),
      numero_documento: docDigitos,
      indicador_ie: indicadorIe,
      inscricao_estadual: String(baseCli.inscricao_estadual || '').trim(),
      endereco_cep: somenteDigitosFiscais(baseCli.endereco_cep),
      endereco_logradouro: String(baseCli.endereco_logradouro || '').trim(),
      endereco_numero: String(baseCli.endereco_numero || '').trim(),
      endereco_complemento: String(baseCli.endereco_complemento || '').trim(),
      endereco_bairro: String(baseCli.endereco_bairro || '').trim(),
      endereco_cidade: String(baseCli.endereco_cidade || '').trim(),
      endereco_estado: String(baseCli.endereco_estado || '').trim().toUpperCase(),
    };
  };

  const dispararEmissaoNfe = async (destinatarioOverride?: DadosDestinatarioNfe) => {
    reportarErro(null);
    setEmitindo(true);
    try {
      const { data, error } = await supabase.functions.invoke('fiscal-emitir-nfe', {
        body: {
          loja_id: loja.id,
          pedido_id: pedido.id,
          ...(destinatarioOverride ? { destinatario: destinatarioOverride } : {}),
        },
      });

      if (error || !data || data.error || data.sucesso === false) {
        const parsed = await extrairErroEdgeFunctionFiscal(
          error,
          data,
          MENSAGEM_ERRO_FISCAL_GENERICA
        );
        if (parsed.ehConfigFiscalPendente) {
          if (onConfigPendente) {
            onConfigPendente(parsed.mensagem, parsed.pendencias);
          } else {
            setModalConfigPendente({
              aberto: true,
              mensagem: parsed.mensagem,
              pendencias: parsed.pendencias,
              ehConfigPendente: true,
            });
          }
          return;
        }
        throw new Error(parsed.mensagem);
      }

      if (data.documento) {
        setDocumento(data.documento as DocumentoFiscal);
      }
      setErroModalDest(null);
      setModalDestAberto(false);
    } catch (err) {
      logger.error('BotaoEmitirNfe', 'emitir_nfe_excecao', err, { loja_id: loja?.id });
      const msg = formatarErroFiscalAmigavel({
        mensagem: err instanceof Error ? err.message : MENSAGEM_ERRO_FISCAL_GENERICA,
        tipoDocumento: 'NFE',
        origem: 'interno',
      });
      if (modalDestAberto) {
        setErroModalDest(msg);
      } else {
        reportarErro(msg);
      }
    } finally {
      setEmitindo(false);
    }
  };

  const handleCliqueEmitirNfe = async () => {
    reportarErro(null);
    setErroModalDest(null);
    setEmitindo(true);
    try {
      const dados = await carregarDadosDestinatario();
      const validacao = validarDestinatarioNfe(dados);
      if (validacao.valido) {
        await dispararEmissaoNfe(dados);
      } else {
        setFormDest(dados);
        setCamposFaltantes(new Set(validacao.camposFaltantes));
        setModalDestAberto(true);
        setEmitindo(false);
      }
    } catch (err) {
      logger.error('BotaoEmitirNfe', 'verificar_status_ou_documento', err, { loja_id: loja?.id });
      reportarErro(
        formatarErroFiscalAmigavel({
          mensagem:
            err instanceof Error ? err.message : 'Não foi possível validar os dados do cliente.',
          tipoDocumento: 'NFE',
          origem: 'interno',
        })
      );
      setEmitindo(false);
    }
  };

  const handleBuscarCep = async (cepValor: string) => {
    const cepLimpo = somenteDigitosFiscais(cepValor);
    setFormDest((prev) => ({ ...prev, endereco_cep: cepLimpo }));
    if (cepLimpo.length !== 8) return;

    setBuscandoCep(true);
    try {
      const resp = await fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`);
      const json = await resp.json().catch(() => null);
      if (json && !json.erro) {
        setFormDest((prev) => ({
          ...prev,
          endereco_logradouro: prev.endereco_logradouro || String(json.logradouro || '').trim(),
          endereco_bairro: prev.endereco_bairro || String(json.bairro || '').trim(),
          endereco_cidade: prev.endereco_cidade || String(json.localidade || '').trim(),
          endereco_estado: prev.endereco_estado || String(json.uf || '').trim().toUpperCase(),
        }));
      }
    } catch {
      // Silencioso se ViaCEP falhar
    } finally {
      setBuscandoCep(false);
    }
  };

  const fecharModalDestinatario = () => {
    if (salvandoEEmitindo) return;
    setModalDestAberto(false);
    setErroModalDest(null);
  };

  const handleSalvarEEmitirNfe = async (e: React.FormEvent) => {
    e.preventDefault();
    setErroModalDest(null);
    reportarErro(null);

    const validacao = validarDestinatarioNfe(formDest);
    if (!validacao.valido) {
      setCamposFaltantes(new Set(validacao.camposFaltantes));
      setErroModalDest(
        'Preencha corretamente os campos obrigatórios destacados em alerta antes de emitir a NF-e.'
      );
      return;
    }

    setSalvandoEEmitindo(true);
    try {
      const docLimpo = somenteDigitosFiscais(formDest.numero_documento);
      const cepLimpo = somenteDigitosFiscais(formDest.endereco_cep);
      const payloadCliente = {
        nome: formDest.nome.trim(),
        numero_documento: docLimpo,
        indicador_ie: formDest.indicador_ie,
        inscricao_estadual:
          formDest.indicador_ie === 1 ? formDest.inscricao_estadual.trim() || null : null,
        endereco_cep: cepLimpo,
        endereco_logradouro: formDest.endereco_logradouro.trim(),
        endereco_numero: formDest.endereco_numero.trim(),
        endereco_complemento: formDest.endereco_complemento.trim() || null,
        endereco_bairro: formDest.endereco_bairro.trim(),
        endereco_cidade: formDest.endereco_cidade.trim(),
        endereco_estado: formDest.endereco_estado.trim().toUpperCase(),
      };

      if (pedido.cliente_id) {
        const { error: erroUpdate } = await supabase
          .from('clientes')
          .update(payloadCliente)
          .eq('id', pedido.cliente_id)
          .eq('loja_id', loja.id);

        if (erroUpdate) {
          throw new Error('Não foi possível atualizar os dados fiscais do cliente.');
        }
      } else {
        const { data: novoCliente, error: erroInsert } = await supabase
          .from('clientes')
          .insert({
            loja_id: loja.id,
            tabela_preco_padrao: 'varejo',
            saldo_devedor_fiado: 0,
            limite_credito: 0,
            permite_fiado: false,
            ...payloadCliente,
          })
          .select('id')
          .single();

        if (!erroInsert && novoCliente?.id) {
          await supabase
            .from('pedidos')
            .update({ cliente_id: novoCliente.id })
            .eq('id', pedido.id)
            .eq('loja_id', loja.id);
        }
      }

      await dispararEmissaoNfe({
        ...formDest,
        numero_documento: docLimpo,
        endereco_cep: cepLimpo,
        endereco_estado: formDest.endereco_estado.trim().toUpperCase(),
      });
    } catch (err) {
      logger.error('BotaoEmitirNfe', 'salvar_destinatario_e_emitir', err, { loja_id: loja?.id });
      setErroModalDest(
        formatarErroFiscalAmigavel({
          mensagem:
            err instanceof Error ? err.message : 'Falha ao salvar os dados do destinatário.',
          tipoDocumento: 'NFE',
          origem: 'interno',
        })
      );
    } finally {
      setSalvandoEEmitindo(false);
    }
  };

  const classeInputDest = (campo: CampoDestinatarioNfe) => {
    const faltando = camposFaltantes.has(campo);
    return `w-full rounded-xl px-3 py-2 text-sm font-medium border outline-none transition ${
      faltando
        ? isDark
          ? 'bg-amber-950/30 border-amber-400 text-white focus:border-amber-300'
          : 'bg-amber-50/70 border-amber-600 text-black focus:border-amber-700'
        : isDark
        ? 'bg-slate-950 border-slate-600 text-white focus:border-emerald-400'
        : 'bg-white border-slate-400 text-black focus:border-emerald-600'
    }`;
  };

  const classeLabelDest = (campo: CampoDestinatarioNfe, titulo: string) => {
    const faltando = camposFaltantes.has(campo);
    return (
      <label
        className={`flex items-center justify-between gap-1 text-xs font-semibold mb-1 ${
          isDark ? 'text-slate-100' : 'text-black'
        }`}
      >
        <span>{titulo}</span>
        {faltando && (
          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/40">
            Faltando
          </span>
        )}
      </label>
    );
  };

  const handleAbrirDanfe = async () => {
    if (!documento || baixandoTipo !== null) return;
    reportarErro(null);
    setBaixandoTipo('danfe');
    try {
      await danfeImpressaoService.imprimirDanfeNfe({
        documento,
        pedido,
        loja,
      });
    } catch (err) {
      logger.error('BotaoEmitirNfe', 'verificar_status_ou_documento', err, { loja_id: loja?.id });
      reportarErro(
        formatarErroFiscalAmigavel({
          mensagem:
            err instanceof Error
              ? err.message
              : 'Não foi possível abrir o PDF da DANFE no momento.',
          tipoDocumento: 'NFE',
          origem: 'interno',
        })
      );
    } finally {
      setBaixandoTipo(null);
    }
  };

  const handleBaixarXml = async () => {
    if (!documento?.xml_url || baixandoTipo !== null) return;
    reportarErro(null);
    setBaixandoTipo('xml');
    try {
      await danfeImpressaoService.baixarXmlFiscal(documento);
    } catch (err) {
      logger.error('BotaoEmitirNfe', 'verificar_status_ou_documento', err, { loja_id: loja?.id });
      reportarErro(
        formatarErroFiscalAmigavel({
          mensagem:
            err instanceof Error
              ? err.message
              : 'Não foi possível baixar o XML da NF-e no momento.',
          tipoDocumento: 'NFE',
          origem: 'interno',
        })
      );
    } finally {
      setBaixandoTipo(null);
    }
  };

  const modalDestinatarioJsx = modalDestAberto ? (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      onClick={fecharModalDestinatario}
    >
      <div
        className={`w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden max-h-[92vh] flex flex-col ${
          isDark
            ? 'bg-slate-900 border-slate-600 text-slate-100'
            : 'bg-white border-slate-400 text-black'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0 ${
            isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-300 bg-white'
          }`}
        >
          <div>
            <h3 className="text-base font-bold">Completar Dados para NF-e (Modelo 55)</h3>
            <p className={`text-xs ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
              Complete apenas os campos destacados para salvar no cliente e emitir imediatamente.
            </p>
          </div>
          <button
            type="button"
            disabled={salvandoEEmitindo}
            onClick={fecharModalDestinatario}
            className={`p-1.5 rounded-lg transition cursor-pointer ${
              isDark ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSalvarEEmitirNfe} className="p-5 space-y-3 overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              {classeLabelDest('nome', 'Nome / Razão Social')}
              <input
                type="text"
                value={formDest.nome}
                onChange={(e) => setFormDest((p) => ({ ...p, nome: e.target.value }))}
                className={classeInputDest('nome')}
                placeholder="Nome completo ou Razão Social"
              />
            </div>

            <div>
              {classeLabelDest('numero_documento', 'CPF ou CNPJ')}
              <input
                type="text"
                value={formDest.numero_documento}
                onChange={(e) =>
                  setFormDest((p) => ({
                    ...p,
                    numero_documento: somenteDigitosFiscais(e.target.value).slice(0, 14),
                  }))
                }
                className={classeInputDest('numero_documento')}
                placeholder="Somente números"
              />
            </div>

            <div>
              {classeLabelDest('indicador_ie', 'Indicador de IE')}
              <select
                value={formDest.indicador_ie}
                onChange={(e) =>
                  setFormDest((p) => ({
                    ...p,
                    indicador_ie: (Number(e.target.value) as 1 | 2 | 9) || 9,
                  }))
                }
                className={classeInputDest('indicador_ie')}
              >
                <option value={9}>9 - Não Contribuinte (PF ou sem IE)</option>
                <option value={1}>1 - Contribuinte ICMS</option>
                <option value={2}>2 - Contribuinte Isento</option>
              </select>
            </div>

            {formDest.indicador_ie === 1 && (
              <div className="sm:col-span-2">
                {classeLabelDest('inscricao_estadual', 'Inscrição Estadual (Destinatário)')}
                <input
                  type="text"
                  value={formDest.inscricao_estadual}
                  onChange={(e) =>
                    setFormDest((p) => ({
                      ...p,
                      inscricao_estadual: e.target.value.slice(0, 30),
                    }))
                  }
                  className={classeInputDest('inscricao_estadual')}
                  placeholder="Somente dígitos"
                />
              </div>
            )}

            <div>
              {classeLabelDest('endereco_cep', buscandoCep ? 'CEP (buscando...)' : 'CEP')}
              <input
                type="text"
                value={formDest.endereco_cep}
                onChange={(e) => void handleBuscarCep(e.target.value.slice(0, 9))}
                className={classeInputDest('endereco_cep')}
                placeholder="00000000"
              />
            </div>

            <div>
              {classeLabelDest('endereco_numero', 'Número')}
              <input
                type="text"
                value={formDest.endereco_numero}
                onChange={(e) => setFormDest((p) => ({ ...p, endereco_numero: e.target.value }))}
                className={classeInputDest('endereco_numero')}
                placeholder="Ex: 123 ou S/N"
              />
            </div>

            <div className="sm:col-span-2">
              {classeLabelDest('endereco_logradouro', 'Logradouro / Rua')}
              <input
                type="text"
                value={formDest.endereco_logradouro}
                onChange={(e) =>
                  setFormDest((p) => ({ ...p, endereco_logradouro: e.target.value }))
                }
                className={classeInputDest('endereco_logradouro')}
                placeholder="Rua, Avenida..."
              />
            </div>

            <div>
              {classeLabelDest('endereco_bairro', 'Bairro')}
              <input
                type="text"
                value={formDest.endereco_bairro}
                onChange={(e) => setFormDest((p) => ({ ...p, endereco_bairro: e.target.value }))}
                className={classeInputDest('endereco_bairro')}
                placeholder="Bairro"
              />
            </div>

            <div>
              <label
                className={`block text-xs font-semibold mb-1 ${
                  isDark ? 'text-slate-100' : 'text-black'
                }`}
              >
                Complemento (opcional)
              </label>
              <input
                type="text"
                value={formDest.endereco_complemento}
                onChange={(e) =>
                  setFormDest((p) => ({ ...p, endereco_complemento: e.target.value }))
                }
                className={
                  isDark
                    ? 'w-full rounded-xl px-3 py-2 text-sm font-medium border bg-slate-950 border-slate-600 text-white'
                    : 'w-full rounded-xl px-3 py-2 text-sm font-medium border bg-white border-slate-400 text-black'
                }
                placeholder="Sala, Apto..."
              />
            </div>

            <div>
              {classeLabelDest('endereco_cidade', 'Cidade')}
              <input
                type="text"
                value={formDest.endereco_cidade}
                onChange={(e) => setFormDest((p) => ({ ...p, endereco_cidade: e.target.value }))}
                className={classeInputDest('endereco_cidade')}
                placeholder="Cidade"
              />
            </div>

            <div>
              {classeLabelDest('endereco_estado', 'UF')}
              <input
                type="text"
                maxLength={2}
                value={formDest.endereco_estado}
                onChange={(e) =>
                  setFormDest((p) => ({
                    ...p,
                    endereco_estado: e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2),
                  }))
                }
                className={classeInputDest('endereco_estado')}
                placeholder="SP"
              />
            </div>
          </div>

          {erroModalDest && (
            <div className="p-3 rounded-xl border border-rose-500/50 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{erroModalDest}</span>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={salvandoEEmitindo}
              onClick={fecharModalDestinatario}
              className={`px-4 py-2.5 rounded-xl text-sm font-semibold border transition cursor-pointer ${
                isDark
                  ? 'border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-100'
                  : 'border-slate-400 bg-slate-100 hover:bg-slate-200 text-black'
              }`}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvandoEEmitindo}
              className="px-4 py-2.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-sm font-semibold inline-flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
            >
              {salvandoEEmitindo ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Emitindo NF-e...</span>
                </>
              ) : (
                <>
                  <FileText className="w-4 h-4" />
                  <span>Salvar e Emitir NF-e</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  ) : null;

  const modalConfigPendenteJsx = !onConfigPendente ? (
    <ModalConfiguracaoFiscalPendente
      aberto={modalConfigPendente.aberto}
      mensagem={modalConfigPendente.mensagem}
      pendencias={modalConfigPendente.pendencias}
      ehConfigPendente={modalConfigPendente.ehConfigPendente}
      aoFechar={() =>
        setModalConfigPendente({
          aberto: false,
          mensagem: '',
          pendencias: undefined,
          ehConfigPendente: true,
        })
      }
      onFecharRecibo={onFecharRecibo}
    />
  ) : null;

  if (compacto) {
    return (
      <>
        {verificando ? (
          <div className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-500 dark:text-slate-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
            <span>NF-e...</span>
          </div>
        ) : documento ? (
          <div className="inline-flex items-center gap-1">
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>NF-e #{documento.numero}</span>
            </span>
            <button
              type="button"
              disabled={baixandoTipo !== null}
              onClick={() => void handleAbrirDanfe()}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50 ${
                isDark
                  ? 'border-slate-600 bg-slate-900 hover:bg-slate-800 text-slate-100'
                  : 'border-slate-400 bg-white hover:bg-slate-100 text-black'
              }`}
              title="Imprimir DANFE da NF-e"
            >
              {baixandoTipo === 'danfe' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              <span>{baixandoTipo === 'danfe' ? 'Abrindo...' : 'DANFE'}</span>
            </button>
            {documento.xml_url && (
              <button
                type="button"
                disabled={baixandoTipo !== null}
                onClick={() => void handleBaixarXml()}
                className={`px-2 py-1.5 rounded-xl text-xs font-semibold border inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50 ${
                  isDark
                    ? 'border-slate-600 bg-slate-900 text-slate-100 hover:bg-slate-800'
                    : 'border-slate-400 bg-white text-black hover:bg-slate-100'
                }`}
              >
                {baixandoTipo === 'xml' && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>{baixandoTipo === 'xml' ? '...' : 'XML'}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="relative group inline-flex">
            <button
              type="button"
              disabled={emitindo}
              onClick={() => void handleCliqueEmitirNfe()}
              title={TOOLTIP_NFE}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                isDark
                  ? 'border-slate-600 bg-slate-900 hover:bg-slate-800 text-slate-100'
                  : 'border-slate-400 bg-white hover:bg-slate-100 text-black'
              }`}
            >
              {emitindo ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              <span>{emitindo ? 'Emitindo...' : 'NF-e'}</span>
            </button>
            <div
              role="tooltip"
              className={`pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute bottom-full right-0 mb-2 w-64 p-2.5 rounded-xl border shadow-xl text-[11px] leading-snug font-medium z-50 ${
                isDark
                  ? 'bg-slate-950 border-slate-600 text-slate-100'
                  : 'bg-slate-900 border-slate-700 text-white'
              }`}
            >
              {TOOLTIP_NFE}
            </div>
          </div>
        )}
        {modalDestinatarioJsx}
        {modalConfigPendenteJsx}
      </>
    );
  }

  return (
    <div
      className={`px-3 py-2 border-t flex flex-col gap-1.5 shrink-0 ${
        isDark ? 'border-slate-800 bg-slate-950/70' : 'border-slate-200 bg-slate-50'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        {verificando ? (
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
            <span>Verificando NF-e...</span>
          </div>
        ) : documento ? (
          <>
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 min-w-0">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="truncate">
                NF-e #{documento.numero}{' '}
                {documento.ambiente === 'homologacao' ? '(Homologação)' : '(Autorizada)'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={baixandoTipo !== null}
                onClick={() => void handleAbrirDanfe()}
                className="px-3 py-1.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              >
                {baixandoTipo === 'danfe' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Printer className="w-3.5 h-3.5" />
                )}
                <span>{baixandoTipo === 'danfe' ? 'Abrindo...' : 'DANFE NF-e'}</span>
              </button>
              {documento.xml_url && (
                <button
                  type="button"
                  disabled={baixandoTipo !== null}
                  onClick={() => void handleBaixarXml()}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50 ${
                    isDark
                      ? 'border-slate-600 bg-slate-900 text-slate-100 hover:bg-slate-800'
                      : 'border-slate-400 bg-white text-black hover:bg-slate-100'
                  }`}
                >
                  {baixandoTipo === 'xml' && <Loader2 className="w-3 h-3 animate-spin" />}
                  <span>{baixandoTipo === 'xml' ? '...' : 'XML'}</span>
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 min-w-0">
              <FileText className="w-4 h-4 text-emerald-500 shrink-0" />
              <span className="truncate">Nota Fiscal Eletrônica (NF-e)</span>
            </div>
            <div className="relative group inline-flex shrink-0">
              <button
                type="button"
                disabled={emitindo}
                onClick={() => void handleCliqueEmitirNfe()}
                title={TOOLTIP_NFE}
                className={`px-3.5 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
                  isDark
                    ? 'border-slate-600 bg-slate-900 hover:bg-slate-800 text-slate-100'
                    : 'border-slate-400 bg-white hover:bg-slate-100 text-black'
                }`}
              >
                {emitindo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                <span>{emitindo ? 'Emitindo...' : 'NF-e'}</span>
              </button>
              <div
                role="tooltip"
                className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute bottom-full right-0 mb-2 w-64 p-2.5 rounded-xl border border-slate-700 bg-slate-900 text-white shadow-xl text-[11px] leading-snug font-medium z-50"
              >
                {TOOLTIP_NFE}
              </div>
            </div>
          </>
        )}
      </div>

      {modalDestinatarioJsx}
      {modalConfigPendenteJsx}
    </div>
  );
};
