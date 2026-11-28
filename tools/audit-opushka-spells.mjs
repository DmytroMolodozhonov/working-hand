import { SPELLS as cards, cardSpell } from '../src/ui/Codex.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { START_SPELLS, BOOK_SPELLS } from '../src/game/SpellBook.js';
import { SPELLS } from '../special/opushka-spells.js';

const canonical = name => ({
    Frozen: 'Ice',
    IceDuel: 'Ice',
    SapiraDuel: 'Sapira',
    LevitateDuel: 'Levitation',
})[name] || name;

const catalog = new Set([
    ...cards.map(cardSpell), ...Object.keys(SPELL_COST), ...START_SPELLS, ...BOOK_SPELLS, 'Reveal',
].filter(Boolean).map(canonical));
const supported = new Set([...Object.keys(SPELLS).map(canonical), 'Reveal']);
const missing = [...catalog].filter(name => !supported.has(name)).sort();

console.log(`${catalog.size - missing.length}/${catalog.size} catalog entries have an Opushka cast handler.`);
console.log('Gameplay and multiplayer checks are recorded in docs/qa/opushka-spells.md.');
if (missing.length) console.log(`Missing handlers:\n${missing.join('\n')}`);
