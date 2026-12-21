import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Eye,
  EyeOff,
  Shield,
  Smartphone,
  Layers,
  Percent,
  Package,
  Boxes,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Lock,
  Crown,
  TrendingUp,
  UserCheck,
  Power,
  DollarSign,
  Building2,
  Camera,
  Trash2,
  FileText,
  Sparkles,
  CalendarClock,
  Save
} from 'lucide-react';
import { usePermissions } from '../hooks/usePermissions';
import { supabase } from '../lib/supabase';
import { UsuarioLoja, PerfilUsuario } from '../types';
import { useFeedbackModal } from '../contexts/FeedbackContext';
import { useRegisterOverlay } from '../hooks/useRegisterOverlay';
import { usuarioService } from '../services/usuarioService';
import { formatarMoeda, formatarTelefoneInput } from '../utils/formatters';
import { uploadImagemComprimidaStorage } from '../utils/storageUpload';
import type { CompressResult } from '../utils/imageCompressor';
import { ModalCameraCapturaMobile } from './ui/ModalCameraCapturaMobile';
import { useTheme } from '../contexts/ThemeContext';
import { notificarConfiguracaoSalvaParaOnboarding } from '../services/onboardingSetupService';

interface ModalUsuarioDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  usuarioEdicao?: UsuarioLoja | null;
  lojaId: string;
  onSalvo: () => void;
}

export const ModalUsuarioDrawer: React.FC<ModalUsuarioDrawerProps> = ({
  isOpen,
  onClose,
  usuarioEdicao,
  lojaId,
  onSalvo
}) => {
  const { isDark } = useTheme();
  const [salvando, setSalvando] = useState<boolean>(false);
  const [erro, setErro] = useState<string | null>(null);

  // Campos do formulário
  const [nome, setNome] = useState<string>('');
  const [celular, setCelular] = useState<string>('');
  const [senha, setSenha] = useState<string>('');
  const [mostrarSenha, setMostrarSenha] = useState<boolean>(false);
  const [ativo, setAtivo] = useState<boolean>(true);
  const [perfil, setPerfil] = useState<PerfilUsuario>('vendedor');
  const [telaInicial, setTelaInicial] = useState<string>('dashboard');

  // Permissões
  const [ehAdmin, setEhAdmin] = useState<boolean>(false);
  const [podeCelular, setPodeCelular] = useState<boolean>(true);
  const [podeVerOutros, setPodeVerOutros] = useState<boolean>(false);
  const [podeDesconto, setPodeDesconto] = useState<boolean>(false);
  const [podeProdutos, setPodeProdutos] = useState<boolean>(false);
  const [podeEstoque, setPodeEstoque] = useState<boolean>(false);
  const [podeFiado, setPodeFiado] = useState<boolean>(false);
  const [podeCaixa, setPodeCaixa] = useState<boolean>(false);
  const [podeGerenciarAgendaEquipe, setPodeGerenciarAgendaEquipe] = useState<boolean>(false);
  const [podeTrocarLoja, setPodeTrocarLoja] = useState<boolean>(false);
  const [prestaServicos, setPrestaServicos] = useState<boolean>(false);
  const [especialidadeCargo, setEspecialidadeCargo] = useState<string>('');
  const [urlFoto, setUrlFoto] = useState<string>('');
  const [miniCurriculo, setMiniCurriculo] = useState<string>('');
  const [curriculoAprovado, setCurriculoAprovado] = useState<boolean>(false);
  const [uploadingFoto, setUploadingFoto] = useState<boolean>(false);
  const [cameraAberta, setCameraAberta] = useState<boolean>(false);
  const inputFotoDrawerRef = React.useRef<HTMLInputElement | null>(null);
  const permissions = usePermissions();
  const podeAprovarCurriculo = permissions.ehGerente;
  const podeGerenciarColaboradores = permissions.podeAcessarUsuarios || permissions.ehGerente || permissions.ehOwner || permissions.ehSuperAdmin; // 🔴 [INCLUSÃO] Libera owner, admin, gerente e Super Admin

  const { confirmar } = useFeedbackModal();
  const perfilEdicaoNormalizado = String(usuarioEdicao?.perfil || '').trim().toLowerCase(); // 🔴 [INCLUSÃO]
  const ehOwner = perfilEdicaoNormalizado === 'owner'; // 🔴 [ALTERAÇÃO]

  const snapshotInicial = useMemo(() => {
    if (!isOpen) return '';
    const perfilAtivo = usuarioEdicao ? (perfilEdicaoNormalizado || 'comum') : 'vendedor'; // 🔴 [ALTERAÇÃO]
    const isAdmin = usuarioEdicao ? (perfilEdicaoNormalizado === 'admin' || perfilEdicaoNormalizado === 'owner') : false; // 🔴 [ALTERAÇÃO]
    const ehGestor = isAdmin || perfilAtivo === 'gerente';
    const telaInicialPadrao = usuarioEdicao?.tela_inicial || (ehGestor ? 'dashboard' : 'pos');
    return JSON.stringify({
      nome: usuarioEdicao?.nome_completo || '',
      celular: usuarioEdicao?.whatsapp_atendimento ? formatarTelefoneInput(usuarioEdicao.whatsapp_atendimento) : (usuarioEdicao?.email || ''),
      senha: '',
      perfil: perfilAtivo,
      telaInicial: telaInicialPadrao,
      ativo: usuarioEdicao ? (usuarioEdicao.ativo ?? true) : true,
      ehAdmin: isAdmin,
      podeCelular: usuarioEdicao ? (isAdmin ? true : (usuarioEdicao.pode_uso_celular_pessoal ?? true)) : true,
      podeVerOutros: usuarioEdicao ? (isAdmin ? true : (usuarioEdicao.pode_ver_transacoes_outros ?? false)) : false,
      podeDesconto: usuarioEdicao ? (isAdmin ? true : (usuarioEdicao.pode_dar_desconto ?? false)) : false,
      podeProdutos: usuarioEdicao ? (isAdmin ? true : (usuarioEdicao.pode_cadastrar_alterar_produtos ?? false)) : false,
      podeEstoque: usuarioEdicao ? (isAdmin ? true : (usuarioEdicao.pode_gerenciar_estoque ?? false)) : false,
      podeFiado: usuarioEdicao ? (isAdmin ? true : (usuarioEdicao.pode_ativar_fiado ?? false)) : false,
      podeCaixa: usuarioEdicao ? (isAdmin ? true : (usuarioEdicao.pode_abrir_fechar_caixa ?? false)) : false,
      podeGerenciarAgendaEquipe: usuarioEdicao
        ? (ehGestor ? true : Boolean(usuarioEdicao.pode_gerenciar_agenda_equipe))
        : false,
      podeTrocarLoja: usuarioEdicao ? (isAdmin ? Boolean(usuarioEdicao.pode_trocar_loja) : false) : false,
      prestaServicos: usuarioEdicao ? Boolean(usuarioEdicao.presta_servicos) : false,
      especialidadeCargo: usuarioEdicao?.especialidade_cargo || '',
      urlFoto: usuarioEdicao?.url_foto || '',
      miniCurriculo: usuarioEdicao?.mini_curriculo || '',
      curriculoAprovado: usuarioEdicao ? Boolean(usuarioEdicao.curriculo_aprovado) : false
    });
  }, [usuarioEdicao, isOpen]);

  const snapshotAtual = useMemo(() => {
    return JSON.stringify({
      nome,
      celular,
      senha,
      perfil,
      telaInicial,
      ativo,
      ehAdmin,
      podeCelular,
      podeVerOutros,
      podeDesconto,
      podeProdutos,
      podeEstoque,
      podeFiado,
      podeCaixa,
      podeGerenciarAgendaEquipe,
      podeTrocarLoja,
      prestaServicos,
      especialidadeCargo,
      urlFoto,
      miniCurriculo,
      curriculoAprovado
    });
  }, [
    nome,
    celular,
    senha,
    perfil,
    telaInicial,
    ativo,
    ehAdmin,
    podeCelular,
    podeVerOutros,
    podeDesconto,
    podeProdutos,
    podeEstoque,
    podeFiado,
    podeCaixa,
    podeGerenciarAgendaEquipe,
    podeTrocarLoja,
    prestaServicos,
    especialidadeCargo,
    urlFoto,
    miniCurriculo,
    curriculoAprovado
  ]);

  const temAlteracoesForm = snapshotAtual !== snapshotInicial;

  const handleFecharComConfirmacao = () => {
    if (temAlteracoesForm) {
      confirmar({
        titulo: 'Descartar Alterações?',
        mensagem: 'Você fez alterações neste usuário que ainda não foram salvas. Deseja fechar e descartá-las?',
        textoConfirmar: 'Descartar e Fechar',
        textoCancelar: 'Continuar Editando',
        onConfirmar: () => onClose()
      });
    } else {
      onClose();
    }
  };

  useEffect(() => {
    if (!isOpen) {
      setSenha('');
      setMostrarSenha(false);
      setErro(null);
      return;
    }

    if (usuarioEdicao) {
      setNome(usuarioEdicao.nome_completo || '');
      const telInicial = usuarioEdicao.whatsapp_atendimento ||
        (usuarioEdicao.email && usuarioEdicao.email.includes('@hubi.internal') ? usuarioEdicao.email.replace('@hubi.internal', '') : '') ||
        (usuarioEdicao.email && usuarioEdicao.email.includes('@hubi.app') ? usuarioEdicao.email.replace('@hubi.app', '') : '') ||
        usuarioEdicao.email || '';
      
      const apenasNums = telInicial.replace(/\D/g, '');
      if (apenasNums.length === 10 || apenasNums.length === 11 || ((apenasNums.length === 12 || apenasNums.length === 13) && apenasNums.startsWith('55'))) {
        setCelular(formatarTelefoneInput(apenasNums.startsWith('55') ? apenasNums.slice(2) : apenasNums));
      } else {
        setCelular(telInicial);
      }
      setSenha('');
      setMostrarSenha(false);
      setAtivo(usuarioEdicao.ativo ?? true);
      const p = (String(usuarioEdicao.perfil || 'comum').trim().toLowerCase() as PerfilUsuario); // 🔴 [ALTERAÇÃO] Normaliza perfil ao carregar edição
      setPerfil(p);

      if (p === 'owner') {
        // Se for Owner, todas as flags são verdadeiras e bloqueadas
        setEhAdmin(true);
        setPodeCelular(true);
        setPodeVerOutros(true);
        setPodeDesconto(true);
        setPodeProdutos(true);
        setPodeEstoque(true);
        setPodeFiado(true);
        setPodeCaixa(true);
        setPodeGerenciarAgendaEquipe(true);
      } else {
        const isAdmin = p === 'admin';
        const ehGestor = isAdmin || p === 'gerente';
        setEhAdmin(isAdmin);
        setPodeCelular(isAdmin ? true : (usuarioEdicao.pode_uso_celular_pessoal ?? true));
        setPodeVerOutros(isAdmin ? true : (usuarioEdicao.pode_ver_transacoes_outros ?? false));
        setPodeDesconto(isAdmin ? true : (usuarioEdicao.pode_dar_desconto ?? false));
        setPodeProdutos(isAdmin ? true : (usuarioEdicao.pode_cadastrar_alterar_produtos ?? false));
        setPodeEstoque(isAdmin ? true : (usuarioEdicao.pode_gerenciar_estoque ?? false));
        setPodeFiado(isAdmin ? true : (usuarioEdicao.pode_ativar_fiado ?? false));
        setPodeCaixa(isAdmin ? true : (usuarioEdicao.pode_abrir_fechar_caixa ?? false));
        setPodeGerenciarAgendaEquipe(ehGestor ? true : Boolean(usuarioEdicao.pode_gerenciar_agenda_equipe));
      }
      setPodeTrocarLoja(Boolean(usuarioEdicao.pode_trocar_loja));
      setPrestaServicos(Boolean(usuarioEdicao.presta_servicos));
      setEspecialidadeCargo(usuarioEdicao.especialidade_cargo || '');
      setUrlFoto(usuarioEdicao.url_foto || '');
      setMiniCurriculo(usuarioEdicao.mini_curriculo || '');
      setCurriculoAprovado(Boolean(usuarioEdicao.curriculo_aprovado));
      const ehGestor = p === 'owner' || p === 'admin' || p === 'gerente';
      setTelaInicial(usuarioEdicao.tela_inicial || (ehGestor ? 'dashboard' : 'pos'));
    } else {
      // Novo usuário (Padrão: Vendedor com celular pessoal ativado e tela inicial no PDV)
      setNome('');
      setCelular('');
      setSenha('');
      setMostrarSenha(false);
      setAtivo(true);
      setPerfil('vendedor');
      setTelaInicial('pos');
      setEhAdmin(false);
      setPodeCelular(true);
      setPodeVerOutros(false);
      setPodeDesconto(false);
      setPodeProdutos(false);
      setPodeEstoque(false);
      setPodeFiado(false);
      setPodeCaixa(false);
      setPodeGerenciarAgendaEquipe(false);
      setPodeTrocarLoja(false);
      setPrestaServicos(false);
      setEspecialidadeCargo('');
      setUrlFoto('');
      setMiniCurriculo('');
      setCurriculoAprovado(false);
    }
    setErro(null);
  }, [usuarioEdicao, isOpen]);

  // Alteração de Perfil de Acesso com predefinição inteligente de permissões
  const handleMudarPerfil = (novoPerfil: PerfilUsuario) => {
    if (ehOwner) return;
    setPerfil(novoPerfil);

    if (novoPerfil === 'admin') {
      setEhAdmin(true);
      setPodeCelular(true);
      setPodeVerOutros(true);
      setPodeDesconto(true);
      setPodeProdutos(true);
      setPodeEstoque(true);
      setPodeFiado(true);
      setPodeCaixa(true);
      setPodeGerenciarAgendaEquipe(true);
      if (telaInicial === 'pos') setTelaInicial('dashboard');
    } else if (novoPerfil === 'gerente') {
      setEhAdmin(false);
      setPodeCelular(true);
      setPodeVerOutros(true);
      setPodeDesconto(true);
      setPodeProdutos(true);
      setPodeEstoque(true);
      setPodeFiado(true);
      setPodeCaixa(true);
      setPodeGerenciarAgendaEquipe(true);
      if (telaInicial === 'pos') setTelaInicial('dashboard');
    } else if (novoPerfil === 'vendedor') {
      setEhAdmin(false);
      setPodeCelular(true);
      setPodeVerOutros(false);
      setPodeDesconto(false);
      setPodeProdutos(false);
      setPodeEstoque(false);
      setPodeFiado(false);
      setPodeCaixa(false);
      setPodeGerenciarAgendaEquipe(false);
      if (telaInicial === 'dashboard') setTelaInicial('pos');
    } else if (novoPerfil === 'profissional' || novoPerfil === 'comum') {
      setEhAdmin(false);
      setPodeCelular(true);
      setPodeVerOutros(false);
      setPodeDesconto(false);
      setPodeProdutos(false);
      setPodeEstoque(false);
      setPodeFiado(false);
      setPodeCaixa(false);
      setPodeGerenciarAgendaEquipe(false);
      setPrestaServicos(true);
      if (telaInicial === 'dashboard' || telaInicial === 'pos') setTelaInicial('agenda');
    }
  };

  // Se marcar/desmarcar Admin
  const handleToggleAdmin = (checked: boolean) => {
    if (ehOwner) return; // Owner não altera
    setEhAdmin(checked);
    if (checked) {
      setPerfil('admin');
      setPodeCelular(true);
      setPodeVerOutros(true);
      setPodeDesconto(true);
      setPodeProdutos(true);
      setPodeEstoque(true);
      setPodeFiado(true);
      setPodeCaixa(true);
      setPodeGerenciarAgendaEquipe(true);
    } else {
      setPerfil('vendedor');
    }
  };

  const handleSalvarUsuario = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);

    if (!podeGerenciarColaboradores) { // 🔴 [INCLUSÃO] Valida explicitamente owner, admin, gerente e Super Admin no front-end
      setErro('Você não possui permissão de administrador ou gerente para gerenciar colaboradores nesta loja.'); // 🔴 [INCLUSÃO]
      return; // 🔴 [INCLUSÃO]
    } // 🔴 [INCLUSÃO]

    if (!nome.trim()) {
      setErro('Por favor, informe o nome completo do usuário.');
      return;
    }

    const digitsCelular = celular.replace(/\D/g, '');
    const ehEmailTradicionalValido = Boolean(usuarioEdicao && celular.includes('@') && celular.includes('.'));

    const ehTelefoneValido = (digitsCelular.length === 10 || digitsCelular.length === 11) ||
      (digitsCelular.startsWith('55') && (digitsCelular.length === 12 || digitsCelular.length === 13));

    if (!ehEmailTradicionalValido && !ehTelefoneValido) {
      setErro('Por favor, informe um número de Celular / WhatsApp válido com DDD (ex: 85 99999-1000).');
      return;
    }

    let telefoneNormalizadoCom55 = digitsCelular;
    if (digitsCelular.length === 10 || digitsCelular.length === 11) {
      telefoneNormalizadoCom55 = `55${digitsCelular}`;
    }

    const emailFinal = ehEmailTradicionalValido
      ? celular.trim().toLowerCase()
      : `${telefoneNormalizadoCom55}@hubi.app`;

    const whatsappFinal = ehEmailTradicionalValido
      ? (usuarioEdicao?.whatsapp_atendimento || null)
      : (digitsCelular.startsWith('55') && (digitsCelular.length === 12 || digitsCelular.length === 13)
          ? digitsCelular.slice(2)
          : digitsCelular);

    // Validação de senha
    if (!usuarioEdicao && (!senha || senha.length < 6)) {
      setErro('Para criar um novo usuário, a senha deve conter no mínimo 6 caracteres.');
      return;
    }
    if (usuarioEdicao && senha && senha.length < 6) {
      setErro('A nova senha deve conter no mínimo 6 caracteres.');
      return;
    }

    try {
      setSalvando(true);

      const perfilFinal: PerfilUsuario = ehOwner 
        ? 'owner' 
        : (ehAdmin ? 'admin' : perfil);

      const miniCurriculoOriginal = (usuarioEdicao?.mini_curriculo || '').trim();
      const miniCurriculoNovo = miniCurriculo.trim();
      const miniCurriculoMudou = miniCurriculoNovo !== miniCurriculoOriginal;
      const curriculoAprovadoFinal = podeAprovarCurriculo
        ? curriculoAprovado
        : (miniCurriculoMudou ? false : Boolean(usuarioEdicao?.curriculo_aprovado));

      await usuarioService.salvarOperador({
        id: usuarioEdicao?.id,
        lojaId,
        nomeCompleto: nome,
        email: emailFinal,
        whatsappAtendimento: whatsappFinal,
        senha: senha.trim() || undefined,
        perfil: perfilFinal,
        ativo: ehOwner ? true : ativo,
        usuarioAuthId: usuarioEdicao?.usuario_auth_id || null,
        podeUsoCelularPessoal: ehOwner ? true : (ehAdmin ? true : podeCelular),
        podeVerTransacoesOutros: ehOwner ? true : (ehAdmin ? true : podeVerOutros),
        podeDarDesconto: ehOwner ? true : (ehAdmin ? true : podeDesconto),
        podeCadastrarAlterarProdutos: ehOwner ? true : (ehAdmin ? true : podeProdutos),
        podeGerenciarEstoque: ehOwner ? true : (ehAdmin ? true : podeEstoque),
        podeAtivarFiado: ehOwner ? true : (ehAdmin ? true : podeFiado),
        podeAbrirFecharCaixa: ehOwner ? true : (ehAdmin ? true : podeCaixa),
        podeGerenciarAgendaEquipe: ehOwner || ehAdmin || perfilFinal === 'gerente' ? true : podeGerenciarAgendaEquipe,
        podeTrocarLoja: ehOwner ? true : (ehAdmin ? podeTrocarLoja : false),
        podeVerPrecoCusto: ehOwner || ehAdmin,
        podeExportarRelatorios: ehOwner || ehAdmin,
        podeEditarVendasPassadas: ehOwner || ehAdmin,
        prestaServicos,
        especialidadeCargo: especialidadeCargo.trim() || null,
        urlFoto: urlFoto.trim() || null,
        miniCurriculo: miniCurriculoNovo || null,
        curriculoAprovado: curriculoAprovadoFinal,
        telaInicial: (ehOwner || ehAdmin || perfilFinal === 'gerente') ? telaInicial : (telaInicial === 'dashboard' ? 'pos' : telaInicial)
      });

      notificarConfiguracaoSalvaParaOnboarding('colaboradores');
      onSalvo();
      onClose();
    } catch (err: unknown) {
      const msgBruta =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message?: unknown }).message || '')
          : '';
      const msgErro =
        msgBruta && !msgBruta.toLowerCase().includes('usuarios_loja') && !msgBruta.toLowerCase().includes('sqlstate')
          ? msgBruta
          : 'Erro ao gravar usuário no banco de dados. Tente novamente.';
      console.error('Erro ao salvar usuário:', msgErro);
      setErro(msgErro);
    } finally {
      setSalvando(false);
    }
  };

  useRegisterOverlay(isOpen, handleFecharComConfirmacao, 'modal-usuario-drawer');

  const iniciaisPreview = useMemo(() => {
    const partes = (nome || usuarioEdicao?.nome_completo || 'US').trim().split(' ').filter(Boolean);
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
    return ((partes[0]?.[0] || 'U') + (partes[partes.length - 1]?.[0] || 'S')).toUpperCase();
  }, [nome, usuarioEdicao?.nome_completo]);

  const processarUploadFotoDrawer = async (origem: File | CompressResult) => {
    if (!lojaId) return;
    try {
      setUploadingFoto(true);
      const urlGerada = await uploadImagemComprimidaStorage(lojaId, 'colaboradores', origem, {
        maxDimension: 600,
        quality: 0.82
      });
      setUrlFoto(urlGerada);
    } catch (err) {
      console.error('Erro ao enviar foto do colaborador:', err);
      setErro('Não foi possível processar a imagem selecionada. Tente novamente.');
    } finally {
      setUploadingFoto(false);
    }
  };

  if (!isOpen) return null;

  const metricas = usuarioEdicao?.metricas;

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex justify-end z-50 animate-in fade-in">
      <div className={`border-l w-full max-w-2xl h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-200 ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'}`}>
        
        {/* CABEÇALHO DO DRAWER */}
        <div className={`p-4 sm:p-5 border-b flex items-center justify-between sticky top-0 z-10 ${isDark ? 'bg-[#000000] border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="flex items-center gap-3">
            <h3 className={`font-black text-lg flex items-center gap-2 ${isDark ? 'text-white' : 'text-black'}`}>
              <span>{usuarioEdicao ? usuarioEdicao.nome_completo : 'Adicionar Usuário'}</span>
            </h3>

            {ehOwner && (
              <span className="inline-flex items-center gap-1 text-[10px] bg-teal-500/15 text-teal-800 dark:text-teal-300 border border-teal-500/30 px-2.5 py-0.5 rounded-full font-black uppercase tracking-wider">
                <Crown className="w-3 h-3" />
                OWNER
              </span>
            )}

            {ehAdmin && !ehOwner && (
              <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-500/15 text-emerald-800 dark:text-emerald-400 border border-emerald-500/30 px-2.5 py-0.5 rounded-full font-black uppercase tracking-wider">
                <Shield className="w-3 h-3" />
                ADMIN
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {/* Switch de Inativar Usuário no cabeçalho */}
            {usuarioEdicao && (
              <div className={`flex items-center gap-2 pr-2 border-r ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                <span className={`text-[11px] font-bold hidden sm:inline ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  {ativo ? 'Ativo' : 'Inativo'}
                </span>
                <label className="relative inline-flex items-center cursor-pointer shrink-0" title={ehOwner ? "O proprietário não pode ser inativado" : "Ativar ou inativar acesso"}>
                  <input
                    type="checkbox"
                    checked={ativo}
                    disabled={ehOwner}
                    onChange={(e) => setAtivo(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className={`w-9 h-5 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500 ${isDark ? 'bg-slate-700' : 'bg-slate-300'} ${ehOwner ? 'opacity-80 cursor-not-allowed' : ''}`}></div>
                </label>
              </div>
            )}

            <button
              type="button"
              onClick={handleSalvarUsuario}
              disabled={!temAlteracoesForm || salvando || uploadingFoto}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition whitespace-nowrap flex items-center gap-1.5 ${
                temAlteracoesForm && !salvando && !uploadingFoto
                  ? 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400 shadow-sm active:scale-95 cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
              }`}
            >
              {salvando ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Gravando...</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>{usuarioEdicao ? 'Salvar Alterações' : 'Criar usuário'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleFecharComConfirmacao}
              className={`p-1.5 rounded-xl transition cursor-pointer ${isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-black hover:bg-slate-100'}`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* FAIXA DE INDICADORES DE VENDAS (HOJE, ONTEM, ESTA SEMANA, ESTE MÊS) */}
        {usuarioEdicao && metricas && (
          <div className={`border-b px-4 py-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs ${isDark ? 'bg-[#08131A] border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
            <div className={`rounded-xl p-2.5 space-y-0.5 shadow-2xs border ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'}`}>
              <span className={`text-sm font-black uppercase tracking-wider block ${isDark ? 'text-slate-300' : 'text-black'}`}>Hoje</span>
              <span className={`font-black block ${isDark ? 'text-white' : 'text-black'}`}>{metricas.hoje_vendas} vendas</span>
              <span className={`text-xs font-black block ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                {formatarMoeda(metricas.hoje_faturamento)}
              </span>
            </div>

            <div className={`rounded-xl p-2.5 space-y-0.5 shadow-2xs border ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'}`}>
              <span className={`text-sm font-black uppercase tracking-wider block ${isDark ? 'text-slate-300' : 'text-black'}`}>Ontem</span>
              <span className={`font-black block ${isDark ? 'text-white' : 'text-black'}`}>{metricas.ontem_vendas} vendas</span>
              <span className={`text-xs font-black block ${isDark ? 'text-slate-300' : 'text-black'}`}>
                {formatarMoeda(metricas.ontem_faturamento)}
              </span>
            </div>

            <div className={`rounded-xl p-2.5 space-y-0.5 shadow-2xs border ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'}`}>
              <span className={`text-sm font-black uppercase tracking-wider block ${isDark ? 'text-slate-300' : 'text-black'}`}>Esta Semana</span>
              <span className={`font-black block ${isDark ? 'text-white' : 'text-black'}`}>{metricas.semana_vendas} vendas</span>
              <span className={`text-xs font-black block ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                {formatarMoeda(metricas.semana_faturamento)}
              </span>
            </div>

            <div className={`rounded-xl p-2.5 space-y-0.5 shadow-2xs border ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'}`}>
              <span className={`text-sm font-black uppercase tracking-wider block ${isDark ? 'text-slate-300' : 'text-black'}`}>Este Mês</span>
              <span className={`font-black block ${isDark ? 'text-white' : 'text-black'}`}>{metricas.mes_vendas} vendas</span>
              <span className={`text-xs font-black block ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                {formatarMoeda(metricas.mes_faturamento)}
              </span>
            </div>
          </div>
        )}

        {/* MENSAGEM DE ERRO (SE HOUVER) */}
        {erro && (
          <div className={`m-4 p-3.5 rounded-2xl flex items-center gap-2.5 text-sm border ${isDark ? 'bg-rose-950/30 border-rose-500/40 text-rose-300' : 'bg-rose-50 border-2 border-rose-300 text-rose-900 font-bold'}`}>
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
            <span>{erro}</span>
          </div>
        )}

        {/* FORMULÁRIO UNIFICADO EM TELA ÚNICA */}
        <form onSubmit={handleSalvarUsuario} autoComplete="off" className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          
          {/* ========================================================================= */}
          {/* SEÇÃO 1: DADOS DO USUÁRIO & ACESSO                                        */}
          {/* ========================================================================= */}
          <div className={`border rounded-3xl p-5 space-y-4 shadow-xs ${isDark ? 'bg-[#08131A] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'}`}>
            <h4 className={`text-xs font-black uppercase tracking-wider flex items-center gap-2 ${isDark ? 'text-white' : 'text-black'}`}>
              <UserCheck className="w-4 h-4 text-emerald-500" />
              <span>Dados do usuário</span>
            </h4>

            {/* FOTO DE PERFIL DO COLABORADOR */}
            <div className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center gap-4 ${isDark ? 'bg-[#000000] border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
              <div className={`w-20 h-20 rounded-2xl overflow-hidden shrink-0 border flex items-center justify-center font-black text-lg ${isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-700'}`}>
                {uploadingFoto ? (
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-500" />
                ) : urlFoto ? (
                  <img src={urlFoto} alt={nome || 'Colaborador'} className="w-full h-full object-cover" />
                ) : (
                  <span>{iniciaisPreview}</span>
                )}
              </div>

              <div className="flex-1 space-y-2">
                <div>
                  <span className={`text-sm font-black block ${isDark ? 'text-white' : 'text-black'}`}>
                    Foto de Perfil do Profissional
                  </span>
                  <span className={`text-xs font-medium block ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    Exibida na listagem da equipe, no agendamento online e na página de apresentação da loja.
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingFoto}
                    onClick={() => {
                      if (typeof window !== 'undefined' && window.innerWidth < 768) {
                        setCameraAberta(true);
                      } else if (inputFotoDrawerRef.current) {
                        inputFotoDrawerRef.current.value = '';
                        inputFotoDrawerRef.current.click();
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black bg-slate-200 hover:bg-slate-300 text-black border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white dark:border-slate-700 transition cursor-pointer disabled:opacity-60"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{urlFoto ? 'Atualizar Foto' : 'Inserir Foto'}</span>
                  </button>

                  {typeof window !== 'undefined' && window.innerWidth < 768 && (
                    <button
                      type="button"
                      disabled={uploadingFoto}
                      onClick={() => {
                        if (inputFotoDrawerRef.current) {
                          inputFotoDrawerRef.current.value = '';
                          inputFotoDrawerRef.current.click();
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-200 hover:bg-slate-300 text-black border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white dark:border-slate-700 transition cursor-pointer disabled:opacity-60"
                    >
                      <span>Galeria</span>
                    </button>
                  )}

                  {urlFoto && (
                    <button
                      type="button"
                      disabled={uploadingFoto}
                      onClick={() => setUrlFoto('')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remover</span>
                    </button>
                  )}
                </div>
              </div>

              <input
                ref={inputFotoDrawerRef}
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) await processarUploadFotoDrawer(file);
                }}
                className="hidden"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className={`text-sm font-bold block ${isDark ? 'text-slate-200' : 'text-black'}`}>Nome *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: João Roberto ou Maria Silva"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  className={`w-full rounded-xl px-3.5 py-2.5 text-sm font-bold focus:outline-none transition border ${isDark ? 'bg-[#000000] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-500 focus:border-emerald-500'}`}
                />
              </div>

              <div className="space-y-1.5">
                <label className={`text-sm font-bold block ${isDark ? 'text-slate-200' : 'text-black'}`}>
                  Celular / WhatsApp *
                </label>
                <input
                  type="tel"
                  required
                  placeholder="(00) 00000-0000"
                  value={celular}
                  onChange={(e) => setCelular(formatarTelefoneInput(e.target.value))}
                  className={`w-full rounded-xl px-3.5 py-2.5 text-sm font-bold focus:outline-none transition border ${isDark ? 'bg-[#000000] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-500 focus:border-emerald-500'}`}
                />
              </div>
            </div>

            {/* Campo de Senha */}
            <div className="space-y-1.5 pt-1">
              <label className={`text-sm font-bold block ${isDark ? 'text-slate-200' : 'text-black'}`}>
                {usuarioEdicao ? 'Redefinir Senha (Opcional)' : 'Senha de Acesso * (Mínimo 6 dígitos)'}
              </label>
              <div className="relative">
                <input
                  type={mostrarSenha ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder={usuarioEdicao ? 'Deixe em branco para manter a senha atual' : 'Digite a senha de acesso (mínimo 6 dígitos)'}
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  className={`w-full rounded-xl pl-3.5 pr-10 py-2.5 text-sm font-bold focus:outline-none transition border font-mono placeholder:font-sans ${isDark ? 'bg-[#000000] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-500 focus:border-emerald-500'}`}
                />
                <button
                  type="button"
                  onClick={() => setMostrarSenha(!mostrarSenha)}
                  className={`absolute right-3 top-1/2 -translate-y-1/2 transition cursor-pointer ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-black'}`}
                >
                  {mostrarSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <span className={`text-sm leading-relaxed font-medium block ${isDark ? 'text-slate-300' : 'text-black'}`}>
                Esta senha é utilizada para entrar na Rubi Web e no aplicativo PDV.
              </span>
            </div>

            {/* Campo de Perfil de Acesso */}
            <div className={`space-y-2 pt-2 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <label className={`text-sm font-bold flex items-center justify-between ${isDark ? 'text-slate-200' : 'text-black'}`}>
                <span>Perfil de Acesso *</span>
                {ehOwner && (
                  <span className="text-xs text-teal-600 dark:text-teal-400 font-bold">Proprietário (Imutável)</span>
                )}
              </label>

              {ehOwner ? (
                <div className={`p-3 rounded-xl text-sm font-bold border ${isDark ? 'bg-teal-950/20 border-teal-500/30 text-teal-300' : 'bg-teal-50 border-2 border-teal-300 text-teal-950'}`}>
                  Perfil de Proprietário da Conta com privilégios totais.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => handleMudarPerfil('admin')}
                    className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between cursor-pointer ${
                      (ehAdmin || perfil === 'admin')
                        ? (isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black' : 'bg-emerald-50 text-black border-2 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black')
                        : (isDark ? 'bg-[#000000] border-slate-700 text-slate-300 hover:border-slate-600 hover:text-white font-bold' : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black hover:border-slate-400 font-bold')
                    }`}
                  >
                    <span className={`text-sm font-black ${(ehAdmin || perfil === 'admin') ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-white' : 'text-black')}`}>Admin</span>
                    <span className={`text-sm leading-relaxed font-medium mt-1 ${(ehAdmin || perfil === 'admin') ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-slate-300' : 'text-black')}`}>Acesso Total</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMudarPerfil('gerente')}
                    className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between cursor-pointer ${
                      (!ehAdmin && perfil === 'gerente')
                        ? (isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black' : 'bg-emerald-50 text-black border-2 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black')
                        : (isDark ? 'bg-[#000000] border-slate-700 text-slate-300 hover:border-slate-600 hover:text-white font-bold' : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black hover:border-slate-400 font-bold')
                    }`}
                  >
                    <span className={`text-sm font-black ${(!ehAdmin && perfil === 'gerente') ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-white' : 'text-black')}`}>Gerente</span>
                    <span className={`text-sm leading-relaxed font-medium mt-1 ${(!ehAdmin && perfil === 'gerente') ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-slate-300' : 'text-black')}`}>Gestão & IA</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMudarPerfil('vendedor')}
                    className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between cursor-pointer ${
                      (!ehAdmin && perfil === 'vendedor')
                        ? (isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black' : 'bg-emerald-50 text-black border-2 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black')
                        : (isDark ? 'bg-[#000000] border-slate-700 text-slate-300 hover:border-slate-600 hover:text-white font-bold' : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black hover:border-slate-400 font-bold')
                    }`}
                  >
                    <span className={`text-sm font-black ${(!ehAdmin && perfil === 'vendedor') ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-white' : 'text-black')}`}>Vendedor</span>
                    <span className={`text-sm leading-relaxed font-medium mt-1 ${(!ehAdmin && perfil === 'vendedor') ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-slate-300' : 'text-black')}`}>Frente de Caixa</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMudarPerfil('profissional')}
                    className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between cursor-pointer ${
                      (!ehAdmin && (perfil === 'profissional' || perfil === 'comum'))
                        ? (isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black' : 'bg-emerald-50 text-black border-2 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black')
                        : (isDark ? 'bg-[#000000] border-slate-700 text-slate-300 hover:border-slate-600 hover:text-white font-bold' : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black hover:border-slate-400 font-bold')
                    }`}
                  >
                    <span className={`text-sm font-black ${(!ehAdmin && (perfil === 'profissional' || perfil === 'comum')) ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-white' : 'text-black')}`}>Profissional</span>
                    <span className={`text-sm leading-relaxed font-medium mt-1 ${(!ehAdmin && (perfil === 'profissional' || perfil === 'comum')) ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-slate-300' : 'text-black')}`}>Serviços & Agenda</span>
                  </button>
                </div>
              )}
            </div>

            {/* Campo de Tela Inicial Padrão */}
            <div className={`space-y-2 pt-2 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <label className={`text-sm font-bold block ${isDark ? 'text-slate-200' : 'text-black'}`}>
                Tela Inicial Padrão *
              </label>

              <div className="grid grid-cols-2 gap-2">
                {(ehOwner || ehAdmin || perfil === 'gerente' || perfil === 'admin') && (
                  <button
                    type="button"
                    onClick={() => setTelaInicial('dashboard')}
                    className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between cursor-pointer ${
                      telaInicial === 'dashboard'
                        ? (isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black' : 'bg-emerald-50 text-black border-2 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black')
                        : (isDark ? 'bg-[#000000] border-slate-700 text-slate-300 hover:border-slate-600 hover:text-white font-bold' : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black hover:border-slate-400 font-bold')
                    }`}
                  >
                    <span className={`text-sm font-black ${telaInicial === 'dashboard' ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-white' : 'text-black')}`}>Dashboard Executivo</span>
                    <span className={`text-sm leading-relaxed font-medium mt-0.5 ${telaInicial === 'dashboard' ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-slate-300' : 'text-black')}`}>Cockpit F1 & Metas</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setTelaInicial('agenda')}
                  className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between cursor-pointer ${
                    telaInicial === 'agenda'
                      ? (isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black' : 'bg-emerald-50 text-black border-2 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black')
                      : (isDark ? 'bg-[#000000] border-slate-700 text-slate-300 hover:border-slate-600 hover:text-white font-bold' : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black hover:border-slate-400 font-bold')
                  }`}
                >
                  <span className={`text-sm font-black ${telaInicial === 'agenda' ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-white' : 'text-black')}`}>Agenda</span>
                  <span className={`text-sm leading-relaxed font-medium mt-0.5 ${telaInicial === 'agenda' ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-slate-300' : 'text-black')}`}>Serviços & Fila</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTelaInicial('pos')}
                  className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between cursor-pointer ${
                    telaInicial === 'pos'
                      ? (isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black' : 'bg-emerald-50 text-black border-2 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black')
                      : (isDark ? 'bg-[#000000] border-slate-700 text-slate-300 hover:border-slate-600 hover:text-white font-bold' : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black hover:border-slate-400 font-bold')
                  }`}
                >
                  <span className={`text-sm font-black ${telaInicial === 'pos' ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-white' : 'text-black')}`}>Vender (PDV)</span>
                  <span className={`text-sm leading-relaxed font-medium mt-0.5 ${telaInicial === 'pos' ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-slate-300' : 'text-black')}`}>Frente de Caixa</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTelaInicial('pedidos')}
                  className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between cursor-pointer ${
                    telaInicial === 'pedidos'
                      ? (isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black' : 'bg-emerald-50 text-black border-2 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black')
                      : (isDark ? 'bg-[#000000] border-slate-700 text-slate-300 hover:border-slate-600 hover:text-white font-bold' : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black hover:border-slate-400 font-bold')
                  }`}
                >
                  <span className={`text-sm font-black ${telaInicial === 'pedidos' ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-white' : 'text-black')}`}>Pedidos em Aberto</span>
                  <span className={`text-sm leading-relaxed font-medium mt-0.5 ${telaInicial === 'pedidos' ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-slate-300' : 'text-black')}`}>Gestão Operacional</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTelaInicial('vendas')}
                  className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between cursor-pointer ${
                    telaInicial === 'vendas'
                      ? (isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black' : 'bg-emerald-50 text-black border-2 border-emerald-500 shadow-sm ring-1 ring-emerald-500/30 font-black')
                      : (isDark ? 'bg-[#000000] border-slate-700 text-slate-300 hover:border-slate-600 hover:text-white font-bold' : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black hover:border-slate-400 font-bold')
                  }`}
                >
                  <span className={`text-sm font-black ${telaInicial === 'vendas' ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-white' : 'text-black')}`}>Histórico de Vendas</span>
                  <span className={`text-sm leading-relaxed font-medium mt-0.5 ${telaInicial === 'vendas' ? (isDark ? 'text-emerald-300' : 'text-black') : (isDark ? 'text-slate-300' : 'text-black')}`}>Vendas Realizadas</span>
                </button>
              </div>
              <span className={`text-sm leading-relaxed font-medium block ${isDark ? 'text-slate-300' : 'text-black'}`}>
                Define qual módulo será aberto automaticamente ao fazer login ou abrir a aplicação.
              </span>
            </div>

            {/* SEÇÃO 1.1: AGENDAMENTO DE SERVIÇOS & ESPECIALIDADE */}
            <div className={`pt-3 border-t space-y-3 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <span className={`text-sm font-bold block ${isDark ? 'text-slate-200' : 'text-black'}`}>
                    Este funcionário presta serviços agendáveis
                  </span>
                  <span className={`text-sm leading-relaxed font-medium block ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Habilita este colaborador a receber agendamentos na agenda da loja e no catálogo online.
                  </span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={prestaServicos}
                    onChange={(e) => setPrestaServicos(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className={`w-9 h-5 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500 ${isDark ? 'bg-slate-700' : 'bg-slate-300'}`}></div>
                </label>
              </div>

              <div className="space-y-4 pt-2 animate-in fade-in duration-200">
                  <div className={`p-3.5 rounded-2xl border space-y-1.5 ${isDark ? 'bg-emerald-950/15 border-emerald-500/30' : 'bg-emerald-50/70 border-2 border-emerald-300'}`}>
                    <label className={`text-sm font-black flex items-center gap-1.5 ${isDark ? 'text-emerald-300' : 'text-black'}`}>
                      <Sparkles className="w-4 h-4 text-emerald-500" />
                      <span>Especialidade / Cargo Profissional</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: Cabeleireira & Colorista, Manicure, Barbeiro"
                      value={especialidadeCargo}
                      onChange={(e) => setEspecialidadeCargo(e.target.value)}
                      className={`w-full rounded-xl px-3.5 py-2.5 text-sm font-bold focus:outline-none transition border ${isDark ? 'bg-[#000000] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-500 focus:border-emerald-500'}`}
                    />
                    <span className={`text-xs leading-relaxed font-medium block ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      Destaque exibido abaixo do nome do profissional no catálogo online e no modal de agendamento.
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <label className={`text-sm font-bold flex items-center gap-1.5 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                      <FileText className="w-4 h-4 text-emerald-500" />
                      <span>Mini Currículo / Apresentação Profissional</span>
                    </label>
                    <textarea
                      rows={4}
                      placeholder="Descreva formação, anos de experiência, especialidades e diferenciais para valorizar o atendimento..."
                      value={miniCurriculo}
                      onChange={(e) => {
                        const novoTexto = e.target.value;
                        setMiniCurriculo(novoTexto);
                        if (!podeAprovarCurriculo) {
                          setCurriculoAprovado(false);
                        }
                      }}
                      className={`w-full rounded-xl px-3.5 py-2.5 text-sm font-medium focus:outline-none transition border resize-y ${isDark ? 'bg-[#000000] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-500 focus:border-emerald-500'}`}
                    />
                  </div>

                  {/* GOVERNANÇA DO MINI CURRÍCULO */}
                  <div className={`flex items-start justify-between gap-3 p-3.5 rounded-2xl border ${isDark ? 'bg-[#000000] border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                    <div className="space-y-0.5">
                      <span className={`text-sm font-black block ${isDark ? 'text-white' : 'text-black'}`}>
                        Aprovar e publicar mini currículo no catálogo/agendamento
                      </span>
                      <p className={`text-xs leading-relaxed font-medium ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        {podeAprovarCurriculo
                          ? 'Quando ativo, o botão "Ver currículo" aparece para os clientes durante o agendamento e na página da equipe.'
                          : 'Apenas administradores ou gerentes podem aprovar a publicação. Ao editar seu texto, ele volta para revisão.'}
                      </p>
                    </div>
                    <label className={`relative inline-flex items-center shrink-0 mt-0.5 ${!podeAprovarCurriculo ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
                      <input
                        type="checkbox"
                        checked={curriculoAprovado}
                        disabled={!podeAprovarCurriculo}
                        onChange={(e) => setCurriculoAprovado(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className={`w-9 h-5 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500 ${isDark ? 'bg-slate-700' : 'bg-slate-300'}`}></div>
                    </label>
                  </div>
              </div>
            </div>
          </div>

          {/* ========================================================================= */}
          {/* SEÇÃO 2: PERMISSÕES & CONTROLE DE ACESSO                                  */}
          {/* ========================================================================= */}
          <div className={`border rounded-3xl p-5 space-y-4 shadow-xs ${isDark ? 'bg-[#08131A] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'}`}>
            <div className="flex items-center justify-between">
              <h4 className={`text-xs font-black uppercase tracking-wider flex items-center gap-2 ${isDark ? 'text-white' : 'text-black'}`}>
                <Shield className="w-4 h-4 text-emerald-500" />
                <span>Permissões de Acesso</span>
              </h4>

              {ehOwner && (
                <span className={`text-[10px] font-black border px-2 py-0.5 rounded-lg flex items-center gap-1 ${isDark ? 'bg-teal-950/20 text-teal-300 border-teal-500/30' : 'bg-teal-50 text-teal-800 border-teal-300'}`}>
                  <Lock className="w-3 h-3" />
                  Imutável (Proprietário)
                </span>
              )}
            </div>

            {/* AVISO EXPLICATIVO PARA OWNER */}
            {ehOwner ? (
              <div className={`p-3.5 rounded-2xl flex items-start gap-3 text-sm border ${isDark ? 'bg-teal-950/20 border-teal-500/30 text-teal-300' : 'bg-teal-50 border-2 border-teal-300 text-black'}`}>
                <Crown className="w-5 h-5 text-teal-500 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <span className="font-black block">Proprietário da Conta</span>
                  <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-teal-300/90' : 'text-black'}`}>
                    Como proprietário desta conta, você possui acesso total e irrestrito a todas as funcionalidades da Rubi. Todas as permissões permanecem ativas e não podem ser revogadas.
                  </p>
                </div>
              </div>
            ) : (
              <div className={`p-3.5 rounded-2xl text-sm leading-relaxed font-medium border ${isDark ? 'bg-[#000000] border-slate-800 text-slate-300' : 'bg-slate-50 border-2 border-slate-200 text-black'}`}>
                <p>
                  <strong>Por padrão</strong>, todos os usuários têm acesso a: lançar pedidos e vendas, ver seus próprios pedidos, ver e cadastrar clientes e ver os produtos.
                </p>
              </div>
            )}

            {/* LISTA DE SWITCHES GRANULARES */}
            <div className="space-y-3 pt-1">
              
              {/* 1. Administrador */}
              <div className={`flex items-start justify-between gap-3 p-3.5 rounded-2xl transition border ${isDark ? 'bg-[#000000] border-slate-800 hover:border-slate-700' : 'bg-slate-50 border-2 border-slate-200 hover:border-slate-300'}`}>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-emerald-500" />
                    <span className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>Administrador</span>
                  </div>
                  <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Dá acesso a todas as funcionalidades da Rubi - exceto à gestão da assinatura, disponível apenas para o proprietário da conta.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5" title={ehOwner ? "Permissão travada para o proprietário" : ""}>
                  <input
                    type="checkbox"
                    checked={ehOwner ? true : ehAdmin}
                    onChange={(e) => handleToggleAdmin(e.target.checked)}
                    disabled={ehOwner}
                    className="sr-only peer"
                  />
                  <div className={`w-9 h-5 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500 ${isDark ? 'bg-slate-700' : 'bg-slate-300'} ${ehOwner ? 'opacity-80 cursor-not-allowed' : ''}`}></div>
                </label>
              </div>

              {/* 1.1 Permitir navegar/trocar entre lojas (apenas para Admin, editável apenas pelo Owner) */}
              {(ehAdmin && !ehOwner) && (
                <div className={`flex items-start justify-between gap-3 p-3.5 rounded-2xl transition border ${isDark ? 'bg-[#000000] border-slate-800 hover:border-slate-700' : 'bg-slate-50 border-2 border-slate-200 hover:border-slate-300'}`}>
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-blue-500" />
                      <span className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>Permitir navegar/trocar entre lojas</span>
                    </div>
                    <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                      Permite que este administrador visualize o menu de lojas e alterne entre outras filiais da conta.
                    </p>
                    {!permissions.ehOwner && (
                      <span className="text-xs text-amber-600 dark:text-amber-400 font-semibold block pt-0.5">
                        * Apenas o Proprietário da conta pode alterar esta permissão.
                      </span>
                    )}
                  </div>
                  <label className={`relative inline-flex items-center shrink-0 mt-0.5 ${!permissions.ehOwner ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`} title={!permissions.ehOwner ? 'Apenas o proprietário pode alterar esta permissão' : ''}>
                    <input
                      type="checkbox"
                      checked={podeTrocarLoja}
                      onChange={(e) => setPodeTrocarLoja(e.target.checked)}
                      disabled={!permissions.ehOwner}
                      className="sr-only peer"
                    />
                    <div className={`w-9 h-5 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600 ${isDark ? 'bg-slate-700' : 'bg-slate-300'}`}></div>
                  </label>
                </div>
              )}

              {/* 2. Permitir uso em celular pessoal */}
              <div className={`flex items-start justify-between gap-3 p-3.5 rounded-2xl transition border ${isDark ? 'bg-[#000000] border-slate-800 hover:border-slate-700' : 'bg-slate-50 border-2 border-slate-200 hover:border-slate-300'}`}>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-slate-400" />
                    <span className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>Permitir uso em celular pessoal</span>
                  </div>
                  <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Permite que o usuário faça login de qualquer dispositivo. Se desativado, será necessário que um administrador faça o primeiro login no celular.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                  <input
                    type="checkbox"
                    checked={ehOwner ? true : (ehAdmin ? true : podeCelular)}
                    onChange={(e) => setPodeCelular(e.target.checked)}
                    disabled={ehOwner || ehAdmin}
                    className="sr-only peer"
                  />
                  <div className={`w-9 h-5 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500 ${isDark ? 'bg-slate-700' : 'bg-slate-300'} ${(ehOwner || ehAdmin) ? 'opacity-80 cursor-not-allowed' : ''}`}></div>
                </label>
              </div>

              {/* 3. Ver transações de outros usuários */}
              <div className={`flex items-start justify-between gap-3 p-3.5 rounded-2xl transition border ${isDark ? 'bg-[#000000] border-slate-800 hover:border-slate-700' : 'bg-slate-50 border-2 border-slate-200 hover:border-slate-300'}`}>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-slate-400" />
                    <span className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>Ver transações de outros usuários</span>
                  </div>
                  <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Permite ver todos os pedidos e vendas, inclusive de outros usuários e do catálogo online.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                  <input
                    type="checkbox"
                    checked={ehOwner ? true : (ehAdmin ? true : podeVerOutros)}
                    onChange={(e) => setPodeVerOutros(e.target.checked)}
                    disabled={ehOwner || ehAdmin}
                    className="sr-only peer"
                  />
                  <div className={`w-9 h-5 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500 ${isDark ? 'bg-slate-700' : 'bg-slate-300'} ${(ehOwner || ehAdmin) ? 'opacity-80 cursor-not-allowed' : ''}`}></div>
                </label>
              </div>

              {/* 4. Dar desconto em vendas */}
              <div className={`flex items-start justify-between gap-3 p-3.5 rounded-2xl transition border ${isDark ? 'bg-[#000000] border-slate-800 hover:border-slate-700' : 'bg-slate-50 border-2 border-slate-200 hover:border-slate-300'}`}>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <Percent className="w-3.5 h-3.5 text-slate-400" />
                    <span className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>Dar desconto em vendas</span>
                  </div>
                  <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Permite aplicar descontos tanto no valor dos produtos, quanto no valor total do pedido.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                  <input
                    type="checkbox"
                    checked={ehOwner ? true : (ehAdmin ? true : podeDesconto)}
                    onChange={(e) => setPodeDesconto(e.target.checked)}
                    disabled={ehOwner || ehAdmin}
                    className="sr-only peer"
                  />
                  <div className={`w-9 h-5 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500 ${isDark ? 'bg-slate-700' : 'bg-slate-300'} ${(ehOwner || ehAdmin) ? 'opacity-80 cursor-not-allowed' : ''}`}></div>
                </label>
              </div>

              {/* 5. Cadastrar/Alterar produtos */}
              <div className={`flex items-start justify-between gap-3 p-3.5 rounded-2xl transition border ${isDark ? 'bg-[#000000] border-slate-800 hover:border-slate-700' : 'bg-slate-50 border-2 border-slate-200 hover:border-slate-300'}`}>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-slate-400" />
                    <span className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>Cadastrar/Alterar produtos</span>
                  </div>
                  <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Permite que o usuário edite os dados dos produtos como preço, nome, descrição e visibilidade no catálogo.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                  <input
                    type="checkbox"
                    checked={ehOwner ? true : (ehAdmin ? true : podeProdutos)}
                    onChange={(e) => setPodeProdutos(e.target.checked)}
                    disabled={ehOwner || ehAdmin}
                    className="sr-only peer"
                  />
                  <div className={`w-9 h-5 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500 ${isDark ? 'bg-slate-700' : 'bg-slate-300'} ${(ehOwner || ehAdmin) ? 'opacity-80 cursor-not-allowed' : ''}`}></div>
                </label>
              </div>

              {/* 6. Gerenciar estoque */}
              <div className={`flex items-start justify-between gap-3 p-3.5 rounded-2xl transition border ${isDark ? 'bg-[#000000] border-slate-800 hover:border-slate-700' : 'bg-slate-50 border-2 border-slate-200 hover:border-slate-300'}`}>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <Boxes className="w-3.5 h-3.5 text-slate-400" />
                    <span className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>Gerenciar estoque</span>
                  </div>
                  <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Permite alterar o estoque atual dos produtos e também o estoque mínimo de alerta.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                  <input
                    type="checkbox"
                    checked={ehOwner ? true : (ehAdmin ? true : podeEstoque)}
                    onChange={(e) => setPodeEstoque(e.target.checked)}
                    disabled={ehOwner || ehAdmin}
                    className="sr-only peer"
                  />
                  <div className={`w-9 h-5 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500 ${isDark ? 'bg-slate-700' : 'bg-slate-300'} ${(ehOwner || ehAdmin) ? 'opacity-80 cursor-not-allowed' : ''}`}></div>
                </label>
              </div>

              {/* 7. Ativar Fiado */}
              <div className={`flex items-start justify-between gap-3 p-3.5 rounded-2xl transition border ${isDark ? 'bg-[#000000] border-slate-800 hover:border-slate-700' : 'bg-slate-50 border-2 border-slate-200 hover:border-slate-300'}`}>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-slate-400" />
                    <span className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>Ativar Fiado</span>
                  </div>
                  <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Permite liberar o pagamento com fiado para clientes, além de adicionar ou remover créditos.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                  <input
                    type="checkbox"
                    checked={ehOwner ? true : (ehAdmin ? true : podeFiado)}
                    onChange={(e) => setPodeFiado(e.target.checked)}
                    disabled={ehOwner || ehAdmin}
                    className="sr-only peer"
                  />
                  <div className={`w-9 h-5 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500 ${isDark ? 'bg-slate-700' : 'bg-slate-300'} ${(ehOwner || ehAdmin) ? 'opacity-80 cursor-not-allowed' : ''}`}></div>
                </label>
              </div>

              {/* 8. Abertura e Fechamento de Caixa */}
              <div className={`flex items-start justify-between gap-3 p-3.5 rounded-2xl transition border ${isDark ? 'bg-[#000000] border-slate-800 hover:border-slate-700' : 'bg-slate-50 border-2 border-slate-200 hover:border-slate-300'}`}>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <DollarSign className="w-3.5 h-3.5 text-emerald-500" />
                    <span className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>Abertura e Fechamento de Caixa</span>
                  </div>
                  <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Permite abrir e fechar turnos de caixa formalmente e libera o acesso à funcionalidade de Finanças & Caixa.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                  <input
                    type="checkbox"
                    checked={ehOwner ? true : (ehAdmin ? true : podeCaixa)}
                    onChange={(e) => setPodeCaixa(e.target.checked)}
                    disabled={ehOwner || ehAdmin}
                    className="sr-only peer"
                  />
                  <div className={`w-9 h-5 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500 ${isDark ? 'bg-slate-700' : 'bg-slate-300'} ${(ehOwner || ehAdmin) ? 'opacity-80 cursor-not-allowed' : ''}`}></div>
                </label>
              </div>

              {/* 9. Gerenciar Agenda e Cronogramas de Combos */}
              <div className={`flex items-start justify-between gap-3 p-3.5 rounded-2xl transition border ${isDark ? 'bg-[#000000] border-slate-800 hover:border-slate-700' : 'bg-slate-50 border-2 border-slate-200 hover:border-slate-300'}`}>
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <CalendarClock className="w-3.5 h-3.5 text-emerald-500" />
                    <span className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>
                      Gerenciar Agenda e Cronogramas de Combos
                    </span>
                    {(ehOwner || ehAdmin || perfil === 'gerente') && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-black border border-emerald-300">
                        Ativo por padrão (Proprietário / Gerente)
                      </span>
                    )}
                  </div>
                  <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Permite organizar dias e horários de combos multi-dias, confirmar pré-agendas, registrar ausências e remanejar clientes.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                  <input
                    type="checkbox"
                    checked={ehOwner || ehAdmin || perfil === 'gerente' ? true : podeGerenciarAgendaEquipe}
                    onChange={(e) => {
                      if (!permissions.ehGerente) return;
                      setPodeGerenciarAgendaEquipe(e.target.checked);
                    }}
                    disabled={ehOwner || ehAdmin || perfil === 'gerente' || !permissions.ehGerente}
                    className="sr-only peer"
                  />
                  <div className={`w-9 h-5 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500 ${isDark ? 'bg-slate-700' : 'bg-slate-300'} ${(ehOwner || ehAdmin || perfil === 'gerente' || !permissions.ehGerente) ? 'opacity-80 cursor-not-allowed' : ''}`}></div>
                </label>
              </div>

            </div>
          </div>

        </form>

        {/* RODAPÉ DO DRAWER COM CANCELAR */}
        <div className={`p-4 border-t flex items-center justify-end sticky bottom-0 z-10 ${isDark ? 'bg-[#000000] border-slate-800' : 'bg-white border-slate-200'}`}>
          <button
            type="button"
            onClick={handleFecharComConfirmacao}
            className={`px-5 py-2.5 rounded-xl border text-xs font-black transition cursor-pointer ${isDark ? 'bg-[#000000] border-slate-700 hover:bg-slate-800 text-white' : 'bg-white border-2 border-slate-300 hover:bg-slate-100 text-black'}`}
          >
            Cancelar
          </button>
        </div>

      </div>

      <ModalCameraCapturaMobile
        isOpen={cameraAberta}
        onClose={() => setCameraAberta(false)}
        onCapturar={async (res) => {
          setCameraAberta(false);
          await processarUploadFotoDrawer(res);
        }}
        titulo="Foto do Profissional"
        subtitulo="Enquadre o rosto do colaborador"
        overlayId="modal-camera-usuario-drawer"
        maxDimension={600}
        quality={0.82}
      />
    </div>
  );
};
