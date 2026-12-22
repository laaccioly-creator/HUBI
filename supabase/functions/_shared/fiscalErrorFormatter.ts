export const MENSAGEM_ERRO_FISCAL_GENERICA =
  'Não foi possível emitir a nota fiscal desta venda. Revise os dados da loja e do pedido e tente novamente em instantes.';

export interface EntradaErroFiscal {
  campo?: string | null;
  mensagem?: string | null;
  oQueFazer?: string | null;
  codigo?: string | number | null;
  httpStatus?: number | null;
  tipoDocumento?: 'NFE' | 'NFCE' | string;
  origem?: 'provedor' | 'interno';
}

export interface DetalhesErroProvedorFiscal {
  campo: string | null;
  mensagem: string;
  oQueFazer: string;
  codigo: string;
  httpStatus: number | null;
}

const TERMOS_TECNICOS_REGEX =
  /\b(api|par[aâ]metros?|payload|endpoint|refer[eê]ncias?|schema|json|status\s*code|stack\s*trace|sqlstate|postgrest|non-2xx|unexpected\s*token|additionalproperties|econnrefused|inotafiscal)\b|confira\s+com\s+a\s+refer[eê]ncia|apontado\s+em\s+campo|http\s*[45]\d{2}/i;

export function contemTermoTecnicoFiscal(texto: string): boolean {
  if (!texto || typeof texto !== 'string') return false;
  return TERMOS_TECNICOS_REGEX.test(texto);
}

export function extrairDetalhesErroProvedorFiscal(
  data: unknown,
  httpStatus?: number | null
): DetalhesErroProvedorFiscal {
  const obj = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const recusaObj =
    obj.recusa && typeof obj.recusa === 'object'
      ? (obj.recusa as Record<string, unknown>)
      : null;
  const erroObj =
    obj.erro && typeof obj.erro === 'object'
      ? (obj.erro as Record<string, unknown>)
      : null;
  const errosArr = Array.isArray(obj.erros) ? obj.erros : null;
  const detalhesArr = Array.isArray(obj.detalhes) ? obj.detalhes : null;
  const primeiroRaw = errosArr?.[0] ?? detalhesArr?.[0] ?? null;
  const primeiroErro =
    primeiroRaw && typeof primeiroRaw === 'object'
      ? (primeiroRaw as Record<string, unknown>)
      : null;

  const campoBruto =
    recusaObj?.campo ??
    erroObj?.campo ??
    primeiroErro?.campo ??
    obj.campo ??
    null;
  const campo =
    typeof campoBruto === 'string' && campoBruto.trim()
      ? campoBruto.trim()
      : null;

  const mensagem = String(
    recusaObj?.mensagem ??
      erroObj?.mensagem ??
      primeiroErro?.mensagem ??
      obj.mensagem ??
      obj.motivo ??
      obj.error ??
      ''
  ).trim();

  const oQueFazer = String(
    recusaObj?.o_que_fazer ??
      erroObj?.o_que_fazer ??
      primeiroErro?.o_que_fazer ??
      ''
  ).trim();

  const codigo = String(
    recusaObj?.codigo ??
      erroObj?.codigo ??
      primeiroErro?.codigo ??
      obj.codigo_sefaz ??
      httpStatus ??
      'ERR'
  )
    .trim()
    .slice(0, 50);

  return {
    campo,
    mensagem,
    oQueFazer,
    codigo: codigo || 'ERR',
    httpStatus: typeof httpStatus === 'number' && Number.isFinite(httpStatus) ? httpStatus : null,
  };
}

function normalizarCampoFiscal(campo?: string | null): string {
  return String(campo || '')
    .trim()
    .toLowerCase()
    .replace(/\[\d+\]/g, '')
    .replace(/\.\d+(?=\.|$)/g, '');
}

function mapearPorCampo(campoNorm: string): string | null {
  if (!campoNorm) return null;

  if (
    campoNorm === 'cnpj_emitente' ||
    campoNorm.includes('emitente.cnpj') ||
    campoNorm.includes('emitente.documento')
  ) {
    return 'CNPJ da loja inválido ou não habilitado para emissão fiscal. Verifique em Configurações → Dados da Loja e Módulo Fiscal.';
  }

  if (
    campoNorm.includes('destinatario.cpf') ||
    campoNorm.includes('destinatario.cnpj') ||
    campoNorm.includes('consumidor.cpf') ||
    campoNorm.includes('consumidor.cnpj') ||
    campoNorm.includes('dest.cpf') ||
    campoNorm.includes('dest.cnpj') ||
    campoNorm === 'cpf' ||
    campoNorm === 'cnpj' ||
    campoNorm === 'numero_documento'
  ) {
    return 'CPF ou CNPJ do cliente inválido. Revise o documento do cliente e tente novamente.';
  }

  if (campoNorm.includes('destinatario.nome') || campoNorm.includes('consumidor.nome')) {
    return 'Nome ou razão social do cliente inválido. Revise o cadastro do cliente e tente novamente.';
  }

  if (
    campoNorm.includes('destinatario.inscricao_estadual') ||
    campoNorm.includes('destinatario.ie') ||
    campoNorm.includes('destinatario.indicador_ie') ||
    campoNorm.includes('indicador_ie')
  ) {
    return 'Inscrição Estadual ou indicador de IE do cliente inválido. Revise os dados fiscais do cliente e tente novamente.';
  }

  if (campoNorm === 'cep' || campoNorm.endsWith('.cep') || campoNorm.includes('endereco_cep')) {
    return 'CEP do endereço do cliente inválido. Informe um CEP válido com 8 dígitos e tente novamente.';
  }

  if (
    campoNorm.includes('municipio') ||
    campoNorm.includes('codigo_municipio') ||
    campoNorm.includes('ibge') ||
    campoNorm.includes('cmun') ||
    campoNorm.includes('cidade') ||
    campoNorm === 'uf' ||
    campoNorm.endsWith('.uf') ||
    campoNorm.includes('estado')
  ) {
    return 'Cidade, UF ou código de município (IBGE) do endereço inválido. Revise o endereço do cliente e tente novamente.';
  }

  if (
    campoNorm.includes('logradouro') ||
    campoNorm.includes('bairro') ||
    campoNorm.includes('complemento') ||
    campoNorm.includes('endereco.numero') ||
    campoNorm === 'endereco' ||
    campoNorm.endsWith('.endereco')
  ) {
    return 'Endereço do cliente incompleto ou inválido. Revise rua, número, bairro, cidade, UF e CEP e tente novamente.';
  }

  if (campoNorm.includes('ncm')) {
    return 'Código NCM de um ou mais produtos está inválido ou ausente. Revise o cadastro fiscal dos produtos e tente novamente.';
  }

  if (campoNorm.includes('cfop')) {
    return 'Código CFOP de um ou mais produtos está inválido para esta operação. Revise o cadastro fiscal dos produtos e tente novamente.';
  }

  if (
    campoNorm.includes('csosn') ||
    campoNorm.includes('cst') ||
    campoNorm.includes('icms') ||
    campoNorm.includes('pis') ||
    campoNorm.includes('cofins') ||
    campoNorm.includes('tribut')
  ) {
    return 'CST/CSOSN ou tributação de um ou mais produtos está inválida. Revise o cadastro fiscal dos produtos e tente novamente.';
  }

  if (campoNorm.includes('cest')) {
    return 'Código CEST de um ou mais produtos está inválido. Revise o cadastro fiscal dos produtos e tente novamente.';
  }

  if (
    campoNorm.includes('gtin') ||
    campoNorm.includes('ean') ||
    campoNorm.includes('cean') ||
    campoNorm.includes('codigo_barras')
  ) {
    return 'Código de barras (GTIN/EAN) de um ou mais produtos está inválido. Revise o cadastro dos produtos e tente novamente.';
  }

  if (
    campoNorm.includes('itens') ||
    campoNorm.includes('item') ||
    campoNorm.includes('produto') ||
    campoNorm.includes('quantidade') ||
    campoNorm.includes('valor_unitario') ||
    campoNorm.includes('unidade') ||
    campoNorm.includes('descricao') ||
    campoNorm.includes('origem')
  ) {
    return 'Há dados inválidos em um ou mais produtos do pedido (descrição, unidade, quantidade ou valor). Revise os produtos e tente novamente.';
  }

  if (
    campoNorm.includes('pagamento') ||
    campoNorm.includes('valor_centavos') ||
    campoNorm.includes('forma') ||
    campoNorm.includes('troco')
  ) {
    return 'Os valores de pagamento não conferem com o total dos produtos da nota. Revise os valores e tente novamente.';
  }

  if (
    campoNorm.includes('csc') ||
    campoNorm.includes('id_csc') ||
    campoNorm.includes('token_csc')
  ) {
    return 'Código CSC da NFC-e inválido ou não configurado. Revise o ID e o Código CSC em Configurações → Módulo Fiscal.';
  }

  if (
    campoNorm.includes('certificado') ||
    campoNorm.includes('pfx') ||
    campoNorm.includes('p12') ||
    campoNorm.includes('senha_certificado')
  ) {
    return 'Certificado Digital A1 inválido, expirado ou ausente. Reenvie o certificado em Configurações → Módulo Fiscal.';
  }

  if (
    campoNorm.includes('inscricao_estadual') ||
    campoNorm.includes('emitente.ie') ||
    campoNorm.includes('regime_tributario') ||
    campoNorm.includes('crt')
  ) {
    return 'Inscrição Estadual ou Regime Tributário da loja inválido. Revise em Configurações → Módulo Fiscal e tente novamente.';
  }

  if (
    campoNorm.includes('serie') ||
    campoNorm.includes('numeracao') ||
    campoNorm.includes('numero_nota')
  ) {
    return 'Série ou numeração fiscal da loja inválida ou duplicada. Revise em Configurações → Módulo Fiscal e tente novamente.';
  }

  return null;
}

function mapearPorTexto(textoLower: string, httpStatus: number | null, ehProvedor: boolean): string | null {
  if (textoLower) {
    if (
      textoLower.includes('certificado') ||
      textoLower.includes('.pfx') ||
      textoLower.includes('.p12') ||
      textoLower.includes('certificado digital')
    ) {
      return 'Certificado Digital A1 inválido, expirado ou ausente. Reenvie o certificado em Configurações → Módulo Fiscal.';
    }

    if (
      textoLower.includes('csc') ||
      textoLower.includes('idtoken') ||
      textoLower.includes('token sefaz')
    ) {
      return 'Código CSC da NFC-e inválido ou não configurado. Revise o ID e o Código CSC em Configurações → Módulo Fiscal.';
    }

    if (
      textoLower.includes('inscrição estadual') ||
      textoLower.includes('inscricao estadual') ||
      textoLower.includes('regime tributário') ||
      textoLower.includes('regime tributario') ||
      textoLower.includes('simples nacional') ||
      /\bcrt\b/.test(textoLower)
    ) {
      if (textoLower.includes('cliente') || textoLower.includes('destinatário') || textoLower.includes('destinatario')) {
        return 'Inscrição Estadual ou indicador de IE do cliente inválido. Revise os dados fiscais do cliente e tente novamente.';
      }
      return 'Inscrição Estadual ou Regime Tributário da loja inválido. Revise em Configurações → Módulo Fiscal e tente novamente.';
    }

    if (/\bncm\b/.test(textoLower)) {
      return 'Código NCM de um ou mais produtos está inválido ou ausente. Revise o cadastro fiscal dos produtos e tente novamente.';
    }

    if (/\bcfop\b/.test(textoLower)) {
      return 'Código CFOP de um ou mais produtos está inválido para esta operação. Revise o cadastro fiscal dos produtos e tente novamente.';
    }

    if (
      /\bibs\b/.test(textoLower) ||
      /\bcbs\b/.test(textoLower) ||
      textoLower.includes('cclasstrib') ||
      textoLower.includes('rejeição 1115') ||
      textoLower.includes('rejeicao 1115')
    ) {
      return 'Classificação tributária de IBS/CBS inválida ou ausente para um ou mais produtos. Revise o regime tributário da loja e os dados fiscais dos produtos em Configurações → Módulo Fiscal.';
    }

    if (/\b(csosn|cst)\b/.test(textoLower)) {
      return 'CST/CSOSN ou tributação de um ou mais produtos está inválida. Revise o cadastro fiscal dos produtos e tente novamente.';
    }

    if (/\bcest\b/.test(textoLower)) {
      return 'Código CEST de um ou mais produtos está inválido. Revise o cadastro fiscal dos produtos e tente novamente.';
    }

    if (/\b(gtin|ean|cean)\b/.test(textoLower)) {
      return 'Código de barras (GTIN/EAN) de um ou mais produtos está inválido. Revise o cadastro dos produtos e tente novamente.';
    }

    if (
      textoLower.includes('ibge') ||
      textoLower.includes('município') ||
      textoLower.includes('municipio') ||
      /\bcmun\b/.test(textoLower)
    ) {
      return 'Cidade, UF ou código de município (IBGE) do endereço inválido. Revise o endereço do cliente e tente novamente.';
    }

    if (/\bcep\b/.test(textoLower)) {
      return 'CEP do endereço do cliente inválido. Informe um CEP válido com 8 dígitos e tente novamente.';
    }

    if (
      textoLower.includes('endereço') ||
      textoLower.includes('endereco') ||
      textoLower.includes('logradouro') ||
      textoLower.includes('bairro')
    ) {
      return 'Endereço do cliente incompleto ou inválido. Revise rua, número, bairro, cidade, UF e CEP e tente novamente.';
    }

    if (/\b(cpf|cnpj)\b/.test(textoLower)) {
      if (textoLower.includes('emitente') || textoLower.includes('loja')) {
        return 'CNPJ da loja inválido ou não habilitado para emissão fiscal. Verifique em Configurações → Dados da Loja e Módulo Fiscal.';
      }
      return 'CPF ou CNPJ do cliente inválido. Revise o documento do cliente e tente novamente.';
    }

    if (textoLower.includes('troco') || textoLower.includes('pagamento')) {
      return 'Os valores de pagamento não conferem com o total dos produtos da nota. Revise os valores e tente novamente.';
    }

    if (textoLower.includes('duplicidade') || textoLower.includes('já autorizada') || textoLower.includes('ja autorizada')) {
      return 'Já existe uma nota fiscal autorizada com esta numeração. Verifique a numeração em Configurações → Módulo Fiscal.';
    }

    if (
      textoLower.includes('sefaz') &&
      (textoLower.includes('indispon') || textoLower.includes('fora do ar') || textoLower.includes('timeout'))
    ) {
      return 'A SEFAZ está temporariamente indisponível. Aguarde alguns instantes e tente emitir novamente.';
    }
  }

  if (ehProvedor && (httpStatus === 401 || httpStatus === 403)) {
    return 'Não foi possível autenticar a emissão fiscal no momento. Verifique Configurações → Módulo Fiscal ou contate o suporte.';
  }

  if (ehProvedor && httpStatus !== null && httpStatus >= 500) {
    return 'O serviço de emissão fiscal está temporariamente instável. Aguarde alguns instantes e tente novamente.';
  }

  return null;
}

function mapearPorCodigo(codigoRaw?: string | number | null): string | null {
  const codigo = String(codigoRaw ?? '').trim().toLowerCase();
  if (!codigo) return null;

  if (codigo === 'empresa_nao_encontrada') {
    return 'Empresa (CNPJ da loja) ainda não cadastrada no emissor fiscal. Verifique o CNPJ em Configurações → Dados da Loja ou contate o suporte.';
  }

  if (codigo === 'nfe_nao_habilitada') {
    return 'A emissão de NF-e (Modelo 55) ainda não está habilitada para esta loja. Revise a Inscrição Estadual, a série e o certificado digital em Configurações → Módulo Fiscal e tente novamente.';
  }

  if (codigo === 'nfce_nao_habilitada') {
    return 'A emissão de NFC-e ainda não está habilitada para esta loja. Revise a Inscrição Estadual, o Código CSC e o certificado digital em Configurações → Módulo Fiscal.';
  }

  if (
    codigo === 'certificado_ilegivel' ||
    codigo === 'certificado_recusado' ||
    codigo === 'certificado_de_outro_cnpj' ||
    codigo === 'certificado_nao_confirmado' ||
    codigo === 'certificado_em_modo_teste'
  ) {
    return 'Certificado Digital A1 inválido, expirado ou incompatível com o CNPJ da loja. Reenvie o certificado em Configurações → Módulo Fiscal.';
  }

  if (codigo === 'referencia_ja_emitida' || codigo === 'referencia_em_aberto') {
    return 'Já existe uma nota fiscal emitida ou em andamento para este pedido. Aguarde alguns instantes e atualize o pedido.';
  }

  return null;
}

function garantirMensagemSegura(mensagem: string): string {
  const limpa = String(mensagem || '').trim();
  if (!limpa || contemTermoTecnicoFiscal(limpa)) {
    return MENSAGEM_ERRO_FISCAL_GENERICA;
  }
  return limpa;
}

export function formatarErroFiscalAmigavel(
  entrada: EntradaErroFiscal | string | null | undefined
): string {
  if (!entrada) {
    return MENSAGEM_ERRO_FISCAL_GENERICA;
  }

  const dados: EntradaErroFiscal =
    typeof entrada === 'string'
      ? { mensagem: entrada, origem: 'interno' }
      : entrada;

  const ehProvedor = dados.origem !== 'interno';
  const campoNorm = normalizarCampoFiscal(dados.campo);
  const mensagemLimpa = String(dados.mensagem || '').trim();
  const oQueFazerLimpo = String(dados.oQueFazer || '').trim();
  const textoCombinado = `${mensagemLimpa} ${oQueFazerLimpo}`.trim().toLowerCase();
  const httpStatus =
    typeof dados.httpStatus === 'number' && Number.isFinite(dados.httpStatus)
      ? dados.httpStatus
      : null;

  const porCodigo = mapearPorCodigo(dados.codigo);
  if (porCodigo) {
    return garantirMensagemSegura(porCodigo);
  }

  const porCampo = mapearPorCampo(campoNorm);
  if (porCampo) {
    return garantirMensagemSegura(porCampo);
  }

  const porTexto = mapearPorTexto(textoCombinado, httpStatus, ehProvedor);
  if (porTexto) {
    return garantirMensagemSegura(porTexto);
  }

  if (!ehProvedor && mensagemLimpa && !contemTermoTecnicoFiscal(mensagemLimpa)) {
    return mensagemLimpa;
  }

  return MENSAGEM_ERRO_FISCAL_GENERICA;
}

const CHAVES_SENSIVEIS_LOG = new Set([
  'cpf',
  'cnpj',
  'email',
  'e_mail',
  'telefone',
  'whatsapp',
  'celular',
  'token',
  'apikey',
  'api_key',
  'authorization',
  'password',
  'senha',
  'secret',
  'csc',
  'csc_codigo',
  'pfx',
  'certificado',
  'chave_privada',
  'latitude',
  'longitude',
  'lat',
  'lng',
]);

function mascararStringParaLog(valor: string): string {
  return valor
    .replace(/\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [OCULTO]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL_OCULTO]')
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[CPF_OCULTO]');
}

export function sanitizarObjetoFiscalParaLog(valor: unknown, profundidade = 0): unknown {
  if (profundidade > 6) {
    return '[PROFUNDIDADE_MAXIMA]';
  }
  if (valor === null || valor === undefined) {
    return valor;
  }
  if (typeof valor === 'string') {
    return mascararStringParaLog(valor).slice(0, 500);
  }
  if (typeof valor === 'number' || typeof valor === 'boolean') {
    return valor;
  }
  if (Array.isArray(valor)) {
    return valor.slice(0, 15).map((item) => sanitizarObjetoFiscalParaLog(item, profundidade + 1));
  }
  if (typeof valor === 'object') {
    const resultado: Record<string, unknown> = {};
    for (const [chave, val] of Object.entries(valor as Record<string, unknown>)) {
      const chaveLower = chave.toLowerCase();
      if (CHAVES_SENSIVEIS_LOG.has(chaveLower)) {
        resultado[chave] = '[OCULTO]';
      } else {
        resultado[chave] = sanitizarObjetoFiscalParaLog(val, profundidade + 1);
      }
    }
    return resultado;
  }
  return String(valor).slice(0, 200);
}
