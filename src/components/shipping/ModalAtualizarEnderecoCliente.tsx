import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  MapPin,
  HelpCircle,
  Navigation,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Save
} from 'lucide-react';
import { Cliente } from '../../types';
import { ClienteEndereco } from '../../types/shipping';
import { supabase } from '../../lib/supabase';
import { ShippingOrchestrator } from '../../services/shippingOrchestrator';
import { useTheme } from '../../contexts/ThemeContext';

export const ESTADOS_BRASIL = [
  { sigla: 'AC', nome: 'Acre' },
  { sigla: 'AL', nome: 'Alagoas' },
  { sigla: 'AP', nome: 'Amapá' },
  { sigla: 'AM', nome: 'Amazonas' },
  { sigla: 'BA', nome: 'Bahia' },
  { sigla: 'CE', nome: 'Ceará' },
  { sigla: 'DF', nome: 'Distrito Federal' },
  { sigla: 'ES', nome: 'Espírito Santo' },
  { sigla: 'GO', nome: 'Goiás' },
  { sigla: 'MA', nome: 'Maranhão' },
  { sigla: 'MT', nome: 'Mato Grosso' },
  { sigla: 'MS', nome: 'Mato Grosso do Sul' },
  { sigla: 'MG', nome: 'Minas Gerais' },
  { sigla: 'PA', nome: 'Pará' },
  { sigla: 'PB', nome: 'Paraíba' },
  { sigla: 'PR', nome: 'Paraná' },
  { sigla: 'PE', nome: 'Pernambuco' },
  { sigla: 'PI', nome: 'Piauí' },
  { sigla: 'RJ', nome: 'Rio de Janeiro' },
  { sigla: 'RN', nome: 'Rio Grande do Norte' },
  { sigla: 'RS', nome: 'Rio Grande do Sul' },
  { sigla: 'RO', nome: 'Rondônia' },
  { sigla: 'RR', nome: 'Roraima' },
  { sigla: 'SC', nome: 'Santa Catarina' },
  { sigla: 'SP', nome: 'São Paulo' },
  { sigla: 'SE', nome: 'Sergipe' },
  { sigla: 'TO', nome: 'Tocantins' }
];

interface ModalAtualizarEnderecoClienteProps {
  aberto: boolean;
  onFechar: () => void;
  cliente: Cliente;
  enderecoIdAtual?: string | null;
  onSucesso: (clienteAtualizado: Cliente, enderecoSalvo: ClienteEndereco) => void;
}

export const ModalAtualizarEnderecoCliente: React.FC<ModalAtualizarEnderecoClienteProps> = ({
  aberto,
  onFechar,
  cliente,
  enderecoIdAtual,
  onSucesso
}) => {
  const { tema } = useTheme();
  const isDark = tema === 'dark';

  const [cep, setCep] = useState<string>('');
  const [rua, setRua] = useState<string>('');
  const [numero, setNumero] = useState<string>('');
  const [complemento, setComplemento] = useState<string>('');
  const [bairro, setBairro] = useState<string>('');
  const [cidade, setCidade] = useState<string>('');
  const [estado, setEstado] = useState<string>('CE');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);

  const [carregandoCep, setCarregandoCep] = useState<boolean>(false);
  const [carregandoGeoloc, setCarregandoGeoloc] = useState<boolean>(false);
  const [salvando, setSalvando] = useState<boolean>(false);
  const [erroMsg, setErroMsg] = useState<string | null>(null);
  const [snapshotInicial, setSnapshotInicial] = useState<string>('');
  const [precisaCapturarSnapshot, setPrecisaCapturarSnapshot] = useState<boolean>(false);

  const snapshotAtual = useMemo(
    () =>
      JSON.stringify({
        cep,
        rua,
        numero,
        complemento,
        bairro,
        cidade,
        estado,
      }),
    [cep, rua, numero, complemento, bairro, cidade, estado]
  );

  const isDirty = Boolean(snapshotInicial && snapshotAtual !== snapshotInicial);

  useEffect(() => {
    if (aberto && cliente) {
      setCep(cliente.endereco_cep || cliente.cep || '');
      setRua(cliente.endereco_logradouro || cliente.rua || cliente.endereco || '');
      setNumero(cliente.endereco_numero || cliente.numero || '');
      setComplemento(cliente.endereco_complemento || cliente.complemento || '');
      setBairro(cliente.endereco_bairro || cliente.bairro || '');
      setCidade(cliente.endereco_cidade || cliente.cidade || '');
      setEstado(cliente.endereco_estado || cliente.estado || 'CE');
      setLatitude(null);
      setLongitude(null);
      setErroMsg(null);
      setPrecisaCapturarSnapshot(true);
    } else if (!aberto) {
      setSnapshotInicial('');
      setPrecisaCapturarSnapshot(false);
    }
  }, [aberto, cliente]);

  useEffect(() => {
    if (precisaCapturarSnapshot) {
      setSnapshotInicial(snapshotAtual);
      setPrecisaCapturarSnapshot(false);
    }
  }, [precisaCapturarSnapshot, snapshotAtual]);

  if (!aberto) return null;

  const formatarCep = (valor: string): string => {
    const limpo = valor.replace(/\D/g, '').slice(0, 8);
    if (limpo.length > 5) {
      return `${limpo.slice(0, 5)}-${limpo.slice(5)}`;
    }
    return limpo;
  };

  const buscarCep = async (cepParaBuscar: string) => {
    const limpo = cepParaBuscar.replace(/\D/g, '');
    if (limpo.length !== 8) return;

    setCarregandoCep(true);
    setErroMsg(null);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${limpo}/json/`);
      const data = await res.json();
      if (data.erro) {
        setErroMsg('CEP não localizado. Por favor, preencha o endereço manualmente.');
        return;
      }

      if (data.logradouro) setRua(data.logradouro);
      if (data.bairro) setBairro(data.bairro);
      if (data.localidade) setCidade(data.localidade);
      if (data.uf) setEstado(data.uf.toUpperCase());
    } catch (err) {
      console.warn('Erro ao consultar ViaCEP:', err);
      setErroMsg('Não foi possível consultar o CEP automaticamente.');
    } finally {
      setCarregandoCep(false);
    }
  };

  const usarLocalizacaoAtual = () => {
    if (!navigator.geolocation) {
      setErroMsg('Geolocalização não é suportada por este dispositivo.');
      return;
    }

    setCarregandoGeoloc(true);
    setErroMsg(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          setLatitude(lat);
          setLongitude(lon);

          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&addressdetails=1`,
            {
              headers: {
                'Accept-Language': 'pt-BR,pt;q=0.9'
              }
            }
          );
          const data = await res.json();

          if (data && data.address) {
            const addr = data.address;
            const logradouro = addr.road || addr.street || addr.pedestrian || addr.footway || '';
            const num = addr.house_number || '';
            const b = addr.suburb || addr.neighbourhood || addr.city_district || '';
            const cid = addr.city || addr.town || addr.municipality || addr.village || '';
            const est = addr['ISO3166-2-lvl4']?.split('-')[1] || addr.state_code || addr.state || '';
            const rawCep = (addr.postcode || '').replace(/\D/g, '');

            if (logradouro) setRua(logradouro);
            if (num) setNumero(num);
            if (b) setBairro(b);
            if (cid) setCidade(cid);
            if (rawCep.length === 8) {
              setCep(formatarCep(rawCep));
            }

            if (est) {
              const ufEncontrada = ESTADOS_BRASIL.find(
                e => e.sigla.toLowerCase() === est.toLowerCase() || e.nome.toLowerCase() === est.toLowerCase()
              );
              if (ufEncontrada) setEstado(ufEncontrada.sigla);
              else if (est.length === 2) setEstado(est.toUpperCase());
            }
          }
        } catch (err) {
          console.warn('Erro na geolocalização reversa:', err);
          setErroMsg('Coordenadas obtidas, mas preencha os detalhes do endereço manualmente.');
        } finally {
          setCarregandoGeoloc(false);
        }
      },
      (err) => {
        console.warn('Erro ao obter GPS:', err);
        setErroMsg('Permissão de GPS negada ou indisponível.');
        setCarregandoGeoloc(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErroMsg(null);

    const cepLimpo = cep.replace(/\D/g, '');
    if (cepLimpo.length !== 8) {
      setErroMsg('Informe um CEP válido com 8 dígitos.');
      return;
    }
    if (!rua.trim()) {
      setErroMsg('Informe o Logradouro / Rua.');
      return;
    }
    if (!numero.trim()) {
      setErroMsg('Informe o Número do endereço.');
      return;
    }
    if (!bairro.trim()) {
      setErroMsg('Informe o Bairro.');
      return;
    }
    if (!cidade.trim()) {
      setErroMsg('Informe a Cidade.');
      return;
    }
    if (!estado.trim()) {
      setErroMsg('Selecione o Estado (UF).');
      return;
    }

    setSalvando(true);
    try {
      const cepLimpo = cep.replace(/\D/g, '');
      const linhaPrincipalFormatada = `${rua.trim()}, ${numero.trim()}${complemento.trim() ? ` (${complemento.trim()})` : ''}, ${bairro.trim()}, ${cidade.trim()}-${estado.trim()} (CEP: ${cepLimpo})`;

      // 1. Atualiza dados oficiais na tabela clientes
      const clienteAtualizadoPayload = {
        endereco_cep: cepLimpo,
        endereco_logradouro: rua.trim(),
        endereco_numero: numero.trim(),
        endereco_complemento: (complemento || '').trim() || null,
        endereco_bairro: bairro.trim(),
        endereco_cidade: cidade.trim(),
        endereco_estado: estado.trim().toUpperCase(),
        endereco_principal: linhaPrincipalFormatada
      };

      const { error: errCli } = await supabase
        .from('clientes')
        .update(clienteAtualizadoPayload)
        .eq('id', cliente.id);

      if (errCli) {
        console.error('Erro ao atualizar tabela clientes:', errCli);
        setErroMsg(`Erro ao salvar no cadastro do cliente: ${errCli.message}`);
        setSalvando(false);
        return;
      }

      // 2. Cria ou atualiza em cliente_enderecos como endereço principal
      const enderecoSalvo = await ShippingOrchestrator.salvarNovoEnderecoCliente(
        cliente.id,
        {
          identificador: 'Principal',
          cep: cepLimpo,
          logradouro: rua.trim(),
          numero: numero.trim(),
          complemento: (complemento || '').trim(),
          bairro: bairro.trim(),
          cidade: cidade.trim(),
          uf: estado.trim().toUpperCase(),
          latitude,
          longitude,
          is_principal: true
        },
        enderecoIdAtual
      );

      const clienteCompleto: Cliente = {
        ...cliente,
        ...clienteAtualizadoPayload,
        cep: cepLimpo,
        rua: rua.trim(),
        endereco: rua.trim(),
        numero: numero.trim(),
        complemento: (complemento || '').trim() || null,
        bairro: bairro.trim(),
        cidade: cidade.trim(),
        estado: estado.trim().toUpperCase()
      };

      onSucesso(clienteCompleto, enderecoSalvo);
      onFechar();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErroMsg(msg || 'Erro ao salvar o endereço do cliente.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className={`${
        isDark ? 'bg-[#08131A] border-2 border-slate-400 text-white' : 'bg-slate-100 border-2 border-slate-300 text-black'
      } rounded-3xl w-full max-w-lg p-5 sm:p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150 max-h-[92vh] flex flex-col`}>
        {/* Cabeçalho */}
        <div className={`flex items-center justify-between border-b pb-3 shrink-0 ${
          isDark ? 'border-slate-800' : 'border-slate-300'
        }`}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-500 flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h3 className={`font-extrabold text-sm sm:text-base ${isDark ? 'text-white' : 'text-black'}`}>
                Endereço Principal
              </h3>
              <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-800 font-medium'}`}>
                Cliente: <strong className={`font-bold ${isDark ? 'text-slate-200' : 'text-black'}`}>{cliente.nome}</strong>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              form="form-atualizar-endereco-cliente"
              disabled={!isDirty || salvando}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition ${
                !isDirty || salvando
                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
                  : 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-xs cursor-pointer'
              }`}
            >
              {salvando ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>Salvar Alterações</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onFechar}
              className={`w-8 h-8 rounded-xl flex items-center justify-center transition cursor-pointer ${
                isDark
                  ? 'bg-[#000000] border border-slate-700 text-slate-200 hover:bg-slate-900'
                  : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Formulário */}
        <form id="form-atualizar-endereco-cliente" onSubmit={handleSalvar} className="space-y-4 overflow-y-auto flex-1 pr-1">
          {erroMsg && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{erroMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold ${isDark ? 'text-white' : 'text-black font-extrabold'}`}>Preencha o endereço completo</span>
            {/* Botão de Localização Atual */}
            <button
              type="button"
              disabled={carregandoGeoloc}
              onClick={usarLocalizacaoAtual}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-bold transition disabled:opacity-50 cursor-pointer ${
                isDark
                  ? 'border-slate-700 bg-[#000000] hover:bg-slate-900 text-slate-200'
                  : 'border-2 border-slate-300 bg-white hover:bg-slate-50 text-black shadow-xs'
              }`}
            >
              {carregandoGeoloc ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
              ) : (
                <Navigation className="w-3.5 h-3.5 text-emerald-500" />
              )}
              <span>{carregandoGeoloc ? 'Buscando GPS...' : 'Usar Localização Atual'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
            {/* CEP com Botão Não Sei o CEP */}
            <div className="sm:col-span-3 space-y-1">
              <div className="flex items-center justify-between">
                <label className={`text-xs font-bold ${isDark ? 'text-white' : 'text-black'}`}>CEP *</label>
                <a
                  href="https://buscacepinter.correios.com.br/app/endereco/index.php"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[10px] text-emerald-500 hover:underline flex items-center gap-1 font-bold"
                >
                  <HelpCircle className="w-3 h-3" />
                  <span>Não sei o CEP</span>
                </a>
              </div>
              <div className="relative">
                <input
                  type="text"
                  placeholder="00000-000"
                  value={cep}
                  onChange={(e) => {
                    const formatado = formatarCep(e.target.value);
                    setCep(formatado);
                    if (formatado.replace(/\D/g, '').length === 8) {
                      buscarCep(formatado);
                    }
                  }}
                  className={`w-full border rounded-xl px-3.5 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition ${
                    isDark ? 'bg-black border-slate-700 text-white placeholder:text-slate-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 shadow-xs'
                  }`}
                  required
                />
                {carregandoCep && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500 absolute right-3 top-1/2 -translate-y-1/2" />
                )}
              </div>
            </div>

            {/* Estado (UF) */}
            <div className="sm:col-span-3 space-y-1">
              <label className={`text-xs font-bold block ${isDark ? 'text-white' : 'text-black'}`}>Estado (UF) *</label>
              <select
                value={estado}
                onChange={(e) => setEstado(e.target.value)}
                className={`w-full border rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition cursor-pointer ${
                  isDark ? 'bg-black border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black shadow-xs'
                }`}
                required
              >
                <option value="" className={isDark ? 'bg-black text-white' : 'bg-white text-black'}>Selecione</option>
                {ESTADOS_BRASIL.map((est) => (
                  <option key={est.sigla} value={est.sigla} className={isDark ? 'bg-black text-white' : 'bg-white text-black'}>
                    {est.sigla} - {est.nome}
                  </option>
                ))}
              </select>
            </div>

            {/* Cidade */}
            <div className="sm:col-span-3 space-y-1">
              <label className={`text-xs font-bold block ${isDark ? 'text-white' : 'text-black'}`}>Cidade *</label>
              <input
                type="text"
                placeholder="Nome da cidade"
                value={cidade}
                onChange={(e) => setCidade(e.target.value)}
                className={`w-full border rounded-xl px-3.5 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition ${
                  isDark ? 'bg-black border-slate-700 text-white placeholder:text-slate-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 shadow-xs'
                }`}
                required
              />
            </div>

            {/* Bairro */}
            <div className="sm:col-span-3 space-y-1">
              <label className={`text-xs font-bold block ${isDark ? 'text-white' : 'text-black'}`}>Bairro *</label>
              <input
                type="text"
                placeholder="Nome do bairro"
                value={bairro}
                onChange={(e) => setBairro(e.target.value)}
                className={`w-full border rounded-xl px-3.5 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition ${
                  isDark ? 'bg-black border-slate-700 text-white placeholder:text-slate-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 shadow-xs'
                }`}
                required
              />
            </div>

            {/* Logradouro / Rua */}
            <div className="sm:col-span-4 space-y-1">
              <label className={`text-xs font-bold block ${isDark ? 'text-white' : 'text-black'}`}>Rua / Logradouro *</label>
              <input
                type="text"
                placeholder="Av., Rua, Travessa..."
                value={rua}
                onChange={(e) => setRua(e.target.value)}
                className={`w-full border rounded-xl px-3.5 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition ${
                  isDark ? 'bg-black border-slate-700 text-white placeholder:text-slate-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 shadow-xs'
                }`}
                required
              />
            </div>

            {/* Número */}
            <div className="sm:col-span-2 space-y-1">
              <label className={`text-xs font-bold block ${isDark ? 'text-white' : 'text-black'}`}>Número *</label>
              <input
                type="text"
                placeholder="Ex: 123 ou S/N"
                value={numero}
                onChange={(e) => setNumero(e.target.value)}
                className={`w-full border rounded-xl px-3.5 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition ${
                  isDark ? 'bg-black border-slate-700 text-white placeholder:text-slate-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 shadow-xs'
                }`}
                required
              />
            </div>

            {/* Complemento */}
            <div className="sm:col-span-6 space-y-1">
              <label className={`text-xs font-bold block ${isDark ? 'text-white' : 'text-black'}`}>Complemento / Ponto de Ref.</label>
              <input
                type="text"
                placeholder="Apto, Bloco, Casa dos fundos..."
                value={complemento}
                onChange={(e) => setComplemento(e.target.value)}
                className={`w-full border rounded-xl px-3.5 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition ${
                  isDark ? 'bg-black border-slate-700 text-white placeholder:text-slate-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 shadow-xs'
                }`}
              />
            </div>
          </div>

          <div className={`pt-4 border-t flex items-center justify-end gap-2 ${isDark ? 'border-slate-800' : 'border-slate-300'}`}>
            <button
              type="button"
              onClick={onFechar}
              disabled={salvando}
              className={`px-4 py-2.5 rounded-xl text-xs transition cursor-pointer shadow-xs ${
                isDark
                  ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-slate-200 font-bold'
                  : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'
              }`}
            >
              Fechar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
