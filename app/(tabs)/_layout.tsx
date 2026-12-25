import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HapticTab } from '@/components/haptic-tab';
import { useColorScheme } from '@/hooks/use-color-scheme';

// Espaço entre os nomes das abas e a borda de baixo (ou a barra de gestos do celular)
const ESPACO_ABAIXO_DOS_NOMES = 10;
const ALTURA_CONTEUDO_ABAS = 58;

// A verificação de login fica no layout principal (app/_layout.tsx),
// que protege as abas e também as telas fora delas.
export default function TabLayout() {
  const colorScheme = useColorScheme();
  // Altura da barra de gestos / navegação do aparelho (ex.: a barrinha do Galaxy S23).
  // Somada à barra de abas para os nomes não ficarem embaixo dela.
  const { bottom: areaSeguraInferior } = useSafeAreaInsets();
  const espacoInferior = areaSeguraInferior + ESPACO_ABAIXO_DOS_NOMES;

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: '#b1853a',
        tabBarInactiveTintColor: colorScheme === 'dark' ? '#888888' : '#666666',
        headerShown: false,
        tabBarButton: HapticTab,
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
        },
        tabBarStyle: {
          backgroundColor: colorScheme === 'dark' ? '#121212' : '#ffffff',
          height: ALTURA_CONTEUDO_ABAS + espacoInferior,
          paddingBottom: espacoInferior,
          paddingTop: 8,
          borderTopWidth: 1,
          borderTopColor: colorScheme === 'dark' ? '#222222' : '#E5E5EA',
        },
      }}>

      {/* 📦 1. ABA DO ESTOQUE */}
      <Tabs.Screen
        name="index"
        options={{
          title: 'Estoque',
          tabBarIcon: ({ color, focused }) => (
            <MaterialCommunityIcons name="package-variant-closed" size={26} color={color as string} />
          ),
        }}
      />

      {/* ⚙️ 2. ABA DA PRODUÇÃO */}
      <Tabs.Screen
        name="producao"
        options={{
          title: 'Produção',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'cut' : 'cut-outline'} size={26} color={color as string} />
          ),
        }}
      />

      {/* 📊 3. ABA DO MENU GERAL */}
      <Tabs.Screen
        name="menu"
        options={{
          title: 'Menu',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name="menu" size={26} color={color as string} />
          ),
        }}
      />
    </Tabs>
  );
}