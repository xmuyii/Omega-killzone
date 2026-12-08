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
        <stop offset="0" stopColor="#2f4d38" />
        <stop offset="1" stopColor="#12231a" />
      </linearGradient>
    </defs>
    {/* tunic */}
    <path d="M8 64 C8 52 19 46 32 46 C45 46 56 52 56 64 Z" fill="url(#ode-body)" stroke="#0b1710" strokeWidth="1" />
    {/* leaf mantle */}
    <g fill="#3f7a47" stroke="#16301f" strokeWidth="0.6">
      <ellipse cx="14" cy="52" rx="7" ry="2.8" transform="rotate(-28 14 52)" />
      <ellipse cx="11" cy="57" rx="7" ry="2.8" transform="rotate(-18 11 57)" fill="#2f5d3a" />
      <ellipse cx="50" cy="52" rx="7" ry="2.8" transform="rotate(28 50 52)" />
      <ellipse cx="53" cy="57" rx="7" ry="2.8" transform="rotate(18 53 57)" fill="#2f5d3a" />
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
    {/* abeti aja cap with dog-ear flaps */}
    <path d="M21.4 25 L19.2 36 Q22 38.4 24.2 34 L24.4 25Z" fill="#16301f" stroke="#0b1710" strokeWidth="0.6" />
    <path d="M42.6 25 L44.8 36 Q42 38.4 39.8 34 L39.6 25Z" fill="#16301f" stroke="#0b1710" strokeWidth="0.6" />
    <path d="M21 26 C20 13 27 9.5 32 9.5 C37 9.5 44 13 43 26 C39 21.6 25 21.6 21 26Z" fill="#1f3d2b" stroke="#0b1710" strokeWidth="0.8" />
    <path d="M24 19.4 Q32 15.6 40 19.4" stroke="#c8923a" strokeWidth="1.1" fill="none" />
    <circle cx="32" cy="15.6" r="1.3" fill="#c8923a" />
    <path d="M22.4 26.6 Q32 22 41.6 26.6" stroke="#000" strokeOpacity="0.3" strokeWidth="1.8" fill="none" />
  </svg>
);

const AlagbedePortrait: React.FC = () => (
  <svg viewBox="0 0 64 64" className="w-full h-full" fill="none">
    <defs>
      <linearGradient id="alag-body" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#4a3526" />
        <stop offset="1" stopColor="#1f140d" />
      </linearGradient>
      <radialGradient id="alag-iron" cx="35%" cy="30%" r="80%">
        <stop offset="0" stopColor="#9ca3af" />
        <stop offset="1" stopColor="#3b3f48" />
      </radialGradient>
    </defs>
    {/* leather vest, bare chest */}
    <path d="M4 64 C4 50 17 45 32 45 C47 45 60 50 60 64 Z" fill="url(#alag-body)" stroke="#120a06" strokeWidth="1" />
    <path d="M25 46 L32 57 L39 46 Z" fill="#4a2c1c" />
    <path d="M20 48 L28 64 M44 48 L36 64" stroke="#1a110b" strokeWidth="2.6" />
    {/* iron pauldrons, forge-red rims, rivets */}
    {[13, 51].map((cx) => (
      <g key={cx}>
        <circle cx={cx} cy="53" r="8" fill="url(#alag-iron)" stroke="#ef4444" strokeOpacity="0.85" strokeWidth="1.4" />
        <g fill="#e5e7eb">
          <circle cx={cx - 4} cy="49.5" r="0.8" />
          <circle cx={cx + 4} cy="49.5" r="0.8" />
          <circle cx={cx - 4} cy="56.5" r="0.8" />
          <circle cx={cx + 4} cy="56.5" r="0.8" />
        </g>
      </g>
    ))}
    <Face skin="#4a2c1c" shade="#2f1a10" gid="alag-skin" />
    {/* beard */}
    <path d="M22.6 32.6 Q23 45 32 46.2 Q41 45 41.4 32.6 Q38.6 40.6 32 40.6 Q25.4 40.6 22.6 32.6Z" fill="#140b07" />
    <path d="M29 38.8 Q32 40 35 38.8" stroke="#4a2c1c" strokeWidth="0.9" fill="none" strokeLinecap="round" />
    {/* red and black headband */}
    <path d="M21.6 22.6 Q32 18 42.4 22.6 L42.4 26.4 Q32 21.8 21.6 26.4Z" fill="#b91c1c" />
    <path d="M21.6 24.6 Q32 20 42.4 24.6" stroke="#0f0f12" strokeWidth="1.2" fill="none" />
    <path d="M21.6 24.4 L16.6 28 M21.8 25.8 L17.4 31" stroke="#b91c1c" strokeWidth="1.8" strokeLinecap="round" />
    {/* soot smudge and forge glow */}
    <ellipse cx="38.6" cy="32" rx="2.6" ry="1.4" fill="#000" fillOpacity="0.28" />
  </svg>
);

const EsoPortrait: React.FC = () => (
  <svg viewBox="0 0 64 64" className="w-full h-full" fill="none">
    <defs>
      <linearGradient id="eso-body" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#26407a" />
        <stop offset="1" stopColor="#101c40" />
      </linearGradient>
      <clipPath id="eso-clip">
        <path d="M8 64 C8 52 19 46 32 46 C45 46 56 52 56 64 Z" />
      </clipPath>
    </defs>
    <path d="M8 64 C8 52 19 46 32 46 C45 46 56 52 56 64 Z" fill="url(#eso-body)" stroke="#0a1230" strokeWidth="1" />
    {/* aso-oke strips */}
    <g clipPath="url(#eso-clip)">
      {[11, 17, 23, 41, 47, 53].map((x, i) => (
        <rect key={x} x={x} y="46" width="2.2" height="20" fill={i % 3 === 1 ? '#f1f5f9' : i % 3 === 2 ? '#be123c' : '#38bdf8'} fillOpacity="0.7" />
      ))}
    </g>
    {/* white collar */}
    <path d="M23.4 46 Q32 53 40.6 46 L40.6 49.6 Q32 56.4 23.4 49.6Z" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="0.6" />
    {/* oshe, the double-headed axe, as a chest emblem */}
    <g transform="translate(32 59)">
      <path d="M0 -4 L0 4" stroke="#e7c27a" strokeWidth="1" strokeLinecap="round" />
      <path d="M0 -2.6 L-4 -4.2 L-3.4 0.2Z" fill="#e7c27a" />
      <path d="M0 -2.6 L4 -4.2 L3.4 0.2Z" fill="#e7c27a" />
    </g>
    <Face skin="#7a4a30" shade="#523020" gid="eso-skin" />
    {/* fila cap, folded to one side */}
    <path d="M21.6 26 C20.6 12 34 7 43 13 C48 17 46.6 24 43.6 26.6 C38.6 22.4 27 22.2 21.6 26Z" fill="#1e3a8a" stroke="#0a1230" strokeWidth="0.8" />
    <path d="M40 12.8 C47 13 51 20 47.6 28.4 C46 24.4 43.6 20.2 40.6 18Z" fill="#2d4fb0" stroke="#0a1230" strokeWidth="0.6" />
    <path d="M24 21 Q32 17.4 41 20" stroke="#38bdf8" strokeWidth="1.1" fill="none" />
    <path d="M22.4 26.8 Q32 22.4 42 26.4" stroke="#000" strokeOpacity="0.3" strokeWidth="1.8" fill="none" />
  </svg>
);

const OmoOyaPortrait: React.FC = () => (
  <svg viewBox="0 0 64 64" className="w-full h-full" fill="none">
    <defs>
      <linearGradient id="oya-body" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#6b1a2e" />
        <stop offset="1" stopColor="#2b0716" />
      </linearGradient>
      <linearGradient id="oya-amber" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#fbbf24" />
        <stop offset="1" stopColor="#92560a" />
      </linearGradient>
      <radialGradient id="oya-gele" cx="30%" cy="25%" r="85%">
        <stop offset="0" stopColor="#be185d" />
        <stop offset="1" stopColor="#4c1d95" />
      </radialGradient>
    </defs>
    {/* wrapper over the shoulders */}
    <path d="M8 64 C8 52 19 46 32 46 C45 46 56 52 56 64 Z" fill="url(#oya-body)" stroke="#1a040c" strokeWidth="1" />
    <path d="M14 52 Q24 56 34 52 M12 58 Q24 62 38 57 M42 52 Q48 54 52 52" stroke="#000" strokeOpacity="0.3" strokeWidth="0.9" fill="none" />
    {/* amber collar */}
    <path d="M22.4 46 Q32 55 41.6 46 L41.6 49.8 Q32 59 22.4 49.8Z" fill="url(#oya-amber)" stroke="#2b1204" strokeWidth="0.7" />
    {/* buffalo-horn crescents at the shoulders */}
    <path d="M10 54 Q8 47 15 45" stroke="#f5e6c8" strokeWidth="2.2" strokeLinecap="round" fill="none" />
    <path d="M54 54 Q56 47 49 45" stroke="#f5e6c8" strokeWidth="2.2" strokeLinecap="round" fill="none" />
    <Face skin="#8a5636" shade="#5b3822" gid="oya-skin" />
    {/* gold earrings */}
    <circle cx="21.8" cy="33.6" r="1.4" fill="#fbbf24" />
    <circle cx="42.2" cy="33.6" r="1.4" fill="#fbbf24" />
    <path d="M28.8 38.1 Q32 40 35.2 38.1 Q32 39.1 28.8 38.1Z" fill="#9f1239" />
    {/* gele */}
    <path d="M12 12 C8 7 11 1.5 19 4 L23 10Z" fill="#4c1d95" stroke="#2a0e55" strokeWidth="0.6" />
    <path d="M16 25 C13 9 25 3 32 3 C39 3 51 9 48 25 C44 19 20 19 16 25Z" fill="url(#oya-gele)" stroke="#2a0e55" strokeWidth="0.8" />
    <path d="M18 18 Q32 8 46 18 M19 22 Q32 13 45 22 M23 12 Q32 7 41 12" stroke="#000" strokeOpacity="0.28" strokeWidth="0.9" fill="none" />
    <path d="M16.6 24.4 C21 20 43 20 47.4 24.4" stroke="#f59e0b" strokeWidth="1" fill="none" />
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
      title: 'Ọdẹ, the Hunter',
      accentColor: '#10b981',
      bgGradient: 'from-emerald-950 via-slate-900 to-[#050b14]',
      borderColor: 'border-emerald-500/50',
      glow: 'rgba(16, 185, 129, 0.4)',
      portrait: <OdePortrait />,
    },
    alagbede: {
      title: 'Alágbẹ̀dẹ, the Blacksmith',
      accentColor: '#ef4444',
      bgGradient: 'from-red-950 via-slate-900 to-[#140505]',
      borderColor: 'border-red-500/50',
      glow: 'rgba(239, 68, 68, 0.4)',
      portrait: <AlagbedePortrait />,
    },
    eso: {
      title: 'Eṣo, Imperial Cavalry',
      accentColor: '#38bdf8',
      bgGradient: 'from-sky-950 via-slate-900 to-[#050b14]',
      borderColor: 'border-sky-500/50',
      glow: 'rgba(56, 189, 248, 0.4)',
      portrait: <EsoPortrait />,
    },
    omooya: {
      title: 'Ọmọ Ọya, Child of the Storm',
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