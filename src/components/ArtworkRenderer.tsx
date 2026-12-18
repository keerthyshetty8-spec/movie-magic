import { useEffect, useState } from 'react';
import { Film, Coffee } from 'lucide-react';

interface ArtworkRendererProps {
  src: string;
  alt: string;
  title?: string;
  subtitle?: string;
  kind?: 'poster' | 'backdrop' | 'snack';
  className?: string;
}

interface PresetTheme {
  bg1: string;
  bg2: string;
  accent: string;
  ring: string;
  label: string;
  motif:
    | 'cinema'
    | 'rrr'
    | 'crown'
    | 'axe'
    | 'heart'
    | 'sword'
    | 'wing'
    | 'fortress'
    | 'trident'
    | 'frame'
    | 'theatre_galaxy'
    | 'theatre_royal'
    | 'theatre_purple'
    | 'theatre_arena'
    | 'theatre_starview'
    | 'theatre_luxe'
    | 'theatre_nova'
    | 'theatre_infinity'
    | 'popcorn_cheese'
    | 'popcorn_caramel'
    | 'sprite'
    | 'chocolate'
    | 'combo_fries_drink'
    | 'combo_trio'
    | 'combo_burger_meal'
    | 'combo_family';
}

const SVG_POSTER_THEMES: Record<string, PresetTheme> = {
  // --- 8 UNIQUE DEMO THEATRE ARCHITECTURAL & AUDITORIUM ARTWORKS ---
  'svg:theatre_cinegalaxy': {
    bg1: '#141B38',
    bg2: '#070812',
    accent: '#38BDF8',
    ring: '#8B5CF6',
    label: 'DEMO THEATRE · HITEC CYBER CORRIDOR',
    motif: 'theatre_galaxy',
  },
  'svg:aud_cinegalaxy': {
    bg1: '#101530',
    bg2: '#070812',
    accent: '#8B5CF6',
    ring: '#38BDF8',
    label: 'GALAXY IMAX LASER AUDITORIUM',
    motif: 'theatre_galaxy',
  },
  'svg:theatre_royal_screens': {
    bg1: '#2D1A0E',
    bg2: '#0B070C',
    accent: '#D8B56A',
    ring: '#F59E0B',
    label: 'DEMO THEATRE · BANJARA HILLS',
    motif: 'theatre_royal',
  },
  'svg:aud_royal_screens': {
    bg1: '#24140B',
    bg2: '#0B070C',
    accent: '#F59E0B',
    ring: '#D8B56A',
    label: 'MAHARAJA DOLBY VISION HALL',
    motif: 'theatre_royal',
  },
  'svg:theatre_purple_cinema': {
    bg1: '#26113D',
    bg2: '#09060F',
    accent: '#B56CFF',
    ring: '#EC4899',
    label: 'DEMO THEATRE · JUBILEE FILM NAGAR',
    motif: 'theatre_purple',
  },
  'svg:aud_purple_cinema': {
    bg1: '#1E0E30',
    bg2: '#09060F',
    accent: '#EC4899',
    ring: '#B56CFF',
    label: 'AMETHYST ACOUSTIC STAGE',
    motif: 'theatre_purple',
  },
  'svg:theatre_grand_arena': {
    bg1: '#2B1312',
    bg2: '#09070C',
    accent: '#EF4444',
    ring: '#D8B56A',
    label: 'DEMO THEATRE · GACHIBOWLI',
    motif: 'theatre_arena',
  },
  'svg:aud_grand_arena': {
    bg1: '#220E0E',
    bg2: '#09070C',
    accent: '#D8B56A',
    ring: '#EF4444',
    label: 'COLOSSEUM PXE STADIUM SCREEN',
    motif: 'theatre_arena',
  },
  'svg:theatre_starview': {
    bg1: '#0C212A',
    bg2: '#070A0F',
    accent: '#2DD4BF',
    ring: '#FBBF24',
    label: 'DEMO THEATRE · KUKATPALLY HUB',
    motif: 'theatre_starview',
  },
  'svg:aud_starview': {
    bg1: '#0A1A22',
    bg2: '#070A0F',
    accent: '#FBBF24',
    ring: '#2DD4BF',
    label: 'POLARIS 4K MULTIPLEX HALL',
    motif: 'theatre_starview',
  },
  'svg:theatre_luxe_palace': {
    bg1: '#291722',
    bg2: '#0A070D',
    accent: '#F43F5E',
    ring: '#D8B56A',
    label: 'DEMO THEATRE · SOMAJIGUDA',
    motif: 'theatre_luxe',
  },
  'svg:aud_luxe_palace': {
    bg1: '#20111A',
    bg2: '#0A070D',
    accent: '#D8B56A',
    ring: '#F43F5E',
    label: 'GILDED IMPERIAL RECLINER SUITE',
    motif: 'theatre_luxe',
  },
  'svg:theatre_nova_cinemas': {
    bg1: '#122419',
    bg2: '#070B09',
    accent: '#22C55E',
    ring: '#38BDF8',
    label: 'DEMO THEATRE · SECUNDERABAD',
    motif: 'theatre_nova',
  },
  'svg:aud_nova_cinemas': {
    bg1: '#0E1B13',
    bg2: '#070B09',
    accent: '#38BDF8',
    ring: '#22C55E',
    label: 'SUPERNOVA LASER AUDITORIUM',
    motif: 'theatre_nova',
  },
  'svg:theatre_infinity_screens': {
    bg1: '#1A1336',
    bg2: '#07070F',
    accent: '#A855F7',
    ring: '#22D3EE',
    label: 'DEMO THEATRE · KONDAPUR',
    motif: 'theatre_infinity',
  },
  'svg:aud_infinity_screens': {
    bg1: '#130F29',
    bg2: '#07070F',
    accent: '#22D3EE',
    ring: '#A855F7',
    label: 'INFINITY HORIZON 6-SCREEN HUB',
    motif: 'theatre_infinity',
  },
  'svg:velvet_frequency': {
    bg1: '#1A0F2E',
    bg2: '#090710',
    accent: '#8B5CF6',
    ring: '#D8B56A',
    label: 'Acoustic Drama · 1994 Vienna',
    motif: 'cinema',
  },
  'svg:solaris_protocol': {
    bg1: '#141126',
    bg2: '#08070D',
    accent: '#B56CFF',
    ring: '#8B5CF6',
    label: 'Quantum Courier · Tokyo Ring',
    motif: 'cinema',
  },
  'svg:nocturne_violet': {
    bg1: '#23142C',
    bg2: '#09070F',
    accent: '#D8B56A',
    ring: '#B56CFF',
    label: 'Coastal Nocturne · Lisbon',
    motif: 'cinema',
  },
  'svg:glass_sea': {
    bg1: '#11162B',
    bg2: '#08070D',
    accent: '#8B5CF6',
    ring: '#D8B56A',
    label: 'Coming Soon · IMAX Expedition',
    motif: 'cinema',
  },
  'svg:custom_release': {
    bg1: '#1A1330',
    bg2: '#08070D',
    accent: '#8B5CF6',
    ring: '#D8B56A',
    label: 'Movie Magic Presentation',
    motif: 'cinema',
  },
  // --- 12 TELUGU DEMO COLLECTION POSTERS ---
  'svg:telugu_rrr': {
    bg1: '#2E130B',
    bg2: '#08070D',
    accent: '#F97316',
    ring: '#38BDF8',
    label: 'Telugu · 2022 · Demo Catalogue',
    motif: 'rrr',
  },
  'svg:telugu_baahubali_1': {
    bg1: '#271D0B',
    bg2: '#08070D',
    accent: '#D8B56A',
    ring: '#F59E0B',
    label: 'Telugu · 2015 · Demo Catalogue',
    motif: 'crown',
  },
  'svg:telugu_baahubali_2': {
    bg1: '#2B170A',
    bg2: '#08070D',
    accent: '#EAB308',
    ring: '#D8B56A',
    label: 'Telugu · 2017 · Demo Catalogue',
    motif: 'crown',
  },
  'svg:telugu_pushpa_1': {
    bg1: '#2C0E0F',
    bg2: '#08070D',
    accent: '#EF4444',
    ring: '#D8B56A',
    label: 'Telugu · 2021 · Demo Catalogue',
    motif: 'axe',
  },
  'svg:telugu_pushpa_2': {
    bg1: '#310B10',
    bg2: '#08070D',
    accent: '#DC2626',
    ring: '#F59E0B',
    label: 'Telugu · 2024 · Demo Catalogue',
    motif: 'axe',
  },
  'svg:telugu_arya': {
    bg1: '#2B1024',
    bg2: '#08070D',
    accent: '#EC4899',
    ring: '#F9A8D4',
    label: 'Telugu · 2004 · Demo Catalogue',
    motif: 'heart',
  },
  'svg:telugu_arya_2': {
    bg1: '#221030',
    bg2: '#08070D',
    accent: '#A855F7',
    ring: '#EC4899',
    label: 'Telugu · 2009 · Demo Catalogue',
    motif: 'heart',
  },
  'svg:telugu_magadheera': {
    bg1: '#281A0E',
    bg2: '#08070D',
    accent: '#D8B56A',
    ring: '#F97316',
    label: 'Telugu · 2009 · Demo Catalogue',
    motif: 'sword',
  },
  'svg:telugu_eega': {
    bg1: '#0D222D',
    bg2: '#08070D',
    accent: '#38BDF8',
    ring: '#A3E635',
    label: 'Telugu · 2012 · Demo Catalogue',
    motif: 'wing',
  },
  'svg:telugu_salaar': {
    bg1: '#171923',
    bg2: '#08070D',
    accent: '#94A3B8',
    ring: '#E11D48',
    label: 'Telugu · 2023 · Demo Catalogue',
    motif: 'fortress',
  },
  'svg:telugu_devara': {
    bg1: '#240E18',
    bg2: '#08070D',
    accent: '#F43F5E',
    ring: '#38BDF8',
    label: 'Telugu · 2024 · Demo Catalogue',
    motif: 'trident',
  },
  'svg:telugu_hi_nanna': {
    bg1: '#1B192B',
    bg2: '#08070D',
    accent: '#FBBF24',
    ring: '#60A5FA',
    label: 'Telugu · 2023 · Demo Catalogue',
    motif: 'frame',
  },
  // --- HINDI & PAN-INDIAN DEMO COLLECTION ---
  'svg:hindi_3_idiots': {
    bg1: '#2A1B0C',
    bg2: '#08070D',
    accent: '#F59E0B',
    ring: '#38BDF8',
    label: 'Hindi · 2009 · Demo Catalogue',
    motif: 'cinema',
  },
  'svg:hindi_dangal': {
    bg1: '#2D100F',
    bg2: '#08070D',
    accent: '#EF4444',
    ring: '#D8B56A',
    label: 'Hindi · 2016 · Demo Catalogue',
    motif: 'crown',
  },
  'svg:hindi_znmd': {
    bg1: '#0D212F',
    bg2: '#08070D',
    accent: '#38BDF8',
    ring: '#FBBF24',
    label: 'Hindi · 2011 · Demo Catalogue',
    motif: 'frame',
  },
  'svg:tamil_vikram': {
    bg1: '#1A161F',
    bg2: '#08070D',
    accent: '#D8B56A',
    ring: '#EF4444',
    label: 'Tamil · 2022 · Demo Catalogue',
    motif: 'fortress',
  },
  'svg:kannada_kantara': {
    bg1: '#2B140A',
    bg2: '#08070D',
    accent: '#F97316',
    ring: '#FDE047',
    label: 'Kannada · 2022 · Demo Catalogue',
    motif: 'trident',
  },
  'svg:malayalam_manjummel': {
    bg1: '#0D2118',
    bg2: '#08070D',
    accent: '#22C55E',
    ring: '#38BDF8',
    label: 'Malayalam · 2024 · Demo Catalogue',
    motif: 'cinema',
  },
  // --- DISTINCT SNACK & COMBO ILLUSTRATIONS ---
  'svg:cheese_popcorn': {
    bg1: '#2B1F0B',
    bg2: '#0D0A10',
    accent: '#F59E0B',
    ring: '#FDE047',
    label: 'Aged Cheddar Popcorn',
    motif: 'popcorn_cheese',
  },
  'svg:caramel_popcorn': {
    bg1: '#26170C',
    bg2: '#0D0A10',
    accent: '#D8B56A',
    ring: '#F59E0B',
    label: 'Salted Caramel Popcorn',
    motif: 'popcorn_caramel',
  },
  'svg:sprite_drink': {
    bg1: '#0A261B',
    bg2: '#080E10',
    accent: '#22C55E',
    ring: '#BEF264',
    label: 'Chilled Lemon-Lime Refresher',
    motif: 'sprite',
  },
  'svg:dark_chocolate': {
    bg1: '#1F1228',
    bg2: '#09070D',
    accent: '#B56CFF',
    ring: '#D8B56A',
    label: '72% Dark Chocolate & Truffles',
    motif: 'chocolate',
  },
  'svg:combo_fries_drink': {
    bg1: '#25190E',
    bg2: '#0A080E',
    accent: '#F59E0B',
    ring: '#EF4444',
    label: 'Fries + Cold Drink Combo',
    motif: 'combo_fries_drink',
  },
  'svg:combo_trio': {
    bg1: '#1C112B',
    bg2: '#08070D',
    accent: '#8B5CF6',
    ring: '#D8B56A',
    label: 'Popcorn + Fries + Cold Drink',
    motif: 'combo_trio',
  },
  'svg:combo_burger_meal': {
    bg1: '#0F2217',
    bg2: '#09070D',
    accent: '#22C55E',
    ring: '#F59E0B',
    label: 'Veg Burger + Fries + Drink',
    motif: 'combo_burger_meal',
  },
  'svg:combo_family': {
    bg1: '#24180F',
    bg2: '#09070D',
    accent: '#D8B56A',
    ring: '#8B5CF6',
    label: 'Family Cinema Combo Tray',
    motif: 'combo_family',
  },
  'svg:custom_snack': {
    bg1: '#1B1328',
    bg2: '#09070D',
    accent: '#D8B56A',
    ring: '#8B5CF6',
    label: 'Cinema Kitchen',
    motif: 'combo_fries_drink',
  },
};

function renderMotifIllustration(theme: PresetTheme) {
  switch (theme.motif) {
    case 'theatre_galaxy':
      return (
        <g>
          <ellipse cx="120" cy="112" rx="68" ry="24" transform="rotate(-18 120 112)" fill="none" stroke={theme.accent} strokeWidth="2" />
          <ellipse cx="120" cy="112" rx="46" ry="15" transform="rotate(24 120 112)" fill="none" stroke={theme.ring} strokeWidth="1.5" strokeDasharray="5 4" />
          <circle cx="120" cy="112" r="18" fill={theme.ring} opacity="0.28" stroke={theme.accent} strokeWidth="2" />
          <path d="M44 162 L196 162 L182 146 L58 146 Z" fill={theme.accent} opacity="0.22" stroke={theme.ring} strokeWidth="1.2" />
        </g>
      );
    case 'theatre_royal':
      return (
        <g>
          <path d="M56 164 V104 Q120 56 184 104 V164 Z" fill="none" stroke={theme.accent} strokeWidth="2.5" />
          <path d="M74 164 V112 Q120 76 166 112 V164" fill="none" stroke={theme.ring} strokeWidth="1.5" />
          <polygon points="94,96 108,74 120,90 132,74 146,96" fill="none" stroke={theme.accent} strokeWidth="2" />
          <line x1="48" y1="164" x2="192" y2="164" stroke={theme.accent} strokeWidth="3" />
        </g>
      );
    case 'theatre_purple':
      return (
        <g>
          <polygon points="120,58 172,110 120,162 68,110" fill={theme.accent} opacity="0.16" stroke={theme.accent} strokeWidth="2" />
          <polygon points="120,76 154,110 120,144 86,110" fill="none" stroke={theme.ring} strokeWidth="1.8" />
          <circle cx="120" cy="110" r="10" fill={theme.ring} opacity="0.7" />
        </g>
      );
    case 'theatre_arena':
      return (
        <g>
          <path d="M48 158 V96 H192 V158" fill="none" stroke={theme.accent} strokeWidth="2.4" />
          <line x1="76" y1="96" x2="76" y2="158" stroke={theme.ring} strokeWidth="2" />
          <line x1="106" y1="96" x2="106" y2="158" stroke={theme.ring} strokeWidth="2" />
          <line x1="134" y1="96" x2="134" y2="158" stroke={theme.ring} strokeWidth="2" />
          <line x1="164" y1="96" x2="164" y2="158" stroke={theme.ring} strokeWidth="2" />
          <path d="M44 90 Q120 62 196 90" fill="none" stroke={theme.ring} strokeWidth="2.5" />
        </g>
      );
    case 'theatre_starview':
      return (
        <g>
          <polygon
            points="120,58 134,94 172,96 142,118 152,156 120,134 88,156 98,118 68,96 106,94"
            fill={theme.accent}
            opacity="0.18"
            stroke={theme.accent}
            strokeWidth="2.2"
          />
          <circle cx="120" cy="112" r="56" fill="none" stroke={theme.ring} strokeWidth="1.2" strokeDasharray="4 4" />
        </g>
      );
    case 'theatre_luxe':
      return (
        <g>
          <rect x="64" y="74" width="112" height="86" rx="14" fill="none" stroke={theme.ring} strokeWidth="2.2" />
          <path d="M64 114 Q120 74 176 114" fill="none" stroke={theme.accent} strokeWidth="2.2" />
          <path d="M64 134 Q120 98 176 134" fill="none" stroke={theme.ring} strokeWidth="1.4" opacity="0.7" />
          <circle cx="120" cy="88" r="6" fill={theme.ring} />
        </g>
      );
    case 'theatre_nova':
      return (
        <g>
          <circle cx="120" cy="112" r="24" fill={theme.accent} opacity="0.22" stroke={theme.accent} strokeWidth="2.2" />
          <line x1="120" y1="54" x2="120" y2="170" stroke={theme.ring} strokeWidth="1.6" />
          <line x1="62" y1="112" x2="178" y2="112" stroke={theme.ring} strokeWidth="1.6" />
          <line x1="78" y1="70" x2="162" y2="154" stroke={theme.accent} strokeWidth="1.3" strokeDasharray="4 3" />
          <line x1="162" y1="70" x2="78" y2="154" stroke={theme.accent} strokeWidth="1.3" strokeDasharray="4 3" />
        </g>
      );
    case 'theatre_infinity':
      return (
        <g>
          <path
            d="M84 112 C84 90 108 90 120 112 C132 134 156 134 156 112 C156 90 132 90 120 112 C108 134 84 134 84 112 Z"
            fill="none"
            stroke={theme.accent}
            strokeWidth="3.2"
          />
          <circle cx="120" cy="112" r="56" fill="none" stroke={theme.ring} strokeWidth="1.2" strokeDasharray="6 4" />
        </g>
      );
    case 'popcorn_cheese':
    case 'popcorn_caramel':
      return (
        <g>
          {/* Popcorn kernels */}
          <circle cx="96" cy="95" r="14" fill={theme.ring} opacity="0.9" />
          <circle cx="118" cy="88" r="16" fill={theme.accent} opacity="0.95" />
          <circle cx="142" cy="94" r="15" fill={theme.ring} opacity="0.85" />
          <circle cx="107" cy="105" r="12" fill="#FFF7ED" opacity="0.7" />
          <circle cx="131" cy="104" r="13" fill={theme.accent} opacity="0.85" />
          {/* Striped Cinema Tub */}
          <polygon points="82,108 158,108 144,174 96,174" fill="#1F162D" stroke={theme.ring} strokeWidth="2" />
          <line x1="102" y1="108" x2="108" y2="174" stroke={theme.accent} strokeWidth="5" opacity="0.75" />
          <line x1="120" y1="108" x2="120" y2="174" stroke={theme.ring} strokeWidth="5" opacity="0.65" />
          <line x1="138" y1="108" x2="132" y2="174" stroke={theme.accent} strokeWidth="5" opacity="0.75" />
        </g>
      );
    case 'sprite':
      return (
        <g>
          {/* Ice Drink Cup + Straw + Lime Wheel */}
          <line x1="132" y1="62" x2="120" y2="108" stroke="#BEF264" strokeWidth="4" strokeLinecap="round" />
          <polygon points="94,96 146,96 138,176 102,176" fill="#0F3A28" stroke="#22C55E" strokeWidth="2.5" />
          <rect x="92" y="92" width="56" height="8" rx="4" fill="#A7F3D0" opacity="0.85" />
          <circle cx="152" cy="106" r="14" fill="#84CC16" stroke="#ECFCCB" strokeWidth="2" />
          <circle cx="112" cy="130" r="4" fill="#ECFCCB" opacity="0.7" />
          <circle cx="126" cy="146" r="3" fill="#ECFCCB" opacity="0.7" />
          <circle cx="117" cy="158" r="2.5" fill="#ECFCCB" opacity="0.7" />
        </g>
      );
    case 'chocolate':
      return (
        <g>
          {/* Chocolate Bar Grid */}
          <rect x="78" y="84" width="84" height="84" rx="8" fill="#2B1618" stroke={theme.ring} strokeWidth="2" />
          <rect x="86" y="92" width="30" height="30" rx="4" fill="#4A2525" stroke={theme.accent} strokeWidth="1.2" />
          <rect x="124" y="92" width="30" height="30" rx="4" fill="#4A2525" stroke={theme.accent} strokeWidth="1.2" />
          <rect x="86" y="130" width="30" height="30" rx="4" fill="#4A2525" stroke={theme.accent} strokeWidth="1.2" />
          <rect x="124" y="130" width="30" height="30" rx="4" fill="#3B1D1D" stroke={theme.ring} strokeWidth="1.2" />
        </g>
      );
    case 'combo_fries_drink':
      return (
        <g>
          {/* French Fries Pocket */}
          <rect x="70" y="88" width="9" height="44" rx="3" fill="#FBBF24" />
          <rect x="82" y="80" width="9" height="50" rx="3" fill="#F59E0B" />
          <rect x="94" y="86" width="9" height="46" rx="3" fill="#FDE047" />
          <rect x="106" y="82" width="9" height="48" rx="3" fill="#FBBF24" />
          <polygon points="64,116 120,116 112,172 72,172" fill="#B91C1C" stroke="#FDE047" strokeWidth="1.5" />
          {/* Cold Drink Cup */}
          <line x1="164" y1="68" x2="156" y2="104" stroke="#F8FAFC" strokeWidth="3.5" strokeLinecap="round" />
          <polygon points="134,104 178,104 171,172 141,172" fill="#1F2937" stroke="#EF4444" strokeWidth="2" />
          <rect x="132" y="100" width="48" height="6" rx="3" fill="#E2E8F0" />
        </g>
      );
    case 'combo_trio':
      return (
        <g>
          {/* Popcorn left */}
          <circle cx="62" cy="100" r="10" fill="#FDE68A" />
          <circle cx="76" cy="96" r="11" fill="#FBBF24" />
          <polygon points="48,108 92,108 84,170 56,170" fill="#4C1D95" stroke="#D8B56A" strokeWidth="1.8" />
          {/* Fries center */}
          <rect x="104" y="96" width="7" height="36" rx="2" fill="#FBBF24" />
          <rect x="114" y="90" width="7" height="42" rx="2" fill="#F59E0B" />
          <rect x="124" y="96" width="7" height="36" rx="2" fill="#FDE047" />
          <polygon points="98,120 136,120 130,170 104,170" fill="#DC2626" stroke="#FBBF24" strokeWidth="1.5" />
          {/* Cold Drink right */}
          <line x1="172" y1="74" x2="166" y2="106" stroke="#F8FAFC" strokeWidth="3.5" />
          <polygon points="148,106 186,106 180,170 154,170" fill="#111827" stroke="#EF4444" strokeWidth="2" />
        </g>
      );
    case 'combo_burger_meal':
      return (
        <g>
          {/* Burger */}
          <path d="M52 126 Q86 94 120 126 Z" fill="#D97706" stroke="#FCD34D" strokeWidth="1.5" />
          <rect x="48" y="128" width="76" height="8" rx="4" fill="#22C55E" />
          <rect x="50" y="138" width="72" height="12" rx="4" fill="#78350F" />
          <rect x="52" y="152" width="68" height="14" rx="5" fill="#B45309" />
          {/* Fries */}
          <rect x="130" y="102" width="7" height="36" rx="2" fill="#FBBF24" />
          <rect x="139" y="96" width="7" height="42" rx="2" fill="#F59E0B" />
          <polygon points="124,126 154,126 149,168 129,168" fill="#B91C1C" />
          {/* Cold Drink */}
          <line x1="184" y1="76" x2="176" y2="108" stroke="#F8FAFC" strokeWidth="3" />
          <polygon points="160,108 194,108 188,168 166,168" fill="#111827" stroke="#22C55E" strokeWidth="2" />
        </g>
      );
    case 'combo_family':
      return (
        <g>
          {/* Two Popcorn tubs, 4 cups silhouette, nachos bowl */}
          <circle cx="56" cy="94" r="10" fill="#FDE68A" />
          <polygon points="40,102 74,102 68,154 46,154" fill="#3B235A" stroke="#D8B56A" strokeWidth="1.8" />
          <circle cx="96" cy="96" r="10" fill="#F59E0B" />
          <polygon points="80,104 114,104 108,154 86,154" fill="#4C2618" stroke="#F59E0B" strokeWidth="1.8" />
          <polygon points="124,110 150,110 146,154 128,154" fill="#1F2937" stroke="#EF4444" strokeWidth="1.5" />
          <polygon points="156,110 182,110 178,154 160,154" fill="#064E3B" stroke="#22C55E" strokeWidth="1.5" />
          <polygon points="186,120 206,120 202,154 190,154" fill="#1F2937" stroke="#EF4444" strokeWidth="1.5" />
          <path d="M52 162 L198 162 L188 176 L62 176 Z" fill="#D8B56A" opacity="0.35" />
        </g>
      );
    case 'rrr':
      return (
        <g>
          <circle cx="120" cy="112" r="52" fill="none" stroke={theme.accent} strokeWidth="2.5" strokeDasharray="8 5" />
          <circle cx="120" cy="112" r="36" fill="none" stroke={theme.ring} strokeWidth="2" />
          <path d="M72 152 Q120 74 168 152" fill="none" stroke={theme.accent} strokeWidth="2.5" />
          <path d="M84 152 Q120 96 156 152" fill="none" stroke={theme.ring} strokeWidth="2" />
        </g>
      );
    case 'crown':
      return (
        <g>
          <polygon
            points="66,144 82,88 106,116 120,76 134,116 158,88 174,144"
            fill="none"
            stroke={theme.accent}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <rect x="64" y="148" width="112" height="10" rx="3" fill={theme.ring} opacity="0.45" />
          <circle cx="120" cy="64" r="6" fill={theme.accent} />
        </g>
      );
    case 'axe':
      return (
        <g>
          <path d="M74 162 L158 78" stroke={theme.ring} strokeWidth="4" strokeLinecap="round" />
          <path d="M126 70 Q176 74 170 116 Q142 104 126 70 Z" fill={theme.accent} opacity="0.55" stroke={theme.ring} strokeWidth="2" />
          <circle cx="118" cy="118" r="46" fill="none" stroke={theme.accent} strokeWidth="1.2" strokeDasharray="4 4" />
        </g>
      );
    case 'heart':
      return (
        <g>
          <path
            d="M120 156 C82 132 68 106 82 86 C94 70 114 78 120 92 C126 78 146 70 158 86 C172 106 158 132 120 156 Z"
            fill="none"
            stroke={theme.accent}
            strokeWidth="2.5"
          />
          <circle cx="120" cy="112" r="54" fill="none" stroke={theme.ring} strokeWidth="1" strokeDasharray="3 5" />
        </g>
      );
    case 'sword':
      return (
        <g>
          <circle cx="120" cy="108" r="46" fill="none" stroke={theme.accent} strokeWidth="2" />
          <line x1="120" y1="54" x2="120" y2="168" stroke={theme.ring} strokeWidth="3.5" strokeLinecap="round" />
          <line x1="94" y1="138" x2="146" y2="138" stroke={theme.accent} strokeWidth="3" strokeLinecap="round" />
        </g>
      );
    case 'wing':
      return (
        <g>
          <ellipse cx="96" cy="104" rx="28" ry="14" transform="rotate(-28 96 104)" fill="none" stroke={theme.accent} strokeWidth="2" />
          <ellipse cx="144" cy="104" rx="28" ry="14" transform="rotate(28 144 104)" fill="none" stroke={theme.ring} strokeWidth="2" />
          <ellipse cx="120" cy="120" rx="10" ry="26" fill={theme.accent} opacity="0.35" stroke="#E0F2FE" strokeWidth="1.5" />
        </g>
      );
    case 'fortress':
      return (
        <g>
          <polygon points="72,162 84,82 110,82 114,104 126,104 130,82 156,82 168,162" fill="none" stroke={theme.accent} strokeWidth="2.5" />
          <line x1="60" y1="162" x2="180" y2="162" stroke={theme.ring} strokeWidth="3" />
          <circle cx="120" cy="64" r="14" fill="none" stroke={theme.ring} strokeWidth="1.5" />
        </g>
      );
    case 'trident':
      return (
        <g>
          <line x1="120" y1="68" x2="120" y2="164" stroke={theme.ring} strokeWidth="3" />
          <path d="M92 84 V112 Q120 128 148 112 V84" fill="none" stroke={theme.accent} strokeWidth="2.5" />
          <path d="M56 154 Q120 132 184 154" fill="none" stroke={theme.ring} strokeWidth="1.8" opacity="0.7" />
        </g>
      );
    case 'frame':
      return (
        <g>
          <rect x="76" y="76" width="88" height="72" rx="10" fill="none" stroke={theme.accent} strokeWidth="2.5" />
          <circle cx="120" cy="112" r="20" fill="none" stroke={theme.ring} strokeWidth="2.5" />
          <circle cx="148" cy="90" r="4" fill={theme.ring} />
        </g>
      );
    default:
      return (
        <g>
          <circle cx="155" cy="82" r="56" fill="none" stroke={theme.ring} strokeWidth="1" strokeDasharray="4 4" />
          <circle cx="155" cy="82" r="38" fill="none" stroke={theme.accent} strokeWidth="1.2" />
          <path d="M0 190 Q90 140 240 175" fill="none" stroke={theme.ring} strokeWidth="0.8" opacity="0.6" />
        </g>
      );
  }
}

export function ArtworkRenderer({
  src,
  alt,
  title,
  subtitle,
  kind = 'poster',
  className = '',
}: ArtworkRendererProps) {
  const [retried, setRetried] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setRetried(false);
    setFailed(false);
  }, [src]);

  const isSvgPreset = src.startsWith('svg:');
  if (isSvgPreset || failed || !src) {
    const theme: PresetTheme = SVG_POSTER_THEMES[src] || {
      bg1: '#19112B',
      bg2: '#08070D',
      accent: '#8B5CF6',
      ring: '#D8B56A',
      label: subtitle || (kind === 'snack' ? 'Cinema Concession' : 'Movie Magic Title Card'),
      motif: kind === 'snack' ? 'combo_fries_drink' : 'cinema',
    };

    return (
      <div
        role="img"
        aria-label={alt}
        className={`relative overflow-hidden flex flex-col justify-between p-5 select-none ${className}`}
        style={{
          background: `radial-gradient(circle at 72% 24%, ${theme.accent}36 0%, transparent 58%), linear-gradient(160deg, ${theme.bg1} 0%, ${theme.bg2} 100%)`,
        }}
      >
        <svg
          viewBox="0 0 240 240"
          className="absolute inset-0 w-full h-full opacity-75 pointer-events-none"
          aria-hidden="true"
        >
          {renderMotifIllustration(theme)}
        </svg>

        <div className="relative z-10 flex items-center justify-between gap-2 text-[11px] tracking-wider uppercase text-[#A9A1B5]">
          <span className="truncate">{theme.label}</span>
          {kind === 'snack' ? (
            <Coffee className="w-4 h-4 text-[#D8B56A] shrink-0" />
          ) : (
            <Film className="w-4 h-4 text-[#D8B56A] shrink-0" />
          )}
        </div>

        <div className="relative z-10 mt-auto pt-8 bg-gradient-to-t from-[#08070D]/90 via-[#08070D]/55 to-transparent -mx-5 -mb-5 px-5 pb-4">
          <div className="h-px w-10 bg-[#D8B56A]/70 mb-2.5" />
          <p className="font-display text-lg font-semibold leading-tight text-[#F5F2FA]">
            {title || alt}
          </p>
          {subtitle && (
            <p className="mt-1 text-xs text-[#A9A1B5] line-clamp-2">{subtitle}</p>
          )}
        </div>
      </div>
    );
  }

  const effectiveSrc = retried ? `${src}${src.includes('?') ? '&' : '?'}retry=1` : src;

  return (
    <img
      src={effectiveSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (!retried) {
          setRetried(true);
        } else {
          setFailed(true);
        }
      }}
      className={`object-cover ${className}`}
    />
  );
}
