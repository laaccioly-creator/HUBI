import { Loja, Pedido } from '../../types';
import { DocumentoFiscal } from './fiscalTypes';

function escaparHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatarMoedaBr(val: unknown): string {
  const num = Number(val ?? 0);
  return (Number.isFinite(num) ? num : 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function formatarChaveAcesso(chave?: string | null): string {
  const limpa = String(chave || '').replace(/\D/g, '');
  if (!limpa) return 'Não informada';
  return limpa.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export const danfeImpressaoService = {
  /**
   * Abre o DANFE oficial em PDF (se retornado pelo provedor) ou imprime o DANFE NFC-e Simplificado 58mm/80mm.
   */
  imprimirDanfeNfce(params: {
    documento: DocumentoFiscal;
    pedido: Pedido;
    loja: Loja;
    largura?: '80mm' | '58mm';
  }): void {
    const { documento, pedido, loja, largura = '80mm' } = params;

    if (documento.danfe_pdf_url) {
      window.open(documento.danfe_pdf_url, '_blank', 'noopener,noreferrer');
      return;
    }

    const larguraPx = largura === '58mm' ? '58mm' : '80mm';
    const itens = pedido.itens || pedido.itens_pedido || [];
    const pagamentos = pedido.pagamentos || [];
    const ehHomologacao = documento.ambiente === 'homologacao';

    const enderecoLoja = [
      loja.endereco_logradouro,
      loja.endereco_numero,
      loja.endereco_bairro,
      loja.endereco_cidade && loja.endereco_estado
        ? `${loja.endereco_cidade}/${loja.endereco_estado}`
        : loja.endereco_cidade || loja.endereco_estado,
      loja.endereco_cep ? `CEP ${loja.endereco_cep}` : '',
    ]
      .filter(Boolean)
      .join(' • ');

    const htmlItens = itens
      .map((it: any, idx: number) => {
        const nome = it.nome_produto || it.produto?.nome || `Item ${idx + 1}`;
        const qtd = Number(it.quantidade || 1);
        const unit = Number(it.preco_unitario || 0);
        const sub = Number(it.subtotal || qtd * unit);
        return `
          <tr>
            <td style="padding:3px 0;vertical-align:top;">
              <div><strong>${escaparHtml(nome)}</strong></div>
              <div style="font-size:10px;color:#333;">${qtd} x ${formatarMoedaBr(unit)}</div>
            </td>
            <td style="padding:3px 0;text-align:right;vertical-align:top;white-space:nowrap;">
              ${formatarMoedaBr(sub)}
            </td>
          </tr>
        `;
      })
      .join('');

    const htmlPagamentos =
      pagamentos.length > 0
        ? pagamentos
            .map((p: any) => {
              const nomeForma = p.forma_pagamento?.nome || p.forma_nome || 'Pagamento';
              return `<div style="display:flex;justify-content:space-between;font-size:11px;"><span>${escaparHtml(nomeForma)}</span><span>${formatarMoedaBr(p.valor)}</span></div>`;
            })
            .join('')
        : `<div style="display:flex;justify-content:space-between;font-size:11px;"><span>Total Pago</span><span>${formatarMoedaBr(documento.valor_total)}</span></div>`;

    const dataEmissaoStr = documento.emitido_em
      ? new Date(documento.emitido_em).toLocaleString('pt-BR')
      : new Date(documento.criado_em).toLocaleString('pt-BR');

    const qrCodeImg = documento.qrcode_url
      ? `<div style="text-align:center;margin:8px 0;">
           <img src="https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(
             documento.qrcode_url
           )}" alt="QR Code NFC-e" style="width:128px;height:128px;display:inline-block;" />
         </div>`
      : '';

    const htmlDocumento = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>DANFE NFC-e #${escaparHtml(documento.numero)}</title>
  <style>
    @page { margin: 4mm; }
    body {
      font-family: "Courier New", Courier, monospace;
      width: ${larguraPx};
      margin: 0 auto;
      padding: 6px;
      color: #000;
      font-size: 11px;
      line-height: 1.35;
    }
    .center { text-align: center; }
    .sep { border-top: 1px dashed #000; margin: 6px 0; }
    table { width: 100%; border-collapse: collapse; }
    .badge-homolog {
      border: 1px solid #000;
      padding: 4px;
      margin: 6px 0;
      font-weight: bold;
      text-align: center;
      font-size: 10px;
    }
  </style>
</head>
<body>
  <div class="center">
    <div style="font-size:13px;font-weight:bold;">${escaparHtml(loja.razao_social || loja.nome_fantasia)}</div>
    <div>CNPJ/CPF: ${escaparHtml(loja.numero_documento || 'Não informado')} | IE: ${escaparHtml(loja.inscricao_estadual || 'ISENTO')}</div>
    ${enderecoLoja ? `<div style="font-size:10px;">${escaparHtml(enderecoLoja)}</div>` : ''}
  </div>

  <div class="sep"></div>
  <div class="center" style="font-weight:bold;">DANFE NFC-e - Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica</div>
  ${
    ehHomologacao
      ? '<div class="badge-homolog">EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO - SEM VALOR FISCAL</div>'
      : ''
  }
  <div class="sep"></div>

  <table>
    <thead>
      <tr style="border-bottom:1px solid #000;">
        <th style="text-align:left;padding-bottom:3px;">Descrição / Qtd x Unit</th>
        <th style="text-align:right;padding-bottom:3px;">Total</th>
      </tr>
    </thead>
    <tbody>
      ${htmlItens}
    </tbody>
  </table>

  <div class="sep"></div>
  <div style="display:flex;justify-content:space-between;font-weight:bold;font-size:12px;">
    <span>VALOR TOTAL</span>
    <span>${formatarMoedaBr(documento.valor_total)}</span>
  </div>
  <div style="margin-top:4px;">${htmlPagamentos}</div>

  <div class="sep"></div>
  <div class="center">
    <div><strong>NFC-e nº ${escaparHtml(documento.numero)} • Série ${escaparHtml(documento.serie)}</strong></div>
    <div>Emissão: ${escaparHtml(dataEmissaoStr)}</div>
    ${
      documento.protocolo_autorizacao
        ? `<div>Protocolo: ${escaparHtml(documento.protocolo_autorizacao)}</div>`
        : ''
    }
    <div style="margin-top:4px;font-size:10px;word-break:break-all;">
      <strong>Chave de Acesso:</strong><br />
      ${escaparHtml(formatarChaveAcesso(documento.chave_acesso))}
    </div>
  </div>

  ${qrCodeImg}

  <div class="sep"></div>
  <div class="center" style="font-size:10px;">
    ${
      pedido.cliente?.numero_documento
        ? `Consumidor: ${escaparHtml(pedido.cliente.nome)} (${escaparHtml(pedido.cliente.numero_documento)})`
        : 'CONSUMIDOR NÃO IDENTIFICADO'
    }
  </div>
  <script>
    window.onload = function () {
      window.focus();
      window.print();
    };
  </script>
</body>
</html>`;

    const janela = window.open('', '_blank', 'width=420,height=720');
    if (!janela) return;
    janela.document.open();
    janela.document.write(htmlDocumento);
    janela.document.close();
  },

  baixarXmlFiscal(documento: DocumentoFiscal): void {
    if (!documento.xml_url) return;
    window.open(documento.xml_url, '_blank', 'noopener,noreferrer');
  },
};
