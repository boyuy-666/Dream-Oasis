const day = (n, h = 7) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(h, 12, 0, 0); return d.toISOString(); };
const mk = (id, n, text, mood, title, rarity, element, symbols, interp, extra = {}) => ({ id, text, mood, createdAt: day(n), card: { title, rarity, element, glyph: '', symbols, interpretation: interp }, ...extra });
module.exports = [
  mk('101', 0, 'I walked through an orchard where every tree was made of glass, and the fruit rang like bells.', 'curious', 'The Glass Orchard', 'epic', 'Spirit', ['Mystery'], 'This dream speaks of a longing for clarity. Its curious tone suggests your mind is listening for something fragile but true.', { title: 'The Glass Orchard', details: { people: ['My sister'], place: 'Behind my old school', tags: ['Garden', 'Light'], vividness: 4, lucid: false } }),
  mk('102', 1, 'Hundreds of pale moths circled a single pink flower and hummed in harmony.', 'joyful', 'The Moth Reverie', 'legendary', 'Air', ['Flight'], 'This dream speaks of a longing for freedom and perspective. Its joyful tone suggests you are ready to be heard.'),
  mk('103', 2, 'The staircase kept going down until it reached dark calm water with one glowing lily.', 'anxious', 'The Water Whisper', 'rare', 'Water', ['Water'], 'This dream speaks of deep emotions moving beneath the surface.'),
  mk('104', 3, 'An old door stood in a field covered in ivy and it hummed one low note.', 'curious', 'The Door Reverie', 'common', 'Earth', ['Door'], 'This dream speaks of a new opportunity or threshold.'),
  mk('105', 4, 'Tiny lanterns hung from fern fronds along a forest path.', 'peaceful', 'The Forest Reverie', 'rare', 'Earth', ['Forest'], 'This dream speaks of the unknown parts of yourself, waiting to be explored.'),
  mk('106', 5, 'Back in my grandmother’s house the roses had climbed to the roof.', 'peaceful', 'The House Reverie', 'epic', 'Earth', ['House'], 'This dream speaks of the structure of your sense of self.'),
  mk('107', 7, 'I was falling slowly through a spiral of pink petals.', 'eerie', 'The Falling Whisper', 'common', 'Air', ['Falling'], 'This dream speaks of a wish to let go of control.'),
  mk('108', 10, 'A huge clock in a clearing, ringed by mushrooms that glowed brighter every minute I was late.', 'anxious', 'A huge clock in', 'common', 'Spirit', ['Mystery'], 'This dream speaks of a quiet message from your subconscious.'),
];
