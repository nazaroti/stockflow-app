// Papéis dos usuários (mesmas regras do backend, auth/papeis.js):
//   dono          usuário principal, único; ninguém o exclui nem desativa
//   administrador acesso total ao app, como o dono
//   funcionario   produção e estoque do dia a dia
export type Papel = 'dono' | 'administrador' | 'funcionario';

export const temAcessoTotal = (papel?: string | null) => papel === 'dono' || papel === 'administrador';

export const NOME_PAPEL: Record<Papel, string> = {
    dono: 'Dono',
    administrador: 'Administrador',
    funcionario: 'Funcionário',
};
