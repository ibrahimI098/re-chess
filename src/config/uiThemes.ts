import type { AmbientMoodId, BoardThemeId, UiThemeId } from '../types/game'

export type UiPaperTexture = 'linen' | 'blossom-paper' | 'none'

export interface UiThemeConfig {
  id: UiThemeId
  name: string
  tagline: string
  psychologyNote: string
  mode: 'light' | 'dark'
  previewBg: string
  previewCard: string
  previewAccent: string
  previewText: string
  suggestedBoard: BoardThemeId
  paperTexture: UiPaperTexture
  suggestedMood: AmbientMoodId
}

/**
 * Six researched UI themes grounded in chess & cozy puzzle UX color psychology:
 * - Warm analog daylight themes avoid sterile #FFFFFF to mimic tabletop books & sunlit cafés.
 * - Calming forest, hearth-espresso, and nordic-slate dark modes avoid harsh #000000 halation.
 */
export const UI_THEMES: UiThemeConfig[] = [
  {
    id: 'classic-club',
    name: 'Classic Club',
    tagline: 'Tournament Charcoal · Olive',
    psychologyNote:
      'Traditional online chess studio feel with familiar tournament-green controls.',
    mode: 'dark',
    previewBg: '#23211e',
    previewCard: '#2c2926',
    previewAccent: '#81b64c',
    previewText: '#f5f5f4',
    suggestedBoard: 'emerald-club',
    paperTexture: 'none',
    suggestedMood: 'library-study',
  },
  {
    id: 'sunlit-cafe',
    name: 'Sunlit Café',
    tagline: 'Warm Parchment · Daylight',
    psychologyNote:
      'Buttery oat-parchment and botanical sage evoke a sunlit tabletop café, lowering intimidation for newcomers.',
    mode: 'light',
    previewBg: '#f5efe4',
    previewCard: '#fffdf9',
    previewAccent: '#2f7d58',
    previewText: '#231d18',
    suggestedBoard: 'classic-walnut',
    paperTexture: 'linen',
    suggestedMood: 'open-meadow',
  },
  {
    id: 'emerald-lounge',
    name: 'Botanical Lounge',
    tagline: 'Calm Forest · Low Eye Strain',
    psychologyNote:
      'Soft forest greens require minimal ocular focal adjustment, keeping focus calm during long sessions.',
    mode: 'dark',
    previewBg: '#131d18',
    previewCard: '#1b2922',
    previewAccent: '#43a668',
    previewText: '#edf6f0',
    suggestedBoard: 'emerald-club',
    paperTexture: 'none',
    suggestedMood: 'night-forest',
  },
  {
    id: 'walnut-hearth',
    name: 'Walnut Study',
    tagline: 'Cozy Espresso · Warm Amber',
    psychologyNote:
      'Warm cocoa-wood shadows and honey-amber lamp accents create a relaxing evening sanctuary.',
    mode: 'dark',
    previewBg: '#1d1714',
    previewCard: '#28201c',
    previewAccent: '#cf7d32',
    previewText: '#f7efe6',
    suggestedBoard: 'royal-mahogany',
    paperTexture: 'none',
    suggestedMood: 'cozy-fireplace',
  },
  {
    id: 'nordic-slate',
    name: 'Nordic Twilight',
    tagline: 'Crisp Indigo · Analytical',
    psychologyNote:
      'Cool twilight slates and sky-blue accents promote clear, objective tactical calculation.',
    mode: 'dark',
    previewBg: '#101725',
    previewCard: '#192336',
    previewAccent: '#3b82f6',
    previewText: '#f1f5f9',
    suggestedBoard: 'frost-marble',
    paperTexture: 'none',
    suggestedMood: 'mountain-wind',
  },
  {
    id: 'sakura-daylight',
    name: 'Sakura Studio',
    tagline: 'Blossom Cream · Playful Light',
    psychologyNote:
      'Soft blossom-linen surfaces and dusty berry accents make puzzle-solving cheerful and approachable.',
    mode: 'light',
    previewBg: '#fcf5f6',
    previewCard: '#ffffff',
    previewAccent: '#c4456f',
    previewText: '#2b1d24',
    suggestedBoard: 'sakura-garden',
    paperTexture: 'blossom-paper',
    suggestedMood: 'zen-fountain',
  },
]

export function getUiTheme(id?: string): UiThemeConfig {
  return UI_THEMES.find((t) => t.id === id) ?? UI_THEMES[0]
}
