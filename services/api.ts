import * as SecureStore from 'expo-secure-store';

const BASE_URL = `${process.env.EXPO_PUBLIC_API_URL}/api`;

/**
 * Monta os headers padrão: API key (identifica o app) + token JWT (identifica o usuário logado).
 * O token pode não existir ainda (ex: antes do login) — nesse caso, simplesmente não é enviado.
 */
async function getHeadersAutenticados(headersExtras: Record<string, string> = {}) {
  const token = await SecureStore.getItemAsync('token');

  const headers: Record<string, string> = {
    'x-api-key': process.env.EXPO_PUBLIC_APP_API_KEY!,
    ...headersExtras,
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  return headers;
}

/**
 * Wrapper em cima do fetch nativo: já injeta os headers de autenticação
 * e lança um erro tratável quando a resposta não é 'ok'.
 *
 * Uso: const dados = await apiFetch('/produtos');
 *      const dados = await apiFetch('/produtos', { method: 'POST', body: JSON.stringify({...}) });
 */
export async function apiFetch(endpoint: string, options: RequestInit = {}) {
  const headers = await getHeadersAutenticados({
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  });

  const resposta = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  // Se o token expirou ou é inválido, o back-end responde 401 — sinaliza isso especificamente
  if (resposta.status === 401) {
    throw new ErroAutenticacao('Sessão expirada. Faça login novamente.');
  }

  if (!resposta.ok) {
    const corpoErro = await resposta.json().catch(() => ({}));
    throw new Error(corpoErro.erro || `Erro na requisição (${resposta.status})`);
  }

  // Algumas rotas (ex: DELETE) podem não retornar corpo — trata esse caso
  const texto = await resposta.text();
  return texto ? JSON.parse(texto) : null;
}

/** Erro específico para sessão expirada/token inválido — permite tratar diferente de outros erros */
export class ErroAutenticacao extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroAutenticacao';
  }
}

/** Login: única chamada que não usa apiFetch, pois ainda não existe token */
export async function login(usuario: string, senha: string) {
  const resposta = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.EXPO_PUBLIC_APP_API_KEY!,
    },
    body: JSON.stringify({ usuario, senha }),
  });

  const dados = await resposta.json();

  if (!resposta.ok) {
    throw new Error(dados.erro || 'Não foi possível fazer login');
  }

  await SecureStore.setItemAsync('token', dados.token);
  await SecureStore.setItemAsync('usuario', JSON.stringify(dados.usuario));

  return dados.usuario;
}

/** Logout: limpa os dados salvos no celular */
export async function logout() {
  await SecureStore.deleteItemAsync('token');
  await SecureStore.deleteItemAsync('usuario');
}

/** Recupera o usuário salvo localmente (sem precisar chamar o back-end) */
export async function getUsuarioLogado() {
  const dados = await SecureStore.getItemAsync('usuario');
  return dados ? JSON.parse(dados) : null;
}