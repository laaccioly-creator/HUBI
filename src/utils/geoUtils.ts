// ==============================================================================
// UTILITÁRIO GEOGRÁFICO E DE INTEGRAÇÃO LOGÍSTICA
// HUBI SISTEMA - 2026
// ==============================================================================

export interface CoordenadasGeo {
  latitude: number;
  longitude: number;
  precisao?: 'cep' | 'endereco' | 'bairro' | 'cidade';
}

export interface EnderecoLocalidade {
  cep?: string;
  logradouro?: string;
  numero?: string;
  bairro?: string;
  cidade?: string;
  uf?: string;
  latitude?: number | null;
  longitude?: number | null;
}

/**
 * Mapeamento das principais Regiões Metropolitanas do Brasil (cidades conurbadas)
 */
const REGIOES_METROPOLITANAS: Record<string, string[][]> = {
  CE: [
    // RMF - Região Metropolitana de Fortaleza
    [
      'fortaleza', 'caucaia', 'maracanau', 'maranguape', 'aquiraz',
      'eusebio', 'pacatuba', 'horizonte', 'pacajus', 'itaitinga',
      'guaiuba', 'chorozinho', 'sao goncalo do amarante', 'paracuru',
      'paraipaba', 'trairi', 'sao luis do curu', 'pindoretama', 'cascavel'
    ]
  ],
  SP: [
    // RMSP - Região Metropolitana de São Paulo
    [
      'sao paulo', 'guarulhos', 'santo andre', 'sao bernardo do campo',
      'sao caetano do sul', 'diadema', 'maua', 'osasco', 'barueri',
      'carapicuiba', 'cotia', 'taboao da serra', 'embu das artes',
      'itapecerica da serra', 'itapevi', 'santana de parnaiba', 'suzano',
      'mogi das cruzes', 'ferraz de vasconcelos', 'poa', 'itaquaquecetuba',
      'ribeirao pires', 'rio grande da serra', 'franco da rocha', 'francisco morato',
      'caieiras', 'cajamar', 'aruja', 'santa isabel'
    ],
    // RMC - Região Metropolitana de Campinas
    [
      'campinas', 'americana', 'artur nogueira', 'cosmopolis', 'engenheiro coelho',
      'holambra', 'hortolandia', 'indaiatuba', 'itapira', 'jaguariuna',
      'monte mor', 'nova odessa', 'paulinia', 'pedreira', 'santa barbara d oeste',
      'santo antonio de posse', 'sumare', 'valinhos', 'vinhedo'
    ],
    // RM Baixada Santista
    [
      'santos', 'sao vicente', 'praia grande', 'guaruja', 'cubatao',
      'bertioga', 'mongagua', 'itanhaem', 'peruibe'
    ]
  ],
  RJ: [
    // RMRJ - Região Metropolitana do Rio de Janeiro
    [
      'rio de janeiro', 'niteroi', 'sao goncalo', 'duque de caxias',
      'nova iguacu', 'belford roxo', 'sao joao de meriti', 'mage',
      'itaborai', 'mesquita', 'nilopolis', 'marica', 'queimados',
      'itaguai', 'japeri', 'seropedica', 'paracambi', 'tangua'
    ]
  ],
  MG: [
    // RMBH - Região Metropolitana de Belo Horizonte
    [
      'belo horizonte', 'contagem', 'betim', 'nova lima', 'ribeirao das neves',
      'santa luzia', 'ibiritie', 'sabara', 'vespasiano', 'lagoa santa',
      'esmeraldas', 'igarape', 'mateus leme', 'brumadinho', 'sarzedo',
      'sao joaquim de bicas', 'rio manso', 'juatuba', 'pedro leopoldo', 'confins'
    ]
  ],
  PR: [
    // RMC - Região Metropolitana de Curitiba
    [
      'curitiba', 'sao jose dos pinhais', 'colombo', 'pinhais', 'araucaria',
      'almirante tamandare', 'campo largo', 'piraquara', 'fazenda rio grande',
      'campina grande do sul', 'quatro barras', 'itaperucu', 'rio branco do sul'
    ]
  ],
  RS: [
    // RMPOA - Região Metropolitana de Porto Alegre
    [
      'porto alegre', 'canoas', 'novo hamburgo', 'sao leopoldo', 'alvorada',
      'gravatai', 'viamao', 'cachoeirinha', 'esteio', 'sapucaia do sul',
      'guaiba', 'eldorado do sul', 'campo bom', 'estancia velha', 'sapiranga'
    ]
  ],
  BA: [
    // RMS - Região Metropolitana de Salvador
    [
      'salvador', 'lauro de freitas', 'camacari', 'simoes filho', 'candeias',
      'dias d avila', 'madre de deus', 'sao francisco do conde', 'itaparica',
      'vera cruz', 'mata de sao joao', 'pojuca', 'sao sebastiao do passe'
    ]
  ],
  PE: [
    // RMR - Região Metropolitana do Recife
    [
      'recife', 'jaboatao dos guararapes', 'olinda', 'paulista', 'camaragibe',
      'cabo de santo agostinho', 'sao lourenco da mata', 'igarassu', 'abreu e lima',
      'ipojuca', 'moreno', 'itamaraca', 'itapissuma', 'aracoiaba'
    ]
  ],
  DF: [
    // RIDE-DF - Região Integrada de Desenvolvimento do DF e Entorno
    [
      'brasilia', 'taguatinga', 'ceilandia', 'aguas claras', 'samambaia',
      'gama', 'sobradinho', 'planaltina', 'valparaiso de goias',
      'cidade ocidental', 'novo gama', 'luziania', 'aguas lindas de goias',
      'formosa', 'planaltina de goias'
    ]
  ],
  GO: [
    // RM Goiânia
    [
      'goiania', 'aparecida de goiania', 'senador canedo', 'trindade',
      'goianira', 'neropolis', 'abadiania', 'hidrolandia', 'bela vista de goias'
    ]
  ],
  SC: [
    // RM Florianópolis
    [
      'florianopolis', 'sao jose', 'palhoca', 'biguacu', 'santo amaro da imperatriz',
      'governador celso ramos', 'antonio carlos', 'aguas mornas', 'sao pedro de alcantara'
    ]
  ]
};

/**
 * Normaliza nome de cidade para comparação desconsiderando acentos e pontuações
 */
export function normalizarTexto(texto?: string | null): string {
  if (!texto) return '';
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const FATOR_TRAJETO_URBANO = 1.25;

/**
 * Verifica se latitude e longitude são numéricas finitas e não zeradas.
 */
export function coordenadasValidas(
  lat?: number | string | null,
  lon?: number | string | null
): boolean {
  if (lat === null || lat === undefined || lon === null || lon === undefined) return false;
  if (typeof lat === 'string' && lat.trim() === '') return false;
  if (typeof lon === 'string' && lon.trim() === '') return false;
  const latNum = Number(lat);
  const lonNum = Number(lon);
  return Number.isFinite(latNum) && Number.isFinite(lonNum) && latNum !== 0 && lonNum !== 0;
}

/**
 * Calcula distância geodésica em linha reta (fórmula de Haversine) em quilômetros
 */
export function calcularDistanciaKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Raio médio da Terra em km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Calcula distância estimada de trajeto urbano em km (Haversine * 1.25).
 */
export function calcularDistanciaEstimadaUrbanaKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  return calcularDistanciaKm(lat1, lon1, lat2, lon2) * FATOR_TRAJETO_URBANO;
}

/**
 * Determina se o destino pertence à mesma Região Metropolitana da loja
 * para fins de viabilidade do serviço Uber Direct.
 */
export function verificarMesmaRegiaoMetropolitana(
  origem: EnderecoLocalidade,
  destino: EnderecoLocalidade
): boolean {
  const ufOrigem = (origem.uf || '').toUpperCase().trim();
  const ufDestino = (destino.uf || '').toUpperCase().trim();

  // Regra 1: Se as UFs forem diferentes, exceto caso DF/GO, não é mesma região metropolitana
  if (ufOrigem !== ufDestino) {
    const ehCasoDfGo =
      (ufOrigem === 'DF' && ufDestino === 'GO') || (ufOrigem === 'GO' && ufDestino === 'DF');
    if (!ehCasoDfGo) {
      return false;
    }
  }

  const cidadeOrigemNorm = normalizarTexto(origem.cidade);
  const cidadeDestinoNorm = normalizarTexto(destino.cidade);

  // Regra 2: Mesma cidade
  if (cidadeOrigemNorm && cidadeDestinoNorm && cidadeOrigemNorm === cidadeDestinoNorm) {
    return true;
  }

  // Regra 3: Se ambas tiverem coordenadas, calcula distância geodésica (raio máximo de 45 km para Uber)
  if (
    origem.latitude != null &&
    origem.longitude != null &&
    destino.latitude != null &&
    destino.longitude != null
  ) {
    const distanciaKm = calcularDistanciaKm(
      Number(origem.latitude),
      Number(origem.longitude),
      Number(destino.latitude),
      Number(destino.longitude)
    );
    if (distanciaKm <= 45) {
      return true;
    }
    return false;
  }

  // Regra 4: Consulta aos agrupamentos conurbados de Regiões Metropolitanas
  const listasUf = REGIOES_METROPOLITANAS[ufOrigem] || [];
  for (const grupoCidades of listasUf) {
    const temOrigem = grupoCidades.some((c) => cidadeOrigemNorm.includes(c) || c.includes(cidadeOrigemNorm));
    const temDestino = grupoCidades.some((c) => cidadeDestinoNorm.includes(c) || c.includes(cidadeDestinoNorm));
    if (temOrigem && temDestino) {
      return true;
    }
  }

  return false;
}

/**
 * Consulta geocoding reverso usando OpenStreetMap / Nominatim
 */
export async function obterEnderecoPorCoordenadas(
  latitude: number,
  longitude: number
): Promise<{
  logradouro: string;
  numero: string;
  bairro: string;
  cidade: string;
  uf: string;
  cep: string;
} | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&addressdetails=1`;
    const res = await fetch(url, {
      headers: {
        'Accept-Language': 'pt-BR,pt;q=0.9'
      }
    });
    if (!res.ok) return null;

    const data = await res.json();
    if (!data || !data.address) return null;

    const addr = data.address;
    const logradouro = addr.road || addr.street || addr.pedestrian || addr.footway || '';
    const numero = addr.house_number || '';
    const bairro = addr.suburb || addr.neighbourhood || addr.city_district || '';
    const cidade = addr.city || addr.town || addr.municipality || addr.village || '';
    const rawUf = addr['ISO3166-2-lvl4']?.split('-')[1] || addr.state_code || addr.state || '';
    const rawCep = (addr.postcode || '').replace(/\D/g, '');

    const cep = rawCep.length === 8 ? `${rawCep.slice(0, 5)}-${rawCep.slice(5)}` : rawCep;
    const uf = (rawUf.length === 2 ? rawUf : '').toUpperCase();

    return {
      logradouro,
      numero,
      bairro,
      cidade,
      uf,
      cep
    };
  } catch (err) {
    console.warn('[geoUtils] Erro ao obter endereço por geolocalização:', err);
    return null;
  }
}

/**
 * Gera URL e texto do WhatsApp para envio da localização da loja física ao cliente
 */
export function gerarLinkWhatsAppLocalizacaoLoja(
  loja: {
    nome?: string;
    nome_loja?: string;
    endereco_logradouro?: string | null;
    endereco_numero?: string | null;
    endereco_complemento?: string | null;
    endereco_bairro?: string | null;
    endereco_cidade?: string | null;
    endereco_estado?: string | null;
    endereco_cep?: string | null;
  },
  telefoneCliente?: string | null
): { link: string; texto: string; linkMaps: string } {
  const nome = loja.nome || loja.nome_loja || 'Nossa Loja';
  const endFormatado = [
    loja.endereco_logradouro,
    loja.endereco_numero ? `nº ${loja.endereco_numero}` : '',
    loja.endereco_complemento,
    loja.endereco_bairro,
    loja.endereco_cidade && loja.endereco_estado
      ? `${loja.endereco_cidade} - ${loja.endereco_estado}`
      : loja.endereco_cidade || loja.endereco_estado,
    loja.endereco_cep ? `CEP: ${loja.endereco_cep}` : ''
  ]
    .filter(Boolean)
    .join(', ');

  const queryMaps = encodeURIComponent(
    [
      loja.endereco_logradouro,
      loja.endereco_numero,
      loja.endereco_bairro,
      loja.endereco_cidade,
      loja.endereco_estado
    ]
      .filter(Boolean)
      .join(', ') || nome
  );

  const linkMaps = `https://www.google.com/maps/search/?api=1&query=${queryMaps}`;

  const texto = `📍 *Endereço para Retirada na Loja - ${nome}*\n\n` +
    `Olá! Segue o nosso endereço para você retirar sua compra:\n\n` +
    `🏢 *Endereço:* ${endFormatado || 'Consulte o balcão da loja'}\n` +
    `🗺️ *Como Chegar (Google Maps):* ${linkMaps}\n\n` +
    `Estamos à sua disposição!`;

  const cleanTel = (telefoneCliente || '').replace(/\D/g, '');
  const link = cleanTel.length >= 10
    ? `https://wa.me/55${cleanTel}?text=${encodeURIComponent(texto)}`
    : `https://wa.me/?text=${encodeURIComponent(texto)}`;

  return { link, texto, linkMaps };
}

const cacheCoordenadasCep = new Map<string, CoordenadasGeo>();
const cacheFalhasGeo = new Map<string, number>();
const requisicoesGeoEmAndamento = new Map<string, Promise<CoordenadasGeo | null>>();
const TTL_FALHA_GEO_MS = 5 * 60 * 1000;

async function fetchComTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = 5000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export interface DadosEnderecoGeocodificacao {
  logradouro?: string | null;
  numero?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
}

/**
 * Obtém coordenadas de latitude/longitude a partir de endereço completo ou CEP com cache e fallback
 */
export async function obterCoordenadasPorCepOuEndereco(
  cep?: string | null,
  enderecoCompleto?: string | null,
  dadosEndereco?: DadosEnderecoGeocodificacao
): Promise<CoordenadasGeo | null> {
  const cepLimpo = (cep || '').replace(/\D/g, '').slice(0, 8);
  const cepFormatado = cepLimpo.length === 8 ? `${cepLimpo.slice(0, 5)}-${cepLimpo.slice(5)}` : '';
  const endLimpo = (enderecoCompleto || '').trim();
  const logr = (dadosEndereco?.logradouro || '').trim();
  const num = (dadosEndereco?.numero || '').trim();
  const bairro = (dadosEndereco?.bairro || '').trim();
  const cidade = (dadosEndereco?.cidade || '').trim();
  const uf = (dadosEndereco?.uf || '').trim().toUpperCase();

  const assinaturaEnd = [logr, num, bairro, cidade, uf, endLimpo].filter(Boolean).join('|').toLowerCase();
  const chaveCache = cepLimpo.length === 8
    ? (assinaturaEnd ? `${cepLimpo}:${assinaturaEnd}` : cepLimpo)
    : assinaturaEnd;

  if (!chaveCache) return null;

  if (cacheCoordenadasCep.has(chaveCache)) {
    return cacheCoordenadasCep.get(chaveCache)!;
  }

  if (cepLimpo.length === 8 && !cepLimpo.endsWith('000')) {
    const cachePorCep = cacheCoordenadasCep.get(cepLimpo);
    if (cachePorCep && cachePorCep.precisao === 'cep') {
      return cachePorCep;
    }
  }

  const falhaEm = cacheFalhasGeo.get(chaveCache);
  if (falhaEm && Date.now() - falhaEm < TTL_FALHA_GEO_MS) {
    return null;
  }

  const emAndamento = requisicoesGeoEmAndamento.get(chaveCache);
  if (emAndamento) {
    return emAndamento;
  }

  const salvarNoCache = (coords: CoordenadasGeo) => {
    cacheFalhasGeo.delete(chaveCache);
    cacheCoordenadasCep.set(chaveCache, coords);
    if (cepLimpo.length === 8 && !cepLimpo.endsWith('000') && coords.precisao === 'cep') {
      cacheCoordenadasCep.set(cepLimpo, coords);
    }
  };

  const promessa = (async (): Promise<CoordenadasGeo | null> => {
    // 1. BrasilAPI v2 (retorna coordenadas de CEPs brasileiros)
    if (cepLimpo.length === 8) {
      try {
        const resp = await fetchComTimeout(`https://brasilapi.com.br/api/cep/v2/${cepLimpo}`);
        if (resp.ok) {
          const dados = await resp.json();
          const lat = dados?.location?.coordinates?.latitude;
          const lon = dados?.location?.coordinates?.longitude;
          if (coordenadasValidas(lat, lon)) {
            const coords: CoordenadasGeo = {
              latitude: Number(lat),
              longitude: Number(lon),
              precisao: 'cep'
            };
            salvarNoCache(coords);
            return coords;
          }
        }
      } catch {
        // Fallback para AwesomeAPI / ViaCEP + Nominatim
      }

      // 2. AwesomeAPI CEP (fallback leve com coordenadas por CEP)
      try {
        const respAwesome = await fetchComTimeout(`https://cep.awesomeapi.com.br/json/${cepLimpo}`);
        if (respAwesome.ok) {
          const dados = await respAwesome.json();
          if (coordenadasValidas(dados?.lat, dados?.lng)) {
            const coords: CoordenadasGeo = {
              latitude: Number(dados.lat),
              longitude: Number(dados.lng),
              precisao: 'cep'
            };
            salvarNoCache(coords);
            return coords;
          }
        }
      } catch {
        // Fallback para ViaCEP + Nominatim
      }
    }

    // 3. Fallback ViaCEP + OpenStreetMap / Nominatim
    let viaCepInfo: { logradouro?: string; bairro?: string; localidade?: string; uf?: string } | null = null;
    if (cepLimpo.length === 8 && (!logr || !bairro || !cidade || !uf)) {
      try {
        const viaRes = await fetchComTimeout(`https://viacep.com.br/ws/${cepLimpo}/json/`);
        if (viaRes.ok) {
          const viaData = await viaRes.json();
          if (viaData && !viaData.erro) {
            viaCepInfo = viaData;
          }
        }
      } catch {
        // Fallback direto para query por CEP no Nominatim
      }
    }

    const queriesMap = new Map<string, NonNullable<CoordenadasGeo['precisao']>>();
    const adicionarQuery = (
      partes: Array<string | null | undefined>,
      precisao: NonNullable<CoordenadasGeo['precisao']>
    ) => {
      const texto = partes.map((p) => (p || '').trim()).filter(Boolean).join(', ');
      if (!texto) return;
      const queryFinal = texto.toLowerCase().includes('brasil') ? texto : `${texto}, Brasil`;
      if (!queriesMap.has(queryFinal)) {
        queriesMap.set(queryFinal, precisao);
      }
    };

    const logrEfetivo = logr || viaCepInfo?.logradouro || '';
    const bairroEfetivo = bairro || viaCepInfo?.bairro || '';
    const cidadeEfetiva = cidade || viaCepInfo?.localidade || '';
    const ufEfetiva = uf || (viaCepInfo?.uf || '').toUpperCase();
    const numEfetivo = num && num.toUpperCase() !== 'S/N' ? num : '';

    if (logrEfetivo && cidadeEfetiva) {
      adicionarQuery(
        [logrEfetivo, numEfetivo, bairroEfetivo, cidadeEfetiva, ufEfetiva, cepFormatado],
        'endereco'
      );
      adicionarQuery([logrEfetivo, cidadeEfetiva, ufEfetiva], 'endereco');
      if (bairroEfetivo) {
        adicionarQuery([logrEfetivo, bairroEfetivo, cidadeEfetiva, ufEfetiva], 'endereco');
      }
    }
    if (endLimpo) {
      adicionarQuery([endLimpo], 'endereco');
    }
    if (bairroEfetivo && cidadeEfetiva) {
      adicionarQuery([bairroEfetivo, cidadeEfetiva, ufEfetiva], 'bairro');
    }
    if (cepFormatado) {
      adicionarQuery([cepFormatado], 'cep');
      adicionarQuery([cepLimpo], 'cep');
    }
    if (cidadeEfetiva && ufEfetiva) {
      adicionarQuery([cidadeEfetiva, ufEfetiva], 'cidade');
    }

    for (const [query, precisao] of queriesMap.entries()) {
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(query)}`;
        const res = await fetchComTimeout(url, { headers: { 'Accept-Language': 'pt-BR,pt;q=0.9' } });
        if (res.ok) {
          const items = await res.json();
          if (Array.isArray(items) && items.length > 0 && coordenadasValidas(items[0].lat, items[0].lon)) {
            const coords: CoordenadasGeo = {
              latitude: Number(items[0].lat),
              longitude: Number(items[0].lon),
              precisao
            };
            salvarNoCache(coords);
            return coords;
          }
        }
      } catch {
        // Silencioso
      }
    }

    cacheFalhasGeo.set(chaveCache, Date.now());
    return null;
  })();

  requisicoesGeoEmAndamento.set(chaveCache, promessa);
  try {
    return await promessa;
  } finally {
    requisicoesGeoEmAndamento.delete(chaveCache);
  }
}

/**
 * Calcula distância estimada em KM entre dois endereços/CEPs
 */
export async function calcularDistanciaEntreEnderecosKm(
  origem: { cep?: string | null; endereco?: string | null; latitude?: number | null; longitude?: number | null },
  destino: { cep?: string | null; endereco?: string | null; latitude?: number | null; longitude?: number | null }
): Promise<number | null> {
  let lat1 = coordenadasValidas(origem.latitude, origem.longitude) ? Number(origem.latitude) : null;
  let lon1 = coordenadasValidas(origem.latitude, origem.longitude) ? Number(origem.longitude) : null;
  let lat2 = coordenadasValidas(destino.latitude, destino.longitude) ? Number(destino.latitude) : null;
  let lon2 = coordenadasValidas(destino.latitude, destino.longitude) ? Number(destino.longitude) : null;

  if (lat1 == null || lon1 == null) {
    const c1 = await obterCoordenadasPorCepOuEndereco(origem.cep, origem.endereco);
    if (c1) {
      lat1 = c1.latitude;
      lon1 = c1.longitude;
    }
  }

  if (lat2 == null || lon2 == null) {
    const c2 = await obterCoordenadasPorCepOuEndereco(destino.cep, destino.endereco);
    if (c2) {
      lat2 = c2.latitude;
      lon2 = c2.longitude;
    }
  }

  if (coordenadasValidas(lat1, lon1) && coordenadasValidas(lat2, lon2)) {
    return calcularDistanciaKm(lat1!, lon1!, lat2!, lon2!);
  }

  return null;
}
