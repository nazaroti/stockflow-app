import * as Haptics from 'expo-haptics';
import { Pressable, PressableProps } from 'react-native';

export function HapticTab(props: PressableProps) {
  return (
    <Pressable
      {...props}
      onPressIn={(ev) => {
        // Vibração leve ao tocar na aba (se falhar, ignora)
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        props.onPressIn?.(ev);
      }}
    />
  );
}