import {
  formatarErroFiscalAmigavel,
  MENSAGEM_ERRO_FISCAL_GENERICA,
} from '../../../supabase/functions/_shared/fiscalErrorFormatter';

export { formatarErroFiscalAmigavel, MENSAGEM_ERRO_FISCAL_GENERICA };

export interface ErroEdgeFunctionFiscal {
  mensagem: string;
  codigoErro?: string;
  pendencias?: string[];
  ehConfigFiscalPendente: boolean;
}

export type CampoDestinatarioNfe =
  | 'nome'
  | 'numero_documento'
  | 'endereco_cep'
  | 'endereco_logradouro'
  | 'endereco_numero'
  | 'endereco_bairro'
  | 'endereco_cidade'
  | 'endereco_estado'
  | 'indicador_ie'
  | 'inscricao_estadual';

export interface DadosDestinatarioNfe {
  nome: string;
  numero_documento: string;
  indicador_ie: 1 | 2 | 9;
  inscricao_estadual: string;
  endereco_cep: string;
  endereco_logradouro: string;
  endereco_numero: string;
  endereco_complemento: string;
  endereco_bairro: string;
  endereco_cidade: string;
  endereco_estado: string;
}

export function somenteDigitosFiscais(raw: unknown): string {
  return String(raw || '').replace(/\D/g, '');
}

export function validarCpfCnpj(raw: unknown): boolean {
  const digitos = somenteDigitosFiscais(raw);
  if (digitos.length === 11) {
    if (/^(\d)\1{10}$/.test(digitos)) return false;
    let soma = 0;
    for (let i = 0; i < 9; i++) {
      soma += Number(digitos[i]) * (10 - i);
    }
    let resto = (soma * 10) % 11;
    if (resto === 10 || resto === 11) resto = 0;
    if (resto !== Number(digitos[9])) return false;

    soma = 0;
    for (let i = 0; i < 10; i++) {
      soma += Number(digitos[i]) * (11 - i);
    }
    resto = (soma * 10) % 11;
    if (resto === 10 || resto === 11) resto = 0;
    return resto === Number(digitos[10]);
  }

  if (digitos.length === 14) {
    if (/^(\d)\1{13}$/.test(digitos)) return false;
    const pesos1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const pesos2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let soma = 0;
    for (let i = 0; i < 12; i++) soma += Number(digitos[i]) * pesos1[i];
    let dv1 = soma % 11 < 2 ? 0 : 11 - (soma % 11);
    if (dv1 !== Number(digitos[12])) return false;

    soma = 0;
    for (let i = 0; i < 13; i++) soma += Number(digitos[i]) * pesos2[i];
    let dv2 = soma % 11 < 2 ? 0 : 11 - (soma % 11);
    return dv2 === Number(digitos[13]);
  }

  return false;
}

export function validarDestinatarioNfe(dados: Partial<DadosDestinatarioNfe>): {
  valido: boolean;
  camposFaltantes: CampoDestinatarioNfe[];
} {
  const faltantes: CampoDestinatarioNfe[] = [];
  const nomeLimpo = String(dados.nome || '').trim();
  const docLimpo = somenteDigitosFiscais(dados.numero_documento);
  const cepLimpo = somenteDigitosFiscais(dados.endereco_cep);
  const ufLimpa = String(dados.endereco_estado || '').trim().toUpperCase();
  const indicador = dados.indicador_ie;

  if (nomeLimpo.length < 2) faltantes.push('nome');
  if (!validarCpfCnpj(docLimpo)) faltantes.push('numero_documento');
  if (cepLimpo.length !== 8) faltantes.push('endereco_cep');
  if (!String(dados.endereco_logradouro || '').trim()) faltantes.push('endereco_logradouro');
  if (!String(dados.endereco_numero || '').trim()) faltantes.push('endereco_numero');
  if (!String(dados.endereco_bairro || '').trim()) faltantes.push('endereco_bairro');
  if (!String(dados.endereco_cidade || '').trim()) faltantes.push('endereco_cidade');
  if (ufLimpa.length !== 2) faltantes.push('endereco_estado');
  if (indicador !== 1 && indicador !== 2 && indicador !== 9) {
    faltantes.push('indicador_ie');
  }
  if (
    docLimpo.length === 14 &&
    indicador === 1 &&
    !somenteDigitosFiscais(dados.inscricao_estadual)
  ) {
    faltantes.push('inscricao_estadual');
  }

  return {
    valido: faltantes.length === 0,
    camposFaltantes: faltantes,
  };
}

function detectarPendenciaConfigLoja(codigoErro?: string, mensagem?: string): boolean {
  if (codigoErro === 'CONFIG_FISCAL_PENDENTE') return true;
  const texto = String(mensagem || '').toLowerCase();
  const ehSobreCliente =
    texto.includes('cliente') || texto.includes('destinatário') || texto.includes('destinatario');
  return (
    texto.includes('configurações do módulo fiscal') ||
    texto.includes('certificado digital a1') ||
    (texto.includes('inscrição estadual') && !ehSobreCliente) ||
    texto.includes('regime tributário da loja') ||
    texto.includes('cnpj da loja') ||
    texto.includes('empresa (cnpj da loja)') ||
    texto.includes('código csc') ||
    texto.includes('módulo fiscal está desativado')
  );
}

export async function extrairErroEdgeFunctionFiscal(
  error: unknown,
  data: unknown,
  fallbackMensagem = MENSAGEM_ERRO_FISCAL_GENERICA
): Promise<ErroEdgeFunctionFiscal> {
  let mensagem = '';
  let campo: string | undefined;
  let codigoErro: string | undefined;
  let pendencias: string[] | undefined;

  if (error && typeof error === 'object') {
    const contexto = (error as { context?: Response }).context;
    if (contexto && typeof contexto.json === 'function') {
      try {
        const respParaLer =
          typeof contexto.clone === 'function' ? contexto.clone() : contexto;
        const jsonErro = await respParaLer.json();
        if (jsonErro && typeof jsonErro === 'object') {
          const obj = jsonErro as Record<string, unknown>;
          const erroCampo = obj.erro;
          const erroObj =
            erroCampo && typeof erroCampo === 'object'
              ? (erroCampo as Record<string, unknown>)
              : null;
          const erroTexto =
            typeof erroCampo === 'string'
              ? erroCampo
              : erroObj && typeof erroObj.mensagem === 'string'
              ? String(erroObj.mensagem)
              : '';

          mensagem = String(
            obj.mensagem || obj.error || erroTexto || obj.message || ''
          ).trim();

          if (typeof obj.campo === 'string' && obj.campo.trim()) {
            campo = obj.campo.trim();
          } else if (erroObj && typeof erroObj.campo === 'string' && erroObj.campo.trim()) {
            campo = erroObj.campo.trim();
          }

          if (typeof obj.codigo_erro === 'string' && obj.codigo_erro.trim()) {
            codigoErro = obj.codigo_erro.trim();
          }
          if (Array.isArray(obj.pendencias)) {
            pendencias = obj.pendencias.map((p) => String(p)).filter(Boolean);
          }
        }
      } catch {
        try {
          const textoErro = await contexto.text();
          if (textoErro && textoErro.trim().length < 500) {
            mensagem = textoErro.trim();
          }
        } catch {
          // Ignora falha ao ler stream de resposta
        }
      }
    }
  }

  if (data && typeof data === 'object') {
    const dataObj = data as Record<string, unknown>;
    if (!mensagem) {
      mensagem = String(
        dataObj.mensagem || dataObj.error || dataObj.erro || dataObj.message || ''
      ).trim();
    }
    if (!campo && typeof dataObj.campo === 'string' && dataObj.campo.trim()) {
      campo = dataObj.campo.trim();
    }
    if (!codigoErro && typeof dataObj.codigo_erro === 'string') {
      codigoErro = dataObj.codigo_erro.trim();
    }
    if (!pendencias && Array.isArray(dataObj.pendencias)) {
      pendencias = dataObj.pendencias.map((p) => String(p)).filter(Boolean);
    }
  }

  if (!mensagem && error instanceof Error) {
    const msgBruta = String(error.message || '').trim();
    if (msgBruta && !msgBruta.toLowerCase().includes('non-2xx')) {
      mensagem = msgBruta;
    }
  }

  const mensagemFinal = formatarErroFiscalAmigavel({
    campo,
    mensagem: mensagem || fallbackMensagem,
    codigo: codigoErro,
    origem: 'interno',
  });

  return {
    mensagem: mensagemFinal,
    codigoErro,
    pendencias,
    ehConfigFiscalPendente: detectarPendenciaConfigLoja(codigoErro, mensagemFinal),
  };
}
