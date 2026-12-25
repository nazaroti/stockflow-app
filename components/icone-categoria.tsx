import { FontAwesome5 } from '@expo/vector-icons';
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

// Ícones desenhados para as categorias da loja (traço fino, no estilo dos outros ícones do app).
// A tabela categorias guarda um nome de ícone do FontAwesome5 (coluna "icone"); aqui cada
// um é trocado pelo desenho da peça. Categoria nova com outro ícone continua usando o FontAwesome5.

type Props = { icone?: string | null; tamanho?: number; cor?: string };

const DESENHOS: Record<string, (cor: string) => React.ReactNode> = {
    // Jaqueta motociclista (perfecto): zíper diagonal, lapelas largas e cinto na barra
    motorcycle: (cor) => (
        <>
            <Path d="M6 5 L9 3 L15 3 L18 5 M6 5 V21 H18 V5" />
            <Path d="M6 5 L3.5 7 L2.5 19 H5 L6 11 M18 5 L20.5 7 L21.5 19 H19 L18 11" />
            <Path d="M14.5 3 L10.5 11.5 L11 21" />
            <Path d="M9 3 L8.5 7.5 L10.5 9 M15 3 L16.5 7 L13.2 8.5" />
            <Path d="M6 17.5 H18" />
            <Path d="M14 16.5 H16 V18.5 H14 Z" fill={cor} />
        </>
    ),
    // Jaqueta social (blazer): decote em V com lapelas, gravata e botões
    'user-tie': (cor) => (
        <>
            <Path d="M6 5 L9 3 L15 3 L18 5 M6 5 V21 H18 V5" />
            <Path d="M6 5 L3.5 7 L2.5 19 H5 L6 11 M18 5 L20.5 7 L21.5 19 H19 L18 11" />
            <Path d="M9 3 L12 12 L15 3 M9 3 L8 7.5 L10 8.5 M15 3 L16 7.5 L14 8.5" />
            <Path d="M12 4.5 L11.2 6 L12 10 L12.8 6 Z" fill={cor} />
            <Path d="M12 12 V21" />
            <Circle cx={12} cy={14.5} r={0.7} fill={cor} />
            <Circle cx={12} cy={17.5} r={0.7} fill={cor} />
        </>
    ),
    // Calça: cós, braguilha e pernas
    socks: () => (
        <>
            <Path d="M6 3 H18 L19.5 21 H14 L12 9.5 L10 21 H4.5 Z" />
            <Path d="M6.2 5.5 H17.8 M12 5.5 V9.5" />
            <Path d="M7.5 5.5 Q8.5 7.8 10 7.8 M16.5 5.5 Q15.5 7.8 14 7.8" />
        </>
    ),
    // Colete: sem mangas, decote em V, botões e bolsos
    vest: (cor) => (
        <>
            <Path d="M8.5 3 L12 11 L15.5 3 L19 5 Q17 8.5 19 11 V20.5 L12 21 L5 20.5 V11 Q7 8.5 5 5 Z" />
            <Path d="M12 11 V21" />
            <Circle cx={12} cy={13.8} r={0.7} fill={cor} />
            <Circle cx={12} cy={16.8} r={0.7} fill={cor} />
            <Path d="M7 16 H10 M14 16 H17" />
        </>
    ),
    // Luva: quatro dedos, polegar e punho
    mitten: () => (
        <>
            <Path d="M7 17 V11 L4.6 8.4 Q3.8 7.4 4.8 6.8 Q5.6 6.3 6.3 7.1 L7.6 8.6 V4 Q7.6 3 8.6 3 Q9.6 3 9.6 4 V9 V2.8 Q9.6 1.8 10.6 1.8 Q11.6 1.8 11.6 2.8 V9 V3.2 Q11.6 2.2 12.6 2.2 Q13.6 2.2 13.6 3.2 V9 V4.6 Q13.6 3.6 14.6 3.6 Q15.6 3.6 15.6 4.6 V13 Q15.6 15.5 16.5 17" />
            <Path d="M6.5 17 H16.5 V21.5 H6.5 Z" />
            <Path d="M6.5 19.2 H16.5" />
        </>
    ),
    // Outros (chaveiros e acessórios): argola com plaquinha de couro
    boxes: () => (
        <>
            <Circle cx={7.5} cy={7.5} r={4.5} />
            <Path d="M10.7 10.7 L13.6 13.6" />
            <Path d="M12.5 12.5 L17 11.5 L21.5 16 L16 21.5 L11.5 17 Z" />
            <Circle cx={14.6} cy={14.6} r={1} />
        </>
    ),
};

export function IconeCategoria({ icone, tamanho = 28, cor = '#b1853a' }: Props) {
    const desenho = DESENHOS[icone || 'boxes'];
    if (!desenho) return <FontAwesome5 name={icone as any} size={tamanho * 0.85} color={cor} />;
    return (
        <Svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke={cor}
            strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
            {desenho(cor)}
        </Svg>
    );
}
