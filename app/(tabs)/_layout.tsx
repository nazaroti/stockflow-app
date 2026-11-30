import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { Platform } from 'react-native';

import { HapticTab } from '@/components/haptic-tab';
import { useColorScheme } from '@/hooks/use-color-scheme';

// A verificação de login fica no layout principal (app/_layout.tsx),
// que protege as abas e também as telas fora delas.
export default function TabLayout() {
  const colorScheme = useColorScheme();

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
            <Ionicons name={focused ? "cube" : "cube-outline"} size={24} color={color as string} />
          ),
        }}
      />

      {/* ⚙️ 2. ABA DA PRODUÇÃO */}
      <Tabs.Screen
        name="producao"
        options={{
          title: 'Produção',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? "hammer" : "hammer-outline"} size={24} color={color as string} />
          ),
        }}
      />

      {/* 📊 3. ABA DO MENU GERAL */}
      <Tabs.Screen
        name="menu"
        options={{
          title: 'Menu',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? "grid" : "grid-outline"} size={24} color={color as string} />
          ),
        }}
      />
    </Tabs>
  );
}