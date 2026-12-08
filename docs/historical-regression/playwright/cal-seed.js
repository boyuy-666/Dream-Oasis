// Fixtures in America/Los_Angeles (PST, UTC−8 in November). No dreamDate = legacy record.
const card = (title, rarity, symbols = ['Mystery']) => ({ title, rarity, element: 'Spirit', glyph: 'g', symbols, interpretation: `This dream speaks of ${title.toLowerCase()}.` });
module.exports = [
  { id: 'c3', text: 'Moths circled a pink flower and sang.', mood: 'joyful', createdAt: '2026-11-17T14:00:00.000Z', dreamDate: '2026-11-10', card: card('The Moth Choir', 'rare', ['Flight']) },
  { id: 'c2', text: 'A glass orchard rang like bells.', mood: 'curious', createdAt: '2026-11-16T15:00:00.000Z', dreamDate: '2026-11-10', card: card('The Glass Orchard', 'epic') },
  { id: 'c4', text: 'A huge clock and glowing mushrooms.', mood: 'anxious', createdAt: '2026-11-15T07:30:00.000Z', card: card('The Mushroom Clock', 'common') }, // 11:30 PM Nov 14 local
  { id: 'c1', text: 'An old door in a field hummed.', mood: 'curious', createdAt: '2026-11-12T15:00:00.000Z', card: card('The Door Reverie', 'legendary', ['Door']) }, // Nov 12 local
  { id: 'c5', text: 'Falling through petals on New Year.', mood: 'eerie', createdAt: '2026-01-02T15:00:00.000Z', dreamDate: '2025-12-31', card: card('Falling Petals', 'common') },
  { id: 'c6', text: 'A lake library on a leap day.', mood: 'peaceful', createdAt: '2024-03-01T15:00:00.000Z', dreamDate: '2024-02-29', card: card('Library Under the Lake', 'rare') },
];
