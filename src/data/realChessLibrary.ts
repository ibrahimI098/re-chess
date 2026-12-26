export interface CounterStrategyBrief {
  enemyPlan: string
  yourJob: string
}

export interface RealChessLine {
  id: string
  worldIndex: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
  eco: string
  name: string
  eraOrPlayers: string
  strategySummary: string
  forgiving: boolean
  whiteCounterBrief: CounterStrategyBrief
  blackCounterBrief: CounterStrategyBrief
  movesSan: string[]
}

export interface StoryWorldMeta {
  worldIndex: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
  name: string
  rankTitle: string
  eloRange: string
  description: string
}

export const STORY_WORLDS: StoryWorldMeta[] = [
  {
    worldIndex: 1,
    name: 'Center Foundations',
    rankTitle: 'Beginner',
    eloRange: '400 – 650',
    description:
      'Claim central squares cleanly, capture loose central pawns, and stop early enemy expansion.',
  },
  {
    worldIndex: 2,
    name: 'Minor Piece Harmony',
    rankTitle: 'Novice',
    eloRange: '650 – 900',
    description:
      'Coordinate Knights and Bishops, execute real trades, and maneuver pieces onto strong outposts.',
  },
  {
    worldIndex: 3,
    name: 'Castling & Fortresses',
    rankTitle: 'Club Amateur',
    eloRange: '900 – 1150',
    description:
      'Build castled King fortresses while rerouting minor pieces across multiple squares to counter enemy pressure.',
  },
  {
    worldIndex: 4,
    name: 'Classical Open Battles',
    rankTitle: 'Club Player',
    eloRange: '1150 – 1400',
    description:
      'Master multi-move Knight tours, Bishop retreats, pawn captures, and Ruy Lopez / Italian counter-plans.',
  },
  {
    worldIndex: 5,
    name: 'Fighting Asymmetry',
    rankTitle: 'Expert',
    eloRange: '1400 – 1650',
    description:
      'Navigate sharp Sicilian, French, and Caro-Kann battles featuring multi-step piece maneuvers and central trades.',
  },
  {
    worldIndex: 6,
    name: "Queen's Gambit & Hypermodern",
    rankTitle: 'Candidate Master',
    eloRange: '1650 – 1900',
    description:
      'Dismantle enemy centers with Nimzo-Indian, Grünfeld, Catalan, and Queen’s Gambit strategic maneuvers.',
  },
  {
    worldIndex: 7,
    name: 'Tactical Fireworks & Gambits',
    rankTitle: 'International Master',
    eloRange: '1900 – 2200',
    description:
      'Unleash sacrificial gambits and multi-move King hunts like the Fried Liver, Traxler, and Danish Gambit.',
  },
  {
    worldIndex: 8,
    name: 'Immortal GM Masterpieces',
    rankTitle: 'Grandmaster',
    eloRange: '2200 – 2550 GM',
    description:
      'Counter legendary Grandmaster strategies from Morphy, Anderssen, Fischer, Tal, Kasparov & Carlsen.',
  },
]

export const REAL_CHESS_BLUEPRINTS: RealChessLine[] = [
  // ======================== WORLD 1: Center Foundations ========================
  {
    id: 'w1-italian-open',
    worldIndex: 1,
    eco: 'C50',
    name: "Italian Game · King's Pawn Classical",
    eraOrPlayers: 'Classical Foundation',
    strategySummary:
      'Fight for e4/e5, develop Bishops toward f7/f2, and maneuver the b1 Knight across d2-f1-g3.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black mirrors e5 and aims the c5 Bishop directly at your vulnerable f2 pawn.',
      yourJob: 'Hold the center with c3-d3, castle safely, and reroute your Knight via d2-f1-g3 to challenge Black.',
    },
    blackCounterBrief: {
      enemyPlan: 'White targets f7 with the c4 Bishop and builds a pawn wall on c3-d3.',
      yourJob: 'Develop c5 and f6, tuck your King behind castling, and block White’s Bishop diagonal with a6-Ba7.',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3', 'd6',
      'O-O', 'a6', 'Bb3', 'Ba7', 'Nbd2', 'O-O', 'Re1', 'h6', 'Nf1', 'Be6',
      'Ng3', 'Qd7', 'Bc2', 'Rfe8',
    ],
  },
  {
    id: 'w1-queens-pawn',
    worldIndex: 1,
    eco: 'D30',
    name: "Queen's Pawn Classical Structure",
    eraOrPlayers: 'Classical Foundation',
    strategySummary:
      'Use c4 to pressure d5, trade in the center, and plant Bishops on active diagonals.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black anchors d5 with c6 and e6 while rerouting Nbd7-Nf8 and Be6.',
      yourJob: 'Exchange cxd5 early, develop Bg5-Bd3-Qc2-Nge2, castle safely, and prepare central expansion with f3 and Rae1.',
    },
    blackCounterBrief: {
      enemyPlan: 'White trades cxd5, pins f6 with Bg5, and prepares a central e4 push behind Bd3 and Qc2.',
      yourJob: 'Hold d5 solidly with c6, castle fast, reroute Nbd7-Nf8 to guard h7, and activate Be6 and Rc8!',
    },
    movesSan: [
      'd4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'cxd5', 'exd5', 'Bg5', 'Be7',
      'e3', 'c6', 'Bd3', 'Nbd7', 'Qc2', 'O-O', 'Nge2', 'Re8', 'O-O', 'Nf8',
      'f3', 'Be6', 'Rae1', 'Rc8',
    ],
  },
  {
    id: 'w1-english-sym',
    worldIndex: 1,
    eco: 'A34',
    name: 'English Opening · Symmetrical',
    eraOrPlayers: 'Howard Staunton (1843)',
    strategySummary:
      'Control d5 from the flank, exchange central pawns, and dominate open central squares.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black copies your flank setup to neutralize d5 control.',
      yourJob: 'Break symmetry with e3 and d4, trade pawns, and centralize your Knights.',
    },
    blackCounterBrief: {
      enemyPlan: 'White prepares a central d4 break backed by a fianchettoed g2 Bishop.',
      yourJob: 'Counter in the center with d5 after Nf6 and equalize cleanly with Be6.',
    },
    movesSan: [
      'c4', 'c5', 'Nc3', 'Nc6', 'g3', 'g6', 'Bg2', 'Bg7', 'Nf3', 'Nf6',
      'O-O', 'O-O', 'd4', 'cxd4', 'Nxd4', 'Nxd4', 'Qxd4', 'd6', 'Qd3', 'Be6',
      'b3', 'Qa5', 'Bb2', 'Rac8',
    ],
  },
  {
    id: 'w1-reti-system',
    worldIndex: 1,
    eco: 'A07',
    name: 'Réti Hypermodern Fianchetto',
    eraOrPlayers: 'Richard Réti (1923)',
    strategySummary:
      'Lure Black into occupying the center, then strike it sideways with c4 and a long-diagonal Bishop.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black tries to lock down the center with d5, c6, and e5.',
      yourJob: 'Aim your g2 Bishop down the diagonal, castle quickly, and undermine d5 with c4 and cxd5.',
    },
    blackCounterBrief: {
      enemyPlan: 'White attacks your d5 pawn from a distance with Bg2 and c4.',
      yourJob: 'Reinforce d5 with c6 and e6, bring your c8 Bishop to f5/g4, and hold the center.',
    },
    movesSan: [
      'Nf3', 'd5', 'g3', 'Nf6', 'Bg2', 'c6', 'O-O', 'Bg4', 'd3', 'Nbd7',
      'Nbd2', 'e6', 'e4', 'dxe4', 'dxe4', 'Bc5', 'h3', 'Bh5', 'Qe2', 'O-O',
      'e5', 'Nd5', 'Ne4', 'Be7',
    ],
  },
  {
    id: 'w1-petrov-classical',
    worldIndex: 1,
    eco: 'C42',
    name: 'Petrov Defense · Classical Exchange',
    eraOrPlayers: 'Alexander Petrov (1842)',
    strategySummary:
      'Both Knights dive into the e-file to eat central pawns, then trade down cleanly.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black counter-attacks e4 with Nf6 instead of passively defending e5.',
      yourJob: 'Capture on e5, drive Black’s Knight out with d4, and gain central space with Bd3.',
    },
    blackCounterBrief: {
      enemyPlan: 'White tries to keep an extra tempo after Nxe5 and d4.',
      yourJob: 'Push d6 first, eat White’s e4 pawn, and match every central trade symmetrically.',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nf6', 'Nxe5', 'd6', 'Nf3', 'Nxe4', 'd4', 'd5',
      'Bd3', 'Nc6', 'O-O', 'Be7', 'c4', 'Nb4', 'Be2', 'O-O', 'Nc3', 'Bf5',
      'a3', 'Nxc3', 'bxc3', 'Nc6',
    ],
  },
  {
    id: 'w1-philidor-hanham',
    worldIndex: 1,
    eco: 'C41',
    name: 'Philidor Defense · Hanham Fortress',
    eraOrPlayers: 'François-André Philidor (1749)',
    strategySummary:
      'Black holds e5 with d6-Nd7 while White maneuvers Knights and opens files with dxe5.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black builds a tough e5-d6 wall and tries to avoid open lines.',
      yourJob: 'Open the d-file with dxe5, trade minor pieces, and invade weak dark squares.',
    },
    blackCounterBrief: {
      enemyPlan: 'White packs pieces on the center and targets your cramped back rank.',
      yourJob: 'Keep e5 rock solid with Nd7-Be7, trade wisely on e5, and castle safely.',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'd6', 'd4', 'Nd7', 'Bc4', 'c6', 'O-O', 'Be7',
      'dxe5', 'dxe5', 'Ng5', 'Bxg5', 'Qh5', 'Qe7', 'Bxg5', 'Ngf6', 'Qh4', 'h6',
      'Be3', 'Nc5', 'Nd2', 'Be6',
    ],
  },
  {
    id: 'w1-scandinavian',
    worldIndex: 1,
    eco: 'B01',
    name: 'Scandinavian Defense · Queen Tour',
    eraOrPlayers: '1475 Valencia Tournament',
    strategySummary:
      'Black’s Queen makes 3+ moves early to survive harassment while White gains rapid development.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black captures on d5 with the Queen and tries to create early chaos.',
      yourJob: 'Chase Black’s Queen with Nc3, Bd2, and Ne4 to claim a massive lead in piece activity.',
    },
    blackCounterBrief: {
      enemyPlan: 'White develops every piece with tempo by kicking your exposed Queen.',
      yourJob: 'Eat on d5, retreat your Queen cleanly from d5-a5-c7, and lock down c6-e6.',
    },
    movesSan: [
      'e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5', 'd4', 'Nf6', 'Nf3', 'Bf5',
      'Ne5', 'c6', 'Bc4', 'e6', 'g4', 'Bg6', 'h4', 'Nbd7', 'Nxd7', 'Nxd7',
      'h5', 'Be4', 'O-O', 'Bd5',
    ],
  },
  {
    id: 'w1-caro-kann',
    worldIndex: 1,
    eco: 'B18',
    name: 'Caro-Kann Classical Variation',
    eraOrPlayers: 'Capablanca Favorite',
    strategySummary:
      'Trade pawns on e4, bring Black’s light Bishop out to f5 before e6, and challenge it on h2-g3.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black activates the light Bishop freely to f5 and aims for an endgame edge.',
      yourJob: 'Centralize the Knight to e4-g3, chase Black’s Bishop back, and seize space on h4.',
    },
    blackCounterBrief: {
      enemyPlan: 'White marches h4-h5 to trap your f5 Bishop and grab Kingside space.',
      yourJob: 'Eat on e4, slide your Bishop along f5-g6-h7 before h5 hits, and stay rock solid.',
    },
    movesSan: [
      'e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5', 'Ng3', 'Bg6',
      'h4', 'h6', 'Nf3', 'Nd7', 'h5', 'Bh7', 'Bd3', 'Bxd3', 'Qxd3', 'e6',
      'Bf4', 'Qa5+', 'Bd2', 'Bb4',
    ],
  },
  {
    id: 'w1-french-classical',
    worldIndex: 1,
    eco: 'C14',
    name: 'French Defense · Classical Counter',
    eraOrPlayers: 'Steinitz vs. Zukertort',
    strategySummary:
      'White claims e5 space while Black strikes back at d4 with c5 and Qb6.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black builds heavy pressure against your d4 pawn using c5, Nc6, and Qb6.',
      yourJob: 'Lock the center with e5, trade on c5, and stabilize your Knight on f3-d4.',
    },
    blackCounterBrief: {
      enemyPlan: 'White locks e5 to cramp your Kingside and launch a Bishop attack.',
      yourJob: 'Break the pin on f6, smash White’s d4 base with c5, and mobilize your Knights.',
    },
    movesSan: [
      'e4', 'e6', 'd4', 'd5', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e5', 'Nfd7',
      'Bxe7', 'Qxe7', 'f4', 'O-O', 'Nf3', 'c5', 'dxc5', 'Nc6', 'Qd2', 'Qxc5',
      'O-O-O', 'a6', 'Bd3', 'b5',
    ],
  },
  {
    id: 'w1-pirc-classical',
    worldIndex: 1,
    eco: 'B08',
    name: 'Pirc Defense · Classical Fianchetto',
    eraOrPlayers: 'Vasja Pirc (1950s)',
    strategySummary:
      'Allow a wide White center, then chip away at e4-d4 from the g7 Bishop diagonal.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black invites you forward so your center overextends into g7 counter-fire.',
      yourJob: 'Develop calmly with Nf3-Be2-O-O, hold e4-d4 solid, and strike in the center.',
    },
    blackCounterBrief: {
      enemyPlan: 'White builds a huge e4+d4 wall and aims to crush your Kingside.',
      yourJob: 'Fianchetto on g7, castle fast, and counter-attack White’s center with e5 and exd4.',
    },
    movesSan: [
      'e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'Nf3', 'Bg7', 'Be2', 'O-O',
      'O-O', 'Bg4', 'Be3', 'Nc6', 'Qd2', 'e5', 'dxe5', 'dxe5', 'Rad1', 'Qc8',
      'Qc1', 'Re8', 'Rfe1', 'a6',
    ],
  },

  // ======================== WORLD 2: Minor Piece Harmony ========================
  {
    id: 'w2-four-knights',
    worldIndex: 2,
    eco: 'C49',
    name: 'Four Knights · Spanish Symmetry & Break',
    eraOrPlayers: 'Classical Positional',
    strategySummary:
      'Four Knights pin and unpin on the e-file until tactical captures shatter the symmetry.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black mirrors your moves to keep the position completely symmetrical.',
      yourJob: 'Break the mirror with Bxc6, d4, and Nxd4 to create open lines against Black’s center.',
    },
    blackCounterBrief: {
      enemyPlan: 'White castles early and threatens Nxe5 or Nd5 tactical jumps.',
      yourJob: 'Pin White’s c3 Knight with Bb4, capture on c3 when provoked, and neutralize with d6.',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6', 'Bb5', 'Bb4', 'O-O', 'O-O',
      'd3', 'd6', 'Bg5', 'Bxc3', 'bxc3', 'Qe7', 'Re1', 'Nd8', 'd4', 'Bg4',
      'h3', 'Bh5', 'Bf1', 'Ne6',
    ],
  },
  {
    id: 'w2-three-knights',
    worldIndex: 2,
    eco: 'C46',
    name: 'Three Knights · Center Capture & Pin',
    eraOrPlayers: '19th Century Theory',
    strategySummary:
      'White blasts d4 open early while Black counters along the long g7-a1 diagonal.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black prepares a slow fianchetto on g7 to snipe at your d4 Knight.',
      yourJob: 'Recapture d4 cleanly, develop Be3-Bc4, and lock down Black’s diagonal.',
    },
    blackCounterBrief: {
      enemyPlan: 'White seizes open files with d4 and Nxd4.',
      yourJob: 'Trade on d4, deploy Bg7 and Nf6 to attack d4, and keep your King shielded.',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'g6', 'd4', 'exd4', 'Nxd4', 'Bg7',
      'Be3', 'Nf6', 'Be2', 'O-O', 'O-O', 'Re8', 'Bf3', 'Ne5', 'Be2', 'd5',
      'exd5', 'Nxd5', 'Nxd5', 'Qxd5',
    ],
  },
  {
    id: 'w2-two-knights',
    worldIndex: 2,
    eco: 'C55',
    name: 'Two Knights Defense · Counter-Outpost',
    eraOrPlayers: 'Paul Morphy Theory',
    strategySummary:
      'Black strikes d5 early while White’s Knight tours g1-f3-e5-d3 to stay active.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black plays Nf6 and aims to equalize with a quick d5 central push.',
      yourJob: 'Castle quickly, jump Re1, and use d4-exd5 to isolate Black’s central pawns.',
    },
    blackCounterBrief: {
      enemyPlan: 'White uses Bc4 and Re1 to hammer your e5 pawn and f7 square.',
      yourJob: 'Develop Be7, castle safely, and strike back on d5 after trading in the center.',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'd3', 'Be7', 'O-O', 'O-O',
      'Re1', 'd6', 'a4', 'Na5', 'Ba2', 'c5', 'Nbd2', 'Nc6', 'Nc4', 'Be6',
      'c3', 'h6', 'Ne3', 'Qd7',
    ],
  },
  {
    id: 'w2-scotch-classical',
    worldIndex: 2,
    eco: 'C45',
    name: 'Scotch Game · Classical Exchanges',
    eraOrPlayers: 'Garry Kasparov Specialty',
    strategySummary:
      'Open files immediately on move 3 with d4-exd4-Nxd4 and multi-piece central skirmishes.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black counter-attacks your d4 Knight with Bc5 and Qf6.',
      yourJob: 'Anchor d4 with Be3 and c3, drive Black’s Queen back, and push f4-e5.',
    },
    blackCounterBrief: {
      enemyPlan: 'White removes your e5 pawn on move 3 and aims for wide-open attacks.',
      yourJob: 'Attack d4 relentlessly with Bc5 and Qf6, forcing White onto the defensive.',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Bc5', 'Be3', 'Qf6',
      'c3', 'Nge7', 'Bc4', 'Ne5', 'Be2', 'Qg6', 'O-O', 'd5', 'exd5', 'Bh3',
      'Bf3', 'Nxf3+', 'Qxf3', 'Bg4',
    ],
  },
  {
    id: 'w2-bishops-opening',
    worldIndex: 2,
    eco: 'C24',
    name: "Bishop's Opening · Pin & Recapture",
    eraOrPlayers: 'Philidor & Bent Larsen',
    strategySummary:
      'Deploy Bishops onto active diagonals first, then maneuver Knights around central pawn trades.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black uses Nf6 and Bc5 to match your Bishop’s diagonal control.',
      yourJob: 'Pin the f6 Knight with Bg5 and step your c4 Bishop back to b3 when challenged.',
    },
    blackCounterBrief: {
      enemyPlan: 'White points the c4 Bishop at f7 and pushes c3-d4.',
      yourJob: 'Challenge White’s Bishop with Na5, trade it off, and strike the center with d5.',
    },
    movesSan: [
      'e4', 'e5', 'Bc4', 'Nf6', 'd3', 'Nc6', 'Nf3', 'Bc5', 'c3', 'd6',
      'O-O', 'O-O', 'Bb3', 'a6', 'Nbd2', 'Ba7', 'h3', 'Nh5', 'Nc4', 'Qf6',
      'Bg5', 'Qg6', 'Be3', 'Bxe3',
    ],
  },
  {
    id: 'w2-vienna-max-lange',
    worldIndex: 2,
    eco: 'C25',
    name: 'Vienna Game · Knight Tour & Pin',
    eraOrPlayers: 'Wilhelm Steinitz (1870)',
    strategySummary:
      'Support e4 with Nc3 before launching a Kingside f4 attack and deep piece trades.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black pins your c3 Knight with Bb4 and pressures your e4 pawn.',
      yourJob: 'Unpin with Nge2 or f4, trade on d5, and open the f-file for your Rook.',
    },
    blackCounterBrief: {
      enemyPlan: 'White prepares f4 to blast open the Kingside against your King.',
      yourJob: 'Counter-strike the center with d5 before White’s f-file attack lands.',
    },
    movesSan: [
      'e4', 'e5', 'Nc3', 'Nf6', 'Bc4', 'Nc6', 'd3', 'Bb4', 'Nge2', 'd5',
      'exd5', 'Nxd5', 'O-O', 'Be6', 'Bxd5', 'Bxd5', 'f4', 'O-O', 'fxe5', 'Nxe5',
      'Bf4', 'Ng6', 'Bg3', 'Re8',
    ],
  },
  {
    id: 'w2-nimzo-larsen',
    worldIndex: 2,
    eco: 'A01',
    name: 'Nimzowitsch-Larsen · Long Diagonal Duel',
    eraOrPlayers: 'Bent Larsen (1968)',
    strategySummary:
      'Snipe across the a1-h8 diagonal with Bb2 while Black fortifies e5 and attacks the Queenside.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black builds a big center with e5, d5, and Bd6 pointing at h2.',
      yourJob: 'Use Bb2 and Bb5 to pin Nc6, undermine e5, and strike with c4.',
    },
    blackCounterBrief: {
      enemyPlan: 'White pressures your e5 pawn and fianchettoes around the flanks.',
      yourJob: 'Hold e5 with Nc6-Bd6, defend with Qe7, and seize central space with d5.',
    },
    movesSan: [
      'b3', 'e5', 'Bb2', 'Nc6', 'e3', 'Nf6', 'Bb5', 'Bd6', 'Na3', 'Na5',
      'Be2', 'O-O', 'c4', 'Re8', 'Nb5', 'Bf8', 'Nf3', 'e4', 'Nfd4', 'c6',
      'Nc3', 'd5', 'cxd5', 'cxd5',
    ],
  },
  {
    id: 'w2-hungarian',
    worldIndex: 2,
    eco: 'C50',
    name: 'Hungarian Defense · Compact Counter',
    eraOrPlayers: 'Budapest Match (1842)',
    strategySummary:
      'Black avoids sharp tactical traps with Be7, then trades central pawns and frees the pieces.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black sits tight behind e5-d6-Be7 waiting to counter-punch.',
      yourJob: 'Open lines with d4, gain space with d5 or dxe5, and place pieces on active squares.',
    },
    blackCounterBrief: {
      enemyPlan: 'White tries to suffocate your cramped Kingside with d4 and Nc3.',
      yourJob: 'Absorb d4 with exd4, maneuver Nd7-Nc5, and challenge White’s Bishops.',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Be7', 'd4', 'exd4', 'Nxd4', 'Nf6',
      'Nc3', 'O-O', 'O-O', 'Nxe4', 'Nxe4', 'd5', 'Nxc6', 'bxc6', 'Bd3', 'dxe4',
      'Bxe4', 'Bd6', 'Qf3', 'Rb8',
    ],
  },
  {
    id: 'w2-mexican-tango',
    worldIndex: 2,
    eco: 'A50',
    name: "Black Knights' Tango · Hopping Attack",
    eraOrPlayers: 'Carlos Torre Repetto',
    strategySummary:
      'Black’s Knights hop dynamically across c6-e7-g6 while fighting White’s Queen’s Pawn center.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black leaps both Knights forward immediately to attack d4 and pin c3.',
      yourJob: 'Expand with a3 to ask the Bishop, claim the center with e3-Bd3, and castle.',
    },
    blackCounterBrief: {
      enemyPlan: 'White builds a big c4-d4 pawn duo backed by the Bishop pair.',
      yourJob: 'Pin c3 with Bb4, trade on c3, and strike back with d6 and e5!',
    },
    movesSan: [
      'd4', 'Nf6', 'c4', 'Nc6', 'Nf3', 'e6', 'Nc3', 'Bb4', 'Qc2', 'd6',
      'a3', 'Bxc3+', 'Qxc3', 'O-O', 'Bg5', 'h6', 'Bh4', 'Qe7', 'e3', 'e5',
      'd5', 'Nb8', 'Nd2', 'Nbd7',
    ],
  },
  {
    id: 'w2-giuoco-pianissimo',
    worldIndex: 2,
    eco: 'C50',
    name: 'Giuoco Pianissimo · Deep Knight Reroute',
    eraOrPlayers: 'Magnus Carlsen Classical',
    strategySummary:
      'Both sides execute patient 4-move Knight maneuvers behind closed center pawns.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black maneuvers Nc6-e7-g6 to storm your Kingside.',
      yourJob: 'Match the maneuver with Nbd2-f1-g3, grab space on b4, and watch f5.',
    },
    blackCounterBrief: {
      enemyPlan: 'White slowly shifts Knights over to g3 and targets f5.',
      yourJob: 'Reroute your c6 Knight to e7-g6 and plant your c5 Bishop safely on b6.',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3', 'd6', 'c3', 'Nf6',
      'O-O', 'a6', 'Bb3', 'Ba7', 'h3', 'O-O', 'Nbd2', 'h6', 'Re1', 'Ne7',
      'Nf1', 'Ng6', 'Ng3', 'c6',
    ],
  },

  // ======================== WORLD 3: Castling & Fortresses ========================
  {
    id: 'w3-italian-fortress',
    worldIndex: 3,
    eco: 'C53',
    name: 'Italian Castled Fortress & Center Clash',
    eraOrPlayers: 'Double Castling Harmony',
    strategySummary:
      'Both Kings castle early before c3-d4 blasts open central lines and forces piece swaps.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black castles fast and strikes your center with d5.',
      yourJob: 'Prepare d4 with c3, capture on e5, and lock your Rooks onto the center files.',
    },
    blackCounterBrief: {
      enemyPlan: 'White opens the e-file with d4 and targets f7 with Qb3.',
      yourJob: 'Counter-punch with d5, trade in the center, and activate Be6.',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'O-O', 'Nf6', 'd3', 'O-O',
      'c3', 'd6', 'Re1', 'a6', 'Bb3', 'Ba7', 'h3', 'h6', 'Nbd2', 'Re8',
      'Nf1', 'Be6', 'Ng3', 'd5',
    ],
  },
  {
    id: 'w3-london-pyramid',
    worldIndex: 3,
    eco: 'D02',
    name: 'London System · Outpost Battle',
    eraOrPlayers: 'Modern Universal System',
    strategySummary:
      'White cements a c3-d4-e3 pyramid and plants a Knight on e5 while Black attacks on the Queenside.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black pushes c5 and Qb6 to target your b2 and d4 squares.',
      yourJob: 'Protect b2 with Qb3, swap dark-squared threats, and anchor a Knight on e5.',
    },
    blackCounterBrief: {
      enemyPlan: 'White locks the e5 outpost with Nf3-Ne5 and launches f4.',
      yourJob: 'Hammer d4 with cxd4 and Nc6, trade off White’s f4 Bishop, and take the c-file.',
    },
    movesSan: [
      'd4', 'd5', 'Bf4', 'Nf6', 'e3', 'c5', 'c3', 'Nc6', 'Nd2', 'e6',
      'Ngf3', 'Bd6', 'Bg3', 'O-O', 'Bd3', 'b6', 'Ne5', 'Bb7', 'f4', 'Ne7',
      'Bh4', 'Nf5', 'Bxf5', 'exf5',
    ],
  },
  {
    id: 'w3-colle-system',
    worldIndex: 3,
    eco: 'D05',
    name: 'Colle System · e4 Break Attack',
    eraOrPlayers: 'Edgard Colle (1926)',
    strategySummary:
      'Coil behind d4-e3-c3, then smash open the e-file with e4 and unleash the d3 Bishop.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black counters smoothly with b6, Bb7, and Ne4.',
      yourJob: 'Finish development with Re1 and e4, capturing on e4 to open lines at Black’s King.',
    },
    blackCounterBrief: {
      enemyPlan: 'White aims Re1 and Bd3 at h7 while preparing the e4 push.',
      yourJob: 'Plant Bb7 and Ne4 early to challenge White’s attacking Bishop.',
    },
    movesSan: [
      'd4', 'd5', 'Nf3', 'Nf6', 'e3', 'e6', 'Bd3', 'c5', 'c3', 'Nc6',
      'Nbd2', 'Bd6', 'O-O', 'O-O', 'dxc5', 'Bxc5', 'e4', 'Qc7', 'Qe2', 'Rd8',
      'Re1', 'h6', 'e5', 'Nd7',
    ],
  },
  {
    id: 'w3-kings-indian-castle',
    worldIndex: 3,
    eco: 'E61',
    name: "King's Indian · Fianchetto Shelter",
    eraOrPlayers: 'Bobby Fischer Favorite',
    strategySummary:
      'Black builds a dragon shell on g7-O-O and strikes the center with e5.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black castles rapidly and unleashes e5 to crack open your Kingside.',
      yourJob: 'Hold the center with Be2-O-O, push d5, and expand on the Queenside with b4.',
    },
    blackCounterBrief: {
      enemyPlan: 'White tries to clamp down with Be3, Qd2, and Bh6 to trade your g7 Dragon.',
      yourJob: 'Strike e5 immediately, recapture cleanly, and shift your Knight to c5-e6.',
    },
    movesSan: [
      'd4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'Nf3', 'O-O', 'e3', 'd6',
      'Be2', 'Nbd7', 'O-O', 'e5', 'Qc2', 'Re8', 'Rd1', 'c6', 'b3', 'Qe7',
      'Ba3', 'e4', 'Nd2', 'Nf8',
    ],
  },
  {
    id: 'w3-slav-fortress',
    worldIndex: 3,
    eco: 'D15',
    name: 'Slav Defense · Active Bishop Outpost',
    eraOrPlayers: 'Max Euwe WCC',
    strategySummary:
      'Capture on c4, stop b4 with a5, and plant the c8 Bishop cleanly on f5.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black holds the extra c4 pawn temporarily and blocks with Bf5.',
      yourJob: 'Reclaim c4 with Bxc4 after Ne5, pushing e3 and O-O to pressure b7.',
    },
    blackCounterBrief: {
      enemyPlan: 'White pushes a4 and Ne5 to win back c4 with a strong center.',
      yourJob: 'Develop Bf5 outside the pawn chain, stop White’s b4 push, and castle safely.',
    },
    movesSan: [
      'd4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'dxc4', 'a4', 'Bf5',
      'e3', 'e6', 'Bxc4', 'Bb4', 'O-O', 'O-O', 'Qe2', 'Nbd7', 'e4', 'Bg6',
      'Bd3', 'Bh5', 'Bf4', 'Re8',
    ],
  },
  {
    id: 'w3-catalan-fianchetto',
    worldIndex: 3,
    eco: 'E06',
    name: 'Catalan Closed · Long Diagonal Pressure',
    eraOrPlayers: 'Vladimir Kramnik Signature',
    strategySummary:
      'Combine Queen’s Gambit control with a piercing g2 Bishop after trading on c4.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black seals the long diagonal with Be7-c6-d5.',
      yourJob: 'Apply relentless pressure on d5 with Qc2-Rd1 and strike e4.',
    },
    blackCounterBrief: {
      enemyPlan: 'White’s g2 Bishop slices through your Queenside after dxc4.',
      yourJob: 'Capture on c4 cleanly, defend b7 with Rb8 or b5, and equalize with c5.',
    },
    movesSan: [
      'd4', 'Nf6', 'c4', 'e6', 'g3', 'd5', 'Bg2', 'Be7', 'Nf3', 'O-O',
      'O-O', 'dxc4', 'Qc2', 'a6', 'a4', 'Bd7', 'Qxc4', 'Bc6', 'Bg5', 'Bd5',
      'Qd3', 'Nc6', 'Nc3', 'Nb4',
    ],
  },
  {
    id: 'w3-pirc-austrian',
    worldIndex: 3,
    eco: 'B09',
    name: 'Pirc Defense · Austrian Attack Clash',
    eraOrPlayers: 'Aggressive Central Clamp',
    strategySummary:
      'White constructs an aggressive e4-d4-f4 pawn storm while Black undermines it with c5.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black strikes at d4 with c5 and Qa5 before your attack connects.',
      yourJob: 'Castle quickly, defend d4 with Be3, and break through with e5!',
    },
    blackCounterBrief: {
      enemyPlan: 'White charges forward with f4 and e5 to blow open your Kingside.',
      yourJob: 'Chip away at d4 with c5 and cxd4, creating counterplay against White’s King.',
    },
    movesSan: [
      'e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'f4', 'Bg7', 'Nf3', 'O-O',
      'Bd3', 'Na6', 'O-O', 'c5', 'd5', 'Rb8', 'Qe2', 'Nc7', 'a4', 'a6',
      'Kh1', 'b6', 'Be3', 'e6',
    ],
  },
  {
    id: 'w3-old-indian',
    worldIndex: 3,
    eco: 'A54',
    name: 'Old Indian · Solid Center Wall',
    eraOrPlayers: 'Mikhail Chigorin',
    strategySummary:
      'Hold e5 firmly with d6-Nbd7, swap pawns in the center, and reroute Knights to c5.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black locks down e5 and waits to jump a Knight into c5.',
      yourJob: 'Trade on e5, castle, and control the d5 outpost with Nc3 and Be3.',
    },
    blackCounterBrief: {
      enemyPlan: 'White clamps down on space and prepares f4 or b4 flank thrusts.',
      yourJob: 'Hold e5, march Nc5 after a5, and fight actively for dark squares.',
    },
    movesSan: [
      'd4', 'Nf6', 'c4', 'd6', 'Nc3', 'Nbd7', 'e4', 'e5', 'Nf3', 'Be7',
      'Be2', 'O-O', 'O-O', 'c6', 'Re1', 'a6', 'Bf1', 'b5', 'a3', 'Bb7',
      'd5', 'cxd5', 'cxd5', 'Rc8',
    ],
  },
  {
    id: 'w3-english-double-fianchetto',
    worldIndex: 3,
    eco: 'A36',
    name: 'English Symmetrical · Twin Fianchetto',
    eraOrPlayers: 'Botvinnik Positional System',
    strategySummary:
      'Both sides aim g2/g7 Bishops across the center before erupting with e3-d4 or d5.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black plants a Bishop on g7 and threatens to clamp d4 with e5.',
      yourJob: 'Prepare d4 with Rb1-a3-b4 or Nge2-d4, breaking the tension on your terms.',
    },
    blackCounterBrief: {
      enemyPlan: 'White aims for an uncontested d4 break backed by e3 and Nge2.',
      yourJob: 'Stop White’s expansion with e5 and d6, keeping your g7 Bishop deadly.',
    },
    movesSan: [
      'c4', 'c5', 'g3', 'g6', 'Bg2', 'Bg7', 'Nc3', 'Nc6', 'e3', 'e6',
      'Nge2', 'Nge7', 'O-O', 'O-O', 'd4', 'cxd4', 'Nxd4', 'd5', 'cxd5', 'Nxd5',
      'Nxd5', 'exd5', 'Nxc6', 'bxc6',
    ],
  },
  {
    id: 'w3-stonewall-dutch',
    worldIndex: 3,
    eco: 'A90',
    name: 'Dutch Defense · Stonewall Fortress',
    eraOrPlayers: 'Mikhail Botvinnik Classic',
    strategySummary:
      'Black cements an iron c6-d5-e6-f5 Stonewall fortress, castles safely, and plants a Knight on e4.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black builds a rigid c6-d5-e6-f5 Stonewall and plants a Knight on e4.',
      yourJob: 'Castle Kingside, trade off Black’s dark-squared Bishop with Ba3, and target the weak e5 square.',
    },
    blackCounterBrief: {
      enemyPlan: 'White fianchettoes Bg2 and tries to swap your strong d6 Bishop with Ba3.',
      yourJob: 'Anchor d5-e6-c6-f5, castle behind your Stonewall shield, and leap your Knight onto e4!',
    },
    movesSan: [
      'd4', 'f5', 'g3', 'Nf6', 'Bg2', 'e6', 'Nf3', 'd5', 'O-O', 'Bd6',
      'c4', 'c6', 'b3', 'Qe7', 'a4', 'O-O', 'Ba3', 'Bxa3', 'Nxa3', 'Nbd7',
      'Nc2', 'Ne4', 'Nce1', 'b6',
    ],
  },

  // ======================== WORLD 4: Classical Open Battles ========================
  {
    id: 'w4-ruy-lopez-morphy',
    worldIndex: 4,
    eco: 'C84',
    name: 'Ruy Lopez · Morphy Closed Battle',
    eraOrPlayers: 'Paul Morphy (1858)',
    strategySummary:
      'White’s b5 Bishop retreats to c2 while Nb1 makes a classic 3-step tour to g3.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black chases your Bishop with a6-b5 and grabs Queenside space.',
      yourJob: 'Tuck the Bishop safely on c2, build c3-d4, and swing Nb1-d2-f1-g3 toward Black’s King.',
    },
    blackCounterBrief: {
      enemyPlan: 'White seals the center and transfers Knights to attack your castled King.',
      yourJob: 'Push a6-b5, defend e5 with Be7-d6, and open Queenside counterplay with Na5-c5.',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7',
      'Re1', 'b5', 'Bb3', 'd6', 'c3', 'O-O', 'h3', 'Na5', 'Bc2', 'c5',
      'd4', 'Qc7', 'Nbd2', 'Nc6',
    ],
  },
  {
    id: 'w4-ruy-berlin',
    worldIndex: 4,
    eco: 'C67',
    name: 'Ruy Lopez · Berlin Endgame Clash',
    eraOrPlayers: 'Kramnik vs. Kasparov (2000)',
    strategySummary:
      'Capture e4, trade Queens on move 9, and fight for endgame dominance.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black invites a Queen trade early to rely on a rock-solid Bishop pair.',
      yourJob: 'Win back e5 with dxe5, trade Queens, and use your Kingside pawn majority.',
    },
    blackCounterBrief: {
      enemyPlan: 'White tries to trap your King in the center after Qxd8+.',
      yourJob: 'Capture e4 bravely, swap Queens on d8, and activate your Bishops on open lines.',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6', 'O-O', 'Nxe4', 'd4', 'Nd6',
      'Bxc6', 'dxc6', 'dxe5', 'Nf5', 'Qxd8+', 'Kxd8', 'Nc3', 'Ke8', 'h3', 'Be7',
      'Rd1', 'Nh4', 'Nxh4', 'Bxh4',
    ],
  },
  {
    id: 'w4-giuoco-piano-break',
    worldIndex: 4,
    eco: 'C54',
    name: 'Giuoco Piano · Greco Central Sac',
    eraOrPlayers: 'Gioachino Greco (1620)',
    strategySummary:
      'Explode the center with c3-d4, endure Bb4+ check, and unleash sacrifices on f7.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black checks on b4 and captures e4 to disrupt your center.',
      yourJob: 'Block with Bd2, capture cleanly, and castle into a fierce tactical assault.',
    },
    blackCounterBrief: {
      enemyPlan: 'White builds a massive c3-d4 center to steamroll your King.',
      yourJob: 'Give check on b4, trade Bishops on d2, and smash White’s center with d5!',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd4', 'exd4',
      'cxd4', 'Bb4+', 'Bd2', 'Bxd2+', 'Nbxd2', 'd5', 'exd5', 'Nxd5', 'Qb3', 'Nce7',
      'O-O', 'O-O', 'Rfe1', 'c6',
    ],
  },
  {
    id: 'w4-evans-gambit',
    worldIndex: 4,
    eco: 'C52',
    name: 'Evans Gambit · Wing Sacrifice',
    eraOrPlayers: 'Capt. William Evans (1824)',
    strategySummary:
      'Sacrifice the b4 pawn to kick Black’s Bishop twice and storm the center with d4-Qb3.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black grabs your b4 pawn and hopes to hold the extra material.',
      yourJob: 'Gain huge tempo with c3, d4, and Qb3, aiming both Bishops directly at Black’s King.',
    },
    blackCounterBrief: {
      enemyPlan: 'White sacrifices b4 for unstoppable speed against f7.',
      yourJob: 'Eat b4, retreat your Bishop to a5-b6, and neutralize White’s attack with d6.',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4', 'Bxb4', 'c3', 'Ba5',
      'd4', 'exd4', 'O-O', 'dxc3', 'Qb3', 'Qf6', 'e5', 'Qg6', 'Nxc3', 'Nge7',
      'Ba3', 'O-O', 'Rad1', 'b5',
    ],
  },
  {
    id: 'w4-scotch-mieses',
    worldIndex: 4,
    eco: 'C45',
    name: 'Scotch Game · Mieses Queen Chase',
    eraOrPlayers: 'Jacques Mieses',
    strategySummary:
      'Trade Knights on c6, chase Black’s Queen with e5-Qe2, and open central lines.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black activates the Queen to e7 to pin your e5 pawn.',
      yourJob: 'Defend e5 with Qe2, swap pawns cleanly, and develop Nc3-Be3.',
    },
    blackCounterBrief: {
      enemyPlan: 'White doubles your c-pawns and shoves e5 forward.',
      yourJob: 'Plant Qe7, reroute your f6 Knight to d5, and counter-attack on the Queenside.',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Nf6', 'Nxc6', 'bxc6',
      'e5', 'Qe7', 'Qe2', 'Nd5', 'c4', 'Ba6', 'b3', 'g6', 'f4', 'O-O-O',
      'Qf2', 'Nb6', 'Be2', 'f6',
    ],
  },
  {
    id: 'w4-ponziani-counter',
    worldIndex: 4,
    eco: 'C44',
    name: 'Ponziani Opening · Sharp Counter',
    eraOrPlayers: 'Domenico Ponziani (1769)',
    strategySummary:
      'White pins c6 with Qa4 while Black captures e4 and counter-attacks swiftly.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black plays d5 immediately to punish your slow c3 move.',
      yourJob: 'Pin the c6 Knight with Qa4, recapture e5, and pressure the pinned pieces.',
    },
    blackCounterBrief: {
      enemyPlan: 'White intends d4 and Bb5 to overwhelm e5 and c6.',
      yourJob: 'Strike d5 right away, develop Bd6, and win back material with Qd5.',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'c3', 'd5', 'Qa4', 'Nf6', 'Nxe5', 'Bd6',
      'Nxc6', 'bxc6', 'd3', 'O-O', 'Be2', 'Re8', 'Bg5', 'Rb8', 'Qc2', 'h6',
      'Bh4', 'dxe4', 'dxe4', 'g5',
    ],
  },
  {
    id: 'w4-center-game',
    worldIndex: 4,
    eco: 'C22',
    name: 'Center Game · Paulsen Attack',
    eraOrPlayers: 'Louis Paulsen (1880)',
    strategySummary:
      'White’s Queen recaptures on d4 early, castles Queenside, and races against Black’s minor pieces.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black chases your Queen from d4 with Nc6 and Nf6.',
      yourJob: 'Slide the Queen safely to e3, develop Nc3-Bd2, and castle Queenside for attack.',
    },
    blackCounterBrief: {
      enemyPlan: 'White prepares O-O-O and a rapid Kingside pawn storm.',
      yourJob: 'Gain free tempo with Nc6, pin c3 with Bb4, and counter-attack e4!',
    },
    movesSan: [
      'e4', 'e5', 'd4', 'exd4', 'Qxd4', 'Nc6', 'Qe3', 'Nf6', 'Nc3', 'Bb4',
      'Bd2', 'O-O', 'O-O-O', 'Re8', 'Bc4', 'd6', 'f3', 'Na5', 'Be2', 'd5',
      'Qf2', 'd4', 'Nb1', 'Bxd2+',
    ],
  },
  {
    id: 'w4-vienna-gambit',
    worldIndex: 4,
    eco: 'C29',
    name: 'Vienna Gambit · Central Recapture',
    eraOrPlayers: 'Rudolf Spielmann',
    strategySummary:
      'White throws f4 forward on move 3 while Black strikes back in the center with d5.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black plays d5 and Nxe4 to dismantle your Kingside attack.',
      yourJob: 'Develop Nf3 and Qf3, win back the center, and exploit the open f-file.',
    },
    blackCounterBrief: {
      enemyPlan: 'White aims to open the f-file and swarm your King.',
      yourJob: 'Counter in the center with d5 and Nxe4, trading down cleanly to neutralize White.',
    },
    movesSan: [
      'e4', 'e5', 'Nc3', 'Nf6', 'f4', 'd5', 'fxe5', 'Nxe4', 'Nf3', 'Be7',
      'd4', 'O-O', 'Bd3', 'f5', 'exf6', 'Nxf6', 'O-O', 'c5', 'dxc5', 'Bxc5+',
      'Kh1', 'Nc6', 'Bg5', 'Bg4',
    ],
  },
  {
    id: 'w4-ruy-exchange',
    worldIndex: 4,
    eco: 'C69',
    name: 'Ruy Lopez · Exchange Variation',
    eraOrPlayers: 'Fischer vs. Spassky',
    strategySummary:
      'Swap Bishop for Knight on c6, shatter Black’s pawns, and open the d-file for an endgame push.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black uses the Bishop pair to compensate for doubled c-pawns.',
      yourJob: 'Crack open the d-file with d4, trade Queens, and march your Kingside majority.',
    },
    blackCounterBrief: {
      enemyPlan: 'White trades down to exploit your doubled c6/c7 pawns.',
      yourJob: 'Protect e5 with f6, trade Queens actively, and mobilize both Bishops!',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6', 'dxc6', 'O-O', 'f6',
      'd4', 'exd4', 'Nxd4', 'c5', 'Nb3', 'Qxd1', 'Rxd1', 'Bd7', 'Bf4', 'O-O-O',
      'Nc3', 'Ne7', 'Rd2', 'Ng6',
    ],
  },
  {
    id: 'w4-four-knights-rubinstein',
    worldIndex: 4,
    eco: 'C48',
    name: 'Four Knights · Rubinstein Leap',
    eraOrPlayers: 'Akiba Rubinstein (1912)',
    strategySummary:
      'Black leaps a Knight boldly into d4, triggering mass exchanges on the center squares.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black sacrifices e5 temporarily by jumping Nd4 to attack your Bishop and c3.',
      yourJob: 'Trade off the dangerous d4 Knight, capture safely, and lock down the e-file.',
    },
    blackCounterBrief: {
      enemyPlan: 'White pins your c6 Knight and tries to strangle your center.',
      yourJob: 'Leap into d4, defend c5 with Bc5, and simplify into active piece play!',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6', 'Bb5', 'Nd4', 'Nxd4', 'exd4',
      'e5', 'dxc3', 'exf6', 'Qxf6', 'dxc3', 'Qe5+', 'Qe2', 'Qxe2+', 'Bxe2', 'd5',
      'Bf4', 'c6', 'O-O-O', 'Be7',
    ],
  },

  // ======================== WORLD 5: Fighting Asymmetry ========================
  {
    id: 'w5-sicilian-najdorf',
    worldIndex: 5,
    eco: 'B90',
    name: 'Sicilian Najdorf · English Attack',
    eraOrPlayers: 'Bobby Fischer & Garry Kasparov',
    strategySummary:
      'Sharp central trades, multi-step Knight maneuvering on d4-b3, and opposite-side storming.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black opens the c-file and strikes e5 to drive your Knight away.',
      yourJob: 'Plant Be3-f3-Qd2, castle Queenside, and launch g4-h4 against Black’s King.',
    },
    blackCounterBrief: {
      enemyPlan: 'White tries to bury your Kingside under a massive g4-h4 pawn storm.',
      yourJob: 'Stop Bb5+ with a6, thrust e5 to kick White’s Knight, and counter-attack on c4!',
    },
    movesSan: [
      'e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6',
      'Be3', 'e5', 'Nb3', 'Be6', 'f3', 'Be7', 'Qd2', 'O-O', 'O-O-O', 'Nbd7',
      'g4', 'b5', 'g5', 'b4',
    ],
  },
  {
    id: 'w5-sicilian-dragon',
    worldIndex: 5,
    eco: 'B76',
    name: 'Sicilian Dragon · Yugoslav Attack',
    eraOrPlayers: 'High-Octane Opposite Attacks',
    strategySummary:
      'Dragon Bishop aims at c3 while White prepares Bh6 and h4-h5 against g6.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black uses Bg7, Rc8, and Qa5 to blow up your Queenside castle.',
      yourJob: 'Castle long, protect your King with Kb1, and trade off the Dragon Bishop with Bh6.',
    },
    blackCounterBrief: {
      enemyPlan: 'White plays Bh6 and h4-h5 to rip open your h-file.',
      yourJob: 'Unleash Rc8, Ne5, and Nc4 to smash White’s c3 shield before h5 hits!',
    },
    movesSan: [
      'e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6',
      'Be3', 'Bg7', 'f3', 'O-O', 'Qd2', 'Nc6', 'Bc4', 'Bd7', 'O-O-O', 'Rc8',
      'Bb3', 'Ne5', 'h4', 'Nc4',
    ],
  },
  {
    id: 'w5-sicilian-scheveningen',
    worldIndex: 5,
    eco: 'B85',
    name: 'Sicilian Scheveningen · Classical Duel',
    eraOrPlayers: 'Garry Kasparov (1985)',
    strategySummary:
      'Solid small d6-e6 center battles against White’s f4-Qf3 Kingside buildup.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black builds a compact d6-e6-a6 fortress ready for b5.',
      yourJob: 'Castle Kingside, advance f4 and a4 to block b5, and steer the Queen to g3.',
    },
    blackCounterBrief: {
      enemyPlan: 'White masses f4, Qf3, and Qg3 to aim at your King.',
      yourJob: 'Protect your King with O-O, expand Queenside with a6-b5, and place Qc7-Bb7.',
    },
    movesSan: [
      'e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e6',
      'Be2', 'Be7', 'O-O', 'O-O', 'f4', 'Nc6', 'Be3', 'a6', 'a4', 'Qc7',
      'Kh1', 'Re8', 'Bf3', 'Rb8',
    ],
  },
  {
    id: 'w5-sicilian-sveshnikov',
    worldIndex: 5,
    eco: 'B33',
    name: 'Sicilian Sveshnikov · Knight Odyssey',
    eraOrPlayers: 'Carlsen vs. Caruana (2018)',
    strategySummary:
      'White’s Knight leaps 4 times (g1-f3-d4-b5-a3) while Black accepts a d5 hole for dynamic counterplay.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black chases your Knight off d4 and aims for a big f5 Kingside break.',
      yourJob: 'Jump Nb5 to probe d6, reroute Na3-c2, and clamp down on the weak d5 square.',
    },
    blackCounterBrief: {
      enemyPlan: 'White plants Bg5 and Nd5 to suffocate your d6 pawn forever.',
      yourJob: 'Kick White’s Knight with a6, trade dark threats, and charge forward with f5!',
    },
    movesSan: [
      'e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e5',
      'Ndb5', 'd6', 'Bg5', 'a6', 'Na3', 'b5', 'Bxf6', 'gxf6', 'Nd5', 'f5',
      'Bd3', 'Be6', 'O-O', 'Bxd5',
    ],
  },
  {
    id: 'w5-sicilian-alapin',
    worldIndex: 5,
    eco: 'B22',
    name: 'Sicilian Alapin · Central Takeover',
    eraOrPlayers: 'Semyon Alapin (1898)',
    strategySummary:
      'White clears the center with c3-d4 while Black’s Knight hops g8-f6-d5-b6.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black strikes at d4 with d6, Nc6, and cxd4 to leave you an isolated pawn.',
      yourJob: 'Push e5 to kick Nf6, recapture cxd4 cleanly, and develop Bc4-O-O against d5.',
    },
    blackCounterBrief: {
      enemyPlan: 'White claims a big central pawn duo with c3 and d4.',
      yourJob: 'Hop your Knight to d5, trade on d4, and pile pressure onto White’s d4 square.',
    },
    movesSan: [
      'e4', 'c5', 'c3', 'Nf6', 'e5', 'Nd5', 'd4', 'cxd4', 'Nf3', 'Nc6',
      'cxd4', 'd6', 'Bc4', 'Nb6', 'Bb5', 'dxe5', 'Nxe5', 'Bd7', 'Nxd7', 'Qxd7',
      'O-O', 'e6', 'Nc3', 'Be7',
    ],
  },
  {
    id: 'w5-accelerated-dragon',
    worldIndex: 5,
    eco: 'B38',
    name: 'Accelerated Dragon · Maróczy Bind',
    eraOrPlayers: 'Géza Maróczy Bind',
    strategySummary:
      'White builds the c4+e4 Maróczy clamp while Black attacks with Qa5 and d6-a6.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black tries to break free with d5 or b5 counter-strikes.',
      yourJob: 'Lock down d5 with c4 and e4, defend d4 with Be3, and control every central lane.',
    },
    blackCounterBrief: {
      enemyPlan: 'White locks down d5 permanently with the c4-e4 bind.',
      yourJob: 'Develop Bg7, strike d4 with Qa5 and Nxd4, and undermine White’s bind.',
    },
    movesSan: [
      'e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'g6', 'c4', 'Bg7',
      'Be3', 'Nf6', 'Nc3', 'O-O', 'Be2', 'd6', 'O-O', 'Bd7', 'Qd2', 'Nxd4',
      'Bxd4', 'Bc6', 'f3', 'a5',
    ],
  },
  {
    id: 'w5-french-winawer',
    worldIndex: 5,
    eco: 'C18',
    name: 'French Winawer · Poisoned Wing Battle',
    eraOrPlayers: 'Mikhail Botvinnik',
    strategySummary:
      'Pin Nc3, damage White’s pawns with Bxc3+, and raid g2 with the Queen.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black doubles your c-pawns and targets g2 with Qc7-Qa5 or Qg5.',
      yourJob: 'Sacrifice g2 to activate your dark-squared Bishop and attack Black’s uncastled King!',
    },
    blackCounterBrief: {
      enemyPlan: 'White drives Qg4 onto g7 to shatter your Kingside structure.',
      yourJob: 'Trade on c3, attack White’s weak c4/d4 pawns, and hold the Kingside with Nf5.',
    },
    movesSan: [
      'e4', 'e6', 'd4', 'd5', 'Nc3', 'Bb4', 'e5', 'c5', 'a3', 'Bxc3+',
      'bxc3', 'Ne7', 'Qg4', 'Qc7', 'Qxg7', 'Rg8', 'Qxh7', 'cxd4', 'Ne2', 'Nbc6',
      'f4', 'dxc3', 'Qd3', 'd4',
    ],
  },
  {
    id: 'w5-french-advance',
    worldIndex: 5,
    eco: 'C02',
    name: 'French Advance · Battle for d4',
    eraOrPlayers: 'Aaron Nimzowitsch',
    strategySummary:
      'Black piles c5, Nc6, and Qb6 onto d4 while White fights back along the center.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black loads maximum artillery onto your d4 pawn base.',
      yourJob: 'Defend d4 with c3 and Nf3, trade on c5, and keep your Bishop pair active.',
    },
    blackCounterBrief: {
      enemyPlan: 'White locks e5 and stifles your light-squared Bishop.',
      yourJob: 'Gang up on d4 with c5, Nc6, Qb6, and cxd4 to shatter White’s pawn chain!',
    },
    movesSan: [
      'e4', 'e6', 'd4', 'd5', 'e5', 'c5', 'c3', 'Nc6', 'Nf3', 'Qb6',
      'a3', 'c4', 'Nbd2', 'Na5', 'Be2', 'Bd7', 'O-O', 'Ne7', 'Rb1', 'Qc7',
      'Re1', 'h6', 'Nf1', 'O-O-O',
    ],
  },
  {
    id: 'w5-french-tarrasch',
    worldIndex: 5,
    eco: 'C06',
    name: 'French Tarrasch · Knight Tour & Central Swap',
    eraOrPlayers: 'Siegbert Tarrasch',
    strategySummary:
      'Avoid the Bb4 pin with Nd2, then maneuver the Knights around the c5 central clash.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black shifts Nfd7-c6 and hits d4 with c5 to win center space.',
      yourJob: 'Support d4 with c3, reroute Nb3 to control c5, and hold the dark squares.',
    },
    blackCounterBrief: {
      enemyPlan: 'White clamps e5 and builds a steady Kingside edge.',
      yourJob: 'Attack d4 with c5 and Nc6, forcing trades that free your pieces.',
    },
    movesSan: [
      'e4', 'e6', 'd4', 'd5', 'Nd2', 'Nf6', 'e5', 'Nfd7', 'Bd3', 'c5',
      'c3', 'Nc6', 'Ne2', 'cxd4', 'cxd4', 'f6', 'exf6', 'Nxf6', 'O-O', 'Bd6',
      'Nf3', 'Qc7', 'Bg5', 'O-O',
    ],
  },
  {
    id: 'w5-caro-advance',
    worldIndex: 5,
    eco: 'B12',
    name: 'Caro-Kann Advance · Short System',
    eraOrPlayers: 'Nigel Short / Mikhail Tal',
    strategySummary:
      'Black develops the light Bishop outside to f5 before closing with e6 and attacking with c5.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black brings Bf5 cleanly and strikes your center with c5.',
      yourJob: 'Protect d4 with Be2-O-O-c3, trade on c5, and attack the weakened Queenside.',
    },
    blackCounterBrief: {
      enemyPlan: 'White claims e5 space and expands quickly on the Kingside.',
      yourJob: 'Get Bf5 out early, counter with c5-Nc6, and challenge d4 cleanly.',
    },
    movesSan: [
      'e4', 'c6', 'd4', 'd5', 'e5', 'Bf5', 'Nf3', 'e6', 'Be2', 'c5',
      'Be3', 'Qb6', 'Nc3', 'Nc6', 'O-O', 'cxd4', 'Nxd4', 'Nxd4', 'Bxd4', 'Qa5',
      'Bb5+', 'Kd8', 'a3', 'Ne7',
    ],
  },

  // ======================== WORLD 6: Queen's Gambit & Hypermodern ========================
  {
    id: 'w6-qgd-orthodox',
    worldIndex: 6,
    eco: 'D60',
    name: "Queen's Gambit Declined · Minority Duel",
    eraOrPlayers: 'Capablanca vs. Alekhine (1927)',
    strategySummary:
      'Classical positional battle with pins, pawn captures on c4/d5, and Rook lifts.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black defends d5 solidly and prepares to free the c8 Bishop with dxc4.',
      yourJob: 'Keep tension until Black moves the Bishop twice, then open the c-file.',
    },
    blackCounterBrief: {
      enemyPlan: 'White builds central pressure with Rc1, Bd3, and O-O.',
      yourJob: 'Wait until White’s f1 Bishop moves, then capture on c4 and counter with c5!',
    },
    movesSan: [
      'd4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O',
      'Nf3', 'Nbd7', 'Rc1', 'c6', 'Bd3', 'dxc4', 'Bxc4', 'Nd5', 'Bxe7', 'Qxe7',
      'O-O', 'Nxc3', 'Rxc3', 'e5',
    ],
  },
  {
    id: 'w6-qga-classical',
    worldIndex: 6,
    eco: 'D27',
    name: "Queen's Gambit Accepted · Central Clash",
    eraOrPlayers: 'Steinitz & Anand',
    strategySummary:
      'Black takes c4 to lure White’s Bishop out, then strikes immediately with c5-cxd4.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black targets your isolated d4 pawn after c5 and cxd4.',
      yourJob: 'Recapture c4 with tempo, activate your pieces rapidly, and attack Black’s King.',
    },
    blackCounterBrief: {
      enemyPlan: 'White recaptures c4 easily and tries to dominate the center.',
      yourJob: 'Hit back with c5 and a6-b5, activating your light Bishop to b7!',
    },
    movesSan: [
      'd4', 'd5', 'c4', 'dxc4', 'Nf3', 'Nf6', 'e3', 'e6', 'Bxc4', 'c5',
      'O-O', 'a6', 'Qe2', 'b5', 'Bb3', 'Bb7', 'Rd1', 'Nbd7', 'Nc3', 'Bd6',
      'e4', 'cxd4', 'Nxd4', 'Qb8',
    ],
  },
  {
    id: 'w6-semi-slav-meran',
    worldIndex: 6,
    eco: 'D47',
    name: 'Semi-Slav · Meran Counterattack',
    eraOrPlayers: 'Rubinstein (1924)',
    strategySummary:
      'Black captures c4 and pushes b5-Bb7-c5 to explode down the Queenside.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black grabs Queenside territory with b5 and activates Bb7 like a cannon.',
      yourJob: 'Retreat Bd3 cleanly, push e4 to blast the center, and launch e5!',
    },
    blackCounterBrief: {
      enemyPlan: 'White aims to push e4-e5 and crush your center.',
      yourJob: 'Snatch c4, expand with b5, place Bb7, and strike White’s center with c5.',
    },
    movesSan: [
      'd4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'e6', 'e3', 'Nbd7',
      'Bd3', 'dxc4', 'Bxc4', 'b5', 'Bd3', 'Bb7', 'O-O', 'a6', 'e4', 'c5',
      'd5', 'c4', 'Bc2', 'Qc7',
    ],
  },
  {
    id: 'w6-nimzo-classical',
    worldIndex: 6,
    eco: 'E32',
    name: 'Nimzo-Indian · Capablanca Structural Fight',
    eraOrPlayers: 'Aron Nimzowitsch',
    strategySummary:
      'Black pins c3, trades on c3 without allowing doubled pawns, and locks down dark squares.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black trades the dark Bishop to double your pawns and blockade c4.',
      yourJob: 'Guard c3 with Qc2, recapture cleanly with Qxc3, and dominate with your Bishop pair.',
    },
    blackCounterBrief: {
      enemyPlan: 'White captures on c3 with the Queen and pushes e4 for massive space.',
      yourJob: 'Swap on c3, plant Bb7 and d6, and strike White’s center with c5!',
    },
    movesSan: [
      'd4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4', 'Qc2', 'O-O', 'a3', 'Bxc3+',
      'Qxc3', 'b6', 'Bg5', 'Bb7', 'e3', 'd6', 'Ne2', 'Nbd7', 'Qd3', 'c5',
      'Nc3', 'h6', 'Bh4', 'cxd4',
    ],
  },
  {
    id: 'w6-queens-indian',
    worldIndex: 6,
    eco: 'E15',
    name: "Queen's Indian · Fianchetto Duel",
    eraOrPlayers: 'Anatoly Karpov',
    strategySummary:
      'Both sides battle over e4 using fianchettoed Bishops and deep central pawn exchanges.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black locks e4 down with Bb7 and Ne4.',
      yourJob: 'Fianchetto g2, play Bd2 to challenge Bb4+, and push d5 at the right moment.',
    },
    blackCounterBrief: {
      enemyPlan: 'White uses Bg2 and Qc2 to force e4.',
      yourJob: 'Control e4 from b7, give check with Ba6 or Bb4+, and neutralize d4 with c5.',
    },
    movesSan: [
      'd4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6', 'g3', 'Ba6', 'b3', 'Bb4+',
      'Bd2', 'Be7', 'Bg2', 'c6', 'Bc3', 'd5', 'Ne5', 'Nfd7', 'Nxd7', 'Nxd7',
      'Nd2', 'O-O', 'O-O', 'Rc8',
    ],
  },
  {
    id: 'w6-kid-mar-del-plata',
    worldIndex: 6,
    eco: 'E97',
    name: "King's Indian · Mar del Plata Race",
    eraOrPlayers: 'Najdorf / Kasparov',
    strategySummary:
      'White storms the Queenside with c5-b4 while Black hurls f5-g5-f4 at White’s King.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black shifts Ne8 and f5 to storm your castled King.',
      yourJob: 'Lock the center with d5, step Nd3-c4, and rip open Black’s Queenside with c5!',
    },
    blackCounterBrief: {
      enemyPlan: 'White pushes c5 and Rc1 to break through on the Queenside.',
      yourJob: 'Retreat Nf6-e8, push f5 and f4, and unleash your Kingside pawn wave!',
    },
    movesSan: [
      'd4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O',
      'Be2', 'e5', 'O-O', 'Nc6', 'd5', 'Ne7', 'Ne1', 'Nd7', 'Nd3', 'f5',
      'Bd2', 'Nf6', 'f3', 'f4',
    ],
  },
  {
    id: 'w6-grunfeld-exchange',
    worldIndex: 6,
    eco: 'D85',
    name: 'Grünfeld Defense · Center Shatter',
    eraOrPlayers: 'Ernst Grünfeld (1922)',
    strategySummary:
      'Hand White an imposing e4-d4 center, then smash it apart with c5 and Bg7.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black sacrifices central space to hit your d4 pawn with c5, Nc6, and Qa5.',
      yourJob: 'Guard d4 with Be3-Rb1, advance d5 when timed right, and push your passed pawn.',
    },
    blackCounterBrief: {
      enemyPlan: 'White keeps e4-d4 intact and drives your Knights backward.',
      yourJob: 'Trade on c3, hammer d4 with c5-Nc6-Bg4, and pin White’s defenders!',
    },
    movesSan: [
      'd4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5', 'cxd5', 'Nxd5', 'e4', 'Nxc3',
      'bxc3', 'Bg7', 'Bc4', 'c5', 'Ne2', 'Nc6', 'Be3', 'O-O', 'O-O', 'Bg4',
      'f3', 'Na5', 'Bxf7+', 'Rxf7',
    ],
  },
  {
    id: 'w6-benko-gambit',
    worldIndex: 6,
    eco: 'A57',
    name: 'Benko Gambit · Queenside File Siege',
    eraOrPlayers: 'Pal Benko (1970s)',
    strategySummary:
      'Black sacrifices b5 and a6 to capture Bxa6 and seize both half-open a/b files.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black sacrifices a pawn for relentless pressure down the a- and b-files.',
      yourJob: 'Return or consolidate your Queenside, place g3-Kg2, and centralize with Nf3-e4.',
    },
    blackCounterBrief: {
      enemyPlan: 'White pockets your pawn and tries to shut down your Queenside files.',
      yourJob: 'Offer b5-a6, recapture Bxa6 to deny castling, and double Rooks on a/b!',
    },
    movesSan: [
      'd4', 'Nf6', 'c4', 'c5', 'd5', 'b5', 'cxb5', 'a6', 'bxa6', 'Bxa6',
      'Nc3', 'd6', 'e4', 'Bxf1', 'Kxf1', 'g6', 'g3', 'Bg7', 'Kg2', 'O-O',
      'Nf3', 'Nbd7', 'h3', 'Qb6',
    ],
  },
  {
    id: 'w6-dutch-leningrad',
    worldIndex: 6,
    eco: 'A88',
    name: 'Dutch Leningrad · Central e5 Thrust',
    eraOrPlayers: 'Viktor Korchnoi',
    strategySummary:
      'Black builds toward e5 with Qe8-d6-Nc6 while White probes b4-b5.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black prepares e5 to open diagonals for the g7 Bishop and f5 Rook.',
      yourJob: 'Seize space on the Queenside with b4 and c5 while neutralizing e5 with dxe6 or Qc2.',
    },
    blackCounterBrief: {
      enemyPlan: 'White opens the c-file and crushes your Queenside flank.',
      yourJob: 'Anchor d6-Qe8, maneuver Nc6-d8, and strike e5 cleanly!',
    },
    movesSan: [
      'd4', 'f5', 'g3', 'Nf6', 'Bg2', 'g6', 'Nf3', 'Bg7', 'O-O', 'O-O',
      'c4', 'd6', 'Nc3', 'Qe8', 'b3', 'Na6', 'Bb2', 'c6', 'd5', 'Nc5',
      'Nd4', 'Bd7', 'b4', 'Nce4',
    ],
  },
  {
    id: 'w6-bogo-indian',
    worldIndex: 6,
    eco: 'E11',
    name: 'Bogo-Indian · Quick Check & Dark Clamp',
    eraOrPlayers: 'Efim Bogoljubov',
    strategySummary:
      'Check on b4, trade Bishops on d2, and anchor Black pawns firmly onto dark squares.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black checks on b4 and sets an impenetrable e5-d6 dark-square shell.',
      yourJob: 'Block with Bd2, recapture Qxd2, and push e4-d5 for central superiority.',
    },
    blackCounterBrief: {
      enemyPlan: 'White claims the Bishop pair and tries to crush you in the center.',
      yourJob: 'Give Bb4+, trade dark Bishops, and lock the center with d6-e5!',
    },
    movesSan: [
      'd4', 'Nf6', 'c4', 'e6', 'Nf3', 'Bb4+', 'Bd2', 'Qe7', 'g3', 'Nc6',
      'Bg2', 'Bxd2+', 'Qxd2', 'O-O', 'O-O', 'd6', 'Nc3', 'e5', 'd5', 'Nb8',
      'e4', 'a5', 'Ne1', 'Na6',
    ],
  },

  // ======================== WORLD 7: Tactical Fireworks & Gambits ========================
  {
    id: 'w7-fried-liver',
    worldIndex: 7,
    eco: 'C57',
    name: 'Fried Liver Attack · King Hunt',
    eraOrPlayers: 'Giulio Polerio (1606)',
    strategySummary:
      'Knight leaps g1-f3-g5-f7 to sacrifice itself and drag Black’s King into the center.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black tries to defend d5 with Nxd5 and survive up a piece.',
      yourJob: 'Sacrifice Nxf7!, check with Qf3+, and pin the exposed Knight on d5!',
    },
    blackCounterBrief: {
      enemyPlan: 'White sacrifices a Knight on f7 to hunt your King across the board.',
      yourJob: 'Accept the King walk to e6, defend d5 with Nce7-c6, and consolidate!',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Nxd5',
      'Nxf7', 'Kxf7', 'Qf3+', 'Ke6', 'Nc3', 'Nce7', 'd4', 'c6', 'Bg5', 'h6',
      'Bxe7', 'Bxe7', 'O-O-O', 'Rf8',
    ],
  },
  {
    id: 'w7-traxler',
    worldIndex: 7,
    eco: 'C57',
    name: 'Traxler Counterattack · Mutual Sacrifice',
    eraOrPlayers: 'Karel Traxler (1890)',
    strategySummary:
      'Black ignores Ng5 and sacrifices Bxf2+ to launch a counter-checkmate raid!',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black counters Nxf7 with Bxf2+ and Nxe4+ to hunt your King.',
      yourJob: 'Capture Kxf2, tuck your King safely back to g1, and defend against Qh4.',
    },
    blackCounterBrief: {
      enemyPlan: 'White wants to fork your Queen and Rook on f7.',
      yourJob: 'Ignore f7! Sacrifice Bxf2+, check with Nxe4+, and hurl Qh4 at White’s King!',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'Bc5', 'Nxf7', 'Bxf2+',
      'Kf1', 'Qe7', 'Nxh8', 'd5', 'exd5', 'Nd4', 'd6', 'Qxd6', 'Kxf2', 'Ne4+',
      'Kg1', 'Qf6', 'Qe1', 'Nxc2',
    ],
  },
  {
    id: 'w7-kings-gambit',
    worldIndex: 7,
    eco: 'C39',
    name: "King's Gambit · Kieseritzky Storm",
    eraOrPlayers: 'Romantic Era Classic',
    strategySummary:
      'Sacrifice the f4 pawn, push h4 to break g5, and jump the Knight from g1-f3-e5-d3.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black clutches the extra f4 pawn using g5-g4.',
      yourJob: 'Smash the g-pawn chain with h4, jump Ne5, and open the f-file with Bxf4.',
    },
    blackCounterBrief: {
      enemyPlan: 'White blasts open the f-file and raids f7 with Bc4 and d4.',
      yourJob: 'Eat f4, push g5-g4 to kick White’s Knight, and strike back in the center with d5!',
    },
    movesSan: [
      'e4', 'e5', 'f4', 'exf4', 'Nf3', 'g5', 'h4', 'g4', 'Ne5', 'Nf6',
      'Bc4', 'd5', 'exd5', 'Bd6', 'd4', 'Nh5', 'Nc3', 'Qe7', 'Bb5+', 'Kd8',
      'O-O', 'Bxe5', 'dxe5', 'Qxh4',
    ],
  },
  {
    id: 'w7-danish-gambit',
    worldIndex: 7,
    eco: 'C21',
    name: 'Danish Gambit · Double Pawn Sacrifice',
    eraOrPlayers: 'Severin From (1867)',
    strategySummary:
      'Give up TWO pawns so both White Bishops fire down open diagonals at Black’s Kingside.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black scoops up c3 and b2 to win two pawns.',
      yourJob: 'Recapture Bxb2, aim both Bishops at Black’s King, and strike with Qb3-Ne2.',
    },
    blackCounterBrief: {
      enemyPlan: 'White sacrifices two pawns to unleash unstoppable diagonal threats.',
      yourJob: 'Give back one pawn cleanly with d5 and Bb4+ to shut down White’s initiative!',
    },
    movesSan: [
      'e4', 'e5', 'd4', 'exd4', 'c3', 'dxc3', 'Bc4', 'cxb2', 'Bxb2', 'd5',
      'Bxd5', 'Nf6', 'Bxf7+', 'Kxf7', 'Qxd8', 'Bb4+', 'Qd2', 'Bxd2+', 'Nxd2', 'c5',
      'Ngf3', 'Nc6', 'O-O', 'Rd8',
    ],
  },
  {
    id: 'w7-smith-morra',
    worldIndex: 7,
    eco: 'B21',
    name: 'Smith-Morra Gambit · Open File Siege',
    eraOrPlayers: 'Ken Smith & Pierre Morra',
    strategySummary:
      'White sacrifices a pawn on c3 to place Rooks on c1/d1 and blast through the center.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black hopes to hold the extra pawn behind a solid e6-d6 shell.',
      yourJob: 'Place Bc4, Qe2, Rd1, and e5! Use every open file against Black’s King.',
    },
    blackCounterBrief: {
      enemyPlan: 'White aims Bc4 and Qe2 at e6 while doubling Rooks on c1/d1.',
      yourJob: 'Accept c3, build a resilient d6-e6-Be7 wall, and trade attacking pieces!',
    },
    movesSan: [
      'e4', 'c5', 'd4', 'cxd4', 'c3', 'dxc3', 'Nxc3', 'Nc6', 'Nf3', 'd6',
      'Bc4', 'e6', 'O-O', 'Nf6', 'Qe2', 'Be7', 'Rd1', 'e5', 'h3', 'O-O',
      'Be3', 'Be6', 'Rac1', 'Rc8',
    ],
  },
  {
    id: 'w7-stafford-gambit',
    worldIndex: 7,
    eco: 'C42',
    name: 'Stafford Gambit · Tactical Minefield',
    eraOrPlayers: 'Eric Rosen Favorite',
    strategySummary:
      'Black sacrifices the e5 pawn for rapid Bc5, Bg4, and Queen traps against White’s King.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black sets sneaky pins with Bc5, h5, and Qd6 targeting g3 and f2.',
      yourJob: 'Refuse greed! Defend cleanly with d3, Be2, c3, and Be3 to trade off threats.',
    },
    blackCounterBrief: {
      enemyPlan: 'White clings to an extra pawn and tries to consolidate with O-O.',
      yourJob: 'Aim Bc5 at f2, swing h5-Ng4 or Qd6, and punish any careless White move!',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nf6', 'Nxe5', 'Nc6', 'Nxc6', 'dxc6', 'd3', 'Bc5',
      'Be2', 'h5', 'c3', 'Ng4', 'd4', 'Qh4', 'g3', 'Qf6', 'f3', 'h4',
      'Rg1', 'hxg3', 'hxg3', 'Rh2',
    ],
  },
  {
    id: 'w7-budapest-gambit',
    worldIndex: 7,
    eco: 'A52',
    name: 'Budapest Gambit · Knight Ambush',
    eraOrPlayers: 'Budapest Masters (1916)',
    strategySummary:
      'Black’s Knight hops g8-f6-g4-e5, pinning and capturing while chasing White’s dark squares.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black hops Ng4-Qe7 and Bb4+ to win back the e5 pawn with tempo.',
      yourJob: 'Develop Bf4-Nf3-Nbd2, give back e5 safely if needed, and push a3!',
    },
    blackCounterBrief: {
      enemyPlan: 'White tries to keep the e5 pawn forever.',
      yourJob: 'Jump Ng4, throw Bb4+ and Qe7 to gang up on e5, and capture cleanly!',
    },
    movesSan: [
      'd4', 'Nf6', 'c4', 'e5', 'dxe5', 'Ng4', 'Bf4', 'Nc6', 'Nf3', 'Bb4+',
      'Nbd2', 'Qe7', 'a3', 'Ngxe5', 'Nxe5', 'Nxe5', 'e3', 'Bxd2+', 'Qxd2', 'd6',
      'Be2', 'O-O', 'O-O', 'b6',
    ],
  },
  {
    id: 'w7-albin-counter',
    worldIndex: 7,
    eco: 'D08',
    name: 'Albin Countergambit · Wedge on d4',
    eraOrPlayers: 'Adolf Albin (1893)',
    strategySummary:
      'Shove a wedge pawn onto d4, castle Queenside, and unleash a Kingside storm.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black drives d4 into your camp and castles long to throw g5-h5 at your King.',
      yourJob: 'Fianchetto Bg2 to hit d4, castle Kingside, and counter-attack on b4-a4!',
    },
    blackCounterBrief: {
      enemyPlan: 'White plays g3-Bg2 to nibble away at your forward d4 pawn.',
      yourJob: 'Support d4 with Nc6, castle Queenside, and charge g5-h5!',
    },
    movesSan: [
      'd4', 'd5', 'c4', 'e5', 'dxe5', 'd4', 'Nf3', 'Nc6', 'g3', 'Be6',
      'Nbd2', 'Qd7', 'Bg2', 'O-O-O', 'O-O', 'Bh3', 'a3', 'h5', 'b4', 'h4',
      'Bxh3', 'Qxh3', 'Ng5', 'Qf5',
    ],
  },
  {
    id: 'w7-scotch-gambit',
    worldIndex: 7,
    eco: 'C44',
    name: 'Scotch Gambit · Sacrificial Tempo',
    eraOrPlayers: 'Paul Morphy Attacking Style',
    strategySummary:
      'Skip recapturing d4 and throw pieces toward f7 while Black fights back with Bb4+.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black takes on d4 and checks on b4 to untangle.',
      yourJob: 'Block with c3, sacrifice on b4 if needed, and launch Qb3/Ba3 against Black’s King!',
    },
    blackCounterBrief: {
      enemyPlan: 'White tries to keep your King trapped in the center forever.',
      yourJob: 'Capture cxd4, deliver Bb4+, trade Queenside threats, and seize the initiative with d5!',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Bc4', 'Bc5', 'c3', 'Nf6',
      'cxd4', 'Bb4+', 'Bd2', 'Bxd2+', 'Nbxd2', 'd5', 'exd5', 'Nxd5', 'Qb3', 'Na5',
      'Qa4+', 'Nc6', 'O-O', 'O-O',
    ],
  },
  {
    id: 'w7-greco-counter',
    worldIndex: 7,
    eco: 'C54',
    name: 'Greco Gambit · Sacrifice & Pin',
    eraOrPlayers: 'Gioachino Greco (1620)',
    strategySummary:
      'Black takes e4 amid central pins, forcing White to sacrifice on f7+ and weave a mating net.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black eats e4 and tries to pin your Knight with d5.',
      yourJob: 'Castle right into the attack, open the e-file with Ba3/Re1, and catch Black’s King!',
    },
    blackCounterBrief: {
      enemyPlan: 'White castles and pins your King down the open e-file.',
      yourJob: 'Trade on c3, play d5 to break the c4 Bishop’s diagonal, and hold!',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd4', 'exd4',
      'cxd4', 'Bb4+', 'Nc3', 'Nxe4', 'O-O', 'Bxc3', 'd5', 'Bf6', 'Re1', 'Ne7',
      'Rxe4', 'd6', 'Bg5', 'Bxg5',
    ],
  },

  // ======================== WORLD 8: Immortal Grandmaster Masterpieces ========================
  {
    id: 'w8-opera-game',
    worldIndex: 8,
    eco: 'C41',
    name: "Morphy's Opera Game (1858)",
    eraOrPlayers: 'Paul Morphy vs. Duke of Brunswick',
    strategySummary:
      'Morphy sacrifices a Knight on b5 to drag Black’s forces into a paralyzing pin before O-O-O.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black tries to stay material ahead after trading on f3 and clinging to b7.',
      yourJob: 'Sacrifice Nxb5!, castle long with check/tempo, and double Rooks onto d7!',
    },
    blackCounterBrief: {
      enemyPlan: 'White sacrifices freely to pin your d7 Knight and smash your uncastled King.',
      yourJob: 'Develop Qe7 and Qb4 to force exchanges before White’s Rooks join the attack.',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'd6', 'd4', 'Bg4', 'dxe5', 'Bxf3', 'Qxf3', 'dxe5',
      'Bc4', 'Nf6', 'Qb3', 'Qe7', 'Nc3', 'c6', 'Bg5', 'b5', 'Nxb5', 'cxb5',
      'Bxb5+', 'Nbd7', 'O-O-O', 'Rd8',
    ],
  },
  {
    id: 'w8-immortal-game',
    worldIndex: 8,
    eco: 'C33',
    name: "Anderssen's Immortal Game (1851)",
    eraOrPlayers: 'Adolf Anderssen vs. Lionel Kieseritzky',
    strategySummary:
      'Black’s Queen raids h4-h6-g6 while White sacrifices both flanks to trap Black’s Queen and launch a mating net.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black hunts your Kingside pawns with Qh4+ and Nh5.',
      yourJob: 'Step Kf1, lure Black’s Bishop with Bxb5, and drive Rg1-h4 to trap Black’s Queen!',
    },
    blackCounterBrief: {
      enemyPlan: 'White ignores material completely to lock your King on e8.',
      yourJob: 'Raid with Qh4+, defend g5 with b5 and Nf6, and keep your Queen active!',
    },
    movesSan: [
      'e4', 'e5', 'f4', 'exf4', 'Bc4', 'Qh4+', 'Kf1', 'b5', 'Bxb5', 'Nf6',
      'Nf3', 'Qh6', 'd3', 'Nh5', 'Nh4', 'Qg5', 'Nf5', 'c6', 'g4', 'Nf6',
      'Rg1', 'cxb5', 'h4', 'Qg6',
    ],
  },
  {
    id: 'w8-evergreen-game',
    worldIndex: 8,
    eco: 'C52',
    name: "Anderssen's Evergreen Game (1852)",
    eraOrPlayers: 'Adolf Anderssen vs. Jean Dufresne',
    strategySummary:
      'Out of an Evans Gambit, White activates every single piece toward Black’s uncastled King.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black pushes d3 to block your center and brings Qf6-Qg6.',
      yourJob: 'Launch Qb3, Bg5, and Re1 to cut off Black’s King right down the center!',
    },
    blackCounterBrief: {
      enemyPlan: 'White sacrifices pawns to fire Qb3, Ba3, and Re1 straight at e7.',
      yourJob: 'Use d3 to jam White’s lines, plant Qf6-Nge7, and fight for survival!',
    },
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4', 'Bxb4', 'c3', 'Ba5',
      'd4', 'exd4', 'O-O', 'd3', 'Qb3', 'Qf6', 'e5', 'Qg6', 'Re1', 'Nge7',
      'Ba3', 'b5', 'Qxb5', 'Rb8',
    ],
  },
  {
    id: 'w8-game-of-century',
    worldIndex: 8,
    eco: 'D92',
    name: 'Game of the Century (1956)',
    eraOrPlayers: 'Donald Byrne vs. 13-yr-old Bobby Fischer',
    strategySummary:
      'Fischer’s Knight makes 4 lethal hops (g8-f6-d5-b6) and lures White into a deadly e-file trap.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black lures your Queen out and prepares a devastating Na4-Be6 counter-ambush.',
      yourJob: 'Avoid greedy pawn grabs, safeguard your Queen, and castle cleanly!',
    },
    blackCounterBrief: {
      enemyPlan: 'White tries to dominate the center with Bf4, Qb3, and e4.',
      yourJob: 'Accept dxc4, launch Bg4 and Nb6-Na4, and strike White’s exposed King!',
    },
    movesSan: [
      'Nf3', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'd4', 'O-O', 'Bf4', 'd5',
      'Qb3', 'dxc4', 'Qxc4', 'c6', 'e4', 'Nbd7', 'Rd1', 'Nb6', 'Qc5', 'Bg4',
      'Bg5', 'Na4', 'Qa3', 'Nxc3',
    ],
  },
  {
    id: 'w8-kasparov-immortal',
    worldIndex: 8,
    eco: 'B07',
    name: "Kasparov's Immortal (Wijk aan Zee, 1999)",
    eraOrPlayers: 'Garry Kasparov vs. Veselin Topalov',
    strategySummary:
      'Opposite-side pawn storms lead into Kasparov’s immortal tactical sequence.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black pushes b5-Nb6-c5 to counter-attack your Queenside.',
      yourJob: 'Tuck your King safely to b1, launch h4-h5, and sacrifice in the center with Rxd4!',
    },
    blackCounterBrief: {
      enemyPlan: 'White aims Be3, Qd2, and h4-Bh6 straight at your g7 fianchetto.',
      yourJob: 'Storm Queenside with b5, place Bb7, and counter in the center with c5!',
    },
    movesSan: [
      'e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'Be3', 'Bg7', 'Qd2', 'c6',
      'f3', 'b5', 'Nge2', 'Nbd7', 'Bh6', 'Bxh6', 'Qxh6', 'Bb7', 'a3', 'e5',
      'O-O-O', 'Qe7', 'Kb1', 'a6',
    ],
  },
  {
    id: 'w8-spassky-fischer-6',
    worldIndex: 8,
    eco: 'D59',
    name: 'WCC Game 6 — Reykjavik (1972)',
    eraOrPlayers: 'Bobby Fischer vs. Boris Spassky',
    strategySummary:
      'Fischer switches to 1.c4 and crafts sublime harmony leading to a decisive central breakthrough.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black tries to simplify along the c-file with b6-Be6-c5.',
      yourJob: 'Capture cxd5, control the c-file with Rc1 and Qa4, and squeeze Black’s hanging pawns!',
    },
    blackCounterBrief: {
      enemyPlan: 'White piles onto d5 and dominates the c-file with Rc1 and Qa4.',
      yourJob: 'Trade Knights on d5 cleanly, develop Be6 to guard d5, and contest the center with c5!',
    },
    movesSan: [
      'c4', 'e6', 'Nf3', 'd5', 'd4', 'Nf6', 'Nc3', 'Be7', 'Bg5', 'O-O',
      'e3', 'h6', 'Bh4', 'b6', 'cxd5', 'Nxd5', 'Bxe7', 'Qxe7', 'Nxd5', 'exd5',
      'Rc1', 'Be6', 'Qa4', 'c5',
    ],
  },
  {
    id: 'w8-carlsen-anand-2013',
    worldIndex: 8,
    eco: 'E25',
    name: 'World Championship Game 9 (2013)',
    eraOrPlayers: 'Viswanathan Anand vs. Magnus Carlsen',
    strategySummary:
      'Anand’s sharp Sämisch Nimzo attack clashes against Carlsen’s cold-blooded central counter.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black breaks up your center with c5 and cxd5 while rushing Queenside play.',
      yourJob: 'Anchor e4, place Bg5-f4, and swing your Queen and Knights onto the Kingside!',
    },
    blackCounterBrief: {
      enemyPlan: 'White builds an overwhelming e4+f3 center to storm your King.',
      yourJob: 'Smash c5 immediately, attack d4 with Nc6, and keep Queenside counterplay rolling!',
    },
    movesSan: [
      'd4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4', 'f3', 'd5', 'a3', 'Bxc3+',
      'bxc3', 'c5', 'cxd5', 'exd5', 'e3', 'O-O', 'Bd3', 'b6', 'Ne2', 'Ba6',
      'Bxa6', 'Nxa6', 'O-O', 'Qd7',
    ],
  },
  {
    id: 'w8-tal-botvinnik-6',
    worldIndex: 8,
    eco: 'E62',
    name: 'WCC Game 6 — Moscow (1960)',
    eraOrPlayers: 'Mikhail Botvinnik vs. Mikhail Tal',
    strategySummary:
      'Tal’s fianchetto collides with Botvinnik’s solid center before a legendary Knight sacrifice.',
    forgiving: true,
    whiteCounterBrief: {
      enemyPlan: 'Black strikes e5 and swings Qa5 to unleash dark-squared tactical fury.',
      yourJob: 'Push d5 to block Black’s g7 Bishop, step e4, and hold the Queenside firm.',
    },
    blackCounterBrief: {
      enemyPlan: 'White freezes your center with d5 and squeezes Queenside space.',
      yourJob: 'Play e5, leap Nh5-f4 or c6, and create wild Kingside complications!',
    },
    movesSan: [
      'c4', 'Nf6', 'Nf3', 'g6', 'g3', 'Bg7', 'Bg2', 'O-O', 'd4', 'd6',
      'Nc3', 'Nbd7', 'O-O', 'e5', 'e4', 'c6', 'h3', 'Qb6', 'd5', 'cxd5',
      'cxd5', 'Nc5', 'Ne1', 'Bd7',
    ],
  },
  {
    id: 'w8-rubinstein-immortal',
    worldIndex: 8,
    eco: 'D32',
    name: "Rubinstein's Immortal (1907)",
    eraOrPlayers: 'Georg Rotlewi vs. Akiba Rubinstein',
    strategySummary:
      'Classical Tarrasch trades build into Black’s unforgettable double-Rook & Queen sacrifice.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black aims both Bishops and Rooks at your unguarded Kingside.',
      yourJob: 'Keep your Queen defending h2/g2, place Rd1, and contain Black’s c5 break!',
    },
    blackCounterBrief: {
      enemyPlan: 'White tries to tie you down to an isolated d5 pawn.',
      yourJob: 'Open the diagonal with dxc5-Bxc5, push a6-b5, and point Bb7 straight at h1!',
    },
    movesSan: [
      'd4', 'd5', 'Nf3', 'e6', 'e3', 'c5', 'c4', 'Nc6', 'Nc3', 'Nf6',
      'dxc5', 'Bxc5', 'a3', 'a6', 'b4', 'Bd6', 'Bb2', 'O-O', 'Qd2', 'Qe7',
      'Bd3', 'dxc4', 'Bxc4', 'b5',
    ],
  },
  {
    id: 'w8-deep-blue-kasparov',
    worldIndex: 8,
    eco: 'B17',
    name: 'Deep Blue vs. Kasparov Game 6 (1997)',
    eraOrPlayers: 'Deep Blue vs. Garry Kasparov',
    strategySummary:
      'The machine launches Ng5-Qe2 and sacrifices Nxe6! against Kasparov’s Caro-Kann.',
    forgiving: false,
    whiteCounterBrief: {
      enemyPlan: 'Black plays h6 and tries to trap your Knight or simplify the center.',
      yourJob: 'Jump Ng5, build Bd3-Qe2, and crush e6 with tactical Knight sacrifices!',
    },
    blackCounterBrief: {
      enemyPlan: 'White eyes e6 with Ng5 and Qe2 sacrifices.',
      yourJob: 'Develop Nd7-Ngf6-Bd6 cleanly, defend e6, and challenge White’s Knights!',
    },
    movesSan: [
      'e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Nd7', 'Ng5', 'Ngf6',
      'Bd3', 'e6', 'N1f3', 'h6', 'Nxe6', 'Qe7', 'O-O', 'fxe6', 'Bg6+', 'Kd8',
      'Bf4', 'b5', 'a4', 'Bb7',
    ],
  },
]
