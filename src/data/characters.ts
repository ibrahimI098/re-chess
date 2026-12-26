export type CharacterId =
  | 'clara'
  | 'mateo'
  | 'nadia'
  | 'arthur'
  | 'sora'
  | 'elena'
  | 'viktor'
  | 'grand-architect'
  | 'coach-clara'
  | 'master-kenji'
  | 'gm-aria'
  | 'sam'
  | 'inspector-noir'
  | 'bolt'
  | 'tempo'
  | 'vesper'

export type CharacterEvent =
  | 'intro'
  | 'onFlowStreak'
  | 'onCloseCall'
  | 'onVictory'
  | 'onDefeat'
  | 'onRivalCounter'
  | 'onEncouragement'

export type CharacterExpression = 'neutral' | 'impressed' | 'cheering'

export type StoryWorldIndex = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

export interface CharacterProfile {
  id: CharacterId
  name: string
  title: string
  role: 'story-rival' | 'mentor' | 'partner' | 'rival' | 'detective'
  worldIndex?: StoryWorldIndex
  eloTag?: string
  accentHex: string
  bgHex: string
  tagline: string
  intro: string
  lines: Record<Exclude<CharacterEvent, 'intro'>, readonly string[]>
}

export const CHARACTERS: Record<CharacterId, CharacterProfile> = {
  // ======================== 8 STORY WORLD RIVALS ========================
  clara: {
    id: 'clara',
    name: 'Clara',
    title: 'Café Regular',
    role: 'story-rival',
    worldIndex: 1,
    eloTag: '550 Elo',
    accentHex: '#d98a5b',
    bgHex: '#33251d',
    tagline: 'Always has a warm mug and a friendly central pawn push ready.',
    intro: 'Pull up a chair! Let’s warm up over the center squares together.',
    lines: {
      onFlowStreak: [
        'Ooh, look at those pieces settling right in!',
        'You’re finding the rhythm already — smooth!',
        'Two in a row! You’re making this look cozy.',
      ],
      onCloseCall: [
        'Only a move or two left — take a breath and spot the clean square.',
        'Cutting it close! One calm step finishes the picture.',
      ],
      onVictory: [
        'Lovely craft! Next cup of coffee is on me.',
        'Every piece landed right where it belongs. Well played!',
        'Clean, calm, and right on target — see you at the next table.',
      ],
      onDefeat: [
        'Close one! Shake it off — the center will still be here on the rematch.',
        'Tricky corner there. Reset the board and let’s run it back.',
      ],
      onRivalCounter: [
        'Mind if I contest this central square for a moment?',
        'Just nudging a piece out to keep things interesting!',
      ],
      onEncouragement: [
        'No rush — the center opens up one quiet move at a time.',
        'Try inviting a Knight or central Pawn into the conversation.',
      ],
    },
  },

  mateo: {
    id: 'mateo',
    name: 'Mateo',
    title: 'Park Tactician',
    role: 'story-rival',
    worldIndex: 2,
    eloTag: '800 Elo',
    accentHex: '#7fb069',
    bgHex: '#1f2d21',
    tagline: 'Loves crisp minor-piece coordination on sunlit park benches.',
    intro: 'Knights and Bishops sing when they work together. Show me your harmony!',
    lines: {
      onFlowStreak: [
        'Clean coordination! Your pieces are talking to each other now.',
        'That’s park-bench precision right there.',
        'Locked in without breaking stride — nice!',
      ],
      onCloseCall: [
        'Down to the wire — trust your minor pieces!',
        'Tight move count now. Make every step pull double duty.',
      ],
      onVictory: [
        'Tip of the cap! Your Bishops and Knights danced right past mine.',
        'Sharp formation — that one belongs on the showcase board.',
        'You read the diagonals better than I did today.',
      ],
      onDefeat: [
        'Snagged an unguarded square there — let’s rematch while the board’s warm!',
        'Keep your minor pieces backing each other up on the next run.',
      ],
      onRivalCounter: [
        'Watch that diagonal — I’m contesting the outpost!',
        'Let’s see how your pieces answer a little park pressure.',
      ],
      onEncouragement: [
        'Notice which Knight or Bishop still wants an active square.',
        'Trades clear the lanes — use them to open space for your target.',
      ],
    },
  },

  nadia: {
    id: 'nadia',
    name: 'Nadia',
    title: 'Fortress Keeper',
    role: 'story-rival',
    worldIndex: 3,
    eloTag: '1050 Elo',
    accentHex: '#6fa8dc',
    bgHex: '#1c2733',
    tagline: 'Patient architect of castled citadels and airtight pawn shields.',
    intro: 'First shelter the King, then build outward. Let’s see how steady your walls hold.',
    lines: {
      onFlowStreak: [
        'Brick by brick — your fortress is taking shape.',
        'Disciplined moves. Not a single crack in your structure.',
        'That’s rock-solid craftsmanship.',
      ],
      onCloseCall: [
        'Few moves remain — keep the King tucked in and finish cleanly.',
        'Hold steady! Precision beats haste here.',
      ],
      onVictory: [
        'An impenetrable setup. Your King could nap safely in there.',
        'Calm, sturdy, and complete — you’ve earned the Citadel key.',
        'Well built! That fortress will weather any storm.',
      ],
      onDefeat: [
        'One loose shield square gave me an opening. Fortify and try again.',
        'Good attempt — guard the key pieces first on the next build.',
      ],
      onRivalCounter: [
        'Testing the walls — let’s see if your structure holds.',
        'I’ll lean on this file until you reinforce it.',
      ],
      onEncouragement: [
        'Clear the path between King and Rook when you want fast shelter.',
        'A sheltered King lets every other piece roam with confidence.',
      ],
    },
  },

  arthur: {
    id: 'arthur',
    name: 'Arthur',
    title: 'Club Captain',
    role: 'story-rival',
    worldIndex: 4,
    eloTag: '1300 Elo',
    accentHex: '#d4a359',
    bgHex: '#2e251a',
    tagline: 'Classical openings, mahogany boards, and timeless club etiquette.',
    intro: 'Classical chess is a conversation across centuries. Ready for a proper match?',
    lines: {
      onFlowStreak: [
        'Textbook tempo! The club regulars would applaud that sequence.',
        'Splendid flow — every square claimed with purpose.',
        'Now that is classical form.',
      ],
      onCloseCall: [
        'Check the budget — a captain finishes cleanly under pressure.',
        'Very tight now. One decisive maneuver seals it.',
      ],
      onVictory: [
        'Bravo! Crisp opening intuition from start to finish.',
        'A truly classical performance — you outplayed the captain.',
        'Well-earned handshake. That line was spotless.',
      ],
      onDefeat: [
        'A slight slip in move order cost you there. Shall we go again?',
        'Classical lines reward patience — try tightening the early steps.',
      ],
      onRivalCounter: [
        'A classical counter-thrust — how will you reroute?',
        'I won’t hand over the center without a debate.',
      ],
      onEncouragement: [
        'Multi-step Knight tours feel effortless once you see the destination.',
        'Think one step ahead of my reply before committing.',
      ],
    },
  },

  sora: {
    id: 'sora',
    name: 'Sora',
    title: 'Shadow Counterpuncher',
    role: 'story-rival',
    worldIndex: 5,
    eloTag: '1550 Elo',
    accentHex: '#a78bfa',
    bgHex: '#241d33',
    tagline: 'Thrives in asymmetric clashes where both sides strike on opposite wings.',
    intro: 'Symmetry is predictable. Let’s tilt the board and see who adapts faster.',
    lines: {
      onFlowStreak: [
        'Clean read. You didn’t blink at the asymmetry.',
        'Sharp! You’re turning tension into momentum.',
        'Okay, I felt that lock-in from across the board.',
      ],
      onCloseCall: [
        'Razor-thin margin now — no wasted tempi.',
        'Last couple of moves. Make the counterpunch land.',
      ],
      onVictory: [
        'Respect. You rode the chaos better than I could.',
        'Unbalanced board, balanced mind — great solve.',
        'You saw right through my counterplay. Nicely done.',
      ],
      onDefeat: [
        'Caught you mid-transition! Watch for flank strikes on the rematch.',
        'Asymmetric positions bite fast — tighten your guard and run it back.',
      ],
      onRivalCounter: [
        'Striking from the flank — keep your eyes wide.',
        'Let’s complicate the center a little.',
      ],
      onEncouragement: [
        'In sharp openings, move order is everything.',
        'Keep your target pieces defended while you pivot.',
      ],
    },
  },

  elena: {
    id: 'elena',
    name: 'Elena',
    title: 'Hypermodern Scholar',
    role: 'story-rival',
    worldIndex: 6,
    eloTag: '1800 Elo',
    accentHex: '#e07a9a',
    bgHex: '#2e1d26',
    tagline: 'Controls the center from afar with long diagonals and subtle pawn breaks.',
    intro: 'You don’t have to stand in the center to own it. Let’s test your geometry.',
    lines: {
      onFlowStreak: [
        'Elegant geometry — every line converges.',
        'Subtle, poised, and right on thesis.',
        'A scholar’s touch. Truly impressive sequence.',
      ],
      onCloseCall: [
        'Every remaining move counts — look for the quiet bridge square.',
        'Precision time. Don’t let a single tempo slip.',
      ],
      onVictory: [
        'Exquisite positional craft. You read the whole board, not just the center.',
        'That formation belongs in a study notebook.',
        'You answered every long-range threat with grace.',
      ],
      onDefeat: [
        'My diagonal caught an unguarded link. Re-examine the move order!',
        'Subtle positions take a second look — reset and refine.',
      ],
      onRivalCounter: [
        'Undermining from the wing — watch your central anchors.',
        'A quiet fianchetto pressure — care to respond?',
      ],
      onEncouragement: [
        'Look at the long diagonals first — they reveal the hidden geometry.',
        'Sometimes a quiet preparatory move unlocks two targets at once.',
      ],
    },
  },

  viktor: {
    id: 'viktor',
    name: 'Viktor',
    title: 'Gambit Daredevil',
    role: 'story-rival',
    worldIndex: 7,
    eloTag: '2050 Elo',
    accentHex: '#f97316',
    bgHex: '#332018',
    tagline: 'Trades pawns for fireworks and never turns down a daring sacrifice.',
    intro: 'Keep your helmet on — I play for sparks, sacrifices, and bold open files!',
    lines: {
      onFlowStreak: [
        'Now THAT’S fearless chess! Keep the sparks flying!',
        'Boom — locked in right through the smoke!',
        'You’ve got nerves of steel today!',
      ],
      onCloseCall: [
        'Heart-pounding finish! One bold move left!',
        'No time to hesitate — finish the combination!',
      ],
      onVictory: [
        'Hahaha, brilliant! You out-dared the daredevil!',
        'Fireworks from move one — what a finish!',
        'You weathered the gambit storm without flinching!',
      ],
      onDefeat: [
        'Gotcha with a tactical spark! Come back swinging!',
        'Never leave a loose piece in a gambit duel — rematch?',
      ],
      onRivalCounter: [
        'Throwing a wrench in your plan — let’s see you dodge this!',
        'Careful! Every square is live wire now!',
      ],
      onEncouragement: [
        'Stay cool in the tactics — protect your core target pieces first.',
        'Bold lines work best when every piece has backup.',
      ],
    },
  },

  'grand-architect': {
    id: 'grand-architect',
    name: 'The Grand Architect',
    title: 'Immortal Master',
    role: 'story-rival',
    worldIndex: 8,
    eloTag: '2400 GM',
    accentHex: '#facc15',
    bgHex: '#252116',
    tagline: 'Keeper of chess history’s immortal masterpieces.',
    intro: 'Every square here echoes a legend. Sculpt your answer with grandmaster clarity.',
    lines: {
      onFlowStreak: [
        'Worthy of the archives. Every move rings true.',
        'Rare clarity — the board bends to your design.',
        'Immortal rhythm. Keep sculpting.',
      ],
      onCloseCall: [
        'The final brushstroke decides the masterpiece.',
        'Zero margin for error. Trust your calculation.',
      ],
      onVictory: [
        'Magnificent. Your name belongs beside the masters of this board.',
        'Pure architectural perfection. I bow to your craft.',
        'A flawless recreation — history itself applauds.',
      ],
      onDefeat: [
        'Even grandmasters revisit a study twice. Return with sharper eyes.',
        'One tiny inaccuracy opened the gate. Try again — you are close.',
      ],
      onRivalCounter: [
        'A grandmaster test — find the only precise path.',
        'No loose squares survive at this summit.',
      ],
      onEncouragement: [
        'Read the whole formation as one living sculpture.',
        'Guard every link in the chain before advancing.',
      ],
    },
  },

  // ======================== MODE MENTORS & RIVALS ========================
  'coach-clara': {
    id: 'coach-clara',
    name: 'Coach Clara',
    title: 'Academy Guide',
    role: 'mentor',
    accentHex: '#81b64c',
    bgHex: '#212b1c',
    tagline: 'Warm, patient teacher who makes chess feel natural from move one.',
    intro: 'Welcome to the Academy! Zero memorization needed — let’s feel how each piece moves.',
    lines: {
      onFlowStreak: [
        'Look at you go! That move felt completely natural.',
        'Spot on! You’re picking this up so fast.',
        'Beautiful — every piece is finding its voice!',
      ],
      onCloseCall: [
        'You’re one square away — take a calm peek at the glowing target.',
        'Almost there! Remember you can tap Show Hint anytime.',
      ],
      onVictory: [
        'You nailed it! That’s one more real chess skill locked in forever.',
        'Wonderful work — ready for the next little chapter?',
        'Look how cleanly that came together! I’m proud of you.',
      ],
      onDefeat: [
        'No worries at all — every master learns by trying one more time.',
        'Let’s reset and walk through it gently together.',
      ],
      onRivalCounter: [
        'See how the other side answers? That’s real chess dialogue.',
        'Watch what space opened up after that reply!',
      ],
      onEncouragement: [
        'Tap any piece to see its friendly movement dots — no guesswork!',
        'Take your time. There’s no clock rushing you in the Academy.',
      ],
    },
  },

  'master-kenji': {
    id: 'master-kenji',
    name: 'Master Kenji',
    title: 'Sensei Coach',
    role: 'mentor',
    accentHex: '#a3d160',
    bgHex: '#1f2820',
    tagline: 'Quiet tea-house sensei who guides your intuition without spoiling moves.',
    intro: 'Breathe in, scan the whole board, and let each piece protect its neighbor.',
    lines: {
      onFlowStreak: [
        'Serene and purposeful. The board is in harmony.',
        'Your intuition is sharpening — no hints needed.',
        'Every move brings calmer balance.',
      ],
      onCloseCall: [
        'Pause for one heartbeat — look for the undefended thread.',
        'Calm eyes spot the quietest defense.',
      ],
      onVictory: [
        'Well observed. You read the whole position with your own eyes.',
        'True mastery is quiet — a balanced and complete formation.',
        'Harmony achieved, without a single move given away.',
      ],
      onDefeat: [
        'Every misstep is a lantern showing where to look next.',
        'Reset with a clear mind — you already saw the hidden lesson.',
      ],
      onRivalCounter: [
        'Notice how tension shifts across the board after each move.',
        'Pause and check which pieces now need a friend.',
      ],
      onEncouragement: [
        'Before moving, ask: are all my pieces safely watched?',
        'A sheltered King and active minor pieces solve half of chess.',
      ],
    },
  },

  'gm-aria': {
    id: 'gm-aria',
    name: 'GM Aria',
    title: 'Co-op Mentor',
    role: 'partner',
    eloTag: '2180 Elo',
    accentHex: '#34d399',
    bgHex: '#192b26',
    tagline: 'Encouraging Grandmaster teammate who highlights crisp shared setups.',
    intro: 'I’ve got Black — let’s build this blueprint side by side!',
    lines: {
      onFlowStreak: [
        'We’re totally in sync! Keep that momentum rolling.',
        'Gorgeous move, partner — I’ll follow right up!',
        'That synergy is unstoppable!',
      ],
      onCloseCall: [
        'Careful on this link — check the glowing guide if you want a second opinion.',
        'Almost home! One smooth handoff left.',
      ],
      onVictory: [
        'Dream teamwork! We sculpted that board like pros.',
        'High five! That shared finish felt effortless.',
        'In perfect harmony from start to finish!',
      ],
      onDefeat: [
        'We boxed ourselves in a bit there — let’s rewind or try a fresh line together!',
        'No sweat, partner — we’ll nail it on the next take.',
      ],
      onRivalCounter: [
        'I’ll clear the lane for your next piece!',
        'Setting up your next target square right now.',
      ],
      onEncouragement: [
        'Try opening a central file — I’ll back you up right behind it.',
        'You’re doing great — follow your intuition!',
      ],
    },
  },

  sam: {
    id: 'sam',
    name: 'Sam',
    title: 'Co-op Apprentice',
    role: 'partner',
    eloTag: '680 Elo',
    accentHex: '#38bdf8',
    bgHex: '#1b2733',
    tagline: 'Enthusiastic beginner who lights up whenever you ping a clever move.',
    intro: 'Hey Coach! Ping me a square whenever you want me to follow your plan!',
    lines: {
      onFlowStreak: [
        'Whoa, that clicked! We’re on a roll!',
        'Wait — that actually looked like a real grandmaster move!',
        'Best coach ever! Look at that streak!',
      ],
      onCloseCall: [
        'Ooh, getting tight — ping me if you want a specific Black move!',
        'I’m watching closely — lead the way!',
      ],
      onVictory: [
        'WE DID IT!! That felt awesome — can we play one more?',
        'I actually learned that opening! Thanks for guiding me!',
        'Boom! Team blueprint complete!',
      ],
      onDefeat: [
        'Oops, I think we got tangled up! Let’s try that one again.',
        'Haha, good practice though — rewind or reset?',
      ],
      onRivalCounter: [
        'Following your lead — let’s see if this helps!',
        'Jumping in! Tell me if you want me somewhere else next turn.',
      ],
      onEncouragement: [
        'Tap "Suggest & Ping" anytime — I love seeing where to go!',
        'I’ll try to keep our pieces out of each other’s way!',
      ],
    },
  },

  'inspector-noir': {
    id: 'inspector-noir',
    name: 'Inspector Noir',
    title: 'Forensic Sleuth',
    role: 'detective',
    accentHex: '#38bdf8',
    bgHex: '#16242e',
    tagline: 'Rainy-night investigator reconstructing classic games from cold clues.',
    intro: 'The pieces left footprints across 64 squares. Match the evidence to crack the case.',
    lines: {
      onFlowStreak: [
        'Another piece of the alibi clicks into place.',
        'Now we’re onto something — the trail is warm.',
        'Every capture tells a story. Keep following the clues.',
      ],
      onCloseCall: [
        'Check the capture ledger — one discrepancy can throw off the whole reconstruction.',
        'Almost solved. Verify the key crime-scene square.',
      ],
      onVictory: [
        'Case closed. Not a single alibi left standing.',
        'Textbooks will study this reconstruction, Detective.',
        'Stamped and sealed — onto the next dossier.',
      ],
      onDefeat: [
        'Cold trail. Step back and re-read the witness summary.',
        'Something doesn’t match the evidence — rewind and inspect again.',
      ],
      onRivalCounter: [
        'Look closely at who disappeared from the center.',
        'Count the captures — the numbers never lie.',
      ],
      onEncouragement: [
        'Watch the 3 evidence stamps on your dossier as you rebuild.',
        'Ready for a real thrill? Try Mystery Blindfold for bonus glory.',
      ],
    },
  },

  bolt: {
    id: 'bolt',
    name: 'Bolt',
    title: 'Blitz Sprinter',
    role: 'rival',
    eloTag: '1450 Elo',
    accentHex: '#38bdf8',
    bgHex: '#182838',
    tagline: 'Lightning-fast racer who lives for photo-finish blitz splits.',
    intro: 'Same board, zero luck, pure speed. Try to keep up!',
    lines: {
      onFlowStreak: [
        'Whoa — you’re flying! I’m picking up the pace!',
        'Fast hands! Let’s make this a photo finish!',
      ],
      onCloseCall: [
        'Neck and neck on the final stretch!',
        'One square left — sprint to the line!',
      ],
      onVictory: [
        'Left me in the dust! Respect the speed!',
        'Clocked me clean — rematch on the next seed?',
      ],
      onDefeat: [
        'Edge goes to the sprinter this round! Run it back?',
        'Beat you to the tape by a heartbeat — ready for round two?',
      ],
      onRivalCounter: [
        'Just locked another target on my board!',
        'Clock’s ticking — keep those fingers moving!',
      ],
      onEncouragement: [
        'Drag straight to your targets to shave off precious tenths!',
        'Stay smooth — smooth is fast.',
      ],
    },
  },

  tempo: {
    id: 'tempo',
    name: 'Tempo',
    title: 'Precision Ace',
    role: 'rival',
    eloTag: '1550 Elo',
    accentHex: '#fbbf24',
    bgHex: '#2b2518',
    tagline: 'Efficiency-golf perfectionist who counts every single move.',
    intro: 'Anyone can rush. Can you sculpt the blueprint in fewer moves than me?',
    lines: {
      onFlowStreak: [
        'Not a single wasted step — I’m impressed.',
        'Par-beating geometry right there.',
      ],
      onCloseCall: [
        'Every move counts now — keep it lean.',
        'One extra step could swing the scorecard!',
      ],
      onVictory: [
        'Under par and under pressure — flawless efficiency!',
        'Cleaner route than mine. Tip of the hat!',
      ],
      onDefeat: [
        'Saved a move on the inside track — try a tighter line next race!',
        'Efficiency edge was mine this time. Care for another hole?',
      ],
      onRivalCounter: [
        'Holding steady right on par over here.',
        'Zero detours on my card so far.',
      ],
      onEncouragement: [
        'Look for moves that clear a path and lock a square at once.',
        'Castling locks two pieces in a single turn!',
      ],
    },
  },

  vesper: {
    id: 'vesper',
    name: 'Vesper',
    title: 'Sabotage Trickster',
    role: 'rival',
    accentHex: '#f43f5e',
    bgHex: '#301b22',
    tagline: 'Mischievous duelist who loves wrecking blueprints right before they lock.',
    intro: 'Cute formation you’re building. Be a shame if someone sat right on your key square…',
    lines: {
      onFlowStreak: [
        'Hey! Stop locking squares before I can crash the party!',
        'Slippery! You dodged my trap cleanly.',
        'Okay, fine — that was slick.',
      ],
      onCloseCall: [
        'Points are razor close — one sabotage swings the whole duel!',
        'Watch the turn clock! Every net point matters now!',
      ],
      onVictory: [
        'Alright, alright — you out-tricked the trickster. Rematch?',
        'My blueprints are in shambles! Nicely played!',
        'You protected every square AND stole the points. Bravo!',
      ],
      onDefeat: [
        'Hehe, reroll penalty landed right on cue! Want revenge?',
        'Sabotage successful! Same board, fresh schemes?',
      ],
      onRivalCounter: [
        'Oops — did you need that piece for your blueprint?',
        'Blocking your lane! Enjoy the reroll penalty!',
      ],
      onEncouragement: [
        'Remember: breaking my required piece hits me with escalating minus points!',
        'Checkmate ends the match immediately — and higher Net Points wins!',
      ],
    },
  },
}

export const STORY_WORLD_RIVALS: Record<StoryWorldIndex, CharacterProfile> = {
  1: CHARACTERS.clara,
  2: CHARACTERS.mateo,
  3: CHARACTERS.nadia,
  4: CHARACTERS.arthur,
  5: CHARACTERS.sora,
  6: CHARACTERS.elena,
  7: CHARACTERS.viktor,
  8: CHARACTERS['grand-architect'],
}

export function getCharacter(id: CharacterId): CharacterProfile {
  return CHARACTERS[id]
}

export function getStoryWorldRival(worldIndex: StoryWorldIndex): CharacterProfile {
  return STORY_WORLD_RIVALS[worldIndex]
}

function hashSeed(seed: number | string): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return Math.abs(Math.floor(seed))
  }
  const str = String(seed)
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * Picks a deterministic, non-repetitive warm line for a character and event
 * so React renders stay stable while every stage/trigger feels alive.
 */
export function pickCharacterLine(
  character: CharacterProfile | CharacterId,
  event: CharacterEvent,
  seed: number | string = 0
): string {
  const profile = typeof character === 'string' ? CHARACTERS[character] : character
  if (event === 'intro') {
    return profile.intro
  }
  const pool = profile.lines[event]
  if (!pool || pool.length === 0) {
    return profile.intro
  }
  const idx = hashSeed(seed) % pool.length
  return pool[idx]
}
