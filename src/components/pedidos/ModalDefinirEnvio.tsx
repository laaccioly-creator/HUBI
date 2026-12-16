// HUBI - Modal de Definição e Cotação de Envio do Pedido v1.1
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Truck, X, Check, Loader2 } from 'lucide-react';
import { Pedido, Cliente } from '../../types';
import { ShippingSelectionResult, ClienteEndereco } from '../../types/shipping';
import { ShippingFulfillmentSelector } from '../shipping/ShippingFulfillmentSelector';
import { ModalAtualizarEnderecoCliente } from '../shipping/ModalAtualizarEnderecoCliente';
import { ShippingOrchestrator } from '../../services/shippingOrchestrator';
import { supabase } from '../../lib/supabase';
import { useTheme } from '../../contexts/ThemeContext';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import { isUuidValido } from '../../services/syncService';

export interface ModalDefinirEnvioProps {
  isOpen: boolean;
  pedido: Pedido | null;
  loja: any;
  usuario?: any;
  modoCatalogo?: boolean;
  onClose: () => void;
  onSucesso: () => void;
  onFeedbackSucesso?: (msg: string) => void;
  onFeedbackErro?: (msg: string) => void;
  onConfirmarEnvio?: (resultado: ShippingSelectionResult) => void;
}

export const ModalDefinirEnvio: React.FC<ModalDefinirEnvioProps> = ({
  isOpen,
  pedido,
  loja,
  usuario,
  modoCatalogo = false,
  onClose,
  onSucesso,
  onFeedbackSucesso,
  onFeedbackErro,
  onConfirmarEnvio
}) => {
  const { tema } = useTheme();
  const isDark = tema === 'dark';

  useRegisterOverlay(isOpen, onClose, 'modal-definir-envio', 'modal');
  const [selecaoPendente, setSelecaoPendente] = useState<ShippingSelectionResult | null>(null);
  const [salvando, setSalvando] = useState<boolean>(false);
  const [modalEnderecoAberto, setModalEnderecoAberto] = useState<boolean>(false);
  const [clienteAtivo, setClienteAtivo] = useState<Cliente | null>(null);
  const [versaoFulfillment, setVersaoFulfillment] = useState<number>(0);
  const [enderecoAtualizadoLocal, setEnderecoAtualizadoLocal] = useState<Partial<ClienteEndereco> | null>(null);
  const ultimoPedidoIdAbertoRef = useRef<string | null>(null);

  useEffect(() => {
    let ativo = true;
    if (isOpen && pedido) {
      if (ultimoPedidoIdAbertoRef.current !== pedido.id) {
        ultimoPedidoIdAbertoRef.current = pedido.id;
        setEnderecoAtualizadoLocal(null);
      }
      if (pedido.cliente) {
        setClienteAtivo(pedido.cliente);
      } else if (pedido.cliente_id) {
        supabase
          .from('clientes')
          .select('id, loja_id, nome, whatsapp, telefone, endereco_cep, endereco_logradouro, endereco_numero, endereco_complemento, endereco_bairro, endereco_cidade, endereco_estado, endereco_principal')
          .eq('id', pedido.cliente_id)
          .maybeSingle()
          .then(({ data }) => {
            if (ativo && data) {
              setClienteAtivo(data as Cliente);
            }
          });
      } else {
        setClienteAtivo(null);
      }
    } else if (!isOpen) {
      ultimoPedidoIdAbertoRef.current = null;
    }
    return () => {
      ativo = false;
    };
  }, [isOpen, pedido?.id]);

  const enderecoEntregaOriginal = useMemo(() => {
    if (!pedido) return null;
    const pe = (pedido as any).pedido_entrega || (Array.isArray((pedido as any).pedido_entregas) ? (pedido as any).pedido_entregas[0] : null);
    if (pe?.destino_logradouro && pe?.destino_numero && pe?.destino_cep) {
      return {
        id: pe.cliente_endereco_id || undefined,
        cep: pe.destino_cep,
        logradouro: pe.destino_logradouro,
        numero: pe.destino_numero,
        complemento: pe.destino_complemento || null,
        bairro: pe.destino_bairro || '',
        cidade: pe.destino_cidade || '',
        uf: pe.destino_uf || 'CE',
        latitude: pe.destino_latitude ?? null,
        longitude: pe.destino_longitude ?? null
      };
    }
    return null;
  }, [pedido?.id]);

  const enderecoEntregaAtivo = enderecoAtualizadoLocal || enderecoEntregaOriginal;

  const dadosEnvioIniciais = useMemo(() => {
    if (!pedido) return undefined;
    const pe = (pedido as any).pedido_entrega || (Array.isArray((pedido as any).pedido_entregas) ? (pedido as any).pedido_entregas[0] : null);
    const meta = (pedido as any).metadados || {};
    return {
      formaEntregaId: pe?.forma_entrega_id || (pedido as any).forma_entrega_id || null,
      codigoCorrida: pe?.codigo_corrida || (pedido as any).codigo_corrida || meta.codigo_corrida || null,
      linkRastreio: pe?.link_rastreio || (pedido as any).link_rastreio || meta.link_rastreio || null,
      codigoRastreio: pe?.codigo_rastreio || (pedido as any).codigo_rastreio || meta.codigo_rastreio || null,
      pinEntrega: pe?.pin_entrega || (pedido as any).pin_entrega || meta.pin_entrega || null,
      nomeEntregador: pe?.entregador_nome || pe?.nome_entregador || (pedido as any).nome_entregador || null,
      telefoneEntregador: pe?.contato_entregador || pe?.telefone_entregador || (pedido as any).telefone_entregador || null
    };
  }, [pedido?.id]);

  const handleConfirmar = async () => {
    if (!selecaoPendente || salvando || !pedido) return;

    try {
      setSalvando(true);

      // Guarda de Segurança: Ignorar persistência física para caderneta ou IDs virtuais
      if (!isUuidValido(pedido.id) || String(pedido.id).startsWith('caderneta_')) {
        console.warn('⚠️ [ModalDefinirEnvio] Ação ignorada para ID não-UUID ou caderneta:', pedido.id);
        onConfirmarEnvio?.(selecaoPendente);
        setSelecaoPendente(null);
        onSucesso();
        onClose();
        return;
      }

      if (onConfirmarEnvio) {
        onConfirmarEnvio(selecaoPendente);
        setSelecaoPendente(null);
        onSucesso();
        onClose();
        return;
      }

      await ShippingOrchestrator.definirEnvioPedido(
        pedido.id,
        selecaoPendente,
        usuario?.id || null
      );

      setSelecaoPendente(null);
      onSucesso();
      onClose();
    } catch (err: any) {
      console.error('Erro ao definir envio do pedido:', err);
      onFeedbackErro?.(err.message || 'Erro ao definir forma de envio.');
    } finally {
      setSalvando(false);
    }
  };

  // Cláusula de guarda posicionada ESTRITAMENTE após todos os Hooks (Rules of Hooks)
  if (!isOpen || !pedido || !loja) return null;

  return (
    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-[9999] animate-in fade-in">
      <div className={`${
        isDark ? 'bg-[#08131A] border-2 border-slate-400 text-white' : 'bg-slate-100 border-2 border-slate-300 text-black'
      } rounded-3xl w-full max-w-xl p-5 sm:p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150 max-h-[92vh] flex flex-col overflow-x-hidden`}>
        {/* Header do Modal */}
        <div className={`flex items-center justify-between gap-2 border-b ${isDark ? 'border-slate-800' : 'border-slate-300'} pb-3 shrink-0 min-w-0`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center border border-amber-500/20 shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className={`font-bold text-base ${isDark ? 'text-white' : 'text-black'}`}>
                Definir Envio • Pedido #{pedido.numero_pedido}
              </h3>
              <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-800 font-medium'}`}>
                Selecione o meio de entrega para expedição do pedido
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={salvando}
            onClick={() => {
              setSelecaoPendente(null);
              onClose();
            }}
            className={`hubi-btn-close-x p-1.5 rounded-xl transition cursor-pointer ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700'
                : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo com o Seletor de Fulfillment */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden min-w-0 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          <ShippingFulfillmentSelector
            key={`fulfillment-${pedido.id}-${versaoFulfillment}`}
            lojaId={loja.id}
            loja={loja}
            temaDark={isDark}
            modoCatalogo={modoCatalogo}
            clienteId={pedido.cliente_id || pedido.cliente?.id || null}
            cliente={clienteAtivo || pedido.cliente || null}
            permiteRetirada={false}
            subtotal={Number(pedido.subtotal || pedido.valor_total || 0)}
            itens={(pedido.itens || []).map((i: any) => ({
              nome: i.nome_produto || i.produto?.nome || 'Item',
              quantidade: Number(i.quantidade || 1),
              preco_unitario: Number(i.preco_venda_unitario || i.preco_unitario || 0),
              peso_kg: (i.produto as any)?.peso_kg || i.peso_kg || undefined,
              largura_cm: (i.produto as any)?.largura_cm || i.largura_cm || undefined,
              altura_cm: (i.produto as any)?.altura_cm || i.altura_cm || undefined,
              comprimento_cm: (i.produto as any)?.comprimento_cm || i.comprimento_cm || undefined
            }))}
            valorFreteAtual={Number(pedido.valor_frete || 0)}
            tipoAtendimentoAtual="entrega"
            enderecoEntregaAtual={enderecoEntregaAtivo}
            onSolicitarAtualizarEndereco={() => {
              setModalEnderecoAberto(true);
            }}
            dadosEnvioIniciais={dadosEnvioIniciais}
            possuiNfe={Boolean((pedido as any)?.chave_nfe || (pedido as any)?.nfe_numero || (pedido as any)?.metadados?.chave_nfe || (pedido as any)?.metadados?.nfe_numero)}
            onEnderecoAlterado={(novoEnd) => {
              setSelecaoPendente(null);
              setEnderecoAtualizadoLocal(novoEnd);
            }}
            onChange={(resultado: ShippingSelectionResult) => {
              // Apenas armazena a seleção no estado local do modal; JAMAIS fecha ou salva automaticamente!
              setSelecaoPendente(resultado);
              if (resultado.endereco_selecionado) {
                setEnderecoAtualizadoLocal(resultado.endereco_selecionado);
              }
            }}
          />
        </div>

        {/* Rodapé com Ação Explícita de Confirmação */}
        <div className={`pt-3 border-t ${isDark ? 'border-slate-800' : 'border-slate-300'} flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0 min-w-0`}>
          <div className={`text-xs ${isDark ? 'text-slate-300' : 'text-black font-semibold'} w-full sm:w-auto min-w-0`}>
            {selecaoPendente ? (
              <span>
                Opção selecionada:{' '}
                <strong className="text-emerald-600 dark:text-emerald-400 font-bold">
                  {selecaoPendente.pedido_entrega?.transportadora_nome ||
                    selecaoPendente.pedido_entrega?.forma_entrega_nome ||
                    selecaoPendente.opcao_frete?.transportadora_nome ||
                    'Frete Definido'}
                </strong>
                {selecaoPendente.valor_frete > 0 && (
                  <span className={`ml-1 font-bold ${isDark ? 'text-white' : 'text-black'}`}>
                    (R$ {selecaoPendente.valor_frete.toFixed(2)})
                  </span>
                )}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              disabled={salvando}
              onClick={() => {
                setSelecaoPendente(null);
                onClose();
              }}
              className={`hubi-btn-neutral px-4 py-2.5 rounded-xl text-xs transition cursor-pointer shadow-xs ${
                isDark
                  ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-slate-200 font-bold'
                  : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'
              }`}
            >
              Cancelar
            </button>

            <button
              type="button"
              disabled={!selecaoPendente || salvando}
              onClick={handleConfirmar}
              className="hubi-btn-cta px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-2 shadow-xs transition cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {salvando ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Confirmando...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4 stroke-[2.5]" />
                  <span>Confirmar</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Modal de Atualização de Endereço do Cliente */}
        {modalEnderecoAberto && (clienteAtivo || (pedido.cliente_id ? ({ id: pedido.cliente_id, loja_id: loja.id, nome: pedido.cliente_nome_avulso || 'Cliente' } as Cliente) : null)) && (
          <ModalAtualizarEnderecoCliente
            aberto={modalEnderecoAberto}
            onFechar={() => setModalEnderecoAberto(false)}
            cliente={(clienteAtivo || ({ id: pedido.cliente_id, loja_id: loja.id, nome: pedido.cliente_nome_avulso || 'Cliente' } as Cliente))}
            enderecoIdAtual={(() => {
              const pe = (pedido as any).pedido_entrega || (Array.isArray((pedido as any).pedido_entregas) ? (pedido as any).pedido_entregas[0] : null);
              return enderecoAtualizadoLocal?.id || pe?.cliente_endereco_id || null;
            })()}
            onSucesso={async (cliAtualizado, enderecoSalvo) => {
              setClienteAtivo(cliAtualizado);
              setModalEnderecoAberto(false);
              setSelecaoPendente(null);

              const cepLimpoDest = (enderecoSalvo.cep || '').replace(/\D/g, '');
              const idEndValido = enderecoSalvo.id && !enderecoSalvo.id.startsWith('cli-') && !enderecoSalvo.id.startsWith('end-') ? enderecoSalvo.id : null;

              setEnderecoAtualizadoLocal({
                id: idEndValido || undefined,
                cep: cepLimpoDest,
                logradouro: enderecoSalvo.logradouro,
                numero: enderecoSalvo.numero,
                complemento: enderecoSalvo.complemento || null,
                bairro: enderecoSalvo.bairro,
                cidade: enderecoSalvo.cidade,
                uf: enderecoSalvo.uf,
                latitude: enderecoSalvo.latitude || null,
                longitude: enderecoSalvo.longitude || null,
                is_principal: true
              });

              // Atualiza pedidos e pedido_entregas com o novo snapshot do endereço
              try {
                const linhaEndereco = cliAtualizado.endereco_principal || `${enderecoSalvo.logradouro}, ${enderecoSalvo.numero}${enderecoSalvo.complemento ? ` (${enderecoSalvo.complemento})` : ''}, ${enderecoSalvo.bairro}, ${enderecoSalvo.cidade}-${enderecoSalvo.uf}`;

                await supabase
                  .from('pedidos')
                  .update({
                    endereco_entrega: linhaEndereco,
                    atualizado_em: new Date().toISOString()
                  })
                  .eq('id', pedido.id);

                await supabase
                  .from('pedido_entregas')
                  .update({
                    cliente_endereco_id: idEndValido,
                    destino_cep: cepLimpoDest,
                    destino_logradouro: enderecoSalvo.logradouro,
                    destino_numero: enderecoSalvo.numero,
                    destino_complemento: enderecoSalvo.complemento || null,
                    destino_bairro: enderecoSalvo.bairro,
                    destino_cidade: enderecoSalvo.cidade,
                    destino_uf: enderecoSalvo.uf,
                    destino_latitude: enderecoSalvo.latitude || null,
                    destino_longitude: enderecoSalvo.longitude || null,
                    atualizado_em: new Date().toISOString()
                  })
                  .eq('pedido_id', pedido.id);
              } catch (eSync) {
                console.warn('[ModalDefinirEnvio] Aviso ao sincronizar endereço no pedido:', eSync);
              }

              setVersaoFulfillment((v) => v + 1);
              onFeedbackSucesso?.('Endereço do cliente atualizado com sucesso!');
            }}
          />
        )}
      </div>
    </div>
  );
};
