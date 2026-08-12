import { Ionicons } from '@expo/vector-icons';
import { router, Tabs } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { HapticTab } from '@/components/haptic-tab';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { getUsuarioLogado } from '../../services/api'; // ajuste o caminho conforme sua estrutura

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const [verificado, setVerificado] = useState(false);

  useEffect(() => {
    async function verificarSessao() {
      const usuario = await getUsuarioLogado();
      if (!usuario) {
        router.replace('/login');
        return;
      }
      setVerificado(true);
    }
    verificarSessao();
  }, []);

  // Não renderiza as tabs enquanto está verificando a sessão
  // Evita um "flash" das telas protegidas antes do redirect pro login
  if (!verificado) return null;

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
          height: Platform.OS === 'android' ? 65 : 80,
          paddingBottom: Platform.OS === 'android' ? 10 : 25,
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
            <Ionicons name={focused ? "cube" : "cube-outline"} size={24} color={color} />
          ),
        }}
      />

      {/* ⚙️ 2. ABA DA PRODUÇÃO */}
      <Tabs.Screen
        name="producao"
        options={{
          title: 'Produção',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? "hammer" : "hammer-outline"} size={24} color={color} />
          ),
        }}
      />

      {/* 📊 3. ABA DO MENU GERAL */}
      <Tabs.Screen
        name="menu"
        options={{
          title: 'Menu',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? "grid" : "grid-outline"} size={24} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}