import { useId } from 'react'
import {
  CHARACTERS,
  type CharacterExpression,
  type CharacterId,
} from '../data/characters'

export interface CharacterPortraitProps {
  characterId: CharacterId
  expression?: CharacterExpression
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-9 h-9',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
}

interface PortraitPalette {
  skin: string
  skinShadow: string
  hair: string
  hairAccent?: string
  outfit: string
  outfitTrim: string
  eye: string
  cheek: string
}

const PALETTES: Record<CharacterId, PortraitPalette> = {
  clara: {
    skin: '#f2c8a4',
    skinShadow: '#dfa87f',
    hair: '#5c3828',
    outfit: '#5a7352',
    outfitTrim: '#d98a5b',
    eye: '#2d1e17',
    cheek: '#e58e73',
  },
  'coach-daniel': {
    skin: '#ecc29f',
    skinShadow: '#d4a37d',
    hair: '#4a3222',
    hairAccent: '#6b4a33',
    outfit: '#3e5c39',
    outfitTrim: '#facc15',
    eye: '#261b14',
    cheek: '#df8c74',
  },
  mateo: {
    skin: '#dca578',
    skinShadow: '#bf875a',
    hair: '#2b201b',
    outfit: '#4f6d4a',
    outfitTrim: '#eab308',
    eye: '#231914',
    cheek: '#cf7d5c',
  },
  nadia: {
    skin: '#e7be9c',
    skinShadow: '#cda07d',
    hair: '#262430',
    outfit: '#334e68',
    outfitTrim: '#93c5fd',
    eye: '#1c222e',
    cheek: '#dc8d7e',
  },
  arthur: {
    skin: '#f0ccb0',
    skinShadow: '#d9ad8b',
    hair: '#78716c',
    hairAccent: '#d6d3d1',
    outfit: '#5c4636',
    outfitTrim: '#d4a359',
    eye: '#2b2420',
    cheek: '#df947d',
  },
  sora: {
    skin: '#f4d5be',
    skinShadow: '#dbb598',
    hair: '#1e1b2e',
    hairAccent: '#a78bfa',
    outfit: '#2d283e',
    outfitTrim: '#a78bfa',
    eye: '#1c172b',
    cheek: '#e2949c',
  },
  elena: {
    skin: '#f6d6c1',
    skinShadow: '#ddb79e',
    hair: '#8a3b2c',
    outfit: '#4c2639',
    outfitTrim: '#f4a5be',
    eye: '#2e1b22',
    cheek: '#e48d9a',
  },
  viktor: {
    skin: '#ebc09d',
    skinShadow: '#d09f7a',
    hair: '#3a221d',
    hairAccent: '#f97316',
    outfit: '#3b2422',
    outfitTrim: '#f97316',
    eye: '#261714',
    cheek: '#e28168',
  },
  'grand-architect': {
    skin: '#e6c6a8',
    skinShadow: '#c9a484',
    hair: '#e7e5e4',
    hairAccent: '#facc15',
    outfit: '#1f1c18',
    outfitTrim: '#facc15',
    eye: '#262118',
    cheek: '#d49a79',
  },
  'master-kenji': {
    skin: '#e8c19e',
    skinShadow: '#cda07a',
    hair: '#d6d3d1',
    outfit: '#425244',
    outfitTrim: '#a3d160',
    eye: '#262320',
    cheek: '#db937c',
  },
  'gm-mark': {
    skin: '#e2b591',
    skinShadow: '#c7956f',
    hair: '#222026',
    hairAccent: '#475569',
    outfit: '#262f3b',
    outfitTrim: '#34d399',
    eye: '#1a1b22',
    cheek: '#d2866e',
  },
  sam: {
    skin: '#f5cfb0',
    skinShadow: '#ddb18e',
    hair: '#a65a34',
    outfit: '#3b6a8c',
    outfitTrim: '#bae6fd',
    eye: '#2a1f18',
    cheek: '#ea937a',
  },
  'inspector-noir': {
    skin: '#e4bfa0',
    skinShadow: '#c79f7f',
    hair: '#292524',
    outfit: '#343a40',
    outfitTrim: '#38bdf8',
    eye: '#1c1f24',
    cheek: '#d18b73',
  },
  bolt: {
    skin: '#c98a5b',
    skinShadow: '#aa6c3f',
    hair: '#1e1b22',
    hairAccent: '#38bdf8',
    outfit: '#1d4f73',
    outfitTrim: '#38bdf8',
    eye: '#17151a',
    cheek: '#ba6c50',
  },
  tempo: {
    skin: '#ecc5a2',
    skinShadow: '#cfa580',
    hair: '#2b2826',
    outfit: '#264f4d',
    outfitTrim: '#fbbf24',
    eye: '#1f1d1b',
    cheek: '#de8e76',
  },
  vesper: {
    skin: '#f2d0be',
    skinShadow: '#d7af9b',
    hair: '#2d1a29',
    hairAccent: '#f43f5e',
    outfit: '#3b1d2e',
    outfitTrim: '#f43f5e',
    eye: '#23131f',
    cheek: '#e68499',
  },
}

function renderEyesAndMouth(
  id: CharacterId,
  palette: PortraitPalette,
  expression: CharacterExpression
) {
  const isCheering = expression === 'cheering'
  const isImpressed = expression === 'impressed'
  const isSmirk = id === 'vesper' || id === 'viktor' || id === 'bolt'
  const isCalm = id === 'master-kenji' || id === 'grand-architect' || id === 'nadia'

  return (
    <g>
      {/* Eyebrows */}
      {isImpressed ? (
        <>
          <path
            d="M23 27 Q26 24.5 29 26.5"
            fill="none"
            stroke={palette.hair}
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <path
            d="M35 26.5 Q38 24.5 41 27"
            fill="none"
            stroke={palette.hair}
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <path
            d="M23.5 27.5 Q26.2 26.3 29 27.3"
            fill="none"
            stroke={palette.hair}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M35 27.3 Q37.8 26.3 40.5 27.5"
            fill="none"
            stroke={palette.hair}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </>
      )}

      {/* Eyes */}
      {isCheering ? (
        <>
          <path
            d="M24 31.5 Q26.5 28.8 29 31.5"
            fill="none"
            stroke={palette.eye}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M35 31.5 Q37.5 28.8 40 31.5"
            fill="none"
            stroke={palette.eye}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <circle cx="26.5" cy="31" r={isImpressed ? 2.1 : 1.85} fill={palette.eye} />
          <circle cx="37.5" cy="31" r={isImpressed ? 2.1 : 1.85} fill={palette.eye} />
          <circle cx="27.2" cy="30.2" r="0.65" fill="#ffffff" />
          <circle cx="38.2" cy="30.2" r="0.65" fill="#ffffff" />
        </>
      )}

      {/* Subtle warm cheeks */}
      <ellipse cx="22.8" cy="34.5" rx="2.3" ry="1.2" fill={palette.cheek} opacity="0.34" />
      <ellipse cx="41.2" cy="34.5" rx="2.3" ry="1.2" fill={palette.cheek} opacity="0.34" />

      {/* Mouth */}
      {isCheering ? (
        <path
          d="M27.5 36.8 Q32 42 36.5 36.8 Z"
          fill="#8c3b3b"
          stroke={palette.eye}
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      ) : isImpressed ? (
        <path
          d="M28.5 37.5 Q32 40.8 35.5 37.5"
          fill="none"
          stroke={palette.eye}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      ) : isSmirk ? (
        <path
          d="M28.5 38 Q32.5 39.2 36.5 36.4"
          fill="none"
          stroke={palette.eye}
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      ) : isCalm ? (
        <path
          d="M29 37.8 Q32 39.4 35 37.8"
          fill="none"
          stroke={palette.eye}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      ) : (
        <path
          d="M28 37.2 Q32 40.2 36 37.2"
          fill="none"
          stroke={palette.eye}
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      )}
    </g>
  )
}

function renderHairBack(id: CharacterId, palette: PortraitPalette) {
  switch (id) {
    case 'clara':
      return <path d="M17 33 Q16 14 32 13 Q48 14 47 33 Q47 41 42 42 L22 42 Q17 41 17 33 Z" fill={palette.hair} />
    case 'nadia':
      return (
        <g fill={palette.hair}>
          <path d="M17 32 Q17 13 32 13 Q47 13 47 32 Z" />
          <circle cx="19" cy="40" r="4" />
          <circle cx="45" cy="40" r="4" />
        </g>
      )
    case 'elena':
      return (
        <g fill={palette.hair}>
          <circle cx="32" cy="11" r="6.5" />
          <path d="M18 30 Q18 14 32 14 Q46 14 46 30 Z" />
          <line x1="25" y1="9" x2="40" y2="12" stroke="#facc15" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      )
    case 'sora':
      return <path d="M17 34 Q16 13 32 12 Q48 13 47 35 L43 43 L21 40 Z" fill={palette.hair} />
    case 'grand-architect':
      return <path d="M17 36 Q16 14 32 13 Q48 14 47 36 L44 45 L20 45 Z" fill={palette.hair} />
    default:
      return null
  }
}

function renderHairFrontAndAccessories(id: CharacterId, palette: PortraitPalette) {
  switch (id) {
    case 'clara':
      return (
        <g>
          {/* Soft bob bangs */}
          <path d="M19 28 Q22 16 32 16 Q42 16 45 28 Q39 21 32 22 Q25 21 19 28 Z" fill={palette.hair} />
          {/* Cozy café scarf */}
          <path d="M21 44 Q32 50 43 44 L45 52 Q32 56 19 52 Z" fill={palette.outfitTrim} />
          <path d="M35 49 L41 59 L34 59 L31 49 Z" fill={palette.outfitTrim} opacity="0.88" />
        </g>
      )

    case 'coach-daniel':
      return (
        <g>
          {/* Neat short warm-brown hair with subtle side part */}
          <path d="M19.5 28 Q19 14.5 32 14 Q45 14.5 44.5 28 Q41 20.5 34.5 19.5 Q27.5 19 22 23.5 Q20.5 25.5 19.5 28 Z" fill={palette.hair} />
          <path d="M25 17.5 Q32 16 38.5 18.5" fill="none" stroke={palette.hairAccent} strokeWidth="1.4" strokeLinecap="round" opacity="0.85" />
          {/* Cozy academy cardigan over warm cream collar */}
          <polygon points="27,44.5 32,53 37,44.5" fill="#f5efe6" />
          <path d="M25 45 L32 54.5 L39 45" fill="none" stroke="#2d4429" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="32" cy="58" r="1.2" fill="#d6d3d1" />
          {/* Gold academy lapel pin */}
          <g transform="translate(37.5 49.5)">
            <polygon points="0,3 4.5,0.5 9,3 4.5,5.5" fill="#facc15" stroke="#a16207" strokeWidth="0.6" />
            <rect x="3.8" y="4.8" width="1.4" height="2.8" fill="#fde047" />
          </g>
        </g>
      )

    case 'mateo':
      return (
        <g>
          {/* Wavy park hair */}
          <path d="M19 29 Q18 15 32 14 Q45 14 45 28 Q41 21 35 21 Q30 22 25 20 Q22 23 19 29 Z" fill={palette.hair} />
          {/* Neckerchief */}
          <polygon points="24,45 40,45 32,53" fill={palette.outfitTrim} />
        </g>
      )

    case 'nadia':
      return (
        <g>
          <path d="M19 28 Q20 15 32 15 Q44 15 45 28 Q39 22 32 21 Q25 22 19 28 Z" fill={palette.hair} />
          {/* Fortress collar + rook clasp */}
          <path d="M20 46 L27 52 L37 52 L44 46" fill="none" stroke={palette.outfitTrim} strokeWidth="2.2" strokeLinecap="round" />
          <rect x="29.5" y="48.5" width="5" height="5" rx="0.8" fill={palette.outfitTrim} />
        </g>
      )

    case 'arthur':
      return (
        <g>
          {/* Side-part silver hair */}
          <path d="M19 28 Q19 14 33 14 Q45 15 45 28 Q40 21 31 20 Q24 20 19 28 Z" fill={palette.hair} />
          <path d="M23 18 Q31 16 39 19" fill="none" stroke={palette.hairAccent} strokeWidth="1.8" strokeLinecap="round" />
          {/* Club bow tie */}
          <polygon points="26,48 32,51 26,54" fill={palette.outfitTrim} />
          <polygon points="38,48 32,51 38,54" fill={palette.outfitTrim} />
          <circle cx="32" cy="51" r="1.7" fill="#fef3c7" />
        </g>
      )

    case 'sora':
      return (
        <g>
          {/* Asymmetrical swept bangs + violet highlight */}
          <path d="M19 29 Q20 14 33 14 Q45 15 45 28 Q38 20 27 24 Z" fill={palette.hair} />
          <path d="M24 22 Q30 18 35 20" fill="none" stroke={palette.hairAccent} strokeWidth="1.8" strokeLinecap="round" />
          {/* High collar */}
          <path d="M20 47 L26 44 L32 51 L38 44 L44 47" fill="none" stroke={palette.outfitTrim} strokeWidth="2.2" strokeLinejoin="round" />
        </g>
      )

    case 'elena':
      return (
        <g>
          <path d="M20 27 Q23 16 32 16 Q41 16 44 27 Q37 21 32 21 Q27 21 20 27 Z" fill={palette.hair} />
          {/* Stylish spectacles */}
          <rect x="22" y="28.3" width="8.5" height="5.4" rx="2.2" fill="none" stroke="#facc15" strokeWidth="1.4" />
          <rect x="33.5" y="28.3" width="8.5" height="5.4" rx="2.2" fill="none" stroke="#facc15" strokeWidth="1.4" />
          <line x1="30.5" y1="30.8" x2="33.5" y2="30.8" stroke="#facc15" strokeWidth="1.4" />
        </g>
      )

    case 'viktor':
      return (
        <g>
          {/* Windswept bold hair */}
          <path d="M18 28 Q17 13 28 12 L33 15 L40 11 Q47 16 45 28 Q39 20 31 20 Q24 21 18 28 Z" fill={palette.hair} />
          <path d="M29 14 L36 16" stroke={palette.hairAccent} strokeWidth="1.8" strokeLinecap="round" />
          {/* Flame gambit lapel pin */}
          <path d="M39 50 Q42 46 43 50 Q44 53 41 54 Q38 53 39 50 Z" fill="#f97316" />
          <circle cx="41" cy="51.5" r="1.1" fill="#fef08a" />
        </g>
      )

    case 'grand-architect':
      return (
        <g>
          {/* Silver hair + subtle beard */}
          <path d="M19 28 Q20 16 32 16 Q44 16 45 28 Q38 22 32 22 Q26 22 19 28 Z" fill={palette.hair} />
          <path d="M23 38 Q32 46 41 38 Q38 44 32 45 Q26 44 23 38 Z" fill={palette.hair} opacity="0.92" />
          {/* Golden architectural crown */}
          <polygon
            points="21,18 23,10 28,14.5 32,8 36,14.5 41,10 43,18"
            fill="#facc15"
            stroke="#92400e"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="14" r="1.4" fill="#fffbeb" />
        </g>
      )

    case 'master-kenji':
      return (
        <g>
          {/* Serene silver hair + neat sage beard */}
          <path d="M19 28 Q20 15 32 15 Q44 15 45 28 Q39 20 32 20 Q25 20 19 28 Z" fill={palette.hair} />
          <path d="M24 38.5 Q32 45.5 40 38.5 Q37 44 32 44.5 Q27 44 24 38.5 Z" fill={palette.hair} />
          {/* Round tortoise-shell glasses */}
          <circle cx="26.5" cy="31" r="4.3" fill="none" stroke="#c08457" strokeWidth="1.5" />
          <circle cx="37.5" cy="31" r="4.3" fill="none" stroke="#c08457" strokeWidth="1.5" />
          <line x1="30.8" y1="31" x2="33.2" y2="31" stroke="#c08457" strokeWidth="1.5" />
          {/* Kimono wrap collar + tiny bonsai leaf badge */}
          <path d="M23 45 L34 57 M41 45 L32 54" stroke="#d6d3d1" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="42.5" cy="52" r="3" fill="#2d3b2c" stroke="#a3d160" strokeWidth="1" />
          <path d="M41 52.5 Q42.5 49.8 44 52.5" fill="none" stroke="#a3d160" strokeWidth="1.3" strokeLinecap="round" />
        </g>
      )

    case 'gm-mark':
      return (
        <g>
          {/* Sharp neat short hair with clean side sweep */}
          <path d="M19.5 27.5 Q19 14 31.5 13.5 Q45 14 44.5 27.5 Q41.5 20 35 19 Q27 18.5 22.5 22.5 Q20.5 24.5 19.5 27.5 Z" fill={palette.hair} />
          <path d="M26 16.5 Q33 15 39.5 17.5" fill="none" stroke={palette.hairAccent} strokeWidth="1.4" strokeLinecap="round" opacity="0.7" />
          {/* Crisp dress shirt & sleek tie */}
          <polygon points="27.5,44.5 32,55 36.5,44.5" fill="#eef2f6" />
          <polygon points="30.8,47 33.2,47 32.8,55 32,57 31.2,55" fill="#0f766e" />
          {/* Sharp blazer lapels + glowing emerald lapel pin */}
          <polygon points="22,45 32,58 26,58 19,49.5" fill="#181f28" />
          <polygon points="42,45 32,58 38,58 45,49.5" fill="#181f28" />
          <polygon points="40,49 43,52 40,55 37,52" fill="#34d399" stroke="#ecfdf5" strokeWidth="0.8" />
        </g>
      )

    case 'sam':
      return (
        <g>
          {/* Tousled energetic hair */}
          <path d="M19 29 Q18 15 27 14 L30 11 L35 14 L41 13 Q46 18 45 29 Q39 21 32 22 Q25 21 19 29 Z" fill={palette.hair} />
          {/* Cozy ribbed knit sweater collar */}
          <path d="M22 45 Q32 51 42 45" fill="none" stroke="#bae6fd" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M24 52 Q32 56 40 52" fill="none" stroke="#7dd3fc" strokeWidth="1.5" strokeDasharray="2 2.5" />
        </g>
      )

    case 'inspector-noir':
      return (
        <g>
          {/* Classic tilted noir fedora */}
          <ellipse cx="32" cy="21.5" rx="18" ry="3.8" fill="#1f2428" />
          <path d="M20 21 L23 11 Q32 9 41 11 L44 21 Z" fill="#2b3137" />
          <path d="M21 19.5 Q32 21.5 43 19.5" fill="none" stroke="#f59e0b" strokeWidth="2.2" />
          {/* Upturned trench collar + miniature magnifying glass */}
          <polygon points="18,48 25,42 32,52 24,55" fill="#495057" />
          <polygon points="46,48 39,42 32,52 40,55" fill="#495057" />
          <circle cx="43" cy="52" r="3" fill="#0ea5e9" fillOpacity="0.28" stroke="#fbbf24" strokeWidth="1.4" />
          <line x1="45.2" y1="54.2" x2="47.5" y2="56.5" stroke="#fbbf24" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      )

    case 'bolt':
      return (
        <g>
          {/* Spiky wind-swept hair */}
          <path d="M18 28 L21 15 L27 17 L33 11 L38 16 L45 14 L45 28 Q38 20 31 21 Q24 21 18 28 Z" fill={palette.hair} />
          <path d="M31 15 L36 18" stroke={palette.hairAccent} strokeWidth="1.6" strokeLinecap="round" />
          {/* Racing zip + lightning chevron */}
          <line x1="32" y1="46" x2="32" y2="60" stroke="#bae6fd" strokeWidth="1.6" />
          <polyline points="23,51 27,51 25,55 29,55" fill="none" stroke="#facc15" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )

    case 'tempo':
      return (
        <g>
          <path d="M19 28 Q20 14 32 14 Q44 14 45 28 Q39 20 32 20 Q25 20 19 28 Z" fill={palette.hair} />
          {/* Sleek gold athletic headband */}
          <path d="M19.5 23.5 Q32 20.5 44.5 23.5" fill="none" stroke="#fbbf24" strokeWidth="2.6" strokeLinecap="round" />
          {/* Stopwatch collar badge */}
          <circle cx="32" cy="51.5" r="3.4" fill="#1e293b" stroke="#fbbf24" strokeWidth="1.4" />
          <line x1="32" y1="51.5" x2="32" y2="49.6" stroke="#fbbf24" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="32" y1="51.5" x2="33.8" y2="51.5" stroke="#fbbf24" strokeWidth="1.2" strokeLinecap="round" />
        </g>
      )

    case 'vesper':
      return (
        <g>
          {/* Playful slanted bangs with crimson streak */}
          <path d="M18 29 Q19 14 33 13 Q45 14 46 29 Q40 20 26 24 Z" fill={palette.hair} />
          <path d="M25 22 Q33 17 41 21" fill="none" stroke={palette.hairAccent} strokeWidth="1.8" strokeLinecap="round" />
          {/* Domino/diamond trickster pin */}
          <polygon points="32,48 36,52 32,56 28,52" fill="#f43f5e" stroke="#fecdd3" strokeWidth="0.9" />
          <circle cx="32" cy="52" r="1.2" fill="#fff1f2" />
        </g>
      )
  }
}

export function CharacterPortrait({
  characterId,
  expression = 'neutral',
  size = 'md',
  className = '',
}: CharacterPortraitProps) {
  const uid = useId().replace(/:/g, '')
  const gradId = `rc-bg-${characterId}-${uid}`
  const character = CHARACTERS[characterId]
  const palette = PALETTES[characterId]
  const sizeClass = SIZE_CLASSES[size]

  return (
    <span
      role="img"
      aria-label={`${character.name} — ${character.title}`}
      className={`inline-flex shrink-0 rounded-full overflow-hidden shadow-md ring-2 ${sizeClass} ${className}`}
      style={{
        backgroundColor: character.bgHex,
        borderColor: character.accentHex,
        boxShadow: `0 0 0 1.5px ${character.accentHex}66, 0 4px 12px rgba(0,0,0,0.32)`,
      }}
    >
      <svg
        viewBox="0 0 64 64"
        className="w-full h-full block"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={gradId} cx="50%" cy="32%" r="70%">
            <stop offset="0%" stopColor={character.accentHex} stopOpacity="0.32" />
            <stop offset="100%" stopColor={character.bgHex} stopOpacity="1" />
          </radialGradient>
        </defs>

        {/* Warm tinted studio medallion background */}
        <rect width="64" height="64" fill={`url(#${gradId})`} />

        {/* Soft rim halo */}
        <circle
          cx="32"
          cy="32"
          r="29"
          fill="none"
          stroke={character.accentHex}
          strokeOpacity="0.35"
          strokeWidth="1.5"
        />

        {/* Back hair silhouette */}
        {renderHairBack(characterId, palette)}

        {/* Shoulders / Bust */}
        <path
          d="M11 64 Q13 46 32 45 Q51 46 53 64 Z"
          fill={palette.outfit}
        />

        {/* Neck */}
        <rect x="27.5" y="40" width="9" height="8" rx="3" fill={palette.skinShadow} />

        {/* Ears */}
        <circle cx="19.5" cy="32" r="2.7" fill={palette.skinShadow} />
        <circle cx="44.5" cy="32" r="2.7" fill={palette.skinShadow} />

        {/* Head */}
        <rect
          x="20"
          y="18"
          width="24"
          height="25"
          rx="11.5"
          fill={palette.skin}
        />

        {/* Facial Expression */}
        {renderEyesAndMouth(characterId, palette, expression)}

        {/* Front hair + signature outfit accessories */}
        {renderHairFrontAndAccessories(characterId, palette)}

        {/* Warm celebration sparkles when cheering */}
        {expression === 'cheering' && (
          <g fill="#fde047" opacity="0.9">
            <path d="M11 15 L12.2 12 L13.4 15 L16.4 16.2 L13.4 17.4 L12.2 20.4 L11 17.4 L8 16.2 Z" />
            <circle cx="53" cy="17" r="2" />
          </g>
        )}
      </svg>
    </span>
  )
}
