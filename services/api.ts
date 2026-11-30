import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const BASE_URL = `${process.env.EXPO_PUBLIC_API_URL}/api`;

// O ngrok gratuito responde a chamadas vindas de navegador com uma página de
// aviso em HTML em vez da resposta da API. Este cabeçalho pula esse aviso
// (é ignorado por qualquer servidor que não seja o ngrok).
const HEADERS_BASE: Record<string, string> = {
  'ngrok-skip-browser-warning': 'true',
};

/**
 * Funções auxiliares para leitura/escrita segura (suporta Web e Mobile)
 */
async function getSecureItem(key: string) {
  if (Platform.OS === 'web') {
    return localStorage.getItem(key);
  }
  return await SecureStore.getItemAsync(key);
}

async function setSecureItem(key: string, value: string) {
  if (Platform.OS === 'web') {
    localStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function deleteSecureItem(key: string) {
  if (Platform.OS === 'web') {
    localStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

/**
 * Monta os headers padrão: API key + token JWT
 */
async function getHeadersAutenticados(headersExtras: Record<string, string> = {}) {
  const token = await getSecureItem('token');

  const headers: Record<string, string> = {
    ...HEADERS_BASE,
    'x-api-key': process.env.EXPO_PUBLIC_APP_API_KEY || '',
    ...headersExtras,
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  return headers;
}

export class ErroAutenticacao extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroAutenticacao';
  }
}

/**
 * Wrapper sobre o fetch nativo
 */
export async function apiFetch(endpoint: string, options: RequestInit = {}) {
  const headers = await getHeadersAutenticados({
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  });

  const resposta = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  if (resposta.status === 401) {
    throw new ErroAutenticacao('Sessão expirada. Faça login novamente.');
  }

  if (!resposta.ok) {
    const corpoErro = await resposta.json().catch(() => ({}));
    throw new Error(corpoErro.erro || `Erro na requisição (${resposta.status})`);
  }

  const texto = await resposta.text();
  return texto ? JSON.parse(texto) : null;
}

export async function login(usuario: string, senha: string) {
  const resposta = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: {
      ...HEADERS_BASE,
      'Content-Type': 'application/json',
      'x-api-key': process.env.EXPO_PUBLIC_APP_API_KEY || '',
    },
    body: JSON.stringify({ usuario, senha }),
  });

  const dados = await resposta.json();

  if (!resposta.ok) {
    throw new Error(dados.erro || 'Não foi possível fazer login');
  }

  // Corrigido: usa setSecureItem para funcionar tanto no Mobile como na Web
  await setSecureItem('token', dados.token);
  await setSecureItem('usuario', JSON.stringify(dados.usuario));

  return dados.usuario;
}

export async function logout() {
  await deleteSecureItem('token');
  await deleteSecureItem('usuario');
}

export async function getUsuarioLogado() {
  const dados = await getSecureItem('usuario');
  return dados ? JSON.parse(dados) : null;
}