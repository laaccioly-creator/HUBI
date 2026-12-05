import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Sparkles,
  HeartHandshake,
  Award,
  ArrowRight,
  MapPin,
  Phone,
  MessageCircle,
  Instagram,
  ChevronLeft,
  ChevronRight,
  X,
  Image as ImageIcon,
  Scissors,
  Store
} from 'lucide-react';
import type { Categoria, Loja, Produto, UsuarioLoja } from '../../types';
import {
  obterArvoreCategorias,
  produtoPertenceAoFiltroCategoria
} from '../../utils/categoriasHierarquia';

export interface PaginaApresentacaoCatalogoProps {
  loja: Loja;
  categorias: Categoria[];
  produtos: Produto[];
  profissionais: UsuarioLoja[];
  isDark: boolean;
  onSelecionarEspecialidade: (categoriaId: string) => void;
  onAbrirVitrineCompleta: () => void;
  onAgendarComProfissional: (profissional: UsuarioLoja) => void;
}

const PREPOSICOES_TITULO = new Set([
  'de',
  'da',
  'do',
  'das',
  'dos',
  'e',
  'em',
  'para',
  'com',
  'por',
  'a',
  'o',
  'as',
  'os'
]);

function formatarTituloEspecialidade(texto: string): string {
  const limpo = String(texto || '').trim();
  if (!limpo) return '';
  return limpo
    .toLowerCase()
    .split(/\s+/)
    .map((palavra, indice) => {
      if (indice > 0 && PREPOSICOES_TITULO.has(palavra)) {
        return palavra;
      }
      return palavra.charAt(0).toUpperCase() + palavra.slice(1);
    })
    .join(' ');
}

interface CardEspecialidadeLanding {
  id: string;
  nome: string;
  categoriaPaiNome: string | null;
  descricao: string;
  descricaoPersonalizada: string | null;
  imagemSubcategoria: string | null;
  imagemPai: string | null;
  gruposNomes: string[];
}

interface SlideHeroEspecialidade {
  id: string;
  nome: string;
  categoriaPaiNome: string | null;
  descricaoPersonalizada: string | null;
  imagemUrl: string;
}

export const PaginaApresentacaoCatalogo: React.FC<PaginaApresentacaoCatalogoProps> = ({
  loja,
  categorias,
  produtos,
  profissionais,
  isDark,
  onSelecionarEspecialidade,
  onAbrirVitrineCompleta,
  onAgendarComProfissional
}) => {
  const [fotoAmpliada, setFotoAmpliada] = useState<string | null>(null);
  const [imagensComErro, setImagensComErro] = useState<Record<string, boolean>>({});
  const [slideAtivo, setSlideAtivo] = useState<number>(0);

  const especialidadesCards = useMemo<CardEspecialidadeLanding[]>(() => {
    const ativas = categorias.filter((c) => c.ativo !== false);
    const arvore = obterArvoreCategorias(ativas, loja.id);
    const cards: CardEspecialidadeLanding[] = [];

    for (const pai of arvore) {
      const subcategoriasAtivas = (pai.subcategorias || []).filter((s) => s.ativo !== false);
      const imagemPai = pai.imagem_url?.trim() || null;

      if (subcategoriasAtivas.length > 0) {
        for (const sub of subcategoriasAtivas) {
          const descPersonalizada = sub.descricao?.trim() || pai.descricao?.trim() || null;
          const gruposNomes = (sub.subcategorias || [])
            .filter((g) => g.ativo !== false)
            .map((g) => g.nome);
          cards.push({
            id: sub.id,
            nome: sub.nome,
            categoriaPaiNome: pai.nome,
            descricao:
              descPersonalizada ||
              `Veja os procedimentos, valores e horários disponíveis em ${sub.nome}.`,
            descricaoPersonalizada: descPersonalizada,
            imagemSubcategoria: sub.imagem_url?.trim() || null,
            imagemPai,
            gruposNomes
          });
        }
      } else {
        const descPersonalizada = pai.descricao?.trim() || null;
        cards.push({
          id: pai.id,
          nome: pai.nome,
          categoriaPaiNome: null,
          descricao:
            descPersonalizada ||
            `Veja os procedimentos, valores e horários disponíveis em ${pai.nome}.`,
          descricaoPersonalizada: descPersonalizada,
          imagemSubcategoria: null,
          imagemPai,
          gruposNomes: []
        });
      }
    }

    return cards;
  }, [categorias, loja.id]);

  const contagemPorCard = useMemo(() => {
    const mapa: Record<string, number> = {};
    for (const card of especialidadesCards) {
      let total = 0;
      for (const prod of produtos) {
        if (produtoPertenceAoFiltroCategoria(prod, card.id, categorias, loja.id)) {
          total += 1;
        }
      }
      mapa[card.id] = total;
    }
    return mapa;
  }, [especialidadesCards, produtos, categorias, loja.id]);

  const slidesHero = useMemo<SlideHeroEspecialidade[]>(() => {
    const lista: SlideHeroEspecialidade[] = [];
    for (const card of especialidadesCards) {
      const subValida =
        card.imagemSubcategoria && !imagensComErro[card.imagemSubcategoria]
          ? card.imagemSubcategoria
          : null;
      const paiValida =
        card.imagemPai && !imagensComErro[card.imagemPai] ? card.imagemPai : null;
      const imagemUrl = subValida || paiValida;
      if (imagemUrl) {
        lista.push({
          id: card.id,
          nome: card.nome,
          categoriaPaiNome: card.categoriaPaiNome,
          descricaoPersonalizada: card.descricaoPersonalizada,
          imagemUrl
        });
      }
    }
    return lista;
  }, [especialidadesCards, imagensComErro]);

  useEffect(() => {
    if (slideAtivo >= slidesHero.length) {
      setSlideAtivo(0);
    }
  }, [slideAtivo, slidesHero.length]);

  useEffect(() => {
    if (slidesHero.length <= 1) return;
    const timer = window.setInterval(() => {
      setSlideAtivo((prev) => (prev + 1) % slidesHero.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [slidesHero.length]);

  const slidesInvertidos = useMemo(() => [...slidesHero].reverse(), [slidesHero]);
  const slideAtual = slidesHero[slideAtivo] || null;

  const galeriaUrls = useMemo(() => {
    return Array.isArray(loja.lp_galeria_urls)
      ? loja.lp_galeria_urls.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
      : [];
  }, [loja.lp_galeria_urls]);

  const mostrarEquipe = loja.lp_mostrar_equipe !== false && profissionais.length > 0;
  const tituloHero = loja.lp_titulo_hero?.trim() || loja.nome_fantasia;
  const subtituloHero =
    loja.lp_subtitulo_hero?.trim() ||
    loja.sobre_loja?.trim() ||
    'Conheça nossas especialidades, escolha seu profissional e agende seu atendimento online com praticidade.';
  const sobreTitulo = loja.lp_sobre_titulo?.trim() || 'Nossa Metodologia de Atendimento';
  const sobreTexto =
    loja.lp_sobre_texto?.trim() ||
    loja.sobre_loja?.trim() ||
    `Na ${loja.nome_fantasia}, unimos atendimento personalizado, avaliação técnica cuidadosa e profissionais dedicados para entregar a melhor experiência em cada detalhe.`;

  const enderecoCompleto = [
    [loja.endereco_logradouro, loja.endereco_numero].filter(Boolean).join(', '),
    loja.endereco_complemento,
    loja.endereco_bairro,
    [loja.endereco_cidade, loja.endereco_estado].filter(Boolean).join(' - '),
    loja.endereco_cep ? `CEP ${loja.endereco_cep}` : ''
  ]
    .filter(Boolean)
    .join(' • ');

  const whatsappLimpo = (loja.whatsapp || loja.telefone || '').replace(/\D/g, '');
  const whatsappHref = whatsappLimpo
    ? `https://wa.me/${whatsappLimpo.startsWith('55') ? whatsappLimpo : `55${whatsappLimpo}`}?text=${encodeURIComponent(
        `Olá! Visitei o espaço online da ${loja.nome_fantasia} e gostaria de mais informações.`
      )}`
    : null;

  const rolarParaSecao = (idSecao: string) => {
    const el = document.getElementById(idSecao);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className={`w-full flex-1 flex flex-col ${isDark ? 'bg-[#08131A] text-white' : 'bg-slate-50 text-slate-900'}`}>
      {/* 1. HERO FULLSCREEN COM CARROSSEL VERTICAL AUTOMÁTICO DAS ESPECIALIDADES */}
      <section
        id="lp-inicio"
        className="relative overflow-hidden border-b border-slate-200 dark:border-slate-800 min-h-screen flex items-center justify-center scroll-mt-20"
      >
        {slidesHero.length > 0 && slideAtual ? (
          <>
            {/* Trilha vertical com transição de cima para baixo (translateY) a cada 5s */}
            <div className="absolute inset-0 overflow-hidden">
              <div
                className="absolute inset-x-0 top-0 w-full transition-transform duration-700 ease-in-out"
                style={{
                  height: `${slidesHero.length * 100}%`,
                  transform: `translateY(-${((slidesHero.length - 1 - slideAtivo) * 100) / slidesHero.length}%)`
                }}
              >
                {slidesInvertidos.map((slide) => (
                  <div
                    key={slide.id}
                    className="w-full relative overflow-hidden"
                    style={{ height: `${100 / slidesHero.length}%` }}
                  >
                    <img
                      src={slide.imagemUrl}
                      alt={slide.nome}
                      onError={() =>
                        setImagensComErro((prev) => ({
                          ...prev,
                          [slide.imagemUrl]: true
                        }))
                      }
                      className="w-full h-full object-cover"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Overlay escuro sutil para alto contraste do texto branco */}
            <div className="absolute inset-0 bg-black/45 z-10 pointer-events-none" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-black/40 z-10 pointer-events-none" />

            {/* Conteúdo Central Discreto e Elegante com Tipografia Branca */}
            <div className="relative z-20 w-full max-w-4xl mx-auto px-16 sm:px-20 md:px-24 pt-36 sm:pt-44 pb-16 flex flex-col items-center text-center space-y-5 text-white">
              <div className="space-y-3 w-full max-w-2xl mx-auto">
                <h1 className="text-2xl sm:text-4xl md:text-5xl font-bold tracking-tight leading-[1.15] text-balance text-white drop-shadow-md">
                  {formatarTituloEspecialidade(slideAtual.nome)}
                </h1>
                <div className="w-10 h-0.5 bg-white/75 rounded-full mx-auto" />

                {slideAtual.descricaoPersonalizada && (
                  <p className="text-sm sm:text-base text-white/90 max-w-xl mx-auto leading-relaxed font-normal drop-shadow-sm pt-1">
                    {slideAtual.descricaoPersonalizada}
                  </p>
                )}
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => onSelecionarEspecialidade(slideAtual.id)}
                  className="px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold bg-white/15 hover:bg-emerald-300 text-white hover:text-black border border-white/40 hover:border-emerald-300 backdrop-blur-sm shadow-md transition-all cursor-pointer inline-flex items-center gap-2 active:scale-95"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Ver Procedimentos & Agendar</span>
                </button>
              </div>
            </div>

            {/* Setas Laterais Discretas + Indicadores de Slide */}
            {slidesHero.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setSlideAtivo((prev) => (prev - 1 + slidesHero.length) % slidesHero.length)
                  }
                  className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-black/35 hover:bg-black/60 text-white border border-white/25 backdrop-blur-xs transition cursor-pointer"
                  title="Especialidade anterior"
                  aria-label="Especialidade anterior"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSlideAtivo((prev) => (prev + 1) % slidesHero.length)}
                  className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-black/35 hover:bg-black/60 text-white border border-white/25 backdrop-blur-xs transition cursor-pointer"
                  title="Próxima especialidade"
                  aria-label="Próxima especialidade"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>

                <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/35 backdrop-blur-xs border border-white/15">
                  {slidesHero.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSlideAtivo(idx)}
                      className={`h-2 rounded-full transition-all cursor-pointer ${
                        idx === slideAtivo ? 'w-6 bg-emerald-300' : 'w-2 bg-white/55 hover:bg-white/85'
                      }`}
                      title={s.nome}
                      aria-label={`Ir para ${s.nome}`}
                    />
                  ))}
                </div>
              </>
            )}
          </>
        ) : (
          <>
            {/* Fallback Claro/Neutro Elegante quando nenhuma especialidade possui foto */}
            <div
              className={`absolute inset-0 ${
                isDark
                  ? 'bg-gradient-to-br from-[#0B1120] via-[#0F172A] to-emerald-950/40'
                  : 'bg-gradient-to-br from-slate-100 via-white to-emerald-50'
              }`}
            />

            <div className="relative z-10 max-w-5xl mx-auto px-4 pt-36 sm:pt-44 pb-16 flex flex-col items-center text-center space-y-5">
              <div className="space-y-3 max-w-3xl">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Atendimento Especializado</span>
                </span>

                <h1 className={`text-3xl sm:text-5xl font-black tracking-tight leading-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {tituloHero}
                </h1>

                <p className={`text-sm sm:text-base max-w-2xl mx-auto leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  {subtituloHero}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => rolarParaSecao('lp-especialidades')}
                  className="px-6 py-3 rounded-2xl text-sm font-black bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 shadow-lg transition cursor-pointer inline-flex items-center gap-2 active:scale-95"
                >
                  <Calendar className="w-4 h-4" />
                  <span>Agendar Horário</span>
                </button>

                <button
                  type="button"
                  onClick={onAbrirVitrineCompleta}
                  className="px-6 py-3 rounded-2xl text-sm font-bold bg-slate-200 hover:bg-slate-300 text-black border border-slate-300 shadow-sm transition cursor-pointer inline-flex items-center gap-2"
                >
                  <Store className="w-4 h-4" />
                  <span>Ver Vitrine Completa</span>
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* 3. SEÇÃO SOBRE / METODOLOGIA EM PILARES */}
      <section
        id="lp-sobre"
        className={`scroll-mt-20 py-12 sm:py-16 px-4 border-b ${
          isDark ? 'bg-[#0B1120] border-slate-800/80' : 'bg-white border-slate-200'
        }`}
      >
        <div className="max-w-6xl mx-auto space-y-8">
          <div className="max-w-3xl mx-auto text-center space-y-3">
            <span className="text-xs font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
              Sobre & Metodologia
            </span>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight">{sobreTitulo}</h2>
            <p className={`text-sm sm:text-base leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              {sobreTexto}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                icon: HeartHandshake,
                titulo: 'Atendimento Personalizado',
                desc: 'Escuta atenta e respeito às necessidades individuais de cada cliente em um ambiente acolhedor.'
              },
              {
                icon: Sparkles,
                titulo: 'Diagnóstico Preciso',
                desc: 'Avaliação cuidadosa antes de cada procedimento para indicar as técnicas e produtos ideais.'
              },
              {
                icon: Award,
                titulo: 'Resultado & Excelência',
                desc: 'Equipe qualificada e padrão rigoroso de execução para resultados naturais e duradouros.'
              }
            ].map((pilar) => {
              const Icone = pilar.icon;
              return (
                <div
                  key={pilar.titulo}
                  className={`p-5 rounded-3xl border space-y-2.5 ${
                    isDark ? 'bg-[#0F172A] border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                    <Icone className="w-5 h-5" />
                  </div>
                  <h3 className="font-black text-base">{pilar.titulo}</h3>
                  <p className={`text-xs sm:text-sm leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                    {pilar.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. GRADE VISUAL DE ESPECIALIDADES (CATEGORIAS ATIVAS DA LOJA) */}
      <section
        id="lp-especialidades"
        className={`scroll-mt-20 py-12 sm:py-16 px-4 border-b ${
          isDark ? 'bg-[#08131A] border-slate-800/80' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="max-w-6xl mx-auto space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1.5">
              <span className="text-xs font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
                Especialidades & Serviços
              </span>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
                Escolha a especialidade desejada
              </h2>
              <p className={`text-sm ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                Clique em uma categoria para visualizar todos os procedimentos, valores e horários disponíveis.
              </p>
            </div>

            <button
              type="button"
              onClick={onAbrirVitrineCompleta}
              className="px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-200 hover:bg-slate-300 text-black border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white dark:border-slate-700 transition cursor-pointer inline-flex items-center gap-1.5 self-start sm:self-auto"
            >
              <span>Ver todos os serviços e produtos</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {especialidadesCards.length === 0 ? (
            <div className={`p-8 rounded-3xl border text-center space-y-3 ${isDark ? 'bg-[#0F172A] border-slate-800' : 'bg-white border-slate-200'}`}>
              <p className="text-sm font-medium text-slate-400">
                Explore nossa vitrine completa para visualizar todos os serviços e produtos disponíveis.
              </p>
              <button
                type="button"
                onClick={onAbrirVitrineCompleta}
                className="px-5 py-2.5 rounded-xl text-xs font-black bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 transition cursor-pointer"
              >
                Abrir Vitrine Completa
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {especialidadesCards.map((card) => {
                const qtd = contagemPorCard[card.id] || 0;
                const urlSubValida =
                  card.imagemSubcategoria && !imagensComErro[card.imagemSubcategoria]
                    ? card.imagemSubcategoria
                    : null;
                const urlPaiValida =
                  card.imagemPai && !imagensComErro[card.imagemPai] ? card.imagemPai : null;
                const imagemExibida = urlSubValida || urlPaiValida;

                return (
                  <div
                    key={card.id}
                    onClick={() => onSelecionarEspecialidade(card.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelecionarEspecialidade(card.id);
                      }
                    }}
                    className={`group rounded-3xl border overflow-hidden shadow-sm hover:shadow-xl transition-all cursor-pointer flex flex-col ${
                      isDark
                        ? 'bg-[#0F172A] border-slate-800 hover:border-emerald-500/60'
                        : 'bg-white border-slate-200 hover:border-emerald-500'
                    }`}
                  >
                    <div className="h-44 w-full overflow-hidden relative bg-slate-900">
                      {imagemExibida ? (
                        <img
                          src={imagemExibida}
                          alt={card.nome}
                          onError={() =>
                            setImagensComErro((prev) => ({
                              ...prev,
                              [imagemExibida]: true
                            }))
                          }
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 to-emerald-950/60 text-emerald-300/80 gap-2 px-4 text-center">
                          <Scissors className="w-10 h-10" />
                          <span className="text-xs font-black uppercase tracking-wider">{card.nome}</span>
                        </div>
                      )}
                      {qtd > 0 && (
                        <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full text-[11px] font-black bg-black/75 text-white backdrop-blur-xs">
                          {qtd} {qtd === 1 ? 'opção' : 'opções'}
                        </span>
                      )}
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-1.5">
                        {card.categoriaPaiNome && (
                          <span className="inline-block text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                            {card.categoriaPaiNome}
                          </span>
                        )}
                        <h3 className="text-lg font-black group-hover:text-emerald-500 transition">
                          {card.nome}
                        </h3>
                        <p className={`text-xs sm:text-sm leading-relaxed line-clamp-3 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                          {card.descricao}
                        </p>
                        {card.gruposNomes.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {card.gruposNomes.slice(0, 3).map((grupoNome) => (
                              <span
                                key={grupoNome}
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  isDark
                                    ? 'bg-slate-800/90 text-emerald-300 border-slate-700'
                                    : 'bg-slate-100 text-slate-800 border-slate-300'
                                }`}
                              >
                                {grupoNome}
                              </span>
                            ))}
                            {card.gruposNomes.length > 3 && (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  isDark
                                    ? 'bg-slate-800/90 text-slate-300 border-slate-700'
                                    : 'bg-slate-100 text-slate-700 border-slate-300'
                                }`}
                              >
                                +{card.gruposNomes.length - 3}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="pt-1">
                        <span
                          className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-transparent border transition-all inline-flex items-center justify-center gap-1.5 ${
                            isDark ? 'border-slate-700 text-white' : 'border-slate-300 text-slate-900'
                          } hover:bg-emerald-300 hover:border-emerald-400 hover:text-black group-hover:bg-emerald-300 group-hover:border-emerald-400 group-hover:text-black`}
                        >
                          <span>Ver Procedimentos & Agendar</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 5. SEÇÃO NOSSOS PROFISSIONAIS */}
      {mostrarEquipe && (
        <section
          id="lp-profissionais"
          className={`scroll-mt-20 py-12 sm:py-16 px-4 border-b ${
            isDark ? 'bg-[#0B1120] border-slate-800/80' : 'bg-white border-slate-200'
          }`}
        >
          <div className="max-w-6xl mx-auto space-y-8">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <span className="text-xs font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
                Nossa Equipe
              </span>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight">Nossos Profissionais</h2>
              <p className={`text-sm ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                Conheça os especialistas que cuidarão do seu atendimento e escolha com quem deseja agendar.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {profissionais.map((prof) => {
                const primeiroNome = (prof.nome_completo || 'Profissional').trim().split(' ')[0];
                const iniciais = (prof.nome_completo || 'PR')
                  .trim()
                  .split(' ')
                  .filter(Boolean)
                  .map((n) => n[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase();
                const temCurriculoAprovado =
                  Boolean(prof.mini_curriculo?.trim()) && prof.curriculo_aprovado === true;

                return (
                  <div
                    key={prof.id}
                    className={`p-5 rounded-3xl border flex flex-col justify-between gap-4 ${
                      isDark ? 'bg-[#0F172A] border-slate-800' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center gap-3.5">
                        <div
                          className={`w-20 h-20 rounded-2xl overflow-hidden shrink-0 border flex items-center justify-center font-black text-lg ${
                            isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-700'
                          }`}
                        >
                          {prof.url_foto ? (
                            <img
                              src={prof.url_foto}
                              alt={prof.nome_completo}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span>{iniciais}</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <h3 className="font-black text-base leading-tight">{prof.nome_completo}</h3>
                          {prof.especialidade_cargo && (
                            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 block">
                              {prof.especialidade_cargo}
                            </span>
                          )}
                        </div>
                      </div>

                      {temCurriculoAprovado && (
                        <p className={`text-xs leading-relaxed whitespace-pre-line ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                          {prof.mini_curriculo}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onAgendarComProfissional(prof)}
                      className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-transparent border transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 active:scale-95 ${
                        isDark ? 'border-slate-700 text-white' : 'border-slate-300 text-slate-900'
                      } hover:bg-emerald-300 hover:border-emerald-400 hover:text-black`}
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Agendar com {primeiroNome}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 6. GALERIA DE TRABALHOS */}
      {galeriaUrls.length > 0 && (
        <section
          id="lp-galeria"
          className={`scroll-mt-20 py-12 sm:py-16 px-4 border-b ${
            isDark ? 'bg-[#08131A] border-slate-800/80' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="max-w-6xl mx-auto space-y-6">
            <div className="text-center max-w-2xl mx-auto space-y-1.5">
              <span className="text-xs font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Portfólio & Espaço</span>
              </span>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight">Galeria de Trabalhos</h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {galeriaUrls.map((url, idx) => (
                <button
                  key={`${url.slice(0, 30)}-${idx}`}
                  type="button"
                  onClick={() => setFotoAmpliada(url)}
                  className="aspect-square rounded-2xl overflow-hidden border border-slate-300 dark:border-slate-800 bg-slate-900 group cursor-pointer shadow-xs"
                >
                  <img
                    src={url}
                    alt={`${loja.nome_fantasia} — Trabalho ${idx + 1}`}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                  />
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 7. RODAPÉ COMPLETO COM ENDEREÇO, TELEFONE E WHATSAPP */}
      <footer
        id="lp-contato"
        className={`scroll-mt-20 py-10 px-4 ${
          isDark ? 'bg-[#0F172A] text-slate-200' : 'bg-white text-slate-800'
        }`}
      >
        <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              {loja.url_logo && (
                <img
                  src={loja.url_logo}
                  alt={loja.nome_fantasia}
                  className="h-10 w-auto max-w-[180px] object-contain shrink-0"
                />
              )}
              <span className="font-black text-base">{loja.nome_fantasia}</span>
            </div>
            <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {subtituloHero}
            </p>
          </div>

          <div className="space-y-2 text-xs">
            <span className="font-black uppercase tracking-wider text-[11px] text-emerald-600 dark:text-emerald-400 block">
              Localização & Contato
            </span>
            {enderecoCompleto && (
              <p className="flex items-start gap-2 leading-relaxed">
                <MapPin className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>{enderecoCompleto}</span>
              </p>
            )}
            {(loja.telefone || loja.whatsapp) && (
              <p className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{loja.whatsapp || loja.telefone}</span>
              </p>
            )}
            {loja.instagram && (
              <a
                href={loja.instagram.startsWith('http') ? loja.instagram : `https://instagram.com/${loja.instagram.replace(/^@/, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 hover:text-emerald-500 transition"
              >
                <Instagram className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{loja.instagram}</span>
              </a>
            )}
          </div>

          <div className="flex flex-col sm:flex-row md:flex-col gap-2.5 md:items-end">
            <button
              type="button"
              onClick={() => rolarParaSecao('lp-especialidades')}
              className={`px-5 py-2.5 rounded-xl text-xs font-bold bg-transparent border transition-all cursor-pointer inline-flex items-center justify-center gap-2 active:scale-95 ${
                isDark ? 'border-slate-700 text-white' : 'border-slate-300 text-slate-900'
              } hover:bg-emerald-300 hover:border-emerald-400 hover:text-black`}
            >
              <Calendar className="w-4 h-4" />
              <span>Agendar Horário</span>
            </button>

            {whatsappHref && (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-slate-200 hover:bg-slate-300 text-black border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white dark:border-slate-700 transition inline-flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Falar no WhatsApp</span>
              </a>
            )}
          </div>
        </div>
      </footer>

      {/* LIGHTBOX DA GALERIA */}
      {fotoAmpliada && (
        <div
          onClick={() => setFotoAmpliada(null)}
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[85] flex items-center justify-center p-4 animate-in fade-in cursor-pointer"
        >
          <button
            type="button"
            onClick={() => setFotoAmpliada(null)}
            className="absolute top-4 right-4 p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={fotoAmpliada}
            alt="Foto ampliada da galeria"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[85vh] rounded-2xl object-contain shadow-2xl cursor-default"
          />
        </div>
      )}
    </div>
  );
};
