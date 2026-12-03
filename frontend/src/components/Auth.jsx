import React, { useState, useEffect } from 'react';
import { supabase, normalizarEndereco, enviarEnderecoParaDrive } from '../services/api';

// Lido uma única vez, quando o módulo carrega: o Supabase processa o link do e-mail
// (cria uma sessão temporária) e logo depois limpa o "#access_token=..." da URL.
const paramsDoLink = new URLSearchParams(
  (typeof window !== 'undefined' ? window.location.hash : '').replace(/^#/, '')
);

// true quando a página foi aberta pelo botão "Redefinir senha" do e-mail
export const abriuPorLinkDeRecuperacao = paramsDoLink.get('type') === 'recovery';

// Link vencido ou já usado (o Gmail às vezes "pré-abre" links e consome o código)
const erroDoLinkInicial = paramsDoLink.get('error')
  ? (paramsDoLink.get('error_code') === 'otp_expired'
      ? 'O link de recuperação expirou ou já foi usado. Solicite um novo link abaixo.'
      : 'Link de recuperação inválido. Solicite um novo link abaixo.')
  : '';

export default function Auth({ onLoginSucesso, modoInicial = 'login', onSenhaAtualizada }) {
  const [modo, setModo] = useState(erroDoLinkInicial && modoInicial === 'login' ? 'esqueci-senha' : modoInicial); // 'login', 'cadastro', 'esqueci-senha', 'verificar-codigo', 'nova-senha'
  
  // Visibilidade de senha
  const [mostrarSenhaLogin, setMostrarSenhaLogin] = useState(false);
  const [mostrarSenhaCadastro, setMostrarSenhaCadastro] = useState(false);
  const [mostrarSenhaNova, setMostrarSenhaNova] = useState(false);
  const [mostrarConfirmarNova, setMostrarConfirmarNova] = useState(false);

  // Campos do formulário
  const [email, setEmail] = useState('');
  const [nomeCompleto, setNomeCompleto] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [nomeUsuario, setNomeUsuario] = useState('');
  const [dataNascimento, setDataNascimento] = useState('');
  const [cpf, setCpf] = useState('');
  
  // Endereço detalhado
  const [endereco, setEndereco] = useState({ 
    cep: '', 
    rua: '', 
    numero: '', 
    semNumero: false, 
    bairro: '', 
    cidade: '', 
    estado: '', 
    complemento: '', 
    descricao: '' 
  });

  const [termosAceitos, setTermosAceitos] = useState(false);
  const [modalTermosAberto, setModalTermosAberto] = useState(false);
  const [codigoOtp, setCodigoOtp] = useState('');

  // Estados de controle
  const [erro, setErro] = useState(erroDoLinkInicial);
  const [sucesso, setSucesso] = useState(modoInicial === 'nova-senha' ? 'Link verificado! Defina sua nova senha.' : '');
  const [carregando, setCarregando] = useState(false);
  const [tempoReenvio, setTempoReenvio] = useState(0);

  // Monitorar eventos de autenticação do Supabase (ex: link de recuperação de senha clicado no e-mail)
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setModo('nova-senha');
        setErro('');
        setSucesso('Sessão de recuperação iniciada. Defina sua nova senha.');
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Temporizador para reenviar código (120 segundos)
  useEffect(() => {
    let timer;
    if (tempoReenvio > 0) {
      timer = setInterval(() => setTempoReenvio((t) => t - 1), 1000);
    }
    return () => clearInterval(timer);
  }, [tempoReenvio]);

  // Função para calcular a idade a partir do formato DD/MM/YYYY
  const calcularIdade = (dataStr) => {
    if (dataStr.length !== 10) return null;
    const [dia, mes, ano] = dataStr.split('/').map(Number);
    if (!dia || !mes || !ano) return null;
    
    const hoje = new Date();
    let idade = hoje.getFullYear() - ano;
    const mesAtual = hoje.getMonth() + 1;
    const diaAtual = hoje.getDate();

    if (mesAtual < mes || (mesAtual === mes && diaAtual < dia)) {
      idade--;
    }
    return idade;
  };

  const idadeCalculada = calcularIdade(dataNascimento);
  const eMenorDe14 = idadeCalculada !== null && idadeCalculada < 14;

  // Validações em tempo real de Usuário e Senha
  const validarUsername = (user) => {
    const tamanho = user.length >= 12 && user.length <= 50;
    const temMaiuscula = /[A-Z]/.test(user);
    const temMinuscula = /[a-z]/.test(user);
    const temNumero = /\d/.test(user);
    const temEspecial = /[@#%&*-_+.]/.test(user);
    const caracteresValidos = /^[a-zA-Z0-9@#%&*-_+.]+$/.test(user);
    return {
      tamanho,
      temMaiuscula,
      temMinuscula,
      temNumero,
      temEspecial,
      caracteresValidos,
      valido: tamanho && temMaiuscula && temMinuscula && temNumero && temEspecial && caracteresValidos
    };
  };

  const validarSenha = (pass) => {
    const tamanho = pass.length >= 8 && pass.length <= 50;
    const temMaiuscula = /[A-Z]/.test(pass);
    const temMinuscula = /[a-z]/.test(pass);
    const temNumero = /\d/.test(pass);
    const temEspecial = /[@#%&*-_+.]/.test(pass);
    const semEspacos = !/\s/.test(pass);
    const caracteresValidos = /^[a-zA-Z0-9@#%&*-_+.]+$/.test(pass);
    return {
      tamanho,
      temMaiuscula,
      temMinuscula,
      temNumero,
      temEspecial,
      semEspacos,
      caracteresValidos,
      valido: tamanho && temMaiuscula && temMinuscula && temNumero && temEspecial && semEspacos && caracteresValidos
    };
  };

  const statusUser = validarUsername(nomeUsuario);
  const statusPass = validarSenha(senha);

  // Máscaras de Formatação
  const formatarCpf = (valor) => {
    return valor
      .replace(/\D/g, '')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})/, '$1-$2')
      .substring(0, 14);
  };

  const formatarData = (valor) => {
    return valor
      .replace(/\D/g, '')
      .replace(/(\d{2})(\d)/, '$1/$2')
      .replace(/(\d{2})(\d)/, '$1/$2')
      .substring(0, 10);
  };

  const formatarCep = (valor) => {
    return valor
      .replace(/\D/g, '')
      .replace(/(\d{5})(\d)/, '$1-$2')
      .substring(0, 9);
  };

  // Buscar CEP via ViaCEP
  const handleCepChange = async (e) => {
    const cepFormatado = formatarCep(e.target.value);
    setEndereco((prev) => ({ ...prev, cep: cepFormatado }));

    const cepLimpo = cepFormatado.replace(/\D/g, '');
    if (cepLimpo.length === 8) {
      try {
        const resposta = await fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`);
        const dados = await resposta.json();
        if (!dados.erro) {
          setEndereco((prev) => ({
            ...prev,
            rua: dados.logradouro || '',
            bairro: dados.bairro || '',
            cidade: dados.localidade || '',
            estado: dados.uf || ''
          }));
        }
      } catch (err) {
        console.error('Erro ao buscar CEP:', err);
      }
    }
  };

  // Submit dos formulários
  const handleSubmit = async (e) => {
    e.preventDefault();
    setErro('');
    setSucesso('');

    if (modo === 'cadastro') {
      if (eMenorDe14) return setErro('Você deve ter 14 anos ou mais para se cadastrar.');
      if (!statusUser.valido) return setErro('O nome de usuário não atende aos requisitos mínimos.');
      if (!statusPass.valido) return setErro('A senha não atende aos requisitos mínimos.');
      if (!termosAceitos) return setErro('Você deve aceitar os termos de uso e política de privacidade.');
      if (endereco.semNumero && !endereco.descricao.trim()) {
        return setErro('Como a residência não possui número, a Descrição é obrigatória para identificação.');
      }

      // Endereço completo e no formato certo (é ele que vai para o Drive)
      const end = normalizarEndereco(endereco);
      if (end.cep.replace(/\D/g, '').length !== 8) return setErro('Informe um CEP válido, com 8 dígitos.');
      if (!end.rua || !end.bairro || !end.cidade) return setErro('Preencha rua, bairro e cidade.');
      if (!/^[A-Z]{2}$/.test(end.estado)) return setErro('Informe o estado com a sigla de 2 letras (ex.: MS).');
      if (!end.sem_numero && !end.numero) return setErro('Informe o número da residência ou marque "sem número".');
    }

    setCarregando(true);

    try {
      if (modo === 'login') {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password: senha });
        if (error) throw error;
        if (data.session) onLoginSucesso(data.session.user);
      } else if (modo === 'cadastro') {
        const enderecoCadastro = normalizarEndereco(endereco);
        const { data, error } = await supabase.auth.signUp({
          email,
          password: senha,
          options: {
            data: {
              nome_completo: nomeCompleto,
              nome_usuario: nomeUsuario,
              data_nascimento: dataNascimento,
              cpf,
              endereco: { ...enderecoCadastro, atualizado_em: new Date().toISOString() }
            }
          }
        });
        if (error) throw error;

        // Conta criada: manda o endereço para a planilha do Drive já agora.
        // (identities vazio = e-mail que já tinha conta: não sobrescreve os dados de ninguém)
        const emailJaExistia = Array.isArray(data?.user?.identities) && data.user.identities.length === 0;
        if (!emailJaExistia) {
          enviarEnderecoParaDrive({ email, nomeCompleto, endereco: enderecoCadastro });
        }

        // Inserir os dados na tabela pública 'perfis' recém-criada
        const usuarioCriado = data.user || data.session?.user;
        if (usuarioCriado) {
          const { error: perfilError } = await supabase
            .from('perfis')
            .insert([
              {
                id: usuarioCriado.id,
                email: email,
                nome_completo: nomeCompleto,
                nome_usuario: nomeUsuario,
                cpf: cpf
              }
            ]);
          
          if (perfilError) {
            console.error('Erro ao salvar dados na tabela perfis:', perfilError.message);
          }
        }

        setSucesso('Conta criada com sucesso! Faça login para continuar.');
        setModo('login');
      }
    } catch (err) {
      setErro(err.message || 'Ocorreu um erro na autenticação.');
    } finally {
      setCarregando(false);
    }
  };

  const handleEsqueciSenha = async (e) => {
    e.preventDefault();
    setErro('');
    setCarregando(true);
    try {
      // Garante que o redirecionamento aponte para a raiz da aplicação ao clicar no link do e-mail
      const redirectTo = window.location.origin;
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) throw error;
      setSucesso('E-mail de recuperação enviado com sucesso! Verifique sua caixa de entrada.');
      setTempoReenvio(120);
    } catch (err) {
      setErro(err.message || 'Erro ao enviar e-mail de recuperação.');
    } finally {
      setCarregando(false);
    }
  };

  const handleAtualizarSenha = async (e) => {
    e.preventDefault();
    setErro('');
    setSucesso('');

    if (!statusPass.valido) return setErro('A nova senha não atende aos requisitos mínimos.');
    if (senha !== confirmarSenha) return setErro('As senhas não coincidem.');

    setCarregando(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: senha });
      if (error) throw error;

      setSucesso('Senha atualizada com sucesso! Redirecionando para o login...');
      await supabase.auth.signOut(); // Encerra a sessão temporária de recovery
      setTimeout(() => {
        setModo('login');
        setSenha('');
        setConfirmarSenha('');
        setSucesso('');
        window.history.replaceState(null, '', window.location.pathname);
        if (onSenhaAtualizada) onSenhaAtualizada();
      }, 2500);
    } catch (err) {
      setErro(err.message || 'Erro ao atualizar a senha.');
    } finally {
      setCarregando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4 overflow-y-auto">
      <div className="bg-white dark:bg-gray-900 w-full max-w-md p-6 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-800 space-y-5 my-auto max-h-[90vh] flex flex-col justify-between">
        
        {/* Cabeçalho */}
        <div className="text-center space-y-2 relative pt-1">
          {modo === 'cadastro' && (
            <button
              type="button"
              onClick={() => { setModo('login'); setErro(''); setSucesso(''); }}
              className="absolute left-0 top-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
            >
              ‹ Voltar
            </button>
          )}
          <span className="text-4xl block">📦</span>
          <h2 className="text-2xl font-bold tracking-wide text-gray-900 dark:text-white">GestãoFácil</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {modo === 'login' && 'Entre na sua conta para gerenciar seu estoque'}
            {modo === 'cadastro' && 'Crie sua conta privada e segura'}
            {modo === 'esqueci-senha' && 'Recuperação de Acesso'}
            {modo === 'verificar-codigo' && 'Confirmação de Código'}
            {modo === 'nova-senha' && 'Redefinição de Senha'}
          </p>
        </div>

        {erro && <div className="p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 text-red-600 rounded-xl text-xs font-medium">{erro}</div>}
        {sucesso && <div className="p-3 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 text-emerald-600 rounded-xl text-xs font-medium">{sucesso}</div>}

        {/* LOGIN FORM */}
        {modo === 'login' && (
          <form onSubmit={handleSubmit} className="space-y-4" autoComplete="on">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">E-mail</label>
              <input
                type="email"
                id="username"
                name="username"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-sm focus:ring-2 focus:ring-indigo-500"
                placeholder="seu@email.com"
                required
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between items-center">
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">Senha</label>
                <button
                  type="button"
                  onClick={() => { setModo('esqueci-senha'); setErro(''); setSucesso(''); }}
                  className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Esqueceu a senha?
                </button>
              </div>
              <div className="relative">
                <input
                  type={mostrarSenhaLogin ? "text" : "password"}
                  id="current-password"
                  name="password"
                  autoComplete="current-password"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  className="w-full px-4 py-2.5 pr-10 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-sm focus:ring-2 focus:ring-indigo-500"
                  placeholder="senha"
                  required
                />
                <button
                  type="button"
                  onClick={() => setMostrarSenhaLogin(!mostrarSenhaLogin)}
                  className="absolute right-3 top-3 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-sm"
                >
                  {mostrarSenhaLogin ? '👁️' : '👁️‍🗨️'}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={carregando}
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2.5 rounded-xl text-sm shadow-sm transition disabled:opacity-50"
            >
              {carregando ? 'Entrando...' : 'Entrar'}
            </button>
          </form>
        )}

        {/* CADASTRO FORM */}
        {modo === 'cadastro' && (
          <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto max-h-[55vh] pr-1" autoComplete="off">
            
            <div className="space-y-3">
              <span className="text-xs font-semibold text-gray-600 dark:text-gray-400 block border-b pb-1 dark:border-gray-800">
                Dados Pessoais
              </span>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">E-mail</label>
                <input
                  type="email"
                  autoComplete="off"
                  data-lpignore="true"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-sm"
                  placeholder="seu@email.com"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">Nome Completo</label>
                <input
                  type="text"
                  autoComplete="off"
                  data-lpignore="true"
                  value={nomeCompleto}
                  onChange={(e) => setNomeCompleto(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-sm"
                  placeholder="Ex: João da Silva"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">Nome de Usuário</label>
                <input
                  type="text"
                  autoComplete="off"
                  data-lpignore="true"
                  value={nomeUsuario}
                  onChange={(e) => setNomeUsuario(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-sm"
                  placeholder="Ex: JoaoSilva123@"
                  required
                />
                <ul className="text-[11px] space-y-0.5 pt-1">
                  <li className={statusUser.tamanho ? 'text-emerald-600' : 'text-red-500'}>• Ao menos 12 caracteres</li>
                  <li className={statusUser.temMaiuscula ? 'text-emerald-600' : 'text-red-500'}>• Ao menos uma letra maiúscula</li>
                  <li className={statusUser.temMinuscula ? 'text-emerald-600' : 'text-red-500'}>• Ao menos uma letra minúscula</li>
                  <li className={statusUser.temNumero ? 'text-emerald-600' : 'text-red-500'}>• Ao menos um número</li>
                  <li className={statusUser.temEspecial ? 'text-emerald-600' : 'text-red-500'}>• Ao menos um caractere especial</li>
                  <li className="text-gray-400 italic">(Caracteres permitidos: @#%&*-+_.)</li>
                </ul>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">Senha</label>
                <div className="relative">
                  <input
                    type={mostrarSenhaCadastro ? "text" : "password"}
                    id="new-password"
                    name="new-password"
                    autoComplete="new-password"
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    className="w-full px-4 py-2.5 pr-10 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-sm"
                    placeholder="senha"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarSenhaCadastro(!mostrarSenhaCadastro)}
                    className="absolute right-3 top-3 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-sm"
                  >
                    {mostrarSenhaCadastro ? '👁️' : '👁️‍🗨️'}
                  </button>
                </div>
                <ul className="text-[11px] space-y-0.5 pt-1">
                  <li className={statusPass.tamanho ? 'text-emerald-600' : 'text-red-500'}>• Ao menos 8 caracteres</li>
                  <li className={statusPass.temMaiuscula ? 'text-emerald-600' : 'text-red-500'}>• Ao menos uma letra maiúscula</li>
                  <li className={statusPass.temMinuscula ? 'text-emerald-600' : 'text-red-500'}>• Ao menos uma letra minúscula</li>
                  <li className={statusPass.temNumero ? 'text-emerald-600' : 'text-red-500'}>• Ao menos um número</li>
                  <li className={statusPass.temEspecial ? 'text-emerald-600' : 'text-red-500'}>• Ao menos um caractere especial</li>
                  <li className={statusPass.semEspacos ? 'text-emerald-600' : 'text-red-500'}>• Sem espaços em branco</li>
                  <li className="text-gray-400 italic">(Caracteres permitidos: @#%&*-+_.)</li>
                </ul>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">Data de Nascimento</label>
                  <input
                    type="text"
                    autoComplete="off"
                    data-lpignore="true"
                    value={dataNascimento}
                    onChange={(e) => setDataNascimento(formatarData(e.target.value))}
                    className={`w-full px-4 py-2.5 rounded-xl border bg-gray-50 dark:bg-gray-800 text-sm ${
                      eMenorDe14 ? 'border-red-500 ring-1 ring-red-500' : 'border-gray-200 dark:border-gray-700'
                    }`}
                    placeholder="DD/MM/YYYY"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">CPF</label>
                  <input
                    type="text"
                    autoComplete="off"
                    data-lpignore="true"
                    disabled={eMenorDe14}
                    value={cpf}
                    onChange={(e) => setCpf(formatarCpf(e.target.value))}
                    className={`w-full px-4 py-2.5 rounded-xl border bg-gray-50 dark:bg-gray-800 text-sm disabled:opacity-50 ${
                      eMenorDe14 ? 'border-red-500 ring-1 ring-red-500' : 'border-gray-200 dark:border-gray-700'
                    }`}
                    placeholder="000.000.000-00"
                    required={!eMenorDe14}
                  />
                </div>
              </div>

              {eMenorDe14 && (
                <p className="text-xs text-red-500 font-semibold text-center pt-1">
                  ⚠️ Você deve ter 14 anos ou mais para continuar.
                </p>
              )}
            </div>

            <div className={`space-y-2 pt-2 border-t border-gray-100 dark:border-gray-800 ${eMenorDe14 ? 'opacity-40 pointer-events-none' : ''}`}>
              <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">Endereço</span>
              
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  autoComplete="off"
                  data-lpignore="true"
                  placeholder="CEP"
                  disabled={eMenorDe14}
                  value={endereco.cep}
                  onChange={handleCepChange}
                  className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs"
                  required
                />
                <input
                  type="text"
                  autoComplete="off"
                  data-lpignore="true"
                  placeholder="Rua"
                  disabled={eMenorDe14}
                  value={endereco.rua}
                  onChange={(e) => setEndereco({ ...endereco, rua: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  autoComplete="off"
                  data-lpignore="true"
                  placeholder="Número"
                  disabled={eMenorDe14 || endereco.semNumero}
                  value={endereco.numero}
                  onChange={(e) => setEndereco({ ...endereco, numero: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs disabled:opacity-50"
                  required={!endereco.semNumero}
                />
                <input
                  type="text"
                  autoComplete="off"
                  data-lpignore="true"
                  placeholder="Bairro"
                  disabled={eMenorDe14}
                  value={endereco.bairro}
                  onChange={(e) => setEndereco({ ...endereco, bairro: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs"
                  required
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="semNumero"
                  disabled={eMenorDe14}
                  checked={endereco.semNumero}
                  onChange={(e) => setEndereco({ ...endereco, semNumero: e.target.checked, numero: e.target.checked ? '' : endereco.numero })}
                  className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 w-3.5 h-3.5"
                />
                <label htmlFor="semNumero" className="text-xs text-gray-500 dark:text-gray-400">
                  Não possui número
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <input
                  type="text"
                  autoComplete="off"
                  data-lpignore="true"
                  placeholder="Complemento (ex: Apto 101)"
                  disabled={eMenorDe14}
                  value={endereco.complemento}
                  onChange={(e) => setEndereco({ ...endereco, complemento: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs"
                  required
                />
                <input
                  type="text"
                  autoComplete="off"
                  data-lpignore="true"
                  placeholder={endereco.semNumero ? "Descrição (Obrigatória p/ identificação)" : "Descrição (opcional)"}
                  disabled={eMenorDe14}
                  value={endereco.descricao}
                  onChange={(e) => setEndereco({ ...endereco, descricao: e.target.value })}
                  className={`px-3 py-2 rounded-lg border bg-gray-50 dark:bg-gray-800 text-xs ${
                    endereco.semNumero && !endereco.descricao ? 'border-red-400' : 'border-gray-200 dark:border-gray-700'
                  }`}
                  required={endereco.semNumero}
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <input
                  type="text"
                  autoComplete="off"
                  data-lpignore="true"
                  placeholder="Cidade"
                  disabled={eMenorDe14}
                  value={endereco.cidade}
                  onChange={(e) => setEndereco({ ...endereco, cidade: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs"
                  required
                />
                <input
                  type="text"
                  autoComplete="off"
                  data-lpignore="true"
                  placeholder="Estado (UF)"
                  disabled={eMenorDe14}
                  value={endereco.estado}
                  onChange={(e) => setEndereco({ ...endereco, estado: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs"
                  required
                />
              </div>
            </div>

            <div className={`flex items-center gap-2 pt-2 ${eMenorDe14 ? 'opacity-40 pointer-events-none' : ''}`}>
              <input
                type="checkbox"
                id="termos"
                disabled={eMenorDe14}
                checked={termosAceitos}
                onChange={(e) => setTermosAceitos(e.target.checked)}
                className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                required
              />
              <label htmlFor="termos" className="text-xs text-gray-500 dark:text-gray-400">
                Eu li e concordo com os{' '}
                <button
                  type="button"
                  onClick={() => setModalTermosAberto(true)}
                  className="text-indigo-600 dark:text-indigo-400 underline font-medium hover:text-indigo-500"
                >
                  termos de uso e política de privacidade
                </button>
              </label>
            </div>

            <button
              type="submit"
              disabled={carregando || !statusUser.valido || !statusPass.valido || !termosAceitos || eMenorDe14}
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2.5 rounded-xl text-sm shadow-sm transition disabled:opacity-50"
            >
              {carregando ? 'Cadastrando...' : 'Cadastrar Conta'}
            </button>
          </form>
        )}

        {/* FLUXO ESQUECI SENHA */}
        {modo === 'esqueci-senha' && (
          <form onSubmit={handleEsqueciSenha} className="space-y-4">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">Digite seu e-mail cadastrado</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-sm"
                placeholder="seu@email.com"
                required
              />
            </div>
            <button
              type="submit"
              disabled={carregando}
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2.5 rounded-xl text-sm transition"
            >
              {carregando ? 'Enviando...' : 'Enviar link de recuperação'}
            </button>
            <button
              type="button"
              onClick={() => { setModo('login'); setErro(''); setSucesso(''); }}
              className="w-full text-center text-xs text-gray-500 hover:underline pt-2"
            >
              Voltar ao Login
            </button>
          </form>
        )}

        {/* NOVA SENHA (EXIBIDO APÓS CLICAR NO LINK DO E-MAIL) */}
        {modo === 'nova-senha' && (
          <form onSubmit={handleAtualizarSenha} className="space-y-4">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">Insira a nova senha</label>
              <div className="relative">
                <input
                  type={mostrarSenhaNova ? "text" : "password"}
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  className="w-full px-4 py-2.5 pr-10 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-sm"
                  placeholder="Nova senha"
                  required
                />
                <button
                  type="button"
                  onClick={() => setMostrarSenhaNova(!mostrarSenhaNova)}
                  className="absolute right-3 top-3 text-gray-400 hover:text-gray-600 text-sm"
                >
                  {mostrarSenhaNova ? '👁️' : '👁️‍🗨️'}
                </button>
              </div>
              <ul className="text-[11px] space-y-0.5 pt-1">
                <li className={statusPass.tamanho ? 'text-emerald-600' : 'text-red-500'}>• Ao menos 8 caracteres</li>
                <li className={statusPass.temMaiuscula ? 'text-emerald-600' : 'text-red-500'}>• Ao menos uma letra maiúscula</li>
                <li className={statusPass.temMinuscula ? 'text-emerald-600' : 'text-red-500'}>• Ao menos uma letra minúscula</li>
                <li className={statusPass.temNumero ? 'text-emerald-600' : 'text-red-500'}>• Ao menos um número</li>
                <li className={statusPass.temEspecial ? 'text-emerald-600' : 'text-red-500'}>• Ao menos um caractere especial</li>
                <li className={statusPass.semEspacos ? 'text-emerald-600' : 'text-red-500'}>• Sem espaços em branco</li>
              </ul>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">Confirmar senha</label>
              <div className="relative">
                <input
                  type={mostrarConfirmarNova ? "text" : "password"}
                  value={confirmarSenha}
                  onChange={(e) => setConfirmarSenha(e.target.value)}
                  className="w-full px-4 py-2.5 pr-10 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-sm"
                  placeholder="Confirme a nova senha"
                  required
                />
                <button
                  type="button"
                  onClick={() => setMostrarConfirmarNova(!mostrarConfirmarNova)}
                  className="absolute right-3 top-3 text-gray-400 hover:text-gray-600 text-sm"
                >
                  {mostrarConfirmarNova ? '👁️' : '👁️‍🗨️'}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={carregando || !statusPass.valido || senha !== confirmarSenha}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-medium py-2.5 rounded-xl text-sm transition disabled:opacity-50"
            >
              {carregando ? 'Atualizando...' : 'Confirmar e Atualizar Senha'}
            </button>
          </form>
        )}

        {/* MODAL DOS TERMOS DE USO E POLÍTICA DE PRIVACIDADE */}
        {modalTermosAberto && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="bg-white dark:bg-gray-900 w-full max-w-2xl max-h-[80vh] overflow-y-auto p-6 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-800 space-y-4">
              <div className="flex justify-between items-center border-b pb-3 dark:border-gray-800">
                <h3 className="text-lg font-bold text-gray-900 dark:text-white">Termos de Uso e Política de Privacidade</h3>
                <button 
                  onClick={() => setModalTermosAberto(false)}
                  className="text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 font-bold text-lg"
                >
                  ✕
                </button>
              </div>
              <div className="text-xs text-gray-600 dark:text-gray-300 space-y-3 leading-relaxed">
                <p><strong>1. Aceitação dos Termos:</strong> Ao criar uma conta no <strong>GestãoFácil</strong>, você concorda com estes termos de uso e com nossa política de privacidade. O sistema é fornecido gratuitamente para fins de controle de estoque residencial e despensa doméstica.</p>
                <p><strong>2. Restrição de Idade (Mínimo 14 Anos):</strong> O uso da plataforma é restrito a indivíduos com idade igual ou superior a 14 anos. O cadastro de menores de 14 anos é estritamente proibido e resultará no bloqueio automático da criação da conta.</p>
                <p><strong>3. Privacidade e Dados:</strong> Seus dados pessoais (como nome completo, nome de usuário, e-mail, CPF e endereço) são armazenados de forma segura utilizando criptografia e isolamento por Row Level Security (RLS) no Supabase. Não compartilhamos suas informações com terceiros.</p>
                <p><strong>4. Responsabilidade da Conta:</strong> O usuário é responsável por manter a confidencialidade de sua senha e por todas as atividades realizadas em sua conta.</p>
                <p><strong>5. Uso Adequado:</strong> O GestãoFácil destina-se exclusivamente ao gerenciamento doméstico de suprimentos. É proibido o uso da plataforma para fins ilícitos.</p>
                <p><strong>6. Atualizações:</strong> Estes termos podem ser atualizados periodicamente para refletir melhorias no sistema e adequações regulatórias.</p>
              </div>
              <div className="pt-4 border-t dark:border-gray-800 text-right">
                <button
                  onClick={() => { setTermosAceitos(true); setModalTermosAberto(false); }}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl text-xs font-medium transition"
                >
                  Li e Concordo
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Alternador de Modo */}
        {modo === 'login' && (
          <div className="text-center text-xs text-gray-500 dark:text-gray-400 pt-2 border-t border-gray-100 dark:border-gray-800">
            Ainda não tem uma conta?{' '}
            <button
              type="button"
              onClick={() => { setModo('cadastro'); setErro(''); setSucesso(''); }}
              className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline ml-1"
            >
              Cadastre-se
            </button>
          </div>
        )}
      </div>
    </div>
  );
}