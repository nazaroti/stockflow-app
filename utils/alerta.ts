import { Alert as AlertNativo, AlertButton, Platform } from 'react-native';

/**
 * Substituto do Alert do React Native que também funciona na web.
 *
 * Na web, o Alert.alert do React Native não faz nada (nem mostra mensagem,
 * nem chama os botões). Aqui ele é trocado pelas janelas do navegador:
 *  - sem botões ou com um botão só → window.alert
 *  - com "Cancelar" + uma ação      → window.confirm (OK chama a ação)
 *
 * No celular, repassa direto para o Alert nativo. O uso é o mesmo:
 *   Alert.alert('Título', 'Mensagem', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Sim', onPress }])
 */
function alertarWeb(titulo: string, mensagem?: string, botoes?: AlertButton[]) {
  const texto = mensagem ? `${titulo}\n\n${mensagem}` : titulo;

  if (!botoes || botoes.length <= 1) {
    window.alert(texto);
    botoes?.[0]?.onPress?.();
    return;
  }

  const cancelar = botoes.find((b) => b.style === 'cancel');
  const acoes = botoes.filter((b) => b.style !== 'cancel');
  // O navegador só oferece OK/Cancelar: OK executa a última ação da lista
  const confirmar = acoes[acoes.length - 1];

  if (window.confirm(texto)) {
    confirmar?.onPress?.();
  } else {
    cancelar?.onPress?.();
  }
}

export const Alert = {
  alert(titulo: string, mensagem?: string, botoes?: AlertButton[]) {
    if (Platform.OS === 'web') {
      alertarWeb(titulo, mensagem, botoes);
      return;
    }
    AlertNativo.alert(titulo, mensagem, botoes);
  },
};
