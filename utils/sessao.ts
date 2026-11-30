import { router } from 'expo-router';
import { ErroAutenticacao, logout } from '@/services/api';

/** Apaga os dados de login salvos e volta para a tela de login. */
export async function encerrarSessao() {
  await logout();
  router.replace('/login');
}

/**
 * Se o erro for de sessão expirada (401), encerra a sessão e retorna true.
 * Uso típico num catch:
 *   if (await tratarSessaoExpirada(error)) return;
 */
export async function tratarSessaoExpirada(error: unknown): Promise<boolean> {
  if (error instanceof ErroAutenticacao) {
    await encerrarSessao();
    return true;
  }
  return false;
}
