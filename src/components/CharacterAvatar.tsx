import React from 'react';
import { HeroId } from '../types/game';

interface CharacterAvatarProps {
  heroId?: HeroId | string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  callsign?: string;
  className?: string;
  showBadge?: boolean;
}

const SIZE_MAP = {
  xs: 'w-6 h-6',
  sm: 'w-8 h-8',
  md: 'w-11 h-11',
  lg: 'w-14 h-14',
  xl: 'w-20 h-20',
};

type Archetype = 'ode' | 'alagbede' | 'eso' | 'omooya';

/** Every HeroId, including the legacy aliases, maps to one of four portraits. */
function resolveArchetype(id: string): Archetype {
  switch (id) {
    case 'sniper':
    case 'valkyrie':
    case 'mirage':
    case 'raven':
      return 'ode';
    case 'shotgun':
    case 'sparkle':
    case 'titan':
      return 'alagbede';
    case 'marksman':
    case 'bastion':
      return 'omooya';
    default:
      return 'eso';
  }
}

/**
 * Front-facing face shared by all four portraits. Includes ila, the Yoruba
 * facial marks (three short strokes on each cheek, in the pele style).
 */
const Face: React.FC<{ skin: string; shade: string; gid: string }> = ({ skin, shade, gid }) => (
  <g>
    <defs>
      <radialGradient id={gid} cx="40%" cy="35%" r="75%">
        <stop offset="0" stopColor={skin} />
        <stop offset="1" stopColor={shade} />
      </radialGradient>
    </defs>
    {/* neck */}
    <path d="M27 36 L27 47 Q32 50 37 47 L37 36 Z" fill={shade} />
    {/* ears */}
    <ellipse cx="21.8" cy="30" rx="1.9" ry="3.1" fill={shade} />
    <ellipse cx="42.2" cy="30" rx="1.9" ry="3.1" fill={shade} />
    {/* head */}
    <ellipse cx="32" cy="29" rx="10" ry="12.2" fill={`url(#${gid})`} />
    {/* eyes */}
    <path d="M25.4 29.6 Q28 27.6 30.6 29.6 Q28 31.2 25.4 29.6Z" fill="#f4ece0" />
    <path d="M33.4 29.6 Q36 27.6 38.6 29.6 Q36 31.2 33.4 29.6Z" fill="#f4ece0" />
    <circle cx="28" cy="29.5" r="1.15" fill="#1b0f08" />
    <circle cx="36" cy="29.5" r="1.15" fill="#1b0f08" />
    <circle cx="28.4" cy="29.1" r="0.35" fill="#fff" />
    <circle cx="36.4" cy="29.1" r="0.35" fill="#fff" />
    {/* brows */}
    <path d="M24.8 26.9 Q28 25.3 31 26.6" stroke="#1b0f08" strokeWidth="1.1" fill="none" strokeLinecap="round" />
    <path d="M33 26.6 Q36 25.3 39.2 26.9" stroke="#1b0f08" strokeWidth="1.1" fill="none" strokeLinecap="round" />
    {/* nose and mouth */}
    <path d="M32 30.4 L30.9 34.6 Q32 35.6 33.1 34.6" stroke={shade} strokeWidth="1" fill="none" strokeLinecap="round" />
    <path d="M28.8 38.4 Q32 39.8 35.2 38.4" stroke="#2a120c" strokeWidth="1" fill="none" strokeLinecap="round" />
    {/* ila */}
    <g stroke="#1b0f08" strokeOpacity="0.55" strokeWidth="0.8" strokeLinecap="round">
      <path d="M24.2 33.2 L26.4 34.6" />
      <path d="M24 35.1 L26.2 36.5" />
      <path d="M24.3 37 L26.4 38.2" />
      <path d="M39.8 33.2 L37.6 34.6" />
      <path d="M40 35.1 L37.8 36.5" />
      <path d="M39.7 37 L37.6 38.2" />
    </g>
  </g>
);

const OdePortrait: React.FC = () => (
  <svg viewBox="0 0 64 64" className="w-full h-full" fill="none">
    <defs>
      <linearGradient id="ode-body" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#143323" />
        <stop offset="1" stopColor="#081710" />
      </linearGradient>
    </defs>
    {/* dark hunter tunic */}
    <path d="M8 64 C8 52 19 46 32 46 C45 46 56 52 56 64 Z" fill="url(#ode-body)" stroke="#07120c" strokeWidth="1" />
    {/* shadowy cloak shoulders */}
    <g fill="#1c4a30" stroke="#0d2618" strokeWidth="0.6">
      <ellipse cx="14" cy="52" rx="7" ry="2.8" transform="rotate(-28 14 52)" />
      <ellipse cx="11" cy="57" rx="7" ry="2.8" transform="rotate(-18 11 57)" fill="#133322" />
      <ellipse cx="50" cy="52" rx="7" ry="2.8" transform="rotate(28 50 52)" />
      <ellipse cx="53" cy="57" rx="7" ry="2.8" transform="rotate(18 53 57)" fill="#133322" />
    </g>
    {/* bandolier with cowries */}
    <path d="M19 48 L45 64" stroke="#5b3a22" strokeWidth="3.4" />
    <g fill="#f1e6c8">
      <ellipse cx="25" cy="52" rx="1.5" ry="1" transform="rotate(32 25 52)" />
      <ellipse cx="30" cy="55.4" rx="1.5" ry="1" transform="rotate(32 30 55.4)" />
      <ellipse cx="35" cy="58.8" rx="1.5" ry="1" transform="rotate(32 35 58.8)" />
      <ellipse cx="40" cy="62" rx="1.5" ry="1" transform="rotate(32 40 62)" />
    </g>
    <Face skin="#6b432a" shade="#4a2d1b" gid="ode-skin" />
    {/* stealth hood + twin red robotic hound eye pips */}
    <path d="M19 29 C18 12 27 8 32 8 C37 8 46 12 45 29 C40 22 24 22 19 29Z" fill="#0f291c" stroke="#10b981" strokeWidth="0.9" />
    <circle cx="29" cy="18.5" r="1.4" fill="#ef4444" />
    <circle cx="35" cy="18.5" r="1.4" fill="#ef4444" />
    <path d="M22.4 26.6 Q32 22 41.6 26.6" stroke="#10b981" strokeOpacity="0.45" strokeWidth="1.4" fill="none" />
  </svg>
);

const AlagbedePortrait: React.FC = () => (
  <svg viewBox="0 0 64 64" className="w-full h-full" fill="none">
    <defs>
      <linearGradient id="alag-body" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#f8fafc" />
        <stop offset="1" stopColor="#cbd5e1" />
      </linearGradient>
      <linearGradient id="alag-staff" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset="1" stopColor="#94a3b8" />
      </linearGradient>
    </defs>
    {/* Obatala sacred white robes */}
    <path d="M4 64 C4 50 17 45 32 45 C47 45 60 50 60 64 Z" fill="url(#alag-body)" stroke="#94a3b8" strokeWidth="1" />
    {/* White sash + subtle bluish-black spirit amulet */}
    <path d="M20 48 L32 64 M44 48 L32 64" stroke="#e2e8f0" strokeWidth="2.8" />
    <circle cx="32" cy="57" r="3.4" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.2" />
    {/* White Obatala staff */}
    <path d="M51 35 L51 64" stroke="url(#alag-staff)" strokeWidth="2.6" strokeLinecap="round" />
    <circle cx="51" cy="34" r="3" fill="#fde68a" stroke="#94a3b8" strokeWidth="0.8" />
    <Face skin="#4a2c1c" shade="#2f1a10" gid="alag-skin" />
    {/* beard */}
    <path d="M22.6 32.6 Q23 45 32 46.2 Q41 45 41.4 32.6 Q38.6 40.6 32 40.6 Q25.4 40.6 22.6 32.6Z" fill="#140b07" />
    {/* sacred white Obatala headwrap */}
    <path d="M20.5 24 C20 12 27 8.5 32 8.5 C37 8.5 44 12 43.5 24 Q32 20 20.5 24Z" fill="#f8fafc" stroke="#94a3b8" strokeWidth="0.9" />
    <path d="M22 21 Q32 17.5 42 21" stroke="#cbd5e1" strokeWidth="1.2" fill="none" />
  </svg>
);

const EsoPortrait: React.FC = () => (
  <svg viewBox="0 0 64 64" className="w-full h-full" fill="none">
    <defs>
      <linearGradient id="eso-body" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#26407a" />
        <stop offset="1" stopColor="#101c40" />
      </linearGradient>
    </defs>
    <path d="M8 64 C8 52 19 46 32 46 C45 46 56 52 56 64 Z" fill="url(#eso-body)" stroke="#0a1230" strokeWidth="1" />
    {/* white collar */}
    <path d="M23.4 46 Q32 53 40.6 46 L40.6 49.6 Q32 56.4 23.4 49.6Z" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="0.6" />
    {/* Royal coral red bead necklace (Ileke / Iyun) */}
    <g fill="#dc2626" stroke="#7f1d1d" strokeWidth="0.4">
      <circle cx="22" cy="49" r="2.2" />
      <circle cx="25.5" cy="53" r="2.3" />
      <circle cx="29.5" cy="55.6" r="2.4" />
      <circle cx="34.5" cy="55.6" r="2.4" />
      <circle cx="38.5" cy="53" r="2.3" />
      <circle cx="42" cy="49" r="2.2" />
    </g>
    <Face skin="#7a4a30" shade="#523020" gid="eso-skin" />
    {/* fila cap folded to one side with coral trim */}
    <path d="M21.6 26 C20.6 12 34 7 43 13 C48 17 46.6 24 43.6 26.6 C38.6 22.4 27 22.2 21.6 26Z" fill="#1e3a8a" stroke="#0a1230" strokeWidth="0.8" />
    <path d="M40 12.8 C47 13 51 20 47.6 28.4 C46 24.4 43.6 20.2 40.6 18Z" fill="#2d4fb0" stroke="#0a1230" strokeWidth="0.6" />
    <path d="M24 21 Q32 17.4 41 20" stroke="#dc2626" strokeWidth="1.4" fill="none" />
  </svg>
);

const OmoOyaPortrait: React.FC = () => (
  <svg viewBox="0 0 64 64" className="w-full h-full" fill="none">
    <defs>
      <linearGradient id="oya-body" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#b45309" />
        <stop offset="1" stopColor="#451a03" />
      </linearGradient>
    </defs>
    {/* spotted leopard pelt cloak */}
    <path d="M6 64 C6 51 18 45 32 45 C46 45 58 51 58 64 Z" fill="url(#oya-body)" stroke="#291509" strokeWidth="1" />
    <path d="M8 64 C10 51 17 46 25 46 L23 64 Z" fill="#f59e0b" />
    <path d="M56 64 C54 51 47 46 39 46 L41 64 Z" fill="#f59e0b" />
    {/* leopard spots */}
    <g fill="#291509">
      <circle cx="15" cy="54" r="2.2" />
      <circle cx="19" cy="60" r="1.9" />
      <circle cx="12" cy="61" r="1.7" />
      <circle cx="49" cy="54" r="2.2" />
      <circle cx="45" cy="60" r="1.9" />
      <circle cx="52" cy="61" r="1.7" />
    </g>
    <Face skin="#7a4a30" shade="#4a2c1c" gid="oya-skin" />
    {/* warrior headband in leopard gold */}
    <path d="M21.4 22.5 Q32 18 42.6 22.5 L42.6 26 Q32 21.5 21.4 26Z" fill="#f59e0b" stroke="#291509" strokeWidth="0.6" />
    <circle cx="27" cy="22.8" r="1.1" fill="#291509" />
    <circle cx="32" cy="21.8" r="1.2" fill="#291509" />
    <circle cx="37" cy="22.8" r="1.1" fill="#291509" />
  </svg>
);

export const CharacterAvatar: React.FC<CharacterAvatarProps> = ({
  heroId = 'assault',
  size = 'md',
  callsign,
  className = '',
  showBadge = false,
}) => {
  const arch = resolveArchetype((heroId || 'assault').toString().toLowerCase());

  // Accent colours match HERO_DEFINITIONS so the HUD, portraits and in-game sprites agree.
  const operative = {
    ode: {
      title: 'Oyeku Okanran · Shadow Hound Sniper',
      accentColor: '#10b981',
      bgGradient: 'from-emerald-950 via-slate-900 to-[#050b14]',
      borderColor: 'border-emerald-500/50',
      glow: 'rgba(16, 185, 129, 0.4)',
      portrait: <OdePortrait />,
    },
    alagbede: {
      title: 'Jakiti Jagun · Obatala & Dark Spirit Warden',
      accentColor: '#ef4444',
      bgGradient: 'from-red-950 via-slate-900 to-[#140505]',
      borderColor: 'border-red-500/50',
      glow: 'rgba(239, 68, 68, 0.4)',
      portrait: <AlagbedePortrait />,
    },
    eso: {
      title: 'Sunday Dagboru · Royal Bead Commander',
      accentColor: '#38bdf8',
      bgGradient: 'from-sky-950 via-slate-900 to-[#050b14]',
      borderColor: 'border-sky-500/50',
      glow: 'rgba(56, 189, 248, 0.4)',
      portrait: <EsoPortrait />,
    },
    omooya: {
      title: 'Akanji Ekun · Leopard Pelt Marksman',
      accentColor: '#f59e0b',
      bgGradient: 'from-amber-950 via-slate-900 to-[#140a05]',
      borderColor: 'border-amber-500/50',
      glow: 'rgba(245, 158, 11, 0.4)',
      portrait: <OmoOyaPortrait />,
    },
  }[arch];

  const sizeClass = SIZE_MAP[size] || SIZE_MAP.md;

  return (
    <div
      className={`relative rounded-xl border bg-gradient-to-b ${operative.bgGradient} ${operative.borderColor} overflow-hidden shrink-0 flex items-center justify-center select-none shadow-md ${sizeClass} ${className}`}
      style={{ boxShadow: `0 0 10px ${operative.glow}` }}
      title={callsign ? `${callsign} (${operative.title})` : operative.title}
    >
      {/* Soft top light so the bust reads as lit from above */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(255,255,255,0.14),transparent_65%)] pointer-events-none" />

      <div className="relative z-10 w-full h-full flex items-end justify-center">{operative.portrait}</div>

      {showBadge && (
        <span
          className="absolute bottom-0 right-0 w-2 h-2 rounded-tl border-t border-l border-slate-900"
          style={{ backgroundColor: operative.accentColor }}
        />
      )}
    </div>
  );
};