import { Stack } from 'expo-router';

export default function RootLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* Esta linha diz ao app para rodar o que estiver dentro da pasta (tabs) sem criar botões extras */}
      <Stack.Screen name="(tabs)" />
    </Stack>
  );
}