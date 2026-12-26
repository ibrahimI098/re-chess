export function getRankTitleFromElo(elo: number): string {
  if (elo >= 2200) return 'Grandmaster'
  if (elo >= 1900) return 'International Master'
  if (elo >= 1550) return 'Candidate Master'
  if (elo >= 1150) return 'Club Player'
  if (elo >= 750) return 'Rising Tactician'
  return 'Beginner Architect'
}
