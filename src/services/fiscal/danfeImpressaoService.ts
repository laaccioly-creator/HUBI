import { Loja, Pedido } from '../../types';
import {
  supabase,
  supabaseAnonKey,
  supabaseFunctionsBaseUrl,
} from '../../lib/supabase';
import { DocumentoFiscal } from './fiscalTypes';

const FALLBACK_ERRO_DOWNLOAD =
  'Não foi possível baixar o documento fiscal no momento. Tente novamente em instantes.';

function extrairNomeArquivoHeader(
  contentDisposition: string | null,
  fallback: string
): string {
  if (!contentDisposition) return fallback;
  const match = /filename\*?=(?:UTF-8''|")?([^";\r\n"]+)/i.exec(contentDisposition);
  if (match && match[1]) {
    const limpo = decodeURIComponent(match[1].trim()).replace(/[/\\]/g, '');
    if (limpo) return limpo;
  }
  return fallback;
}

async function baixarDocumentoViaProxy(
  documento: DocumentoFiscal,
  tipo: 'danfe' | 'xml'
): Promise<{ blob: Blob; filename: string }> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: supabaseAnonKey,
  };
  if (session?.access_token) {
    headers.Authorization = `Bearer ${session.access_token}`;
  }

  const resp = await fetch(`${supabaseFunctionsBaseUrl}/fiscal-baixar-documento`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      documento_id: documento.id,
      tipo,
    }),
  });

  if (!resp.ok) {
    let msgErro = FALLBACK_ERRO_DOWNLOAD;
    try {
      const jsonErr = await resp.json();
      if (jsonErr && typeof jsonErr === 'object') {
        const bruto = String(jsonErr.error || jsonErr.mensagem || '').trim();
        if (bruto) msgErro = bruto;
      }
    } catch {
      // Usa mensagem padrão amigável
    }
    throw new Error(msgErro);
  }

  const blob = await resp.blob();
  const prefixo = String(documento.tipo_documento || 'nota').toLowerCase();
  const idArq = String(documento.chave_acesso || documento.numero || documento.id).replace(
    /[^a-zA-Z0-9_-]/g,
    ''
  );
  const ext = tipo === 'danfe' ? 'pdf' : 'xml';
  const filename = extrairNomeArquivoHeader(
    resp.headers.get('Content-Disposition'),
    `${prefixo}-${idArq}.${ext}`
  );

  return { blob, filename };
}

async function abrirDanfePdfViaProxy(documento: DocumentoFiscal): Promise<void> {
  const novaAba = window.open('', '_blank');
  if (novaAba) {
    novaAba.opener = null;
  }

  try {
    const { blob } = await baixarDocumentoViaProxy(documento, 'danfe');
    const pdfBlob = new Blob([blob], { type: 'application/pdf' });
    const blobUrl = URL.createObjectURL(pdfBlob);

    if (novaAba && !novaAba.closed) {
      novaAba.location.href = blobUrl;
    } else {
      const link = document.createElement('a');
      link.href = blobUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  } catch (err) {
    if (novaAba && !novaAba.closed) {
      novaAba.close();
    }
    throw err;
  }
}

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
  async imprimirDanfeNfce(params: {
    documento: DocumentoFiscal;
    pedido: Pedido;
    loja: Loja;
    largura?: '80mm' | '58mm';
  }): Promise<void> {
    const { documento, pedido, loja, largura = '80mm' } = params;

    if (documento.danfe_pdf_url) {
      await abrirDanfePdfViaProxy(documento);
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
        const unit = Number(it.preco_venda_unitario ?? it.preco_unitario ?? 0);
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

  async baixarXmlFiscal(documento: DocumentoFiscal): Promise<void> {
    if (!documento.xml_url) return;
    const { blob, filename } = await baixarDocumentoViaProxy(documento, 'xml');
    const xmlBlob = new Blob([blob], { type: 'application/xml' });
    const blobUrl = URL.createObjectURL(xmlBlob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
  },

  /**
   * Abre o DANFE oficial em PDF (se retornado pelo provedor) ou imprime o DANFE NF-e Modelo 55 em folha A4.
   */
  async imprimirDanfeNfe(params: {
    documento: DocumentoFiscal;
    pedido: Pedido;
    loja: Loja;
  }): Promise<void> {
    const { documento, pedido, loja } = params;

    if (documento.danfe_pdf_url) {
      await abrirDanfePdfViaProxy(documento);
      return;
    }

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

    const cli = pedido.cliente;
    const enderecoCli = [
      cli?.endereco_logradouro,
      cli?.endereco_numero,
      cli?.endereco_bairro,
      cli?.endereco_cidade && cli?.endereco_estado
        ? `${cli.endereco_cidade}/${cli.endereco_estado}`
        : cli?.endereco_cidade || cli?.endereco_estado,
      cli?.endereco_cep ? `CEP ${cli.endereco_cep}` : '',
    ]
      .filter(Boolean)
      .join(' • ');

    const htmlItens = itens
      .map((it: any, idx: number) => {
        const nome = it.nome_produto || it.produto?.nome || `Item ${idx + 1}`;
        const ncm = it.produto?.ncm || '00000000';
        const cfop = it.produto?.cfop_padrao || '5102';
        const un = it.produto?.unidade_tributavel || 'UN';
        const qtd = Number(it.quantidade || 1);
        const unit = Number(it.preco_venda_unitario ?? it.preco_unitario ?? 0);
        const sub = Number(it.subtotal || qtd * unit);
        return `
          <tr>
            <td>${idx + 1}</td>
            <td><strong>${escaparHtml(nome)}</strong></td>
            <td>${escaparHtml(ncm)}</td>
            <td>${escaparHtml(cfop)}</td>
            <td>${escaparHtml(un)}</td>
            <td style="text-align:right;">${qtd}</td>
            <td style="text-align:right;">${formatarMoedaBr(unit)}</td>
            <td style="text-align:right;"><strong>${formatarMoedaBr(sub)}</strong></td>
          </tr>
        `;
      })
      .join('');

    const htmlPagamentos =
      pagamentos.length > 0
        ? pagamentos
            .map((p: any) => {
              const nomeForma = p.forma_pagamento?.nome || p.forma_nome || 'Pagamento';
              return `<span>${escaparHtml(nomeForma)}: <strong>${formatarMoedaBr(p.valor)}</strong></span>`;
            })
            .join(' &nbsp;|&nbsp; ')
        : `<span>Total: <strong>${formatarMoedaBr(documento.valor_total)}</strong></span>`;

    const dataEmissaoStr = documento.emitido_em
      ? new Date(documento.emitido_em).toLocaleString('pt-BR')
      : new Date(documento.criado_em).toLocaleString('pt-BR');

    const htmlDocumento = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>DANFE NF-e #${escaparHtml(documento.numero)}</title>
  <style>
    @page { size: A4; margin: 10mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #000; font-size: 11px; line-height: 1.4; margin: 0; }
    .box { border: 1px solid #000; padding: 8px; margin-bottom: 8px; }
    .titulo { font-size: 14px; font-weight: bold; text-align: center; }
    .badge-homolog { border: 1px solid #000; padding: 6px; margin-bottom: 8px; font-weight: bold; text-align: center; background: #f8fafc; }
    table { width: 100%; border-collapse: collapse; margin-top: 4px; }
    th, td { border: 1px solid #333; padding: 4px 6px; font-size: 10px; }
    th { background: #f1f5f9; text-align: left; }
  </style>
</head>
<body>
  <div class="box">
    <div class="titulo">DANFE NF-e - Modelo 55 (Documento Auxiliar da Nota Fiscal Eletrônica)</div>
    <div style="text-align:center;margin-top:4px;">
      <strong>NF-e nº ${escaparHtml(documento.numero)} • Série ${escaparHtml(documento.serie)}</strong> • Emissão: ${escaparHtml(dataEmissaoStr)}
    </div>
    ${
      documento.protocolo_autorizacao
        ? `<div style="text-align:center;">Protocolo de Autorização: <strong>${escaparHtml(documento.protocolo_autorizacao)}</strong></div>`
        : ''
    }
    <div style="text-align:center;margin-top:4px;font-family:monospace;font-size:11px;">
      Chave de Acesso: <strong>${escaparHtml(formatarChaveAcesso(documento.chave_acesso))}</strong>
    </div>
  </div>

  ${
    ehHomologacao
      ? '<div class="badge-homolog">EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO - SEM VALOR FISCAL</div>'
      : ''
  }

  <div class="box">
    <div style="font-weight:bold;margin-bottom:2px;">EMITENTE</div>
    <div><strong>${escaparHtml(loja.razao_social || loja.nome_fantasia)}</strong></div>
    <div>CNPJ: ${escaparHtml(loja.numero_documento || 'Não informado')} • IE: ${escaparHtml(loja.inscricao_estadual || 'ISENTO')}</div>
    ${enderecoLoja ? `<div>${escaparHtml(enderecoLoja)}</div>` : ''}
  </div>

  <div class="box">
    <div style="font-weight:bold;margin-bottom:2px;">DESTINATÁRIO / REMETENTE</div>
    <div><strong>${escaparHtml(cli?.nome || pedido.cliente_nome_avulso || 'Não informado')}</strong></div>
    <div>CPF/CNPJ: ${escaparHtml(cli?.numero_documento || 'Não informado')} • IE: ${escaparHtml(cli?.inscricao_estadual || 'Não contribuinte')}</div>
    ${enderecoCli ? `<div>${escaparHtml(enderecoCli)}</div>` : ''}
  </div>

  <div class="box">
    <div style="font-weight:bold;margin-bottom:4px;">DADOS DOS PRODUTOS / SERVIÇOS</div>
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Descrição</th>
          <th>NCM</th>
          <th>CFOP</th>
          <th>UN</th>
          <th style="text-align:right;">Qtd</th>
          <th style="text-align:right;">Unitário</th>
          <th style="text-align:right;">Total</th>
        </tr>
      </thead>
      <tbody>
        ${htmlItens}
      </tbody>
    </table>
  </div>

  <div class="box" style="display:flex;justify-content:space-between;align-items:center;">
    <div>${htmlPagamentos}</div>
    <div style="font-size:13px;"><strong>VALOR TOTAL DA NOTA: ${formatarMoedaBr(documento.valor_total)}</strong></div>
  </div>

  <script>
    window.onload = function () {
      window.focus();
      window.print();
    };
  </script>
</body>
</html>`;

    const janela = window.open('', '_blank', 'width=860,height=900');
    if (!janela) return;
    janela.document.open();
    janela.document.write(htmlDocumento);
    janela.document.close();
  },
};
