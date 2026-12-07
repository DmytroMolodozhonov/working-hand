/**
 * opushka-spells.js — the battle spells in the world «Опушка» (the author 23.11: «работай над заклинаниями теперь, чтобы все заклинания работали
 * в игре (опушка), начинай от боевых в первую очередь»; before it: «Бомбардо и Бомбардо Максима пусть тоже тут работают — только учти, тут нет
 * блоков и всё по-другому»).
 *
 * The same words as in the game (the game's voice: VoiceService → matchSpell — the camera program's network or the browser's), the same wand
 * (the tip of the wand in the wizard's fist; where it points — the wand's own axis when the camera sees the arm, else where the eyes look).
 * Keys too, for a quiet room: B «Бомбардо» (Shift — Максима), J «Джолт» (Shift — Максима), T «Остолбеней», E «Экспеллиармус», K «Авада
 * Кедавра», I «Айс» (Shift — Максима), P «Протекшн» (Shift — Максима).
 *
 * This world has no blocks: a blast dents the ground itself (the height map, the grass on it, the way the feet walk), burns the grass to
 * stubble, chars the soil with glowing cracks that cool, throws clods that lie where they fell; the shock wave runs through the grass.
 *
 * Who / what × how (the author's rule — every spell is thought through for every kind):
 *   spell        | a player (me / a friend)                       | a flying pig                          | trees, rocks           | the ground, grass
 *   Bombardo     | by distance: up to 8 HP (Maxima ×3), thrown    | thrown, hurt by distance               | stops the orb; needles | a dent, char, burnt grass, clods
 *   Jolt         | 3 HP, thrown back off the feet (Maxima ×3)     | thrown far                             | stops it, a puff       | a puff of dust
 *   Stupefy      | 6 HP, falls, 3 s unable to move                | falls asleep: drops, lies 8 s          | stops it, red sparks   | red sparks
 *   Expelliarmus | the wand flies out — lies there, walk to it| not at all (no wand): a shove only   | sparks                 | sparks
 *   Avada        | 25 HP (armour does not stop it)         | dies: falls and lies                   | stops it (no harm)     | green smoke
 *   Ice          | 10 s in ice, −3 HP/s (Maxima 6 s, −10/s)       | frozen in ice, falls; thaws            | frost on the bark      | a patch of rime
 *   Protection   | a shield before the hand 3 s (Maxima — a sphere round the body 6 s): charges stop on it; a blast is softened
 * Who decides: each player for himself (a charge that reached me — on my computer), the host for the pigs; everybody sees every charge (the
 * cast goes over the net with its place and direction). Death: falls, 6 s, gets up at the meadow with full health.
 */
import * as THREE from 'three';
import { VoiceService } from '../src/input/VoiceService.js';
import { SPELL_GEN, SPELL_SR } from '../src/audio/SpellMusic.js';
import { mayCast } from '../src/game/Concentration.js';
import { OpushkaFireworks } from './opushka-fireworks.js';
import { OpushkaWhirl } from './opushka-whirl.js';
import { OpushkaDrawdown } from './opushka-drawdown.js';
import { OpushkaFlasks } from './opushka-flasks.js';
import { OpushkaCauldrons } from './opushka-cauldrons.js';
import { OpushkaQuake } from './opushka-quake.js';
import { OpushkaBreakthrough } from './opushka-breakthrough.js';
import { OpushkaStitching } from './opushka-stitching.js';
import { OpushkaAirBubble } from './opushka-air-bubble.js';
import { OpushkaWave } from './opushka-wave.js';
import { OpushkaFlySpell } from './opushka-fly-spell.js';
import { OpushkaStorm } from './opushka-storm.js';
import { OpushkaLightning } from './opushka-lightning.js';
import { OpushkaThunderwave } from './opushka-thunderwave.js';
import { OpushkaCircle } from './opushka-circle.js';
import { OpushkaTotalDestruction } from './opushka-total-destruction.js';
import { OpushkaSunRay } from './opushka-sun-ray.js';
import { OpushkaHelios } from './opushka-helios.js';
import { OpushkaElectrum } from './opushka-electrum.js';
import { OpushkaAxis } from './opushka-axis.js';
import { OpushkaPilbidrio } from './opushka-pilbidrio.js';
import { OpushkaDie } from './opushka-die.js';
import { OpushkaReperio } from './opushka-reperio.js';
import { OpushkaPowerReturn } from './opushka-power-return.js';
import { OpushkaNihilis } from './opushka-nihilis.js';
import { OpushkaInspirius } from './opushka-inspirius.js';
import { OpushkaWounds } from './opushka-wounds.js';
import { OpushkaVisibleGodi } from './opushka-visible-godi.js';
import { OpushkaBrainrot } from './opushka-brainrot.js';
import { OpushkaImperius } from './opushka-imperius.js';
import { OpushkaSectura } from './opushka-sectura.js';
import { OpushkaAlive } from './opushka-alive.js';
import { OpushkaLevitationMaxima } from './opushka-levitation-maxima.js';
import { OpushkaAirVortex } from './opushka-air-vortex.js';
import { OpushkaFireVortex } from './opushka-fire-vortex.js';
import { OpushkaIceShards } from './opushka-ice-shards.js';
import { OpushkaWaterVortex } from './opushka-water-vortex.js';
import { OpushkaFireSerpent } from './opushka-fire-serpent.js';
import { OpushkaTornado } from './opushka-tornado.js';
import { OpushkaWaterPart } from './opushka-water-part.js';
import { OpushkaWaterStorm } from './opushka-water-storm.js';
import { OpushkaDoors } from './opushka-doors.js';
import { OpushkaBuilder } from './opushka-builder.js';
import { OpushkaIceCastle } from './opushka-ice-castle.js';
import { OpushkaIceBridge } from './opushka-ice-bridge.js';
import { OpushkaBridge } from './opushka-bridge.js';
import { NAVIGARE_COST } from './opushka-navigare.js';
import { OpushkaShips } from './opushka-ships.js';
import { OpushkaBoats } from './opushka-boats.js';
import { OpushkaBoards } from './opushka-boards.js';
import { OpushkaMagicCastle } from './opushka-magic-castle.js';
import { OpushkaHouse } from './opushka-house.js';
import { OpushkaBeds } from './opushka-beds.js';
import { OpushkaHouseWards } from './opushka-house-wards.js';
import { inWard } from '../src/game/HouseWards.js';
import { OpushkaGroundVortex } from './opushka-ground-vortex.js';
import { OpushkaSnowman } from './opushka-snowman.js';
import { SoundManager } from '../src/audio/SoundManager.js';
import { nihilDuelPower } from '../src/game/NihilisRules.js';
import { DarkHero, onDarkCast } from '../src/game/DarkMagic.js';
import { OpushkaGodsShield } from './opushka-gods-shield.js';
import { PGODS } from '../src/game/ProtectionGods.js';
import { overgrownPush, overgrownRange } from '../src/game/Overgrown.js';
import { playerFallDamage } from '../src/game/PlayerFallRules.js';
import { isDrawdown } from '../src/game/Drawdown.js';
import { WHIRL } from '../src/game/WhirlRules.js';
import { matchSpell, windPushAt, WIND_BODY_K } from '../src/fx/SpellManager.js';
import { BURN } from '../src/game/Burning.js';
import { FIREFIGHT, inCone } from '../src/game/Firefighting.js';
import { FIRE_MAXIMA } from '../src/game/WaterVortex.js';
import { SLOW } from '../src/game/Slow.js';
import { LIQ, liquidationNeedsMaxima } from '../src/game/Liquidation.js';
import { isGodGift } from '../src/game/ItemTypes.js';
import { DUEL_RANGE, duelRange, emptyRange } from '../src/game/DuelRange.js';
import { DAMAGE } from '../src/game/Damage.js';
import { MANA, FIRST_EXTRA, FIRST_SPELL } from '../src/game/Mana.js';
import { parseColor } from '../src/game/BedRules.js';
import { SPELL_COST } from '../src/game/SpellCosts.js';
import { CLASH, DUEL, clashPush, maximaPush } from '../src/game/Duel.js';
import { segmentToSegment } from '../src/game/SegmentContact.js';
import { aimOffset, steadyDir, applyAimOffset } from '../src/game/AimHold.js';
import { WIND_RING, isWindRing, windRingPush } from '../src/game/WindRing.js';
import { IMPULSE, impulsePush } from '../src/game/WindImpulse.js';
import { pointsUp, pointsAtSelf } from '../src/game/WandAim.js';
import { WALK, lowManaWarn } from '../src/game/WaterWalk.js';
import { FEATHER, featherSpeed } from '../src/game/Featherfall.js';
import { LEVITATE } from '../src/game/Levitation.js';
import { FOLLOW, followStep, makeGlow } from '../src/game/WandMagic.js';
import { fromGame, soundingLine } from '../src/audio/GameVoices.js';
import { cardilonCost } from '../src/game/CardilonRules.js';
import { CardilonLook } from '../src/fx/CardilonLook.js';
import { OpushkaDrawing } from './opushka-drawing.js';
import { OpushkaFlourish } from './opushka-flourish.js';
import { OpushkaWaterball } from './opushka-waterball.js';
import { DarkFog } from '../src/game/DarkFog.js';
import { FOG, insideFog } from '../src/game/DarkFogRules.js';
import { INVIS, cluePos } from '../src/game/Invisibility.js';
import { ghostify } from '../src/game/Invisibles.js';
import { STRONG, accentricK, clashPower } from '../src/game/StrongSpells.js';
import { FLOURISH } from '../src/game/Flourish.js';
import { spellPhrase, afterCast, lateInSpeech, bodyNoise, soundTrust, ownVoiceEcho, TRUSTED_FAR } from '../src/audio/SpellPhrase.js';

const V3 = THREE.Vector3;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const rnd = (a, b) => a + Math.random() * (b - a);
const _v = new V3(), _w = new V3(), _u = new V3();
const FIRE_SPIRAL_COLORS=[0xffe066,0xff7a1a,0xffb347];

/** The spells of this world: the charge's look and speed (m/s — this world is a person's size: ~0.55 of the game's), its harm. */
export const SPELLS = {
    Fireball: {ru:'Fireball',kind:'orb',incendiary:true,speed:17,grav:3.2,life:2.6,color:0xff6a14,core:0xffe3a6,size:.11},
    FireMaxima: {ru:'Fire Maxima',kind:'fireFlower'},
    Bombardo: { ru: 'Бомбардо', kind: 'orb', speed: 17, grav: 3.2, life: 2.6, color: 0xff6a14, core: 0xfff0b0, size: 0.11, power: 1 },
    BombardoMaxima: { ru: 'Бомбардо Максима', kind: 'orb', speed: 15, grav: 1.9, life: 3.2, color: 0xff2a00, core: 0xffffff, size: 0.2, power: 3 },
    Electrum: {ru:'Электром',kind:'bolt',speed:26,color:0x5fc8ff,core:0xffffff,size:.04,hp:STRONG.Electrum.hit,range:STRONG.Electrum.reach},
    Pilbidrio: {ru:'Пилбидрио',kind:'bolt',speed:20,range:DUEL.RANGE_PILBIDRIO,color:0xfff1b0,core:0xffffff,size:.07,hp:STRONG.Pilbidrio.dmg},
    Die: {ru:'Дай',kind:'bolt',speed:16,range:DUEL.RANGE_DIE,color:0x3a0060,core:0x08020d,size:.085,pierce:true},
    Kidarius: {ru:'Кидариус',kind:'bolt',speed:32,color:0xffd24a,core:0xffffff,size:.09,hp:STRONG.Kidarius.dmg,life:2.5},
    Jolt: { ru: 'Джолт', kind: 'bolt', speed: 13, color: 0xa9d6ff, core: 0xeaf6ff, size: 0.035, hp: 3, push: 7, life: 2.2 },
    JoltMaxima: { ru: 'Джолт Максима', kind: 'bolt', speed: 13, color: 0xc4e4ff, core: 0xffffff, size: 0.05, hp: 9, push: 15, life: 2.2 },
    Sands: {ru:'Даст', kind:'bolt',speed:13,color:0xd2b48c,core:0xfff1cf,size:.041,slow:true},
    EarthDust: {ru:'Earth Veil',kind:'earthVeil'},
    Caligo: {ru:'Caligo',kind:'darkFog'},
    Accentric: {ru:'Accentric',kind:'bolt',speed:17,color:0xb364ed,core:0xf4c4ff,size:.05,life:3.2,confuse:true},
    Liquidation: {ru:'Ликвидация',kind:'liquidation',speed:LIQ.SPEED*.6,range:LIQ.RANGE*.6,color:0x9f8caa,core:0xd4c7db,size:.075,hp:LIQ.DMG},
    LiquidationMaxima: {ru:'Ликвидация Максима',kind:'liquidation',speed:LIQ.SPEED*.6,range:LIQ.RANGE*.6,color:0x7988c1,core:0xd7dbfa,size:.095,hp:LIQ.DMG,max:true},
    Maxima: {ru:'Максима',kind:'context'},
    Spiralis: {ru:'Спиралис',kind:'context'},
    Drawdown: {ru:'Drawdown',kind:'utility'},
    DrawdownMaxima: {ru:'Drawdown Maxima',kind:'utility'},
    CreateFlask: {ru:'Create a Flask',kind:'utility'},
    CreateCauldron: {ru:'Create a Cauldron',kind:'utility'},
    Earthquake: {ru:'Earthquake',kind:'quake',hp:DAMAGE.Earthquake,push:3,toss:4,stun:1.5},
    EarthquakeMaxima: {ru:'Earthquake Maxima',kind:'quake',hp:DAMAGE.EarthquakeMaxima,push:5,toss:6,stun:2.5},
    Breakthrough: {ru:'Breakthrough',kind:'wallrise'},
    BreakthroughMaxima: {ru:'Breakthrough Maxima',kind:'wallrise'},
    Stitching: {ru:'Stitching',kind:'stitching'},
    AirBubble: {ru:'Air Bubble',kind:'airBubble'},
    AirBubbleMaxima: {ru:'Air Bubble Maxima',kind:'airBubble'},
    WaveAttack: {ru:'Wave Attack',kind:'wave',stun:1.5},
    WaveAttackMaxima: {ru:'Wave Attack Maxima',kind:'wave',stun:2.5},
    Overgrown: {ru:'Overgrown',kind:'overgrown'},
    OvergrownMaxima: {ru:'Overgrown Maxima',kind:'overgrown'},
    Flight: {ru:'Флайн',kind:'flight'},
    Pause: {ru:'Паузин',kind:'flight'},
    LetItRain: {ru:'Let it rain',kind:'storm'},
    ToTheSun: {ru:'To the Sun',kind:'storm'},
    LightningStrike: {ru:'Lightning Strike',kind:'lightning',hp:DAMAGE.LightningStrike,push:8,toss:3,stun:2},
    Thunderwave: {ru:'Thunderwave',kind:'thunder',hp:DAMAGE.Thunderwave,stun:1.2},
    CircleAttack: {ru:'Circle Attack',kind:'circle'},
    CircleAttackMaxima: {ru:'Circle Attack Maxima',kind:'circle'},
    TotalDestruction: {ru:'Total Destruction',kind:'totalRuin'},
    TotalDestructionMaxima: {ru:'Total Destruction Maxima',kind:'totalRuin'},
    SunRay: {ru:'Sun Ray',kind:'sunRay'},
    Helios: {ru:'Helios',kind:'helios'},
    Axis: {ru:'Axis',kind:'axis'},
    Reperio: {ru:'Reperio',kind:'reperio'},
    GiveMyPower: {ru:'Give Me My Power',kind:'powerReturn'},
    Nihilis: {ru:'Nihilis Atra',kind:'nihilis'},
    NihilisDuel: {ru:'Nihilis Atra',kind:'bolt',speed:17,color:0xfff3c4,core:0xffffff,size:.04,duelReach:true},
    Inspirius: {ru:'Inspirius',kind:'inspirius'},
    Rescue: {ru:'Rescue',kind:'rescue'},
    VisibleGodi: {ru:'Visible Godi',kind:'seeSteam'},
    Brainrot: {ru:'Брейнрот',kind:'brainrot'},
    BrainrotMaxima: {ru:'Брейнрот Максима',kind:'brainrot'},
    Imperius: {ru:'Империус',kind:'imperius'},
    Sectura: {ru:'Sectura',kind:'sectura'},
    Alive: {ru:'Alive',kind:'alive'},
    AliveMaxima: {ru:'Alive Максима',kind:'alive'},
    LevitationMaxima: {ru:'Вингардиум Левиоса Максима',kind:'massLift'},
    AirVortex: {ru:'Air Vortex',kind:'hover'},
    Snowman: {ru:'Snowman',kind:'snowman'},
    GroundVortex: {ru:'Ground Vortex',kind:'earthVortex'},
    WaterVortex: {ru:'Water Vortex',kind:'waterVortex'},
    VortexBubble: {ru:'Bubble',kind:'vortexBubble'},
    IceShards: {ru:'Shards',kind:'iceShards'},
    FireVortex: {ru:'Fire Vortex',kind:'fireVortex'},
    Hellfire: {ru:'Let the Hellfire Come',kind:'fireVortex'},
    FireSerpent: {ru:'Serpent',kind:'context'},
    Tornado: {ru:'Tornado',kind:'context'},
    WaterPart: {ru:'Aquadivide',kind:'context'},
    WaterVortexSuperMaxima: {ru:'Water Vortex Super Maxima',kind:'context'},
    BuildRoof: {ru:'Build a Roof',kind:'context'},
    CreateDoor: {ru:'Create a Door',kind:'context'},
    CreateCeiling: {ru:'Create a Ceiling',kind:'context'},
    CreateWall: {ru:'Create a Wall',kind:'context'},
    CreateFloor: {ru:'Create a Floor',kind:'context'},
    IceCastle: {ru:'Create an Ice Castle',kind:'context'},
    IceBridge: {ru:'Ice Bridge',kind:'context'},
    CreateBridge: {ru:'Create a Bridge',kind:'context'},
    CreateCastle: {ru:'Create a Castle',kind:'context'},
    Unfurl: {ru:'Анфёрл',kind:'context'},
    Furl: {ru:'Фёрл',kind:'context'},
    Navigare: {ru:'Navigare',kind:'context'},
    CreateBoat: {ru:'Create a Boat',kind:'context'},
    CreateBoard: {ru:'Create a Board',kind:'context'},
    CreateHouse: {ru:'Create a House',kind:'context'},
    CreateBed: {ru:'Создать кровать',kind:'context'},
    ChangeColor: {ru:'Change a color',kind:'context'},
    ImproveHouse: {ru:'Improve a House',kind:'context'},
    ProtectionHouse: {ru:'Protection House',kind:'context'},
    ProtectionHouseGrant: {ru:'Protection House Grant',kind:'context'},
    StrengthenHouse: {ru:'Strengthen House',kind:'context'},
    ProtectionInvisible: {ru:'Protection Invisible',kind:'context'},
    WardDispel: {ru:'Dispel Ward',kind:'context'},
    WardGrow: {ru:'Protection House Maxima',kind:'context'},
    ShardDuel: {ru:'Осколок льда',kind:'bolt',color:0xa9dcff,core:0xffffff,speed:26,size:.055,hp:DAMAGE.ShardDuel,push:3,toss:1,duelReach:true},
    GroundShield: {ru:'Shield',kind:'earthVortex'},
    Attack: {ru:'Атак',kind:'context'},
    Invisibility: {ru:'Invisibility',kind:'utility'},
    Stupefy: { ru: 'Остолбеней', kind: 'bolt', speed: 12, color: 0xff3b3b, core: 0xffd8d0, size: 0.045, hp: 3, stun: 3, life: 2.4 },
    Expelliarmus: { ru: 'Экспеллиармус', kind: 'bolt', speed: 13, color: 0xc8102e, core: 0xffffff, size: 0.045, disarm: true, life: 2.4 },
    AvadaKedavra: { ru: 'Авада Кедавра', kind: 'bolt', speed: 12, color: 0x1f8a2a, core: 0x9dff3a, size: 0.06, hp: DAMAGE.AvadaKedavra, pierce: true, life: 2.6 },
    Ice: { ru: 'Айс', kind: 'bolt', speed: 14, color: 0x8fdcff, core: 0xf2fbff, size: 0.04, freeze: 10, burn: 3, life: 2.4 },
    IceMaxima: { ru: 'Айс Максима', kind: 'bolt', speed: 14, color: 0x6fc8ff, core: 0xffffff, size: 0.055, freeze: 6, burn: 10, life: 2.4 },
    SapiraDuel: { ru: 'Сапира', kind: 'bolt', speed: 12, color: 0xa77af6, core: 0xecdbff, size: 0.047, hp: DAMAGE.Sapira, push: 2.1, life: 2.5 },
    LevitateDuel: { ru: 'Вингардиум Левиоса', kind: 'bolt', speed: 11, color: 0xe7bb69, core: 0xfff4c9, size: 0.041, hp: 0, lift: 3.1, life: 2.5 },
    Wind: { ru: 'Вайнд', kind: 'gust', power: 1 },
    WindImpulse: { ru: 'Wind Impulse', kind: 'impulse' },
    WindImpulseMaxima: { ru: 'Wind Impulse Maxima', kind: 'impulse' },
    WindMaxima: { ru: 'Вайнд Максима', kind: 'gust', power: 3 },
    Inferno: { ru: 'Инферно', kind: 'fire' },
    Gather: { ru: 'Gather', kind: 'gather' },
    Lumos: { ru: 'Люмос', kind: 'light' },
    LumosAhead: { ru: 'Люмос вперёд', kind: 'light' },
    LumosMaxima: { ru: 'Люмос Максима', kind: 'light' },
    LumosFlashlight: { ru: 'Люмос фонарь', kind: 'light' },
    LumosFollowing: { ru: 'Люмос Следом', kind: 'light' },
    Nox: { ru: 'Нокс', kind: 'light' },
    Draw: { ru: 'Lightning Writing', kind: 'utility' },
    Accio: { ru: 'Акцио', kind: 'utility' },
    Alohomora: { ru: 'Алохомора', kind: 'utility' },
    AlohomoraMaxima: { ru:'Алохомора Максима', kind:'utility' },
    Lock: { ru: 'Lock', kind: 'utility' },
    Featherfall: { ru:'Featherfall', kind:'utility' },
    WaterWalk: { ru:'Aquambula', kind:'utility' },
    Waterball: { ru:'Waterbollow', kind:'waterball' },
    WaterForming: { ru:'Water Forming', kind:'waterball' },
    Up: { ru: 'Up', kind: 'utility' },
    Stand: { ru: 'Stand', kind: 'utility' },
    Stop: { ru: 'Stop', kind: 'utility' },
    SuitUp: { ru:'Suit Up', kind:'utility' },
    Disarmor: { ru:'Дизармор', kind:'bolt', speed:14, color:0xe88159,core:0xffd4ab,size:.047, push:6,strip:true,life:2.1 },
    Fireworks: { ru:'Фейерверк', kind:'utility' },
    Flourish: { ru:'Flourish', kind:'utility' },
    Fire: { ru:'Fire', kind:'utility' },
    Firefighting: { ru:'Firefighting', kind:'vacuum' },
    FirefightingMaxima: { ru:'Firefighting Maxima', kind:'vacuum' },
    Cardilon: { ru:'Кардилон', kind:'utility' },
    SwordStrike: { ru:'Удар мечом', kind:'hit' },
    ProtectionGods: {ru:'Protection Gods',kind:'shield',gods:true,sphere:false},
    ProtectionGodsMaxima: {ru:'Protection Gods Maxima',kind:'shield',gods:true,sphere:true},
    Protection: { ru: 'Протекшн', kind: 'shield', hold: 3, sphere: false },
    ProtectionMaxima: { ru: 'Протекшн Максима', kind: 'shield', hold: 6, sphere: true },
};
// (the game's word for each: «Frozen» is «Айс»)
const ALIAS = { Frozen: 'Ice', FrozenMaxima: 'IceMaxima', IceDuel: 'Ice', Sapira: 'SapiraDuel', Levitation: 'LevitateDuel' };
const KEYS = { KeyB: ['Bombardo', 'BombardoMaxima'], KeyJ: ['Jolt', 'JoltMaxima'], KeyT: ['Stupefy', 'Stupefy'], KeyE: ['Expelliarmus', 'Expelliarmus'],
    KeyK: ['AvadaKedavra', 'AvadaKedavra'], KeyG: ['Wind', 'WindMaxima'], KeyI: ['Ice', 'IceMaxima'], KeyP: ['Protection', 'ProtectionMaxima'] };

export const HERO = { HP: 20, RESPAWN: 6, BODY_R: 0.32, BODY_H: 1.8 };
const BLAST = { R: 4.2, PEAK: 8, CRATER: 4.8, DEPTH: 1.3, CRATER_MAX: 8.5, DEPTH_MAX: 2.8 }; // the blast of a Bombardo (Maxima: ×√3 the reach, ×3 the harm, the dent ×2.2) — the author 23.11: «слишком слабые, прямо слишком»
const MAX_BLASTS = 12;
const PIG_HP = 20;

export class OpushkaSpells {
    /** api: { scene, camera, U, player(), rig(), pigs, groundH, dent(x, z, r, d), trees(), rocks(), net(), audio(), remotes(), hud(text), setLocked(b) } */
    constructor(api) {
        this.api = api;
        this.bolts = [];
        this.scatterFalls=new Map();
        this.successes = new Set();
        this.lastDeath=null;
        this.dark=new DarkHero({hud:{setVoice:message=>api.hud(message.replace(/<[^>]+>/g,''))}});
        this.mana = this.maxMana = MANA.BASE;
        this.clashes = new Map();
        this.shields = [];   // {by, pos, dir, sphere, t, life, mesh}
        this.douseSprays=new Map();
        this.earthVeils=[];
        this.fireFlowers=[];
        this.invisible=false;
        this.invisibleClues=new Map();
        this.accentricEffects=new Map();
        this.clods = null;
        this.me = { hp: HERO.HP, stun: 0, frozen: 0, burn: 0, dead: 0, fall: 0, wandOut: null, knock: new V3() };
        this._seq = 0;
        this._deathSeq = 0;
        this._blastI = 0;
        this.shake = 0;
        this.heard = '';
    }

    /** At loading: everything that will ever be drawn, made now (no shader made in the middle of a fight; one light, always there). */
    init() {
        const { scene, U } = this.api;
        this.fireworks=new OpushkaFireworks(this);
        this.whirl=new OpushkaWhirl(this,SPELLS);
        this.drawdown=new OpushkaDrawdown(this);
        this.flasks=new OpushkaFlasks(this);
        this.cauldrons=new OpushkaCauldrons(this);
        this.quake=new OpushkaQuake(this,SPELLS);
        this.breakthrough=new OpushkaBreakthrough(this);
        this.stitching=new OpushkaStitching(this);
        this.airBubble=new OpushkaAirBubble(this);
        this.waves=new OpushkaWave(this,SPELLS);
        this.flySpell=new OpushkaFlySpell(this);
        this.weather=new OpushkaStorm(this);
        this.lightning=new OpushkaLightning(this);
        this.thunderwave=new OpushkaThunderwave(this);
        this.circle=new OpushkaCircle(this,SPELLS);
        this.totalRuin=new OpushkaTotalDestruction(this,SPELLS);
        this.sunRay=new OpushkaSunRay(this);
        this.helios=new OpushkaHelios(this);
        this.godsShield=new OpushkaGodsShield(this,SPELLS);
        this.electrum=new OpushkaElectrum(this);
        this.axis=new OpushkaAxis(this);
        this.pilbidrio=new OpushkaPilbidrio(this);
        this.die=new OpushkaDie(this,this.pilbidrio.fx);
        this.reperio=new OpushkaReperio(this);
        this.powerReturn=new OpushkaPowerReturn(this);
        this.nihilis=new OpushkaNihilis(this);
        this.inspirius=new OpushkaInspirius(this);
        this.wounds=new OpushkaWounds(this);
        this.visibleGodi=new OpushkaVisibleGodi(this);
        this.visibleGodi.game.seeFx.prewarm();
        this.brainrot=new OpushkaBrainrot(this);
        this.imperius=new OpushkaImperius(this);
        this.sectura=new OpushkaSectura(this);
        this.alive=new OpushkaAlive(this);
        this.massLevitation=new OpushkaLevitationMaxima(this);
        this.airVortex=new OpushkaAirVortex(this);
        this.snowman=new OpushkaSnowman(this);
        this.groundVortex=new OpushkaGroundVortex(this);
        this.waterVortex=new OpushkaWaterVortex(this);
        this.iceShards=new OpushkaIceShards(this);
        this.fireVortex=new OpushkaFireVortex(this);
        this.fireSerpent=new OpushkaFireSerpent(this);
        this.tornado=new OpushkaTornado(this);
        this.waterPart=new OpushkaWaterPart(this);
        this.bridge=new OpushkaBridge(this);
        this.iceBridge=new OpushkaIceBridge(this);
        this.iceCastle=new OpushkaIceCastle(this);
        this.builder=new OpushkaBuilder(this);
        this.doors=new OpushkaDoors(this);
        this.house=new OpushkaHouse(this);
        this.magicCastle=new OpushkaMagicCastle(this);
        this.boards=new OpushkaBoards(this);
        this.boats=new OpushkaBoats(this);
        this.ships=new OpushkaShips(this);
        this.beds=new OpushkaBeds(this);
        this.wards=new OpushkaHouseWards(this);
        this.cardilonLook=new CardilonLook({scene});
        const spells=this;
        this.darkFog=new DarkFog({scene,get camera(){return spells.api.camera;},get renderer(){return spells.api.renderer;},
            get localId(){return spells._myId();},get isDeadLocal(){return !!spells.me.dead;},
            remotes:this.api.remotes(),wandSide:()=> 'right',character:{
                isArmRaised:()=>this.api.armRaised?.()!==false,
                getHandWorldPosition:(_side,out)=>out.copy(this.aim(false).o),
                getHandDirection:(_side,out)=>out.copy(this.aim(false).d),
            }});
        this.waterball=new OpushkaWaterball({scene,waterAt:this.api.waterAt,grip:side=>this.waterGrip(side),
            trace:(a,b,r)=>this._worldHit(a,b,r,true),splash:(p,r,frozen)=>this.waterballSplash(p,r,frozen),
            catchWater:drop=>this.cauldrons.catchWater(drop),
            impact:(drop,from)=>this.waterballImpact(drop,from),net:this.api.net,remotes:this.api.remotes,
            body:()=>this.api.player().pos,solid:p=>this.api.solid(p.x,p.y,p.z)>0||this.api.village?.()?.collisionBoxes(p.x,p.x,p.z,p.z).some(b=>p.y>b.minY&&p.y<b.maxY)});
        if(this.api.flourishFloor)this.flourish=new OpushkaFlourish(scene,this.api.flourishFloor);
        this.drawing=new OpushkaDrawing(scene,()=>{
            if(this.me.dead||this.me.wandOut||this.api.wandHeld?.()===false)return null;
            const hand=this.api.wandHand?.()||'R',wand=this.api.rig()?.fingers?.[hand]?.wand;
            return wand?.localToWorld(new V3(0,wand.userData.tipY||.62,0))||null;
        },()=>this.api.net());
        this.campfires=[];
        this.burning=new Map();
        this.groundFire=[];
        this.fireWindRings=[];
        this.light = { position: new V3(), color: new THREE.Color(0xffa050), intensity: 0 }; this._lightT = 0; this._lightK = 0; this._lightTau = 1; this._ember = 0; // (not a THREE light: the shaders' own flash — uFlashV/uFlashC)
        U.uBlast.value = Array.from({ length: MAX_BLASTS }, () => new THREE.Vector4(0, 0, 0, -1e4));
        U.uBlastP.value = Array.from({ length: MAX_BLASTS }, () => new THREE.Vector4(0, 0, 0, 0));
        this.glow = new Sparks(scene, 2400, true);
        this.smoke = new Sparks(scene, 1600, false, this.api.groundH, U.uSunDirW);
        this.beamGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
        this.coreGeo = new THREE.IcosahedronGeometry(1, 2);
        this.halo = haloTexture();
        this.fireMat = fireballMaterial();
        this.fireGeo = new THREE.IcosahedronGeometry(1, 4);
        this.foam = Array.from({length: 6}, () => {
            const mesh = new THREE.Mesh(new THREE.RingGeometry(0.84, 1, 56),
                new THREE.MeshBasicMaterial({ color: 0xb8e8ee, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
            mesh.rotation.x = -Math.PI / 2; mesh.visible = false; mesh.renderOrder = 3;
            scene.add(mesh); return mesh;
        });
        this.fires = [];
        for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(this.fireGeo, this.fireMat.clone()); m.visible = false; m.frustumCulled = false; scene.add(m); this.fires.push(m); }
        this.iceMat = iceMaterial(); this.iceGeo = iceGeometry();
        this.iceMine = new THREE.Mesh(this.iceGeo, this.iceMat); this.iceMine.visible = false; scene.add(this.iceMine);
        this.shieldMat = shieldMaterial();
        this.shieldDisc = new THREE.CircleGeometry(0.75, 48); this.shieldBall = new THREE.SphereGeometry(1.15, 40, 24);
        this.clods = new Clods(scene, this.api.groundH);
        // a few of each, drawn once on loading (their shaders are made now)
        const warm = [new THREE.Mesh(this.shieldDisc, this.shieldMat), new THREE.Mesh(this.coreGeo, new THREE.MeshBasicMaterial({ color: 0xffffff })), new THREE.Sprite(new THREE.SpriteMaterial({ map: this.halo, blending: THREE.AdditiveBlending, depthWrite: false }))];
        for (const w of warm) { w.position.set(0, -500, 0); scene.add(w); }
        for(const sample of [this.sectura.effect.sampleMesh(),...this.sunRay.sampleModels(),...this.helios.sampleModels(),...this.axis.sampleModels(),this.reperio.sample(),...this.inspirius.samples()]){sample.position.set(0,-500,0);scene.add(sample);warm.push(sample);}
        this._warm = warm;
        this.voice = new VoiceService();
        this.voice.setPreference(this.api.voiceSettings?.voiceEngine);
        this.voice.onResult = (text, isFinal, held, meta) => this._heard(text, isFinal, meta);
        addEventListener('keydown', (e) => {
            if (e.repeat || !this.api.playing() || e.ctrlKey || e.metaKey || this.api.keysOff?.()) return; // (from the game's menu: spells by the voice only, as in the game)
            const k = KEYS[e.code]; if (k) this.cast(k[e.shiftKey ? 1 : 0]);
        });
    }

    /** The game's voice: started with the play (a user's gesture lets the browser's microphone in). */
    startVoice() {
        for (const w of this._warm || []) w.removeFromParent();
        this._warm = null;
        if (navigator.webdriver) return; // (automated checks: no microphone)
        const mic=this.api.voiceSettings?.voiceMic;
        if(mic&&this.voice.prefer!=='browser'&&!this.voice.shouldListen)this.voice.native.setMic(mic);
        try { this.voice.start(); } catch (e) { console.warn('[Опушка] voice', e); }
    }

    /**
     * A phrase heard — the game's own way to tell a spell (main.js voice.onResult; the author 23.11: «у нас есть система определения заклинаний,
     * много защиты — возьми готовую»; after «Бомбардо Максима» the blast's sound came back as «Айс», «Бомбардо»…): the phrase must be a spell
     * and not talk (spellPhrase), not the tail of my own last spell — its blast, its echo, the end of the same breath (afterCast), not a word
     * deep in a long sentence (lateInSpeech), not breath or steps (bodyNoise), and — found by its sound — sure enough (soundTrust).
     */
    _heard(command, isFinal, meta = null) {
        if (!this.api.playing() || !command) return;
        const final = isFinal || !!meta?.settled;
        const phrase = spellPhrase(command, { final });
        let spoken = meta?.talkOnly || phrase.name && !phrase.ok ? null : matchSpell(command);
        const when=performance.now(), from=meta?.from ?? when-2500, to=meta?.to ?? when;
        if (!spoken) {
            if (!this.imperius?.busy && final && command.length>=3 && !ownVoiceEcho(command,meta,soundingLine(from,to))) {
                const voice=this.voice, peak=voice?.recentPeak?.(2500);
                this.api.village?.()?.hear(command,{loud:Number.isFinite(peak) && peak-voice.noiseFloor>=30});
            }
            return;
        }
        if(fromGame(spoken,{...meta,from,to}))return;
        if (spoken === 'Reveal') { if (final && !this.imperius?.busy) this.api.reveal?.(); return; }
        const now = performance.now(), running = !!this.api.running?.();
        const why = afterCast(this._lastCast, spoken, meta, now) || lateInSpeech(spoken, command, meta, now)
            || bodyNoise({ spell: spoken, text: command, native: !!meta?.native, fit: meta?.fit, len: meta?.len, snr: meta?.snr, running, lips: undefined })
            || (meta?.native && meta.sure && !meta.byWords ? soundTrust({ spell: spoken, canonical: command, written: meta.near ?? meta.written, fit: meta.fit, len: meta.len,
                far: meta.refChecked ? Math.min(meta.far || 0, TRUSTED_FAR) : meta.far, running, lips: undefined, snr: meta.snr, combat: false, handAimed: true, known: true, holding: false, hope: false }) : null);
        if (why) { spellLog(`«${command}» отсеяно: ${why}`); return; }
        if(spoken==='Stand'&&/^(?:стоп|stop)[.!?]*$/iu.test(command.trim()))spoken='Stop';
        if (spoken in ALIAS) spoken = ALIAS[spoken];
        if(spoken==='GroundShield'&&final&&!this.imperius?.busy&&this.massLevitation?.shield())return;
        if (!SPELLS[spoken]) { if (final) this.api.hud(`«${command}» — в этом мире это заклинание пока не работает`); return; }
        // (a «Бомбардо» may still become «… Максима»: the plain one waits for the phrase's end; the others go at once — once a phrase)
        if(!final&&['Alohomora','Fire','Spiralis','Attack','Drawdown','CreateFlask','CreateCauldron','Earthquake','Breakthrough','AirBubble','WaveAttack','Overgrown','Flight','LightningStrike','CircleAttack','TotalDestruction','SunRay','Helios','ProtectionGods','Die','Reperio','GiveMyPower','Stitching','Nihilis','Inspirius','Rescue','VisibleGodi','Brainrot','BrainrotMaxima','Imperius','Sectura','Alive','AliveMaxima','Levitation','LevitationMaxima','AirVortex','Snowman','GroundVortex','GroundShield','WaterVortex','VortexBubble','IceShards','FireVortex','Hellfire','FireSerpent','Tornado','WaterPart','WaterVortexSuperMaxima','IceBridge','IceCastle','CreateBridge','CreateFloor','CreateWall','CreateCeiling','BuildRoof','CreateDoor','CreateBoard','CreateBoat','Navigare','Furl','Unfurl','CreateCastle','CreateHouse','CreateBed','ChangeColor','ImproveHouse','ProtectionHouse','ProtectionHouseGrant','StrengthenHouse','ProtectionInvisible','WardDispel'].includes(spoken))return;
        if (!final && (spoken === 'Bombardo' || spoken === 'Jolt' || spoken === 'Ice' || spoken === 'Protection' || spoken === 'Wind' || spoken === 'LevitateDuel' || spoken === 'WindImpulse' || spoken === 'Draw' || spoken === 'Flourish' || spoken === 'Firefighting' || spoken === 'EarthDust' || spoken === 'Caligo')) return;
        if (this._lastCast && this._lastCast.seg != null && meta?.seg === this._lastCast.seg && this._lastCast.spell === spoken) return; // (the same phrase seen again)
        this._lastCast = { spell: spoken, at: now, seg: meta?.seg, to: meta?.to };
        this.cast(spoken,spoken==='ChangeColor'?parseColor(command):(spoken==='Waterball'||spoken==='ProtectionHouse')&&/max|макс/i.test(command));
    }

    /** Where the wand's tip is and where it points. */
    aim(assist = true) {
        const rig = this.api.rig(), cam = this.api.camera, P = this.api.player();
        const hand = this.api.wandHand?.() || 'R';
        const wand = this.api.wandHeld?.() === false ? null : rig?.fingers?.[hand]?.wand;
        const o = new V3(), d = new V3();
        cam.getWorldDirection(d);
        if (wand && !this.me.wandOut) {
            wand.updateWorldMatrix(true, false);
            o.set(0, wand.userData.tipY || 0.62, 0).applyMatrix4(wand.matrixWorld);
            if (this.api.armsLive()) { // the wand's own axis — and a little toward where the eyes look, if it points near there
                const ax = new V3(0, 1, 0).transformDirection(wand.matrixWorld).normalize();
                const a = ax.angleTo(d);
                d.lerp(ax, a > 0.6 ? 1 : 0.55).normalize();
            } else {
                // no camera: toward the point the eyes look at (as a cross-hair)
                const far = this._lookPoint(cam);
                d.copy(far).sub(o).normalize();
            }
        } else {
            o.copy(P.pos).add(_v.set(0, 1.45, 0)).addScaledVector(d, 0.4);
        }
        // no camera: the arm is raised toward where the eyes look and the charge leaves from the end of the raised wand (not from the wand
        // hanging at the knee — it went into the ground beside the wizard: the author's screenshots)
        if (wand && !this.me.wandOut && !this.api.armsLive() && rig?.B?.['ua' + hand]) {
            const sh = new V3(); rig.B['ua' + hand].getWorldPosition(sh);
            const far = this._lookPoint(cam);
            d.copy(far).sub(sh).normalize();
            o.copy(sh).addScaledVector(d, 0.82);
            this._raiseArm(d);
        }
        // a little help: a living target within ~5° of the line is aimed at its chest
        const best = assist ? this._assist(o, d) : null;
        if (best) d.copy(best).sub(o).normalize();
        return { o, d };
    }

    /** The right arm raised along `d` (world) for a moment — the camera's arm source replaced by this pose; the others see it too. */
    _raiseArm(d) {
        const rig = this.api.rig(), P = this.api.player(); if (!rig) return;
        const dc = d.clone().applyAxisAngle(_u.set(0, 1, 0), -P.faceYaw);
        const mk = () => ({ u: { x: 0, y: -1, z: 0 }, f: { x: 0, y: -1, z: 0 }, h: { x: 0, y: -1, z: 0 }, n: { x: 1, y: 0, z: 0 }, ok: false, hand: false, curl: null });
        const A = this._raise || (this._raise = { dirs: { L: mk(), R: mk() }, solve() {} });
        const u = dc.clone().add(_v.set(-0.12, -0.3, 0)).normalize();
        const arm = A.dirs[this.api.wandHand?.() || 'R'];
        Object.assign(arm.u, { x: u.x, y: u.y, z: u.z }); Object.assign(arm.f, { x: dc.x, y: dc.y, z: dc.z }); arm.ok = true;
        rig.arms = A; this._raiseT = 0.9;
    }

    _lookPoint(cam) {
        const o = cam.position, d = cam.getWorldDirection(new V3());
        for (let t = 1; t < 120; t += 0.5) { _v.copy(o).addScaledVector(d, t); if (this.api.solid ? this.api.solid(_v.x,_v.y,_v.z)>0 : _v.y < this.api.groundH(_v.x,_v.z)) return _v.clone(); }
        return o.clone().addScaledVector(d, 120);
    }

    _assist(o, d) {
        let best = null, bestA = 0.09;
        for (const t of this._targets()) {
            _w.copy(t.c).sub(o); const dist = _w.length(); if (dist < 1 || dist > 60) continue;
            const a = _w.normalize().angleTo(d); if (a < bestA) { bestA = a; best = t.c.clone(); }
        }
        return best;
    }

    /** Everyone a charge can meet: me, the friends, the pigs — {kind, c (centre), r, h, ref}. */
    _targets() {
        const out = [], P = this.api.player();
        if (!this.me.dead) out.push({ kind: 'me', c: new V3(P.pos.x, P.pos.y + 0.95, P.pos.z), base: P.pos, r: HERO.BODY_R, h: HERO.BODY_H });
        for (const [id, R] of this.api.remotes()) if (R.rig && !R.dead) out.push({ kind: 'friend', id, c: new V3(R.P.pos.x, R.P.pos.y + 0.95, R.P.pos.z), base: R.P.pos, r: HERO.BODY_R, h: HERO.BODY_H, flying: !!R.P.flying });
        this.api.village?.()?.people.forEach((npc) => { if (!npc.dead) out.push({ kind: 'resident', id: npc.id, npc, c: npc.pos.clone().add(new V3(0, 0.95, 0)), base: npc.pos, h: HERO.BODY_H, r: npc.profile?.bodyRadius||HERO.BODY_R }); });
        this.api.pigs.forEach((pg, i) => { if (!pg.dead) out.push({ kind: 'pig', i, pg, c: pg.pos.clone().add(_v.set(0, 0.45 * (pg.sc || 1), 0)), r: 0.45 * (pg.sc || 1) }); });
        return out;
    }

    waterStormSystem() {return this.waterStorm??=new OpushkaWaterStorm(this);}

    /** I cast (voice or key). */
    cast(name,boost=false) {
        if(name==='ShardDuel')return;
        const S = SPELLS[name],bubbles=this.waterVortex?.bubbles;
        const trap=bubbles?.trap(),escape=trap?.phase==='ice'?name==='FireMaxima':trap?.phase==='liquid'&&name==='ProtectionMaxima';
        if(trap?.phase==='ice'&&!escape){this.api.hud('Пузырь замёрз. Используйте Fire Maxima');return;}
        const water=S?.kind==='waterball'||this.waterball?.state&&(name==='Maxima'||name==='Ice');
        if ((!S&&!water) || S?.kind==='hit' || this.me.dead || this.me.stun > 0&&!['Stand','Stop'].includes(name)&&!escape || this.me.frozen > 0&&name!=='FireMaxima') {
            if (S && !this.me.dead) this.api.hud(this.me.frozen > 0 ? '❄️ Во льду не поколдуешь' : '💫 Вы оглушены');
            return;
        }
        if(this.imperius?.busy){
            if(name==='Stop')this.imperius.release();
            else this.api.hud('Вернитесь в своё тело командой «Стоп»');
            return;
        }
        if((this.iceCastle?.pending||this.iceCastle?.job&&this.iceCastle.job.by===this._myId())&&name!=='Stand'&&
            !mayCast('IceMagic',name,{element:this.api.element?.()})){
            this.api.hud('Сначала завершите ледяной замок или скажите «Стоп»');
            return;
        }
        if(this.waterPart?.mine&&name!=='WaterPart'&&!mayCast('WaterPart',name,{element:this.api.element?.()})){
            this.api.hud('Сначала отпустите воду командой «Стоп»');return;
        }
        if(this.waterStorm?.state&&!mayCast('WaterStorm',name,{element:this.api.element?.()})){
            this.api.hud('Сначала отпустите водяную бурю командой «Стоп»');return;
        }
        if(this.electrum.mine&&!['Lumos','LumosMaxima','LumosFlashlight','LumosAhead','LumosFollowing','Nox','Stop'].includes(name)){
            this.api.hud('Сначала отпустите удерживаемую молнию командой «Стоп»');
            return;
        }
        if(name!=='VisibleGodi'&&this.visibleGodi?.on&&!mayCast('VisibleGodi',name)){
            this.api.hud('Сначала закройте тучку командой «Стоп»');
            return;
        }
        if(this.godsShield.mine&&!S?.gods&&!['Lumos','LumosMaxima','LumosFlashlight','LumosAhead','LumosFollowing','Nox','Stop'].includes(name)){
            this.api.hud('Сначала снимите божественную защиту командой «Стоп»');
            return;
        }
        if(S?.gods){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.godsShield.cast(name);
            return;
        }
        if((name==='AirBubble'||name==='AirBubbleMaxima'||name==='VortexBubble')&&bubbles?.say('bubble'))return;
        if(name==='VortexBubble'){this.api.hud('Сначала поднимите воду заклинанием Water Vortex');return;}
        if(name==='Ice'&&bubbles?.say('freeze'))return;
        if(name==='IceShards'){this.iceShards.cast();return;}
        if(this.fireVortex?.mine&&!mayCast('Hellfire',name,{element:this.api.element?.()})){
            this.api.hud('Сначала отпустите огненный вихрь командой «Стоп»');
            return;
        }
        if(S?.kind==='fireVortex'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.fireVortex.cast(name);
            return;
        }
        if(name==='FireSerpent'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите Hellfire со свитка');
            else if(this.fireSerpent.cast())this._succeeded(name);
            return;
        }
        if(name==='Tornado'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите Tornado со свитка');
            else this.tornado.cast();
            return;
        }
        if(name==='GroundShield'&&(this.groundVortex?.command('shield')||this.massLevitation?.shield()))return;
        if(this.groundVortex?.mine&&!mayCast('GroundVortex',name,{element:this.api.element?.()})){
            this.api.hud('Сначала отпустите вихрь земли командой «Стоп»');
            return;
        }
        if(this.waterVortex?.mine&&!mayCast('WaterVortex',name,{element:this.api.element?.()})){
            this.api.hud('Сначала отпустите водоворот командой «Стоп»');
            return;
        }
        if(S?.kind==='waterVortex'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.waterVortex.cast();
            return;
        }
        if(S?.kind==='earthVortex'){
            if(name==='GroundShield')this.api.hud('Сначала поднимите глыбы заклинанием Ground Vortex');
            else if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.groundVortex.cast();
            return;
        }
        if(name==='Attack'){
            if(this.sunRay?.charged)this.sunRay.attack(true);
            else if(this.whirl?.mine)this.whirl.attack();
            else if(this.fireSerpent?.attack(true)||this.iceShards?.command('attack')||this.waterVortex?.command('attack')||this.groundVortex?.command('attack')||this.massLevitation?.attack())return;
            else{
                const living=this.alive?.attack(), followers=this.brainrot?.attack();
                if(!living&&!followers)this.api.hud('Подготовьте заклинание, затем скажите «Атак»');
            }
            return;
        }
        const building=name==='CreateFlask'||name==='CreateCauldron'||name==='CreateBridge'||name==='CreateHouse'||name==='ImproveHouse'||name==='CreateBed'||name==='CreateFloor'||name==='CreateWall'||name==='CreateCeiling'||name==='BuildRoof'||name==='CreateDoor'||name==='IceBridge'||name==='IceCastle'||name==='CreateCastle'||name==='CreateBoard'||name==='CreateBoat';
        if(this.fireworks?.run&&(name==='Fireworks'||!mayCast('Fireworks',name,{isBuild:building}))){
            this.api.hud('🎆 Салют ещё идёт — «Стоп», чтобы закончить');
            return;
        }
        if(this.drawdown?.mine&&(this.supportsDrawdown(name)||!mayCast('Drawdown',name,{isBuild:building}))){
            this.api.hud('Сначала завершите Drawdown командой «Стоп»');
            return;
        }
        if(name==='WaterPart'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите Aquadivide со свитка');
            else this.waterPart.cast();
            return;
        }
        if(name==='WaterVortexSuperMaxima'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите Water Vortex Super Maxima со свитка');
            else this.waterStormSystem().cast(true);
            return;
        }
        if(name==='CreateBridge'){this.bridge.cast();return;}
        if(name==='IceCastle'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите Create an Ice Castle со свитка');
            else this.iceCastle.cast();
            return;
        }
        if(name==='IceBridge'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите Ice Bridge со свитка');
            else this.iceBridge.cast();
            return;
        }
        if(name==='CreateDoor'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите '+S.ru+' в книге строительства');
            else this.doors.cast();
            return;
        }
        if(name==='CreateFloor'||name==='CreateWall'||name==='CreateCeiling'||name==='BuildRoof'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите '+S.ru+' в книге строительства');
            else this.builder.cast(name);
            return;
        }
        if(name==='CreateBed'){this.beds.cast();return;}
        if(name==='ChangeColor'){this.house.castColor(boost);return;}
        if(name==='Furl'||name==='Unfurl'){
            if(this.api.knows?.('Unfurl')===false)this.api.hud('Изучите заклинание «Фёрл / Анфёрл» со свитка');
            else this.ships.cast(name);
            return;
        }
        if(name==='Navigare'){
            if(this.api.knows?.(name)===false){this.api.hud('Изучите Navigare со свитка');return;}
            const cost=this.noHarm?0:NAVIGARE_COST;
            if(this.mana<cost){this.api.hud('Для Navigare нужно 15 маны');return;}
            if(!this.boats.navigate(cost)&&!this.boards.navigate(cost))this.api.hud('Сядьте в лодку или встаньте на доску на воде');
            return;
        }
        if(name==='CreateBoat'){
            if(this.api.knows?.(name)===false)this.api.hud('Изучите Create a Boat со свитка');
            else this.boats.cast();
            return;
        }
        if(name==='CreateBoard'){
            if(this.api.knows?.(name)===false)this.api.hud('Изучите Create a Board по свитку или книге строительства');
            else this.boards.cast();
            return;
        }
        if(name==='CreateCastle'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите Create a Castle со свитка');
            else this.magicCastle.cast();
            return;
        }
        if(name==='CreateHouse'||name==='ImproveHouse'){
            if(this.magicCastle?.job||this.magicCastle?.pending){this.api.hud('Дождитесь окончания строительства замка');return;}
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите '+S.ru+' со свитка');
            else this.house.cast(name);
            return;
        }
        if(name==='ProtectionHouse'||name==='ProtectionHouseGrant'||name==='StrengthenHouse'||name==='ProtectionInvisible'||name==='WardDispel'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала прочитайте книгу защиты');
            else if(this.wards.cast(name,true,boost)){this.noteInvisibleAction(this._myId());this._succeeded(name);}
            return;
        }
        if(name==='WardGrow'){this.wards.maxima();return;}
        if(name==='Maxima'){this.castMaxima();return;}
        if(S?.kind==='quake'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.quake.cast(name);
            return;
        }
        if(S?.kind==='stitching'){this.stitching.cast();return;}
        if(S?.kind==='wallrise'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.breakthrough.cast(name);
            return;
        }
        if(S?.kind==='airBubble'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.airBubble.cast(name);
            return;
        }
        if(S?.kind==='wave'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.waves.cast(name);
            return;
        }
        if(S?.kind==='overgrown'){this.launchOvergrown(name);return;}
        if(S?.kind==='snowman'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.snowman.cast();
            return;
        }
        if(S?.kind==='hover'){
            if(this.api.knows?.(name)===false)this.api.hud('Этим заклинанием владеют маги воздуха');
            else this.airVortex.cast();
            return;
        }
        if(S?.kind==='flight'){
            if(this.airVortex?.busy){this.api.hud('Сначала приземлитесь');return;}
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите полёт');
            else if(name==='Pause')this.flySpell.pause();
            else this.flySpell.cast();
            return;
        }
        if(S?.kind==='storm'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else if(name==='ToTheSun')this.weather.castSun();
            else this.weather.cast();
            return;
        }
        if(S?.kind==='lightning'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.lightning.cast();
            return;
        }
        if(S?.kind==='thunder'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.thunderwave.cast();
            return;
        }
        if(S?.kind==='reperio'){this.reperio.cast();return;}
        if(S?.kind==='powerReturn'){this.powerReturn.cast();return;}
        if(S?.kind==='rescue'){this.wounds.cast();return;}
        if(S?.kind==='massLift'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.massLevitation.cast();
            return;
        }
        if(S?.kind==='alive'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.alive.cast(name);
            return;
        }
        if(S?.kind==='sectura'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.sectura.cast();
            return;
        }
        if(S?.kind==='imperius'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.imperius.cast();
            return;
        }
        if(S?.kind==='brainrot'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.brainrot.cast(name);
            return;
        }
        if(S?.kind==='seeSteam'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.visibleGodi.cast();
            return;
        }
        if(S?.kind==='inspirius'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.inspirius.cast();
            return;
        }
        if(S?.kind==='nihilis'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else if(this.me.wandOut||this.api.wandHeld?.()===false)this.api.hud('Возьмите палочку в руку');
            else this.nihilis.cast();
            return;
        }
        if(S?.kind==='axis'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.axis.cast();
            return;
        }
        if(S?.kind==='helios'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.helios.cast(true);
            return;
        }
        if(S?.kind==='sunRay'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.sunRay.cast(true);
            return;
        }
        if(S?.kind==='totalRuin'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.totalRuin.cast(name);
            return;
        }
        if(S?.kind==='circle'){
            if(this.api.knows?.(name)===false)this.api.hud('Сначала изучите это заклинание со свитка');
            else this.circle.cast(name);
            return;
        }
        if(water){this.castWaterball(name,boost);return;}
        if ((this.me.wandOut || this.api.wandHeld?.() === false) && !building && S.kind!=='gather' && S.kind !== 'shield' && S.kind!=='fireFlower' && !(this.noHarm&&name==='Fireworks') && !['Nox','Up','Stand','Stop'].includes(name)) { this.api.hud('🪄 Палочки нет в руке — подберите её'); return; }
        if (this.api.knows?.(name) === false) { this.api.hud('Сначала изучите это заклинание со свитка'); return; }
        if(name==='Spiralis'){this.whirl.cast();return;}
        if(building){
            const craft=name==='CreateFlask'?this.flasks:this.cauldrons;
            const primary=this.api.wandHand?.()||'R';
            if((this.me.wandOut||this.api.wandHeld?.()===false)&&this.api.armsLive()){
                const hand=[primary,primary==='R'?'L':'R'].find(side=>this.api.armRaised?.(side));
                const grip=hand&&this.waterGrip(hand);
                if(grip)craft.cast(grip.p,grip.d,hand);
                else this.api.hud('Поднимите руку для заклинания');
            }else{
                const {o,d}=this.aim(false);
                craft.cast(o,d,primary);
            }
            return;
        }
        const canonical = name === 'SapiraDuel' ? 'Sapira' : name === 'LevitateDuel' ? 'Levitation' : name;
        const cost = SPELL_COST[canonical] ?? 0;
        if (!this.noHarm && this.mana < cost) { this.api.hud('Не хватает маны'); return; }
        if(name==='Draw'){
            this.drawing.start(this.api.rig()?.wandItem?.color);
            this.api.hud('Рисуйте палочкой в воздухе · 12 секунд');
            return;
        }
        if(name==='Caligo'){this.castCaligo(cost);return;}
        if(S.kind==='vacuum'&&this.douseSprays.has(this._myId()))return;
        let { o, d } = this.aim(name!=='WindMaxima'&&!S.lift&&!['gather','utility','light','impulse','vacuum','earthVeil'].includes(S.kind));
        if(S.kind==='fireFlower'&&(this.me.frozen>0||trap?.phase==='ice')){o=this.api.player().pos.clone().add(new V3(0,.9,0));d=new V3();}
        if(S.kind==='earthVeil'){
            const hit=this._worldHit(o,o.clone().addScaledVector(d,13.2),0,true);
            if(hit?.kind!=='ground'||hit.n.y<.54){this.api.hud('Направьте палочку на землю');return;}
            o=hit.p;
        }
        if(name==='WindMaxima'||S.kind==='vacuum'){
            const chest=this.api.player().pos.clone().add(new V3(0,1.14,0));
            if((pointsUp(d)||pointsAtSelf(o,d,chest))&&(name!=='WindMaxima'||!this.ships?.ray(o,d,56.7))){o=chest;d=new V3(0,1,0);}
        }
        if(S.kind==='impulse'){
            const chest=this.api.player().pos.clone().add(new V3(0,1.14,0));
            if(!pointsUp(d)&&!pointsAtSelf(o,d,chest)){
                this.api.hud('Поднимите палочку вверх или направьте её на себя');
                return;
            }
            o=chest;
            d=new V3(0,1,0);
        }
        if(S.lift){
            if(this.levitating){this.releaseLift();return;}
            if(this.doors?.tryLift(o,d,cost)||this.boats?.tryLift(o,d,cost))return;
            const target=this.liftTarget(o,d);
            if(target?.direct){
                if(this.startLift(target,o,d)){
                    if(!this.noHarm)this.mana-=cost;
                    this._succeeded(name);
                    this.sound('cast',o,.6);
                }
                return;
            }
        }
        if (S.kind === 'gather') {
            if(!this.api.wandHeld?.()&&this.api.armsLive()){
                const main=this.api.wandHand?.()||'R',off=main==='L'?'R':'L';
                const hand=this.waterGrip(this.api.armRaised(main)?main:off);
                if(!hand){this.api.hud('Поднимите руку и укажите на дерево или песок');return;}
                o=hand.p;d=hand.d;
            }
            if (this.api.gather?.(o, d, cost)) this.sound('cast', o, .5);
            return;
        }
        if(name==='Disarmor'&&d.y>.9){
            if(this.api.stripMe?.()){
                if(!this.noHarm)this.mana-=cost;
                this._succeeded(name);
            }
            return;
        }
        if(S.kind==='light'||S.kind==='utility'){
            if(name==='Cardilon'){
                this._cardilon();
                return;
            }
            const success=S.kind==='light'?this._lightSpell(name,o,d):this._utility(name,o,d);
            if(success){
                if(!this.noHarm)this.mana-=cost;
                if(name!=='Invisibility'&&name!=='Fireworks')this.noteInvisibleAction(this._myId());
                if(name!=='Featherfall'&&name!=='WaterWalk'&&!this.supportsDrawdown(name))this._succeeded(name);
                if(name!=='Fireworks')this.sound(name==='Featherfall'?'gust':name==='WaterWalk'?'splash':'cast',o,.45);
                this.api.hud('«'+S.ru+'»');
            }
            return;
        }
        let reach;
        if(S.slow){
            const allowed=duelRange(this.mana,{creative:this.noHarm})*.52;
            const end=o.clone().addScaledVector(d,allowed);
            const hasBody=this._targets().some(t=>t.kind!=='me'&&(t.h?segCapsule(o,end,t.base,t.r,t.h):segSphere(o,end,t.c,t.r))!==null);
            reach=emptyRange(allowed/.52,hasBody)*.52;
        }
        if (!this.noHarm) this.mana -= cost;
        const id = this.api.net()?.localId || 'me';
        const castId = id + ':' + (++this._seq);
        this.noteInvisibleAction(id);
        this.api.hud(`🪄 «${S.ru}»`);
        this._spawn(name,o,d,id,castId,true,reach);
        this.recordDarkCast(name);
        if (name !== 'Inferno') this.api.net()?.send({ t: 'cast', n: name, o: [o.x, o.y, o.z].map(r3), d: [d.x, d.y, d.z].map(r4), id: castId, ...(reach===undefined?{}:{reach:r3(reach)}) }, true);
    }

    startFeatherfall(direction) {
        const player=this.api.player();
        if(this.featherfall)return false;
        if(direction.y>-.55){
            this.api.hud('Направьте палочку вниз, в сторону падения');
            return false;
        }
        if(player.grounded||player.swimming||player.flying||player.vy>=-.2||this.api.rig()?.limp){
            this.api.hud('Featherfall применяется во время падения');
            return false;
        }
        this.featherfall=true;
        this.api.airGust?.(player.pos,direction,1,true);
        return true;
    }

    fallVelocity(velocity,dt) {
        if(!this.featherfall||velocity>=0)return velocity-11.5*dt;
        if(!this.noHarm){
            const drain=FEATHER.DRAIN*dt;
            if(this.mana<drain){this.featherfall=false;return velocity-11.5*dt;}
            this.mana-=drain;
        }
        return featherSpeed(velocity,dt);
    }

    landFromFall(speed,damage) {
        const soft=this.featherfall&&speed<=FEATHER.SAFE;
        this.featherfall=false;
        if(soft)this._succeeded('Featherfall');
        else if(damage>0)this._damage(damage);
        return soft;
    }

    startWaterWalk(direction) {
        const player=this.api.player();
        if(this.waterWalk||player.flying||this.api.rig()?.limp)return false;
        if(!(this.api.armRaised?.()??direction.y>.25)){
            this.api.hud('Поднимите руку с палочкой и скажите «Aquambula»');
            return false;
        }
        this.waterWalk={ripple:0,warned:false};
        const glow=[0x9fe8ff,0xe8fbff,0x6fc4ff,0xffffff];
        const feet=player.pos.clone().add(new V3(0,.09,0));
        for(let i=0;i<48;i++){
            const angle=i/48*Math.PI*2;
            this.glow.spawn(feet,new V3(Math.cos(angle)*3.2,.25,Math.sin(angle)*3.2),glow[i%4],.055,.65,{drag:1});
        }
        this.flash(feet,0x9fe8ff,1.8,.33);
        return true;
    }

    stepWaterWalk(dt,player) {
        if(!this.waterWalk)return;
        if(player.flying||this.me.dead||this.api.rig()?.limp){this.waterWalk=null;return;}
        if(this.noHarm)return;
        const drain=WALK.DRAIN*dt;
        if(this.mana<drain){
            this.waterWalk=null;
            this.api.hud('Мана кончилась — вода отпустила вас');
        }else this.mana-=drain;
    }

    waterWalkContact(dt,player,depth) {
        const walk=this.waterWalk;
        if(!walk||!player.grounded||Math.abs(player.pos.y)>.16)return;
        this._succeeded('WaterWalk');
        if((walk.ripple-=dt)<=0&&Math.hypot(player.vel.x,player.vel.z)>.35){
            walk.ripple=WALK.STEP_T;
            this.waterBurst(player.pos,.31,.26);
        }
        if(!this.noHarm&&lowManaWarn(this.mana,depth>WALK.DEEP*.52,walk.warned)){
            walk.warned=true;
            this.api.hud('Мана на исходе — выходите на берег');
        }
    }

    liftTarget(origin, direction) {
        const range=LEVITATE.RANGE*.65, end=origin.clone().addScaledVector(direction,range);
        let target, first=range;
        const consider=(kind,subject,point,joint,direct)=>{
            const t=segSphere(origin,end,point,.29);
            if(t===null||t*range>=first)return;
            const obstacle=this._worldHit(origin,point,.02);
            if(obstacle&&obstacle.t<.95)return;
            first=t*range;
            target={kind,subject,point,joint,direct};
        };
        for(const person of this.api.village?.()?.people||[]){
            if(person.rig.limp){
                const x=person.rig.limp.doll.x;
                for(let i=0;i<x.length;i+=3){
                    consider('resident',person,new V3(x[i],x[i+1],x[i+2]),i/3,person.dead||!person.mage);
                }
            }else if(!person.dead){
                const t=segCapsule(origin,end,person.pos,person.profile?.bodyRadius||HERO.BODY_R,HERO.BODY_H);
                if(t!==null&&t*range<first){
                    const point=origin.clone().lerp(end,t);
                    if(!this._worldHit(origin,point,.02)){
                        first=t*range;
                        target={kind:'resident',subject:person,point,direct:!person.mage};
                    }
                }
            }
        }
        if(!this.api.net()?.isClient)for(const pig of this.api.pigs){
            consider('pig',pig,pig.pos.clone().add(new V3(0,.4,0)),0,true);
        }
        return target;
    }

    startLift(target,origin,direction) {
        const {kind,subject,point}=target;
        let joint=target.joint;
        if(kind==='resident'){
            if(!subject.rig.limp)this.api.fallResident?.(subject,new V3(),0);
            const limp=subject.rig.limp;
            if(!limp)return false;
            if(joint==null){
                let best=Infinity;
                for(let i=0;i<limp.doll.x.length;i+=3){
                    const distance=point.distanceToSquared(new V3(limp.doll.x[i],limp.doll.x[i+1],limp.doll.x[i+2]));
                    if(distance<best){best=distance;joint=i/3;}
                }
            }
            limp.recovering=false;
            limp.doll.goal=limp.doll.rise=null;
            limp.levTarget={joint,position:point.clone()};
        }else{
            subject.levitated=true;
            subject.state='ko';
            subject.ko=Math.max(subject.ko||0,2);
        }
        const offset=point.clone().sub(origin);
        this.levitating={kind,subject,point:point.clone(),distance:Math.max(1,offset.length()),
            off:aimOffset(direction,offset),last:point.clone(),velocity:new V3(),steady:{},age:0};
        return true;
    }

    stepLift(dt) {
        const lift=this.levitating;
        if(!lift)return;
        const {subject,kind}=lift;
        if(this.me.dead||this.me.stun>0||this.me.frozen>0||this.api.wandHeld?.()===false||kind==='resident'&&!subject.rig.limp){
            this.releaseLift();return;
        }
        lift.age+=dt;
        if(lift.age>=(kind==='resident'&&!subject.dead&&subject.mage?LEVITATE.WIZARD_T:LEVITATE.MAX_HOLD)){this.releaseLift();return;}
        const {o,d}=this.aim(false), direction=steadyDir(lift.steady,d,dt);
        lift.off.dp*=Math.exp(-dt*LEVITATE.RISE);
        const want=o.clone().addScaledVector(applyAimOffset(direction,lift.off,new V3()),lift.distance);
        const floor=this.api.liftFloor?.(want.x,want.z,lift.point.y)??this.api.groundH(want.x,want.z);
        want.y=Math.max(want.y+.45,floor+1.95);
        const next=lift.point.clone().lerp(want,1-Math.exp(-dt*LEVITATE.FOLLOW));
        if(!this._worldHit(lift.point,next,.02))lift.point.copy(next);
        lift.velocity.lerp(lift.point.clone().sub(lift.last).multiplyScalar(1/Math.max(dt,.001)),Math.min(1,dt*6));
        lift.last.copy(lift.point);
        if(kind==='resident')subject.rig.limp.levTarget.position.copy(lift.point);
        else subject.pos.copy(lift.point).add(new V3(0,-.4,0));
    }

    releaseLift() {
        const lift=this.levitating;
        if(!lift)return;
        const {kind,subject,velocity}=lift;
        velocity.clampLength(0,9);
        if(kind==='resident'&&subject.rig.limp){
            subject.rig.limp.levTarget=null;
            subject.rig.limp.doll.push(velocity.x,velocity.y,velocity.z);
        }else if(kind==='pig'){
            subject.levitated=false;
            subject.vel.copy(velocity);
        }
        this.levitating=null;
    }

    crystalFound(point,count=1) {
        const gain=count*MANA.CRYSTAL;
        this.maxMana += gain;
        this.mana = Math.min(this.maxMana,this.mana+gain);
        this.flash(point,0x6abfff,1.3,.17);
        this.api.hud('Кристалл маны · +'+gain);
    }

    recordDarkCast(name) {
        onDarkCast(this,name);
    }

    _succeeded(name) {
        if(name==='NihilisDuel')name='Nihilis';
        if(this.noHarm||this.successes.has(name))return;
        this.successes.add(name);
        const gain=FIRST_SPELL[name]??FIRST_EXTRA[name]??(name==='SapiraDuel'?FIRST_SPELL.Sapira:0)??0;
        this.maxMana+=gain;this.mana+=gain;
    }

    _lightSpell(name,o,d) {
        if(name==='LumosFollowing'){
            if(this.followLight){this.api.hud('Свет уже летит рядом («Нокс» — погасить)');return false;}
            this._wandLampOff();
            const glow=makeGlow(.31);
            glow.position.copy(o);
            this.api.scene.add(glow);
            this.followLight={glow,vel:d.clone().multiplyScalar(1.4),time:0};
            return true;
        }
        if(name==='Nox'){
            this._wandLampOff();
            this._endFollowLight();
            return true;
        }
        if(!this.wandLight){
            this.wandLight=new THREE.PointLight(0xffedce,3.7,10,2);
            this.wandBeam=new THREE.SpotLight(0xfff1dd,45,21,.25,.34,1.5);
        }
        const {scene}=this.api;
        scene.add(this.wandLight,this.wandBeam,this.wandBeam.target);
        this.lightName=name;
        this.lightPoint=(o||this.api.player().pos).clone().addScaledVector(d,4.2);
        this._lampStep();
        return true;
    }

    _wandLampOff() {
        this.wandLight?.removeFromParent();
        this.wandBeam?.removeFromParent();
        this.wandBeam?.target.removeFromParent();
        this.lightName=null;
    }

    _endFollowLight() {
        const glow=this.followLight?.glow;
        if(!glow)return;
        glow.removeFromParent();
        glow.material.dispose();
        this.followLight=null;
    }

    followPose() {
        return this.followLight?.glow.position.toArray().map(r3);
    }

    _followStep(dt) {
        const follow=this.followLight,P=this.api.player();
        if(follow){
            if(!this.noHarm)this.mana=Math.max(0,this.mana-FOLLOW.DRAIN*dt);
            if(this.me.dead || !this.noHarm&&this.mana<=0){
                this._endFollowLight();
                if(!this.me.dead)this.api.hud('Мана кончилась — светлячок погас');
            }else{
                const {glow,vel}=follow,side=.49+Math.sin(follow.time*.7)*.10;
                follow.time+=dt;
                const target=_v.set(side,2.12+Math.sin(follow.time*1.6)*.08,.60)
                    .applyAxisAngle(_u.set(0,1,0),P.faceYaw).add(P.pos).addScaledVector(P.vel,.22);
                const solid=this.api.solid;
                if(solid?.(target.x,target.y,target.z)>0)target.copy(P.pos).add(_u.set(0,1.42,0));
                const before=_w.copy(glow.position);
                followStep(glow.position,vel,target,Math.min(dt,.05),P.vel);
                const {x,y,z}=glow.position;
                if(solid?.(x,y,z)>0||before.distanceToSquared(glow.position)<4&&this.api.village?.()?.trace(before,glow.position,.02)){
                    glow.position.copy(before);
                    vel.multiplyScalar(.3);
                }
                glow.scale.setScalar(.31*(1+Math.sin(follow.time*6)*.06));
            }
        }

        let nearest=this.followLight?.glow.position,dist=nearest?.distanceToSquared(P.pos)??18**2;
        const remotes=this.api.remotes?.();
        const glows=this.remoteFollowGlows;
        if(glows)for(const [id,glow] of glows){
            if(remotes?.get(id)?.followLight)continue;
            glow.removeFromParent();glow.material.dispose();glows.delete(id);
        }
        for(const [id,remote] of remotes||[]){
            if(!remote.followLight)continue;
            const sprites=this.remoteFollowGlows??=new Map();
            let glow=sprites.get(id);
            if(!glow){
                glow=makeGlow(.31);
                glow.position.copy(remote.followLight);
                this.api.scene.add(glow);
                sprites.set(id,glow);
            }
            glow.position.lerp(remote.followLight,1-Math.exp(-dt*14));
            const distance=glow.position.distanceToSquared(P.pos);
            if(distance<dist){dist=distance;nearest=glow.position;}
        }
        if(nearest){
            this.followLamp??=new THREE.PointLight(0xffedce,9.5,13,2);
            if(!this.followLamp.parent)this.api.scene.add(this.followLamp);
            this.followLamp.position.copy(nearest);
        }else this.followLamp?.removeFromParent();
    }

    _lampStep() {
        if(!this.lightName)return;
        const where=this.api.player().pos,forward=this.api.camera.getWorldDirection(new V3());
        const mode=this.lightName,spot=mode==='LumosFlashlight';
        this.wandBeam.visible=spot;this.wandLight.visible=!spot;
        const source=where.clone().add(new V3(0,1.48,0)).addScaledVector(forward,.42);
        if(spot){this.wandBeam.position.copy(source);this.wandBeam.target.position.copy(source).addScaledVector(forward,11);}
        else{
            this.wandLight.position.copy(mode==='LumosAhead'?this.lightPoint:source);
            if(mode==='LumosMaxima')this.wandLight.position.y+=2.6;
            this.wandLight.intensity=mode==='LumosMaxima'?23:5.3;
            this.wandLight.distance=mode==='LumosMaxima'?20:10;
        }
    }

    _utility(name,o,d) {
        if(this.supportsDrawdown(name)){
            if(this.drawdown.start(name,o,d))return true;
            this.api.hud('Направьте палочку на сушу');
            return false;
        }
        if(name==='Alohomora'||name==='AlohomoraMaxima'||name==='Lock')return this.openLock(name,o,d,this._myId(),true);
        if(name==='Accio')return this.api.callItem?.(o,d)||false;
        if(name==='Invisibility')return this.startInvisibility(o,d);
        if(name==='WaterWalk')return this.startWaterWalk(d);
        if(name==='Featherfall')return this.startFeatherfall(d);
        if(name==='Flourish')return this.castFlourish(o,d);
        if(name==='Up')return this.api.up?.()||false;
        if(name==='SuitUp')return this.api.suitUp?.()||false;
        if(name==='Fire'){
            if(!this._campfire(o,d))return false;
            this.api.net()?.send({t:'opcampfire',o:o.toArray(),d:d.toArray()},true);
            return true;
        }
        if(name==='Fireworks')return this.fireworks?.start(o,d)||false;
        if(name==='Stand'){
            if(this.iceCastle?.stamp(true)||this.doors?.land(false)||this.doors?.stand()||this.builder?.stop())return true;
            if(this.api.rig()?.limp){this.me.stun=0;this.api.recover?.(this.api.player());return true;}
            return this.api.standSpell?.()||false;
        }
        if(name==='Stop'){
            this.magicCastle?.stop();
            this.iceCastle?.stop();
            this.iceBridge?.stop();
            this.doors?.stop();
            this.doors?.land(true);
            this.boats?.release();
            this.boats?.stopDrive();
            this.boards?.stopDrive();
            this.ships?.stop();
            this.builder?.stop();
            if(this.waterStorm?.sayStop()==='mana')return true;
            this.electrum?.end(this._myId(),true);
            if(this.sectura)this.sectura.armed=null;
            this.visibleGodi?.stop();
            this.brainrot?.release();
            this.alive?.release();
            this.massLevitation?.release();
            this.airVortex?.stop();
            this.groundVortex?.command('stop');
            this.waterVortex?.command('stop');
            this.waterVortex?.bubbles.say('stop');
            this.iceShards?.command('stop');
            this.fireVortex?.stop();
            this.waterPart?.stop();
            this.wards?.fix();
            this.godsShield?.stop();
            this.helios?.stop();
            this.sunRay?.cancel();
            this.drawdown?.stop();
            this.whirl?.stop();
            this.waves?.stop();
            if(this.flySpell?.flight.active)this.flySpell.flight.land('stopped');
            if(this.fireworks)this.fireworks.run=null;
            this.stopInvisibility();
            this.featherfall=false;
            this.waterWalk=null;
            this.waterball?.drop();
            this.releaseLift();
            this.drawing?.stop();
            if(this.douseSprays.delete(this._myId()))this.api.net()?.send({t:'opvacuum-stop'},true);
            if(this.darkFog?.stopMine())this.api.net()?.send({t:'opcaligo-stop'},true);
            for(const sh of this.shields)if(sh.by===this._myId())sh.dead=true;
            this._wandLampOff();
            return true;
        }
        return false;
    }

    supportsDrawdown(name){return isDrawdown(name)&&!!SPELLS[name];}

    castFlourish(o,d) {
        const hit=this._worldHit(o,o.clone().addScaledVector(d,FLOURISH.REACH*.6),0,true);
        if(hit?.kind!=='ground'||hit.n.y<.58){
            this.api.hud('Направьте палочку на землю или траву');
            return false;
        }
        const point=hit.p,y=this.api.flourishFloor?.(point.x,point.z,point.y);
        if(y==null){this.api.hud('На этой поверхности трава не вырастет');return false;}
        point.y=y;
        if(!this.flourish?.start(point))return false;
        this.api.net()?.send({t:'opflourish',p:point.toArray().map(r3)},true);
        return true;
    }

    openLock(name,o,d,by,mine) {
        const town=this.api.village?.();
        const door=town?.doorSpell(o,d,name==='Lock',name==='AlohomoraMaxima',!mine,by);
        if(!door)return false;
        this.flash(door.handle.getWorldPosition(new V3()),0xe7b45d,.75,.16);
        if(mine)this.api.net()?.send({t:'oplock',n:name,o:o.toArray().map(r3),d:d.toArray().map(r4)},true);
        return true;
    }

    castCaligo(cost) {
        if(this.api.armRaised?.()===false){this.api.hud('Поднимите палочку и укажите, где должен лечь туман');return;}
        const now=performance.now();
        if(this._caligoAt!=null&&now-this._caligoAt<2500)return;
        const {o,d}=this.aim(false), far=o.clone().addScaledVector(d,FOG.AIM_RANGE);
        const hit=this._worldHit(o,far,0),point=hit?.p||o.clone().addScaledVector(d,40);
        if(!hit)point.y=this.api.groundH(point.x,point.z);
        const back=o.clone().sub(point),id=this._myId();
        this.noteInvisibleAction(id);
        this.darkFog.fire(point,back,id);
        this.api.net()?.send({t:'opcaligo',p:point.toArray().map(r3),back:back.toArray().map(r3)},true);
        this._caligoAt=now;
        if(!this.noHarm)this.mana-=cost;
        this.recordDarkCast('Caligo');
        this._succeeded('Caligo');
        this.sound('gust',o,.68);
        this.api.hud('Caligo · туман растёт 10 секунд («Стоп» рассеет его)');
    }

    caligoClue(id,point) {
        const seen=this.darkFog?.aiPos(id,point);
        if(seen===undefined||seen===point)return point;
        return seen?new V3(seen.x,seen.y,seen.z):null;
    }

    startInvisibility(o,d) {
        if(this.invisible){this.api.hud('Вы уже невидимы. «Стоп» снимет заклинание');return false;}
        const chest=this.api.player().pos.clone().add(new V3(0,1.13,0));
        if(!pointsUp(d)&&!pointsAtSelf(o,d,chest)){
            this.api.hud('Направьте палочку вверх или на себя');return false;
        }
        this.invisible=true;
        this.fadeInvisibleBody();
        return true;
    }

    fadeInvisibleBody() {
        const parts=this.api.invisibleAppearance?.()||[this.api.charRoot?.()];
        if(this.invisibleParts&&parts.length===this.invisibleParts.length&&parts.every((part,i)=>part===this.invisibleParts[i]))return;
        this.invisibleGhost?.restore();
        this.invisibleParts=parts;
        this.invisibleGhost=ghostify(parts[0],INVIS.SELF_OPACITY);
    }

    stopInvisibility() {
        if(!this.invisible)return;
        this.invisible=false;
        this.invisibleParts=null;
        this.invisibleGhost?.restore();
        this.invisibleGhost=null;
        this.invisibleClues.delete(this._myId());
    }

    hiddenPlayer(id) {
        return id===this._myId() || id==='me' ? this.invisible : !!(this.api.remotes?.().get(id)?.st&64);
    }

    noteInvisibleAction(id) {
        if(!this.hiddenPlayer(id))return;
        const point=this._bodyOf(id);
        if(!point)return;
        const angle=rnd(0,Math.PI*2),radius=rnd(0,INVIS.CLUE_NOISE);
        this.invisibleClues.set(id,{pos:point.clone().add(new V3(Math.sin(angle)*radius,0,Math.cos(angle)*radius)),
            until:performance.now()+INVIS.CLUE_T*1000});
    }

    combatClue(id,point,boss) {
        if(boss)return point;
        const fog=this.caligoClue(id,point);
        return fog!==point?fog:cluePos(this.hiddenPlayer(id),point,this.invisibleClues.get(id),performance.now());
    }

    stepInvisibility(dt) {
        if(this.me.dead){this.stopInvisibility();return;}
        if(!this.noHarm)this.mana=Math.max(0,this.mana-INVIS.DRAIN*dt);
        if(!this.noHarm&&this.mana<=0){this.stopInvisibility();this.api.hud('Мана кончилась — вас снова видно');return;}
        this.fadeInvisibleBody();
    }

    stepCaligo(dt) {
        const fog=this.darkFog, camera=this.api.camera.position;
        for(const [id,remote] of this.api.remotes())if(remote.dead)fog.stopBy(id);
        if(fog?.fogs.length||fog?.points?.visible)fog.update(dt);
        const own=this._myId();
        const underFog=fog?.fogs.some(f=>f.by!==own&&insideFog(f,camera.x,camera.y,camera.z));
        this.caligoDarkness=(this.caligoDarkness||0)+(Number(!!underFog)-(this.caligoDarkness||0))*(1-Math.exp(-dt*3));
    }

    accentricView() {
        return accentricK(STRONG.Accentric.time-(this.api.player().accT||0));
    }

    applyAccentric(target,by) {
        const subject=target.npc||target.pg||this.api.player(),rules=STRONG.Accentric;
        const active=this.accentricEffects.get(subject);
        subject.accT=rules.time;
        this.accentricEffects.set(subject,{target,by,ticks:Math.ceil(rules.total/(rules.dps*.5)),acc:active?.acc||0,echo:0});
        if(target.kind==='resident')this.api.village().hit(target.npc,0,new V3(),by,{hostile:true});
        if(target.kind==='me')this.api.hud('Акцентрик · на вас действует сиреневый дурман');
    }

    stepAccentric(dt) {
        const rules=STRONG.Accentric;
        for(const [subject,effect] of this.accentricEffects){
            const {target,by}=effect;
            subject.accT=Math.max(0,(subject.accT||0)-dt);
            if(!subject.accT||subject.dead||target.kind==='me'&&this.me.dead){
                subject.accT=0;this.accentricEffects.delete(subject);continue;
            }
            if(target.kind==='me'&&(effect.echo-=dt)<=0){
                effect.echo=5+rnd(0,2);
                this.sound('gust',subject.pos.clone().add(new V3(rnd(-1,1),1,rnd(-1,1))),.24*this.accentricView());
            }
            if(effect.ticks>0)effect.acc+=dt;
            while(effect.ticks>0&&effect.acc+1e-8>=.5){
                effect.acc=Math.max(0,effect.acc-.5);effect.ticks--;
                const hp=rules.dps*.5;
                if(target.kind==='me')this._damage(hp,by);
                else if(target.kind==='resident')this.api.village().hit(target.npc,hp,new V3(),by);
                else {
                    subject.hp=(subject.hp??PIG_HP)-hp;
                    if(subject.hp<=0){subject.dead=true;subject.ko=1e9;subject.state='ko';subject.deadAt=performance.now();}
                }
                if(subject.dead||target.kind==='me'&&this.me.dead)break;
            }
        }
    }

    castWaterball(name,boost) {
        const cost=SPELL_COST[name];
        if(!this.noHarm&&this.mana<cost){this.api.hud('Не хватает маны');return;}
        const ball=this.waterball;
        const worked=name==='Waterball'?ball.start():name==='WaterForming'?ball.form():name==='Maxima'?ball.grow():ball.drop(true);
        if(!worked){
            const hint=name==='Waterball'?(ball.state?'Водный шар уже поднят':'Поднесите руку ближе к воде и скажите Waterbollow'):
                name==='WaterForming'?(ball.state?'Формирование уже началось':'Сначала поднимите воду через Waterbollow'):'Водный шар уже максимального размера';
            this.api.hud(hint);
            return;
        }
        if(name==='Waterball'&&boost)ball.grow();
        this.noteInvisibleAction(this._myId());
        if(!this.noHarm)this.mana-=cost;
        if(name==='Waterball'||name==='WaterForming')this._succeeded(name);
        this.sound(name==='Ice'?'ice':'splash',ball.state?.pos||this.api.player().pos,.42);
        this.api.hud(name==='Ice'?'Вода замёрзла':name==='Maxima'?'Водный шар растёт':
            name==='WaterForming'?'Ведите шар, чтобы придать воде форму':'Waterbollow · удерживайте руку');
    }

    waterGrip(side) {
        if(this.api.rig()?.cuts?.['arm'+side])return null;
        if(this.me.dead)return null;
        const rig=this.api.rig(),P=this.api.player();
        if(this.api.armsLive()){
            const arm=rig?.arms?.dirs?.[side],fingers=rig?.fingers?.[side],palm=fingers?.hb?.palm;
            if(!arm?.ok||!palm)return null;
            const p=palm.getWorldPosition(new V3());
            const d=new V3().copy(arm.hand?arm.h:arm.f).applyAxisAngle(new V3(0,1,0),P.faceYaw).normalize();
            const open=arm.hand&&fingers.cur&&[0,3,6,9].every(i=>fingers.cur[i]<.53);
            return {p,d,open,relative:p.clone().sub(P.pos).applyAxisAngle(new V3(0,1,0),-P.faceYaw)};
        }
        if(side!==(this.api.wandHand?.()||'R'))return null;
        const {o:p,d}=this.aim(false);
        return {p,d};
    }

    waterballImpact(drop,from) {
        const me=this._myId(),guest=this.api.net()?.isClient;
        const direction=drop.vel.clone().setY(0).normalize();
        const hp=drop.frozen?Math.round(3+drop.radius/.60*3):0;
        const push=drop.frozen?drop.radius>.72?7.2:3.6:2.4;
        for(const target of this._targets()){
            if(target.kind==='friend'||target.kind==='me'&&drop.by===me||target.id===drop.by||guest&&target.kind!=='me')continue;
            const key=target.id??target.pg??target.kind;
            if(drop.hit.has(key)||segSphere(from,drop.pos,target.c,drop.radius+target.r)===null||this._shieldHit(from,target.c,drop.by))continue;
            drop.hit.add(key);
            if(target.kind==='resident')this.api.village().hit(target.npc,hp,direction,drop.by,{push,up:.8});
            else if(target.kind==='me')this.hurtMe('SwordStrike',direction,drop.by,{hp,push,up:.8});
            else if(target.pg){
                target.pg.vel.addScaledVector(direction,push);
                if(drop.frozen)this._pigHit(target.i,'Jolt',direction,Math.min(1,hp/6));
            }
        }
    }

    waterballSplash(point,radius,frozen) {
        if(!frozen&&point.y<=radius+.12&&this.api.waterAt(point.x,point.z))this.waterBurst(point,Math.max(.32,radius),.55);
        else for(let i=0;i<16;i++){
            this.smoke.spawn(point,new V3(rnd(-1.9,1.9),rnd(.1,1.4),rnd(-1.9,1.9)),frozen?0xdfedff:0xa3dbe2,
                rnd(.04,.10),rnd(.25,.52),{grav:8,alpha:.58});
        }
        this.sound(frozen?'ice':'splash',point,.55);
    }

    _cardilon() {
        if(this.api.net()?.active){this.api.hud('Кардилон доступен в одиночной «Опушке»');return;}
        const id=this._myId(), shield=this.shields.find(sh=>sh.by===id&&!sh.gods&&!sh.sphere&&!sh.dead);
        if(!shield){this.api.hud('Сначала поднимите обычный Protection');return;}
        const p=this.api.player().pos.clone().add(new V3(0,1.04,0));
        let chosen=null, nearest=24**2;
        for(const b of this.bolts){
            if(b.done||b.by===id||b.S.kind!=='orb'||b.S.incendiary)continue;
            const travel=p.clone().sub(b.p),sq=travel.lengthSq(),reach=travel.dot(b.v),speed=b.v.lengthSq();
            if(sq>=nearest||reach<=0||speed<1||sq-reach*reach/speed>=(b.S.power>1?3.10:2.05)**2||this._worldHit(shield.pos,b.p,0))continue;
            chosen=b;nearest=sq;
        }
        if(!chosen){this.api.hud('Нет летящей к вам Бомбарды');return;}
        const cost=cardilonCost(chosen.S.power);
        if(!this.noHarm&&this.mana<cost){this.api.hud('Не хватает маны');return;}
        if(!this.noHarm)this.mana-=cost;
        chosen.done=true;shield.dead=true;
        this.cardilonLook.start(shield.pos,chosen.p,chosen.S.power);
        this._succeeded('Cardilon');
        this.sound('cast',shield.pos,.58);
        this.api.hud('Кардилон · заряд перехвачен');
    }

    _campfire(o,d) {
        let hit=this._worldHit(o,o.clone().addScaledVector(d,11),0,true);
        if(hit?.kind==='cauldron'&&hit.pot.tilt<.2){const {x,y,z}=hit.pot;hit={kind:'ground',p:new V3(x,y,z),n:new V3(0,1,0)};}
        if(hit?.kind!=='ground'||hit.n.y<.55||this.api.waterAt(hit.p.x,hit.p.z)
            ||this.campfires.some(f=>f.root.position.distanceToSquared(hit.p)<1.4))return false;
        this.fireWood ||= {geo:new THREE.CylinderGeometry(.064,.082,.65,9),mat:new THREE.MeshStandardMaterial({color:0x463323,roughness:.94})};
        const root=new THREE.Group(),wood=this.fireWood;
        root.position.copy(hit.p);
        for(let i=0;i<4;i++){
            const log=new THREE.Mesh(wood.geo,wood.mat),a=i*Math.PI*.47;
            log.rotation.set(Math.PI*.49,0,a,'YXZ');
            log.position.y=.13+i*.027;
            root.add(log);
        }
        const mat=this.fireMat.clone(),flame=new THREE.Mesh(this.fireGeo,mat);
        mat.uniforms.uSeed.value=hit.p.x*.013+hit.p.z*.017;
        mat.uniforms.uK.value=.32;
        flame.position.y=.38;flame.scale.set(.33,.64,.34);flame.frustumCulled=false;
        root.add(flame);this.api.scene.add(root);
        this.campfires.push({root,flame,age:0,smoke:0});
        if(this.campfires.length>12)this._removeFire(this.campfires[0]);
        return true;
    }

    _removeFire(fire) {
        const i=this.campfires.indexOf(fire);
        if(i>=0)this.campfires.splice(i,1);
        fire.root.removeFromParent();
        fire.flame.material.dispose();
    }

    stepDouseSprays(dt) {
        const me=this._myId();
        for(const [by,spray] of this.douseSprays){
            spray.elapsed+=dt;
            spray.tick-=dt;
            const local=by===me, remote=local?null:this.api.remotes().get(by);
            const max=spray.name==='FirefightingMaxima';
            const life=max?FIREFIGHT.MAX_LIFE:FIREFIGHT.BURST;
            const interrupted=local ? this.me.dead||this.me.wandOut||this.api.wandHeld?.()===false : !remote||remote.dead||(remote.st&20);
            if(spray.elapsed>life||interrupted){
                this.douseSprays.delete(by);
                continue;
            }
            if(spray.tick>0||spray.elapsed<FIREFIGHT.AT)continue;
            spray.tick=FIREFIGHT.TICK;
            const {o,d,self}=spray;
            if(max&&!self){
                if(local){const aim=this.aim(false);o.copy(aim.o);d.copy(aim.d);}
                else{
                    const hand=remote.rig?.fingers?.[remote.rig.activeHand]?.wand;
                    if(hand){
                        hand.localToWorld(o.set(0,hand.userData.tipY||.62,0));
                        d.set(0,1,0).transformDirection(hand.matrixWorld);
                    }
                }
            }
            const reach=(max?FIREFIGHT.MAX_REACH*Math.min(1,spray.elapsed/FIREFIGHT.GROW):FIREFIGHT.REACH)*.60;
            const radius=(max?BURN.UP_R_MAX:BURN.UP_R)*.60;
            const half=max?FIREFIGHT.MAX_HALF:FIREFIGHT.HALF;
            const hit=point=>(self?point.distanceToSquared(o)<=radius**2:inCone(o,d,reach,half,point,.25))&&!this._worldHit(o,point,0);
            const affected=this.extinguishWhere(hit,max?FIREFIGHT.TICK:0);
            if(local&&affected)this._succeeded(spray.name);
            if(!self){
                for(const target of this._targets()){
                    const body=target.npc||target.pg;
                    if(!body||target.id===by||spray.pushed.get(body)>spray.elapsed||!hit(target.c))continue;
                    if(target.pg&&this.api.net()?.isClient)continue;
                    body.vel.addScaledVector(d,(max?FIREFIGHT.MAX_PUSH:FIREFIGHT.PUSH)*.60);
                    spray.pushed.set(body,spray.elapsed+FIREFIGHT.PUSH_EVERY);
                }
            }
            const end=self?o.clone():o.clone().addScaledVector(d,reach);
            if(!self){const wall=this._worldHit(o,end,0);if(wall)end.copy(wall.p);}
            for(let i=0;i<10;i++){
                const p=o.clone().lerp(end,rnd(.25,.9)).add(new V3(rnd(-.65,.65),rnd(-.27,.65),rnd(-.65,.65)));
                const velocity=o.clone().sub(p).normalize().multiplyScalar(rnd(3,7));
                this.smoke.spawn(p,velocity,0xc0c8c2,rnd(.14,.37),rnd(.22,.46),{alpha:affected?.42:.26,drag:3,grow:-.24});
            }
            if(self||!max)this.douseSprays.delete(by);
        }
    }

    extinguishWhere(hit,fireDuration=0) {
        let affected=this.fireVortex?.douse(hit,fireDuration)||false;
        if((this.fireSerpent?.mine||this.fireSerpent?.remote.size)&&this.fireSerpent.douse(hit,fireDuration))affected=true;
        for(let i=this.campfires.length-1;i>=0;i--){
            const fire=this.campfires[i];
            if(hit(fire.flame.getWorldPosition(_w))){this._removeFire(fire);affected=true;}
        }
        this.groundFire=this.groundFire.filter(fire=>{
            if(!hit(fire.mesh.position))return true;
            fire.mesh.removeFromParent();fire.mesh.material.dispose();affected=true;
            return false;
        });
        for(const [id,fire] of this.burning){
            if(hit(_w.copy(fire.subject.pos).add(_u.set(0,.8,0)))){this.burning.delete(id);affected=true;}
        }
        for(const bolt of this.bolts){
            if(!bolt.done&&bolt.S.incendiary&&hit(bolt.p)){bolt.done=true;affected=true;}
        }
        for(const flower of this.fireFlowers)if(!flower.done&&hit(flower.pos)){flower.done=true;affected=true;}
        return affected;
    }

    castResident(npc, target, name) {
        name=ALIAS[name]||name;
        if(name==='Kidarius'||name==='Die'||name==='ShardDuel'||!SPELLS[name]||SPELLS[name].gods||['context','wallrise','stitching','quake','airBubble','wave','flight','storm','lightning','thunder','circle','totalRuin','sunRay','helios','axis','reperio','powerReturn','nihilis','inspirius','rescue','seeSteam','brainrot','imperius','sectura','alive','massLift','hover','snowman','earthVortex','waterVortex','vortexBubble','iceShards','fireVortex'].includes(SPELLS[name].kind))return false;
        const wand = npc.rig.fingers?.[npc.rig.activeHand]?.wand;
        if (!wand?.visible) return false;
        const origin = wand.localToWorld(new V3(0, wand.userData.tipY || 0.62, 0));
        const heading = target.clone().add(new V3(0, 1.13, 0)).sub(origin).normalize();
        const end = origin.clone().addScaledVector(heading, origin.distanceTo(target) - 0.4);
        if (this._worldHit(origin, end, 0)) return false;
        const reach=name==='NihilisDuel'?duelRange(npc.mana)*.52:undefined;
        this._spawn(name, origin, heading, npc.id, npc.id + ':' + (++this._seq), false, reach);
        return true;
    }

    /** Somebody else's cast came over the net: the same charge here (it hurts whoever it reaches on his own computer). */
    netCast(m) {
        if (m.n==='ShardDuel'||!SPELLS[m.n] || SPELLS[m.n].gods || ['gather','hit','utility','light','waterball','darkFog','context','quake','wallrise','stitching','airBubble','wave','flight','storm','lightning','thunder','circle','totalRuin','sunRay','helios','axis','reperio','powerReturn','nihilis','inspirius','rescue','seeSteam','brainrot','imperius','sectura','alive','massLift','hover','snowman','earthVortex','waterVortex','vortexBubble','iceShards','fireVortex'].includes(SPELLS[m.n].kind) || !Array.isArray(m.o) || !Array.isArray(m.d)) return;
        const o = new V3(...m.o), d = new V3(...m.d).normalize();
        if (![o.x, o.y, o.z, d.x, d.y, d.z].every(Number.isFinite)) return;
        if((SPELLS[m.n].kind==='overgrown'||m.n==='Kidarius'||m.n==='Electrum'||m.n==='Pilbidrio'||m.n==='Die'||m.n==='NihilisDuel')&&this.api.net()?.isHost){
            const from=this._bodyOf(m.from);
            if(!from||from.distanceToSquared(o)>3.5**2||d.lengthSq()<.9)return;
        }
        this.noteInvisibleAction(m.from);
        this._spawn(m.n,o,d,m.from,m.id,false,Number.isFinite(m.reach)?clamp(m.reach,0,DUEL_RANGE.MAX*.52):undefined);
    }

    _spawn(name,o,d,by,castId,mine,reach,extra) {
        const S = SPELLS[name];
        if (S.kind === 'shield') { this._shield(name, o, d, by, {castId}); if(mine)this._succeeded(name);return; }
        if(S.kind==='fire'){
            const hit=this._worldHit(o,o.clone().addScaledVector(d,10),0);
            if(hit?.kind==='bridge'&&this.bridge?.isIce(hit.cell)){
                this.bridge.heat(hit.p,1.5,5);
                this.smoke.spawn(hit.p,new V3(0,.8,0),0xc2eaf1,.23,.65,{grow:.72,alpha:.42});
                if(mine)this._succeeded(name);
            }else if(mine&&this.api.ignite?.())this._succeeded(name);
            return;
        }
        if(S.kind==='gust'){
            this.castGust(name,o,d,by,mine);
            return;
        }
        if(S.kind==='overgrown'){this.castOvergrown(name,o,d,by,mine);return;}
        if(S.kind==='impulse'){
            this.castImpulse(name,o,d,by,mine);
            return;
        }
        if(S.kind==='vacuum'){
            this.douseSprays.set(by,{name,o:o.clone(),d:d.clone(),self:d.y>.999,elapsed:0,tick:0,pushed:new Map()});
            this.sound('gust',o,.55);
            return;
        }
        if(S.kind==='earthVeil'){
            this.earthVeils.push({point:o.clone(),center:o.clone().add(new V3(0,1.02,0)),by,age:0,puff:0});
            if(this.earthVeils.length>8)this.earthVeils.shift();
            this.clods.burst(o,32,1.45);
            this.flash(o,0xdfba86,2.1,.19);
            this.sound('boom',o,.6);
            if(mine)this._succeeded(name);
            return;
        }
        if(S.kind==='fireFlower'){
            this.startFireFlower(o,d,by,mine);
            return;
        }
        const material=S.incendiary?this.fireMat.clone():new THREE.MeshBasicMaterial({color:new THREE.Color(S.core).multiplyScalar(2.2),toneMapped:false});
        if(S.incendiary)material.uniforms.uK.value=.35;
        const shard=name==='ShardDuel';
        const core = new THREE.Mesh(shard?this.iceShards.projectile:S.incendiary?this.fireGeo:this.coreGeo,material);
        core.scale.setScalar(shard?1:S.size);
        if(shard)core.quaternion.setFromUnitVectors(new V3(0,1,0),d);
        core.position.copy(o);
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.halo, color: S.color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 }));
        halo.scale.setScalar(S.size * (S.kind === 'orb' ? 9 : 11));
        core.add(halo); halo.scale.divideScalar(shard?1:S.size);
        this.api.scene.add(core);
        const b = { name, S, by, reach:S.range??(S.slow||S.duelReach?(reach??DUEL_RANGE.EMPTY*.52):null), id: castId, mine, p: o.clone(), v: d.clone().multiplyScalar(S.speed), age: 0, core, halo, hand: o.clone(), dir: d.clone(), done: false, spin: Math.random() * 6 };
        if (S.kind === 'bolt') b.streak = this._makeBeam(S.color, S.core);
        if(name==='Kidarius'||name==='Electrum')b.forks=[this._makeBeam(S.color,S.core),this._makeBeam(S.color)];
        if(extra){b.extra=extra;b.extraStreak=this._makeBeam(SPELLS[extra].color,SPELLS[extra].core);}
        this.bolts.push(b);
        this._castFx(b);
        if(name==='Die')this.die.scare(o,by);
        this.sound(name==='NihilisDuel'?'fxNihilis':name==='Electrum'?'fxElectrum':name==='Kidarius'?'fxKidarius':name==='Pilbidrio'?'fxPilbidrio':name==='Die'?'fxDie':name === 'BombardoMaxima' ? 'castMax' : S.incendiary?'fireball':S.slow?'dust':S.kind === 'orb' ? 'cast' : name === 'AvadaKedavra' ? 'avada' : name.startsWith('Ice') ? 'ice' : name.startsWith('Jolt') ? 'jolt' : 'bolt', o, S.kind === 'orb' ? 1 : 0.8, S.color);
    }

    castGust(name,origin,direction,caster,mine) {
        const power=SPELLS[name].power, radial=isWindRing(name,direction);
        const source=this._bodyOf(caster);
        const scale=.60, range=(power>1?24:14)*scale;
        const radius=WIND_RING.R*scale;
        if(radial){
            if(source)origin=source.clone().add(new V3(0,.95,0));
            this.fireWindRings.push({origin:origin.clone(),elapsed:0,radius,speed:WIND_RING.SPEED*scale});
            if(this.fireWindRings.length>12)this.fireWindRings.shift();
        }
        this.api.airGust?.(origin,direction,power,radial,radial?radius:null);
        const force=point=>{
            if(!radial)return windPushAt(origin,direction,point,range,13*power*scale,2.5*scale);
            const scaled=point.clone().sub(origin).divideScalar(scale).add(origin);
            return windRingPush(origin,scaled)?.multiplyScalar(scale) || null;
        };
        const ship=!radial&&this.ships?.wind(origin,direction,power,caster);
        const village=this.api.village?.();
        const door=radial?village?.impulseDoors(origin,radius):village?.windDoor(origin,direction);
        this.applyAirPush(name,origin,caster,mine,force,WIND_BODY_K,1.25,door||radial||ship);
    }

    stepFireWindRings(dt) {
        for(const ring of this.fireWindRings){
            ring.elapsed+=dt;
            const {origin,radius,speed,elapsed}=ring, reach=Math.min(radius,elapsed*speed);
            this.extinguishWhere(point=>point.distanceToSquared(origin)<=reach*reach);
        }
        this.fireWindRings=this.fireWindRings.filter(ring=>ring.elapsed*ring.speed<ring.radius);
    }

    castImpulse(name,origin,direction,caster,mine) {
        const range=IMPULSE[name].r;
        this.api.airGust?.(origin,direction,name==='WindImpulseMaxima'?2:1,true,range);
        const door=this.api.village?.()?.impulseDoors(origin,range);
        this.applyAirPush(name,origin,caster,mine,point=>impulsePush(name,origin,point),.6,.66,door,IMPULSE.THING_K);
    }

    launchOvergrown(name) {
        const now=performance.now(),net=this.api.net();
        if(now<(this.nextOvergrown||0))return;
        if(this.api.knows?.(name)===false){this.api.hud('Сначала изучите это заклинание со свитка');return;}
        const hand=this.api.wandHand?.()||'R';
        const side=this.api.wandHeld?.()?hand:[hand,hand==='R'?'L':'R'].find(s=>this.api.armRaised?.(s)!==false);
        const grip=side&&this.waterGrip(side);
        if(!grip){this.api.hud('Поднимите руку и направьте её на противников');return;}
        const cost=this.noHarm?0:SPELL_COST[name];
        if(this.mana<cost){this.api.hud('Не хватает маны');return;}
        this.mana-=cost;
        this.nextOvergrown=now+900;
        const {p,d}=grip,id=++this._seq;
        this.castOvergrown(name,p,d,this._myId(),true);
        net?.send({t:'cast',n:name,id,o:p.toArray(),d:d.toArray()},true);
    }

    castOvergrown(name,origin,direction,by,mine) {
        const net=this.api.net(),power=name==='OvergrownMaxima'?2:1;
        const range=overgrownRange(name),side=new V3(-direction.z,0,direction.x).normalize();
        this.sound('gust',origin,.64);
        for(let i=0;i<36*power;i++){
            const push=direction.clone().multiplyScalar(rnd(2,range*.62))
                .addScaledVector(side,(i%2?1:-1)*rnd(1,4)*power);
            push.y+=rnd(1.1,3.2)*power;
            const at=origin.clone().addScaledVector(direction,rnd(.05,range*.13));
            this.glow.spawn(at,push,i%3?0x81e26c:0xd7ffb4,rnd(.025,.065),rnd(.4,.86),{grav:2.2,drag:1.9});
        }
        const pushAt=point=>{
            const push=overgrownPush(name,origin,direction,point);
            return push&&!this._worldHit(origin,point,0)&&!this._shieldHit(origin,point,by)?push:null;
        };
        if(mine)this._succeeded(name);
        if(net?.isClient)return;
        this.api.village?.()?.windDoor(origin,direction,range);
        this.api.blowItems?.(point=>pushAt(point)?.multiplyScalar(.72));
        for(const target of this._targets()){
            const id=target.id??this._myId();
            if(target.kind!=='pig'&&id===by)continue;
            const force=pushAt(target.c);
            if(!force)continue;
            if(target.kind==='friend'){
                net?.sendTo(id,{t:'opovergrown',from:'H',who:id,name,by,v:force.toArray()});
                continue;
            }
            this.overgrownImpact(name,target,force,by);
        }
    }

    overgrownImpact(name,target,force,by) {
        if(SPELLS[name]?.kind!=='overgrown')return;
        const dir=force.clone().setY(0).normalize(),push=Math.hypot(force.x,force.z),up=force.y;
        const subject=target.npc||target.pg||this.api.player();
        const {x,y,z}=subject.pos;
        const floor=this.api.liftFloor?.(x,z,y+.25)??this.api.groundH(x,z);
        this.scatterFalls.set(subject,{target,by,floor:Math.max(floor,y),time:0,airborne:false,dir});
        if(target.kind==='me')this.hurtMe(name,dir,by,{hp:0,push,up});
        if(target.kind==='resident')this.api.village().hit(subject,0,dir,by,{push,up,stun:.85,hostile:true});
        if(target.kind==='pig'){
            subject.vel.addScaledVector(dir,push).setY(up);
            subject.ko=Math.max(subject.ko||0,1.45);
            subject.state='ko';
        }
    }

    updateScatterFalls(dt) {
        for(const [body,fall] of this.scatterFalls){
            if((fall.time+=dt)>9||body.dead||fall.target.kind==='me'&&this.me.dead){
                this.scatterFalls.delete(body);continue;
            }
            const {x,y,z}=body.pos;
            const floor=this.api.liftFloor?.(x,z,y+.29)??this.api.groundH(x,z);
            const contact=fall.target.kind==='pig'?y-floor<.12&&body.vel.y<=0:body.grounded;
            if(!contact){fall.airborne=true;continue;}
            if(!fall.airborne&&fall.time<.8)continue;
            this.scatterFalls.delete(body);
            if(!fall.airborne||this.api.waterAt(x,z)&&y<.05)continue;
            const damage=playerFallDamage((fall.floor-floor)/.52,{knocked:true},true);
            if(damage<=0)continue;
            if(fall.target.kind==='me')this._damage(damage,fall.by);
            if(fall.target.kind==='resident')this.api.village().hit(body,damage,fall.dir,fall.by);
            if(fall.target.kind==='pig'){
                body.hp=Math.max(0,(body.hp??PIG_HP)-damage);
                if(body.hp===0){body.dead=true;body.ko=1e9;body.deadAt=performance.now();}
            }
        }
    }

    applyAirPush(name,origin,caster,mine,forceAt,bodyScale,upScale,affected,thingScale=1) {
        const push=point=>{
            const force=forceAt(point);
            return !force||this._worldHit(origin,point,0)||this._shieldHit(origin,point,caster)?null:force;
        };
        const myId=this._myId(), net=this.api.net();
        if(!net?.isClient&&this.snowman?.push(push))affected=true;
        if((name==='Wind'||name==='WindMaxima')&&this.boards?.wind(push,name))affected=true;
        for(const target of this._targets()){
            if(target.kind==='friend'||target.kind==='resident'&&target.id===caster||target.kind==='me'&&(mine||caster===myId)||target.kind==='pig'&&net?.isClient)continue;
            const force=push(target.c);
            if(!force)continue;
            const up=force.y*upScale, speed=force.setY(0).length()*bodyScale;
            const dir=force.normalize();
            affected=true;
            if(target.kind==='resident')this.api.village().hit(target.npc,0,dir,caster,{push:speed,up,hostile:true});
            else if(target.kind==='me')this.hurtMe(name,dir,caster,{hp:0,push:speed,up});
            else if(target.kind==='pig'){
                target.pg.vel.addScaledVector(dir,speed).setY(up);
                target.pg.ko=Math.max(target.pg.ko||0,1.3);
                target.pg.state='ko';
            }
        }
        if(this.api.blowItems?.(point=>push(point)?.multiplyScalar(thingScale)))affected=true;
        this.sound('gust',origin,.55);
        if(mine&&affected)this._succeeded(name);
    }

    hiddenByEarthVeil(from,to) {
        if(!this.earthVeils.length)return false;
        const o=from.clone().add(new V3(0,1.36,0)),d=to.clone().add(new V3(0,1.1,0));
        return this.earthVeils.some(veil=>veil.age>.18&&veil.age<5&&
            (o.distanceToSquared(veil.center)<9||d.distanceToSquared(veil.center)<9||segSphere(o,d,veil.center,3)!==null));
    }

    startFireFlower(o,d,by,mine) {
        const self=d.lengthSq()<.01,end=o.clone().addScaledVector(d,FIRE_MAXIMA.RANGE*.60);
        const world=self?null:this._worldHit(o,end,0,true);
        const shield=self?null:this._shieldHit(o,end,by);
        let t=Math.min(world?.t??1,shield?.t??1);
        if(!self){
            for(const target of this._targets()){
                if(target.id===by||target.kind==='me'&&by===this._myId())continue;
                const entry=target.h?segCapsule(o,end,target.base,target.r,target.h):segSphere(o,end,target.c,target.r);
                if(entry!==null&&entry<t)t=entry;
            }
            for(const ball of this.waterVortex?.bubbles.iceBodies()||[]){
                const entry=segSphere(o,end,ball.position,ball.r);
                if(entry!==null&&entry<t)t=entry;
            }
            for(const {pos,radius} of this.waterball?.iceBodies()||[]){
                const entry=segSphere(o,end,pos,radius);
                if(entry!==null&&entry<t)t=entry;
            }
        }
        const water=world?.kind==='water'&&world.t===t;
        const point=o.clone().lerp(end,Math.max(0,t-.004));
        this.fireFlowers.push({origin:o.clone(),end:point,pos:o.clone(),by,mine,self,water,d:d.clone(),age:0,
            travel:self?.05:FIRE_MAXIMA.TRAVEL,opened:false,done:false});
        if(this.fireFlowers.length>10)this.fireFlowers.shift();
        this.sound('fireball',o,.72);
    }

    stepFireFlowers(dt) {
        const up=new V3(0,1,0),side=new V3(),pathUp=new V3(),radius=FIRE_MAXIMA.RADIUS*.60;
        for(const f of this.fireFlowers){
            if(f.done)continue;
            f.age+=dt;
            const k=Math.min(1,f.age/f.travel);
            f.pos.copy(f.origin).lerp(f.end,k);
            if(k<1){
                side.crossVectors(f.d,up).normalize();
                if(!side.lengthSq())side.set(1,0,0);
                pathUp.crossVectors(side,f.d).normalize();
                for(let i=0;i<3;i++){
                    const a=f.age*26+i*Math.PI*2/3;
                    _v.copy(f.pos).addScaledVector(side,Math.cos(a)*.22).addScaledVector(pathUp,Math.sin(a)*.22);
                    this.glow.spawn(_v,_w.copy(f.d).multiplyScalar(1.2),FIRE_SPIRAL_COLORS[i],.075,.24,{grav:.4});
                }
                continue;
            }
            if(!f.opened){f.opened=true;this.bloomFireFlower(f,radius);}
            if(f.done)continue;
            const q=(f.age-f.travel)/.6;
            if(q>=1){f.done=true;continue;}
            for(let i=0;i<8;i++){
                const a=i*Math.PI/4+q*1.4,r=radius*(.24+.76*q),x=Math.cos(a),z=Math.sin(a);
                _v.set(f.end.x+x*r,f.end.y+.18+Math.sin(q*Math.PI)*.55,f.end.z+z*r);
                this.glow.spawn(_v,_w.set(x*1.1,1.4,z*1.1),i%2?0xff9535:0xffda58,.12,.38,{grav:1.2});
            }
        }
        this.fireFlowers=this.fireFlowers.filter(f=>!f.done);
    }

    bloomFireFlower(f,radius) {
        const p=f.end,me=this._myId(),guest=this.api.net()?.isClient;
        if(f.water){this.waterballSplash(p,radius,false);f.done=true;return;}
        this.flash(p,0xffa33d,4,.42);
        this.waterball?.melt(p,radius,FIRE_MAXIMA.MELT_TIME);
        this.bridge?.heat(p,radius,5);
        const bubbles=this.waterVortex?.bubbles;
        const selfMelt=f.self&&bubbles?.trap(f.by)?.phase==='ice';
        bubbles?.meltWithin(p,radius);
        if(f.mine)this._succeeded('FireMaxima');
        if(f.self&&f.by===me){
            this.me.frozen=Math.min(this.me.frozen,FIRE_MAXIMA.MELT_TIME);
            this.me.burn=0;
        }
        for(const target of this._targets()){
            if(target.id===f.by||target.kind==='friend'||target.kind==='me'&&f.by===me||guest&&target.kind!=='me')continue;
            if(target.c.distanceToSquared(p)>(radius+target.r)**2||this._worldHit(p,target.c,0)||this._shieldHit(f.origin,target.c,f.by))continue;
            const hp=FIRE_MAXIMA.CREATURE_DMG;
            if(target.kind==='resident')this.api.village().hit(target.npc,hp,new V3(),f.by);
            else if(target.kind==='me')this._damage(hp,f.by);
            else if(target.pg){
                target.pg.hp=(target.pg.hp??PIG_HP)-hp;
                if(target.pg.hp<=0){target.pg.dead=true;target.pg.ko=1e9;target.pg.state='ko';target.pg.deadAt=performance.now();}
            }
            this.igniteBody(target,f.by);
        }
        const floor=this.api.liftFloor?.(p.x,p.z,p.y)??this.api.groundH(p.x,p.z);
        this.snowman?.burst(p,radius,'FireMaxima',FIRE_MAXIMA.CREATURE_DMG);
        if(!selfMelt&&p.y-floor<2.1&&!this.api.waterAt(p.x,p.z))this.igniteSpot(new V3(p.x,floor,p.z),3.6,true,f.by);
    }

    stepEarthVeils(dt) {
        const P=this.api.player(),me=this._myId();
        this._earthEyes=Math.max(0,(this._earthEyes||0)-dt);
        for(const veil of this.earthVeils){
            veil.age+=dt;
            veil.puff-=dt;
            if(veil.age<4.4&&veil.puff<=0){
                veil.puff=veil.age<1.15?.052:.22;
                for(let i=0;i<(veil.age<1.15?5:2);i++){
                    const a=rnd(0,Math.PI*2),r=rnd(.18,2.4),x=Math.cos(a),z=Math.sin(a);
                    const p=veil.point.clone().add(new V3(x*r,rnd(.2,.65),z*r));
                    this.smoke.spawn(p,new V3(x*.85,rnd(.6,1.7),z*.85),i%2?0xa08765:0xc5aa82,
                        rnd(.65,1.32),rnd(2.6,4.3),{drag:1.7,alpha:.72,grow:.53});
                }
            }
            if(veil.age<=.18||veil.age>=5||veil.by===me||this.me.dead||
                Math.hypot(P.pos.x-veil.point.x,P.pos.z-veil.point.z)>3.6||Math.abs(P.pos.y-veil.point.y)>4.8)continue;
            P.slowT=Math.max(P.slowT||0,.29);
            if(this._earthEyes<=0){this.api.pain('sand');this._earthEyes=.52;}
        }
        this.earthVeils=this.earthVeils.filter(veil=>veil.age<6.5);
    }

    _castFx(b) {
        const { S, p, dir } = b, G = this.glow;
        const n = b.name === 'BombardoMaxima' ? 70 : 26;
        for (let i = 0; i < n; i++) {
            _v.copy(dir).multiplyScalar(rnd(1, 4)).add(_w.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(1.4));
            G.spawn(p, _v, i % 3 ? S.color : S.core, rnd(0.02, 0.05), rnd(0.2, 0.45), { drag: 3, grav: -0.3 });
        }
        this.flash(p, S.color, b.name === 'BombardoMaxima' ? 6 : 2.5, 0.12);
    }

    // ----------------------------------------------------------------------------------------------- shields
    _shield(name, o, d, by, {side,castId}={}) {
        const S = SPELLS[name];
        const mesh = new THREE.Mesh(S.sphere ? this.shieldBall : this.shieldDisc, this.shieldMat.clone());
        mesh.material.uniforms.uT0.value = this.api.U.uTime.value;
        this.api.scene.add(mesh);
        if(S.gods)mesh.material.uniforms.uCol.value.set(1,.71,.26);
        const sh = { name, by, castId, sphere: S.sphere, gods:!!S.gods, side, t: 0, life: S.gods?Infinity:S.hold, mesh, pos: new V3(), dir: d.clone().setY(d.y * 0.4).normalize() };
        this.shields = this.shields.filter((x) => { if (x.by === by) { x.mesh.removeFromParent(); x.mesh.material.dispose(); return false; } return true; }); // (one shield each)
        this.shields.push(sh);
        this._placeShield(sh);
        this.sound('shield', sh.pos, 0.7);
        for (let i = 0; i < 40; i++) this.glow.spawn(sh.pos, _v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(1.2), S.gods?PGODS.GOLD:0xbfe3ff, rnd(0.02, 0.04), rnd(0.3, 0.6), { drag: 4 });
    }

    _placeShield(sh) {
        const body = this._bodyOf(sh.by);
        if (!body) return;
        if (sh.sphere) sh.pos.set(body.x, body.y + 0.95, body.z);
        else if(sh.gods){
            const local=sh.by===this._myId(),peer=local?null:this.api.remotes().get(sh.by);
            const grip=local&&this.api.armsLive()?this.waterGrip(sh.side):null;
            const arm=peer?.arms?.dirs?.[sh.side],palm=peer?.rig?.fingers?.[sh.side]?.hb?.palm;
            if(grip){
                sh.dir.copy(grip.d);
                sh.pos.copy(grip.p).addScaledVector(grip.d,.28);
            }else{
                const aim=this._beamHand({by:sh.by,dir:sh.dir.toArray()});
                if(aim)sh.dir.copy(aim.dir).setY(aim.dir.y*.4).normalize();
                if(arm?.ok&&palm)palm.getWorldPosition(sh.pos).addScaledVector(sh.dir,.28);
                else sh.pos.copy(body).add(new V3(0,1.3,0)).addScaledVector(sh.dir,.75);
            }
        }
        else { const P = this.api.player(); if (sh.by === this._myId()) { this.api.camera.getWorldDirection(sh.dir); sh.dir.y *= 0.4; sh.dir.normalize(); }
            sh.pos.set(body.x, body.y + 1.3, body.z).addScaledVector(sh.dir, 0.75); void P; }
        sh.mesh.position.copy(sh.pos);
        if (!sh.sphere) sh.mesh.lookAt(_v.copy(sh.pos).add(sh.dir));
    }

    _myId() { return this.api.net()?.localId || 'me'; }
    _bodyOf(id) {
        if (id === this._myId() || id === 'me') return this.api.player().pos;
        return this.api.remotes().get(id)?.P.pos || this.alive?.actors.get(id)?.model.position || this.api.village?.()?.people.find((person)=>person.id===id&&!person.dead)?.pos || null;
    }

    sphereSegment(a,b,position,radius) { return segSphere(a,b,position,radius); }

    bodySegment(a,b,body,size) {
        return body.h?segCapsule(a,b,body.base,body.r+size,body.h):segSphere(a,b,body.c,body.r+size);
    }

    /** Does a charge on its way from a to b meet a shield (not its own caster's)? → the shield */
    _shieldHit(a, b, by, exactDisc=false, godsOnly=false, includes=null) {
        let nearest=null;
        for (const sh of this.shields) {
            if (sh.dead||sh.by===by||godsOnly&&!sh.gods||includes&&!includes(sh)||sh.gods&&!sh.sphere&&_v.copy(a).sub(sh.pos).dot(sh.dir)<=0) continue;
            const r = sh.sphere ? 1.15 : 0.75;
            let t;
            if(exactDisc&&!sh.sphere){
                const along=_v.subVectors(b,a).dot(sh.dir);
                if(Math.abs(along)<1e-6)continue;
                t=_v.subVectors(sh.pos,a).dot(sh.dir)/along;
                if(t<0||t>1||_v.copy(a).lerp(b,t).distanceToSquared(sh.pos)>r*r)continue;
            }else t=segSphere(a,b,sh.pos,r);
            if (t === null) continue;
            if(!exactDisc){
                if(!sh.sphere&&Math.abs(_v.copy(a).lerp(b,t).sub(sh.pos).dot(sh.dir))>.35)continue;
                return {sh,t};
            }
            if(!nearest||t<nearest.t)nearest={sh,t};
        }
        return nearest;
    }

    // ----------------------------------------------------------------------------------------------- every frame
    update(dt) {
        const { U } = this.api;
        this._me(dt);
        this.reperio?.update(dt);
        this.powerReturn?.update(dt);
        this.nihilis?.update(dt);
        this.inspirius?.update(dt);
        this.wounds?.update(dt);
        this.visibleGodi?.update(dt);
        const hadServants=this.brainrot?.mine;
        this.brainrot?.update(dt);
        const hadImperius=!!this.imperius?.mine;
        this.imperius?.update(dt);
        this.sectura?.update(dt);
        const hadAlive=this.alive?.mine;
        this.alive?.update(dt);
        const hadMassLift=!!this.massLevitation?.mine;
        this.massLevitation?.update(dt);
        this.airVortex?.remoteEffects(dt);
        this.snowman?.update(dt);
        const hadGroundVortex=this.groundVortex?.update(dt);
        const hadShards=this.iceShards?.update(dt);
        const hadFireVortex=this.fireVortex?.update(dt);
        this.fireSerpent?.update(dt);
        const hadWaterVortex=this.waterVortex?.update(dt);
        const hadWaterPart=this.waterPart?.update(dt);
        const hadWaterStorm=this.waterStorm?.update(dt);
        this.pilbidrio?.ageBodies(dt);
        this.drawdown?.update(dt);
        this.flasks?.update(dt);
        this.cauldrons?.update(dt);
        this.quake?.update(dt);
        this.stitching?.update(dt);
        this.breakthrough?.update(dt);
        this.builder?.update(dt);
        this.doors?.update(dt);
        this.iceBridge?.update(dt);
        this.iceCastle?.update(dt);
        this.bridge?.update(dt);
        const heldHouse=!!this.house?.job?.local;
        this.house?.update(dt);
        this.magicCastle?.update(dt);
        this.boards?.update(dt);
        this.boats?.update(dt);
        this.ships?.update(dt);
        this.beds?.update();
        this.wards?.update(dt);
        this.airBubble?.update(dt);
        this.waves?.update(dt);
        this.weather?.update(dt);
        this.tornado?.update(dt);
        this.lightning?.update(dt);
        this.thunderwave?.update();
        this.circle?.update(dt);
        this.totalRuin?.update(dt);
        this.sunRay?.update(dt);
        this.axis?.update();
        this.helios?.update(dt);
        if(this.scatterFalls.size)this.updateScatterFalls(dt);
        this.whirl?.update(dt);
        this.fireworks?.update(dt);
        this.stepLift(dt);
        this._lampStep();
        this._followStep(dt);
        this.drawing?.update(dt);
        this.flourish?.update(dt);
        this.waterball?.update(dt);
        if(this.fireWindRings.length)this.stepFireWindRings(dt);
        if(this.douseSprays.size)this.stepDouseSprays(dt);
        if(this.earthVeils.length)this.stepEarthVeils(dt);
        if(this.fireFlowers.length)this.stepFireFlowers(dt);
        if(this.accentricEffects.size)this.stepAccentric(dt);
        if(this.darkFog?.fogs.length||this.darkFog?.points?.visible||this.caligoDarkness>.001)this.stepCaligo(dt);
        this.cardilonLook?.update(dt);
        const wasInvisible=this.invisible;
        if(wasInvisible)this.stepInvisibility(dt);
        const hadGods=!!this.godsShield.mine;
        if(hadGods||this.shields.some(sh=>sh.gods))this.godsShield.update(dt);
        const heldLightning=!!this.electrum.mine;
        this.electrum.update(dt);
        if(!heldHouse&&!this.wards?.setting?.aimed&&!this.wards?.feeding?.aimed&&!heldLightning&&!this.die?.fighting()&&!hadGods&&!this.featherfall&&!this.waterWalk&&!this.followLight&&!this.drawdown?.mine&&!this.helios?.on&&!this.visibleGodi?.on&&!wasInvisible&&!hadServants&&!this.brainrot?.mine&&!hadImperius&&!this.imperius?.mine&&!hadAlive&&!this.alive?.mine&&!hadMassLift&&!this.massLevitation?.mine&&!this.airVortex?.active&&!hadGroundVortex&&!hadWaterVortex&&!hadWaterPart&&!hadWaterStorm&&!hadShards&&!hadFireVortex)this.mana=Math.min(this.maxMana,this.mana+dt);
        for (const sh of this.shields) {
            sh.t += dt; this._placeShield(sh); sh.mesh.material.uniforms.uTime.value = this.api.U.uTime.value;
            const fade = Math.min(1, sh.t * 6) * (1 - clamp((sh.t - sh.life + 0.6) / 0.6, 0, 1));
            sh.mesh.material.uniforms.uA.value = fade;
            if (sh.t >= sh.life) sh.dead = true;
        }
        this.shields = this.shields.filter((sh) => { if (sh.dead) { sh.mesh.removeFromParent(); sh.mesh.material.dispose(); } return !sh.dead; });
        for (const b of this.bolts) if (!b.done) this._fly(b, dt);
        this._stepClashes(dt);
        this.bolts = this.bolts.filter(b => {
            if(!b.done)return true;
            b.core.removeFromParent();b.core.material.dispose();b.halo.material.dispose();
            for(const beam of [b.streak,b.extraStreak,...(b.forks||[])])if(beam){beam.removeFromParent();beam.material.dispose();}
            return false;
        });
        this.glow.update(dt); this.smoke.update(dt); this.clods.update(dt);
        for (const ring of this.foam) {
            if (!ring.visible) continue;
            const u = ring.userData;
            u.age += dt;
            const progress = u.age / u.life;
            ring.visible = progress < 1;
            ring.scale.setScalar(0.3 + (1 - (1 - progress) ** 2) * u.radius);
            ring.material.opacity = 0.55 * Math.max(0, 1 - progress) ** 1.4;
        }
        for (const f of this.fires) if (f.visible) this._fireStep(f, dt);
        this.updateBurning(dt);
        for(const fire of this.campfires){
            fire.age+=dt;fire.smoke+=dt;
            const pulse=Math.sin(fire.age*11.3)+.51*Math.sin(fire.age*27.2);
            fire.flame.scale.set(.32+pulse*.024,.54+pulse*.058,.33+pulse*.021);
            const u=fire.flame.material.uniforms;
            u.uTime.value+=dt;
            if(fire.smoke>.12&&fire.root.position.distanceToSquared(this.api.player().pos)<34**2){
                fire.smoke=0;
                this.smoke.spawn(fire.root.position.clone().add(new V3(0,.55,0)),new V3(rnd(-.12,.12),1.08,rnd(-.12,.12)),0x655b4f,.12,2.3,{grow:.9,alpha:.44});
            }
        }
        for (const pg of this.api.pigs) {
            const on = pg.frozen > 0 && !pg.dead;
            if (on && !pg.ice) { pg.ice = new THREE.Mesh(this.iceGeo, this.iceMat); pg.ice.scale.set(1.3, 0.45, 1.6); this.api.scene.add(pg.ice); }
            if (pg.ice) { pg.ice.visible = on; if (on) { pg.ice.position.copy(pg.pos).add(_v.set(0, -0.05, 0)); pg.ice.rotation.y = pg.yaw; } }
        }
        // the one light: a flash fades, then the embers' glow
        this._lightT += dt;
        // (never «not a number»: a NaN light turns every lit thing on the video card black — the author's dark forest, 23.11)
        const li = this._lightK * Math.exp(-this._lightT / (this._lightTau || 1)) + (this._ember || 0) * Math.max(0, 1 - this._lightT / 6) * (0.8 + 0.2 * Math.sin(this._lightT * 23));
        this.light.intensity = Number.isFinite(li) ? li : 0;
        const Uf = this.api.U;
        Uf.uFlashC.value.set(this.light.color.r, this.light.color.g, this.light.color.b, this.light.intensity * 0.15);
        if (this.light.intensity > 0.01) Uf.uFlashV.value.copy(this.light.position).applyMatrix4(this.api.camera.matrixWorldInverse);
        this.shake = Math.max(0, this.shake - dt * 1.6);
        void U;
    }

    flash(p, color, k, tau) {
        if (this._lightK * Math.exp(-this._lightT / (this._lightTau || 1)) > k * 1.5) return; // (a bigger flash still burning wins)
        this.light.position.copy(p); this.light.color.setHex(color).convertSRGBToLinear(); this._lightK = k * 40; this._lightT = 0; this._lightTau = tau; this._ember = 0;
    }

    _fly(b, dt) {
        b.age += dt;
        const { S } = b;
        const a = b.p.clone(); b.previous = a;
        if(S.incendiary){
            b.core.material.uniforms.uTime.value+=dt;
            if(a.y<-.02&&this.api.waterAt(a.x,a.z)){
                this._onWorld(b,{kind:'water',p:a});
                return;
            }
        }
        if (S.grav) b.v.y -= S.grav * dt;
        b.p.addScaledVector(b.v, dt);
        const spent=b.reach!=null&&b.p.distanceToSquared(b.hand)>=b.reach**2;
        if(spent)b.p.copy(b.hand).addScaledVector(b.dir,b.reach);
        b.core.position.copy(b.p);
        if (b.streak) {
            const tail = b.p.clone().addScaledVector(b.dir, -Math.min(2.8, b.age * S.speed));
            if(b.forks){
                const across=_u.crossVectors(b.dir,_w.set(0,1,0));
                if(across.lengthSq()<.02)across.set(1,0,0);
                across.normalize();
                const width=Math.min(.26,b.age*2.7);
                const first=tail.clone().lerp(b.p,.34).addScaledVector(across,width*Math.sin(b.age*146+b.spin));
                const second=tail.clone().lerp(b.p,.68).addScaledVector(across,-width*Math.cos(b.age*119+b.spin));
                this._setBeam(b.forks[1],tail,first,.033);
                this._setBeam(b.forks[0],first,second,.047);
                this._setBeam(b.streak,second,b.p,.067);
            }else this._setBeam(b.streak, tail, b.p, S.size * 0.42);
            if(b.extraStreak){
                const offset=new V3().crossVectors(b.dir,new V3(0,1,0)).multiplyScalar(.035);
                this._setBeam(b.extraStreak,tail.add(offset),b.p,S.size*.36);
            }
        }
        b.spin += dt * 9; b.core.rotation.set(b.spin, b.spin * 0.7, 0);
        b.halo.material.opacity = 0.75 + 0.25 * Math.sin(b.age * 40 + b.spin);
        // the trail
        const G = this.glow, maxi = b.name === 'BombardoMaxima';
        const n = S.kind === 'orb' ? (maxi ? 9 : 4) : b.name === 'AvadaKedavra' ? 3 : 2;
        if(S.confuse){
            const a=b.age*40,side=new V3().crossVectors(b.dir,new V3(0,1,0)).normalize();
            if(side.lengthSq()<1e-6)side.set(1,0,0);
            const up=new V3().crossVectors(side,b.dir).normalize();
            for(const offset of [0,Math.PI]){
                _w.copy(b.p).addScaledVector(side,Math.cos(a+offset)*.16).addScaledVector(up,Math.sin(a+offset)*.16);
                G.spawn(_w,_v.set(0,0,0),S.color,.047,.26,{drag:3});
            }
        }
        for (let i = 0; i < n; i++) {
            _w.copy(b.p).lerp(a, Math.random());
            _v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(S.kind === 'orb' ? (maxi ? 1.6 : 0.8) : 0.25);
            G.spawn(_w, _v, i === 0 ? S.core : S.color, S.kind === 'orb' ? rnd(0.04, 0.09) * (maxi ? 1.8 : 1) : rnd(0.015, 0.03), S.kind === 'orb' ? rnd(0.2, 0.4) : rnd(0.12, 0.25), { drag: 2, grav: S.kind === 'orb' ? -0.6 : 0 });
        }
        if (b.name === 'AvadaKedavra' && Math.random() < 0.5) this.smoke.spawn(b.p, _v.set(rnd(-0.2, 0.2), rnd(0, 0.3), rnd(-0.2, 0.2)), 0x0c2a10, rnd(0.08, 0.14), rnd(0.6, 1), { grow: 0.4, alpha: 0.5 });
        if (b.name.startsWith('Jolt') && Math.random() < 0.6) this.smoke.spawn(b.p, _v.set(0, 0, 0), 0xdfeeff, 0.05, 0.3, { grow: 1.6, alpha: 0.12 });
        if (b.name.startsWith('Ice') && Math.random() < 0.7) G.spawn(b.p, _v.set(rnd(-0.3, 0.3), rnd(-0.5, 0), rnd(-0.3, 0.3)), 0xffffff, 0.012, 0.6, { drag: 1, grav: 0.8 });
        if (maxi && b.age < 0.45) for (let i = 0; i < 5; i++) G.spawn(b.hand, _v.copy(b.dir).multiplyScalar(rnd(5, 10)).add(_w.set(rnd(-2, 2), rnd(-2, 2), rnd(-2, 2))), Math.random() < 0.4 ? 0xffffff : 0xffa030, rnd(0.03, 0.06), rnd(0.15, 0.3), { drag: 3 });
        const dissolves=S.kind==='liquidation';
        const nihilis=b.name==='NihilisDuel';
        const precise=b.name==='ShardDuel'||b.name==='Kidarius'||b.name==='Electrum'||b.name==='Pilbidrio'||b.name==='Die'||nihilis;
        if (b.age < 0.06 && !dissolves && !precise) return;
        // what it meets on the way a → b.p: a shield, a body, a tree or a rock, the ground
        const sh = this._shieldHit(a,b.p,b.by,precise,b.name==='Die',nihilis?shield=>!this.nihilis.passesDome(shield):null);
        const earthCover=this.groundVortex?.shieldHit(a,b.p,b.by,S.size);
        if (sh&&!dissolves&&!precise&&(!earthCover||sh.t<earthCover.t)) {
            this._onShield(b,a.lerp(b.p,sh.t),sh.sh);
            return;
        }
        let hit = null, ht = 2;
        const bodies=this._targets();
        if(this.alive?.actors.size)bodies.push(...this.alive.targets());
        if(this.snowman?.actors.size)bodies.push(...this.snowman.targets());
        for (const t of bodies) {
            if (t.id === b.by || t.kind === 'me' && (b.mine && (dissolves||b.age < 0.25) || b.name==='ShardDuel' && b.by===this._myId())) continue;
            if(nihilis&&(t.kind==='pig'||t.kind==='resident'&&!t.npc.mage))continue;
            const tt = t.h ? segCapsule(a, b.p, t.base, t.r + S.size, t.h) : segSphere(a, b.p, t.c, t.r + S.size);
            if (tt !== null && tt < ht) { ht = tt; hit = t; }
        }
        const serpent=this.fireSerpent?.trace(a,b.p,b,segSphere);
        if(serpent&&serpent.t<ht){ht=serpent.t;hit={serpent:serpent.s};}
        const world = this._worldHit(a, b.p, S.size, S.kind === 'orb'||dissolves||precise&&!nihilis);
        if(b.name==='Pilbidrio'){
            const stop=this._looseBoltHit(a,b.p,S.size,Math.min(ht,world?.t??2,sh?.t??2));
            if(stop!==null){
                b.p.lerp(a,1-stop);
                this._fizzle(b);
                return;
            }
        }
        if(precise&&sh&&sh.t<=Math.min(ht,world?.t??2)){this._onShield(b,a.lerp(b.p,sh.t),sh.sh);return;}
        if(dissolves){
            const object=this._liquidationObject(a,b.p,Math.min(ht,world?.t??2,sh?.t??2));
            if(object){this._liquidateObject(b,object);return;}
            if(sh&&sh.t<=Math.min(ht,world?.t??2)){this._onShield(b,a.lerp(b.p,sh.t),sh.sh);return;}
        }
        if(earthCover&&earthCover.t<=Math.min(ht,world?.t??2,sh?.t??2)){
            const point=a.clone().lerp(b.p,earthCover.t);
            if(this.groundVortex.block(earthCover,b.name,point)){
                if(S.kind==='orb'&&!S.incendiary){ b.earthCover=earthCover.run.by; this._explode(b,point); }
                else { b.p.copy(point); this._fizzle(b); }
                return;
            }
        }
        if(sh&&!dissolves&&!precise){this._onShield(b,a.lerp(b.p,sh.t),sh.sh);return;}
        const endAt = Math.min(world?.t ?? 1, ht);
        if (S.kind === 'bolt' && b.name!=='ShardDuel' && this._tryClash(b, a, a.clone().lerp(b.p, endAt))) return;
        if (world && world.t < ht) { this._onWorld(b, world); return; }
        if(hit?.serpent){
            const point=a.clone().lerp(b.p,ht);
            this.fireSerpent.boltHit(hit.serpent,b.name,b.by,!!S.gods);
            if(S.kind==='orb'&&!S.incendiary)this._explode(b,point);
            else{b.p.copy(point);this._fizzle(b);}
            return;
        }
        if (hit) { this._onBody(b, a.clone().lerp(b.p, ht), hit); return; }
        if (spent||b.reach==null&&b.age>(S.life||2.5)) { if (S.kind==='orb'&&!S.incendiary) this._explode(b,b.p.clone()); else this._fizzle(b); }
    }

    _makeBeam(color, coreColor) {
        const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(coreColor || color).multiplyScalar(2.1), toneMapped: false });
        const mesh = new THREE.Mesh(this.beamGeo, material);
        mesh.visible = false;
        this.api.scene.add(mesh);
        return mesh;
    }

    _setBeam(mesh, a, b, width) {
        const direction = b.clone().sub(a), length = direction.length();
        mesh.visible = length > 0.01;
        if (!mesh.visible) return;
        mesh.position.copy(a).lerp(b, 0.5);
        mesh.quaternion.setFromUnitVectors(new V3(0, 1, 0), direction.divideScalar(length));
        mesh.scale.set(width, length, width);
    }

    _tryClash(shot, previous, tip) {
        const net = this.api.net();
        if (net && !net.isHost) return false;
        const body = this._bodyOf(shot.by);
        if (!body) return false;
        for (const other of this.bolts) {
            if (other.done || other.S.kind !== 'bolt' || other.by === shot.by || other.age < 0.05
                || shot.dir.dot(other.dir) > -CLASH.FACING) continue;
            const rival = this._bodyOf(other.by);
            if (!rival) continue;
            const between = rival.clone().sub(body).setY(0);
            if (between.lengthSq() < 1) continue;
            between.normalize();
            if (between.dot(shot.dir) < 0.55 || between.dot(other.dir) > -0.55) continue;
            const meet = segmentToSegment(previous, tip, other.previous || other.p, other.p);
            if (meet.dist > CLASH.MEET * 0.58) continue;
            const point = previous.clone().lerp(tip, meet.s).lerp((other.previous || other.p).clone().lerp(other.p, meet.k), 0.5);
            const message = { t: 'opclash', mode: 'start', id: shot.id + '/' + other.id,
                a: { by: shot.by, spell: shot.name, extra:shot.extra, bolt: shot.id, dir: shot.dir.toArray() },
                b: { by: other.by, spell: other.name, extra:other.extra, bolt: other.id, dir: other.dir.toArray() }, at: point.toArray() };
            this.netClash(message);
            net?.send(message);
            return true;
        }
        return false;
    }

    whirlIncoming(by) {
        const chest=this.api.player().pos.clone().add(new V3(0,1.22,0));
        return this.bolts.some(b=>{
            if(b.done||b.by!==by||b.S.kind!=='bolt')return false;
            _w.copy(chest).sub(b.p);
            const distance=_w.dot(b.dir);
            return distance>=0&&_w.lengthSq()-distance**2<=(HERO.BODY_R+b.S.size+.15)**2;
        });
    }

    castMaxima() {
        const by=this._myId();
        const duel=[...this.clashes].find(([,c])=>c.a.by===by||c.b.by===by);
        if(!duel&&this.wards?.setting){this.cast('WardGrow');return;}
        const shield=this.shields.find(s=>s.by===by&&!s.sphere&&!s.dead&&s.t<4);
        if(!duel&&shield&&this.api.knows?.('ProtectionMaxima')!==false){this.cast('ProtectionMaxima');return;}
        if(this.waterball?.state){this.castWaterball('Maxima',false);return;}
        if(!duel){this.api.hud('«Максима» усиливает действующее заклинание');return;}
        const [id]=duel,net=this.api.net();
        const now=performance.now();
        if(now-(this.maximaAt??-Infinity)<DUEL.MAXIMA_EVERY*1000){this.api.hud(`⚡ «Максима» — не чаще раза в ${DUEL.MAXIMA_EVERY} секунды`);return;}
        if(!this.noHarm&&this.mana<DUEL.MAXIMA_COST){this.api.hud('Не хватает маны');return;}
        if(!net?.isClient&&!this.duelMaxima(id,by))return;
        this.maximaAt=now;
        if(!this.noHarm)this.mana-=DUEL.MAXIMA_COST;
        if(net?.isClient)net.send({t:'opclash-maxima',id});
    }

    duelMaxima(id,by) {
        const net=this.api.net(),c=this.clashes.get(id);
        if(net?.isClient||!c)return false;
        const side=c.a.by===by?'A':c.b.by===by?'B':null;
        if(!side||c.time-(c['maxAt'+side]??-Infinity)<DUEL.MAXIMA_EVERY-.25)return false;
        c['maxAt'+side]=c.time;
        const key='boost'+side;
        c[key]=(c[key]||0)+1;
        const message={t:'opclash',mode:'maxima',id,by};
        this.netClash(message);
        net?.send(message);
        return true;
    }

    netClash(message) {
        let clash = this.clashes.get(message.id);
        if (message.mode === 'start' && !clash) {
            const sa = SPELLS[message.a?.spell], sb = SPELLS[message.b?.spell];
            if (!sa || !sb || !Array.isArray(message.at) || !message.at.every(Number.isFinite)) return;
            for (const b of this.bolts) if (b.id === message.a.bolt || b.id === message.b.bolt) b.done = true;
            clash = { a: message.a, b: message.b, point: new V3(...message.at), aim: new V3(...message.at),
                ma: this._makeBeam(sa.color, sa.core), mb: this._makeBeam(sb.color, sb.core), time: 0, send: 0, p: 0.5, lostA: 0, lostB: 0 };
            this.clashes.set(message.id, clash);
            if ([clash.a.by, clash.b.by].includes(this._myId())) this.api.hud('⚡ Лучевая дуэль — держите палочку на сопернике');
        } else if (message.mode === 'step' && clash && Array.isArray(message.at) && message.at.every(Number.isFinite)) {
            clash.aim.set(...message.at);
        } else if(message.mode==='maxima'&&clash&&(message.by===clash.a.by||message.by===clash.b.by)){
            this.flash(clash.point,0xffe0a0,2,.15);
            this.sound('block',clash.point,.7);
            const me=this._myId();
            if(message.by===me)this.api.hud('⚡ Максима! Ваш напор сильнее');
            else if(me===clash.a.by||me===clash.b.by)this.api.hud('⚡ Соперник усилил луч');
        } else if (message.mode === 'end' && clash) {
            if (message.loser) {
                const winner = clash.a.by === message.loser ? clash.b : clash.a;
                const dir=new V3(...winner.dir);
                if(winner.spell==='NihilisDuel'&&winner.by===this._myId())this._succeeded(winner.spell);
                if(winner.spell==='Electrum'){
                    const target=this._targets().find(t=>(t.kind==='me'?this._myId():t.id)===message.loser);
                    this.electrum.contact({by:winner.by,id:winner.bolt,dir},target);
                }else if(message.loser===this._myId()){
                    for(const name of [winner.spell,winner.extra])if(name)this.hurtMe(name,dir,winner.by,null,true);
                }else if(!this.api.net()?.isClient){
                    const npc=this.api.village?.()?.people.find(p=>p.id===message.loser&&!p.dead);
                    if(npc)this._onBody({name:winner.spell,S:SPELLS[winner.spell],extra:winner.extra,by:winner.by,dir,
                        mine:winner.by===this._myId(),hand:clash.point,age:clash.time,clash:true},clash.point,{kind:'resident',npc});
                }
            }
            for (const m of [clash.ma, clash.mb]) { m.parent?.remove(m); m.material.dispose(); }
            this.clashes.delete(message.id);
        }
    }

    _beamHand(side) {
        const mine = side.by === this._myId();
        const remote = mine ? null : this.api.remotes().get(side.by);
        const resident=mine||remote?null:this.api.village?.()?.people.find(p=>p.id===side.by&&!p.dead);
        const body = this._bodyOf(side.by), rig = mine ? this.api.rig() : remote?.rig||resident?.rig;
        if(side.spell==='Die'&&(mine?!this.noHarm&&this.mana<=0:remote?.st&512))return null;
        if (!body || (mine ? this.me.dead || this.api.wandHeld?.() === false : remote?.dead || (remote?.st & 20))) return null;
        const wand = rig?.fingers?.[rig?.activeHand]?.wand;
        if(resident&&(!wand?.visible||resident.down>0))return null;
        const pointed = mine ? this.api.armsLive() : !!remote?.arms?.dirs?.[rig?.activeHand]?.ok;
        if (wand && pointed) {
            wand.updateWorldMatrix(true, false);
            return { point: wand.localToWorld(new V3(0, wand.userData.tipY || 0.62, 0)), dir: new V3(0, 1, 0).transformDirection(wand.matrixWorld) };
        }
        const look = mine ? this.api.player() : remote?.P;
        const dir = look ? new V3(-Math.sin(look.yaw) * Math.cos(look.pitch), Math.sin(look.pitch), -Math.cos(look.yaw) * Math.cos(look.pitch)) : new V3(...side.dir);
        return { point: body.clone().add(new V3(0, 1.27, 0)).addScaledVector(dir, 0.43), dir };
    }

    _stepClashes(dt) {
        const net = this.api.net();
        for (const [id, c] of this.clashes) {
            const mine=c.a.by===this._myId()?c.a:c.b.by===this._myId()?c.b:null;
            if(mine?.spell==='Die'&&!this.noHarm)this.mana=Math.max(0,this.mana-(DUEL.CLASH_FATIGUE+STRONG.Die.drain)*dt);
            c.time += dt;
            const a = this._beamHand(c.a), b = this._beamHand(c.b);
            if (!net || net.isHost) {
                let loser = null;
                if (!a || !b) loser = a ? c.b.by : b ? c.a.by : null;
                if (a && b) {
                    const axis = b.point.clone().sub(a.point);
                    const distance = axis.length();
                    axis.normalize();
                    const dotA = a.dir.dot(axis), dotB = -b.dir.dot(axis), minimum = Math.cos(DUEL.CONTACT_ANGLE);
                    c.lostA = dotA < minimum ? c.lostA + dt : 0;
                    c.lostB = dotB < minimum ? c.lostB + dt : 0;
                    if ((c.lostA > 0.45) !== (c.lostB > 0.45)) loser = c.lostA > 0.45 ? c.a.by : c.b.by;
                    const boost=maximaPush(dotA>=minimum?c.boostA:0,dotB>=minimum?c.boostB:0);
                    const powerA=this._clashPower(c.a,c.b);
                    const powerB=this._clashPower(c.b,c.a);
                    c.p = clamp(c.p + (clashPush(2.4 * (dotA*powerA - dotB*powerB))+boost) * dt, 0, 1);
                    if (c.p <= 0.035 || c.p >= 0.965) loser = c.p < 0.5 ? c.a.by : c.b.by;
                    c.aim.copy(a.point).lerp(b.point, c.p);
                    if (distance > 35 || this._worldHit(a.point, c.aim, 0) || this._worldHit(b.point, c.aim, 0)) c.time = 17;
                }
                if (loser || !a || !b || c.time > 16) {
                    const m = { t: 'opclash', mode: 'end', id, loser };
                    net?.send(m);
                    this.netClash(m);
                    continue;
                }
                if (net && (c.send += dt) >= 0.09) {
                    c.send = 0;
                    net.send({ t: 'opclash', mode: 'step', id, at: c.aim.toArray().map(r3) });
                }
            } else if (c.time > 18) {
                this.netClash({ mode: 'end', id });
                continue;
            }
            if (!a || !b) continue;
            c.point.lerp(c.aim, 1 - Math.exp(-dt * 18));
            this._setBeam(c.ma, a.point, c.point, 0.045);
            this._setBeam(c.mb, b.point, c.point, 0.045);
            this.glow.spawn(c.point, new V3(rnd(-1.5, 1.5), rnd(-0.2, 1.2), rnd(-1.5, 1.5)), 0xfff3b8, 0.078, 0.22);
        }
    }

    _clashPower(side,opponent) {
        const power=clashPower(side.spell)*(side.extra?WHIRL.DOUBLE_K:1);
        return side.spell==='NihilisDuel'?power*nihilDuelPower(side.spell,this.nihilis.darkness(opponent.by)?.level):power;
    }

    /** The trees' trunks, the rocks, the ground between a and b → {t, p, kind, n} */
    _worldHit(a, b, rad, hitWater = false, exceptLift = null, ignoreWard = false) {
        let best = null;
        const building = this.api.village?.()?.trace(a, b, rad), wall=this.breakthrough?.trace(a,b,rad);
        let house=building&&(!wall||building.t<wall.t)?building:wall;
        const bridge=this.bridge?.trace(a,b,rad);
        if(bridge&&(!house||bridge.t<house.t))house=bridge;
        if (hitWater && (a.y >= 0) !== (b.y >= 0)) {
            const t = a.y / (a.y - b.y), point = a.clone().lerp(b, t);
            if (this.api.waterAt(point.x, point.z)) best = { t, p: point, kind: 'water', n: new V3(0, 1, 0) };
        }
        const steps = Math.max(1, Math.ceil(a.distanceTo(b) / 0.2));
        for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            if (best && t >= best.t) break;
            _v.copy(a).lerp(b, t);
            const g = this.api.groundH(_v.x, _v.z);
            const solid = this.api.solid;
            if (solid ? solid(_v.x, _v.y, _v.z) >= -rad : _v.y - rad <= g) {
                const p = _v.clone(), n = new V3(0, 1, 0);
                if (solid) {
                    const {x,y,z} = p, d=0.16;
                    n.set(solid(x-d,y,z)-solid(x+d,y,z),solid(x,y-d,z)-solid(x,y+d,z),solid(x,y,z-d)-solid(x,y,z+d)).normalize();
                } else p.y = Math.max(p.y, g);
                best = { t, p, kind: 'ground', n };
                break;
            }
        }
        for (const tr of this.api.trees(b)) {
            if (_u.set(b.x - tr.x, 0, b.z - tr.z).lengthSq() > 64) continue;
            const t = segCylinder(a, b, tr.x, tr.z, tr.r + rad, tr.y, tr.y + tr.h);
            if (t !== null && (!best || t < best.t)) best = { t, p: a.clone().lerp(b, t), kind: 'tree', n: _u.set(a.x - tr.x, 0, a.z - tr.z).normalize().clone(), tree: tr };
        }
        for (const rk of this.api.rocks()) {
            const t = segSphere(a, b, rk.c, rk.r + rad);
            if (t !== null && (!best || t < best.t)) best = { t, p: a.clone().lerp(b, t), kind: 'rock', n: a.clone().sub(rk.c).normalize() };
        }
        for(const box of this.cauldrons?.boxes(Math.min(a.x,b.x)-rad,Math.max(a.x,b.x)+rad,Math.min(a.z,b.z)-rad,Math.max(a.z,b.z)+rad)||[]){
            const pot=box.pot,r=(box.maxX-box.minX)*.5+rad;
            let t=segCylinder(a,b,pot.x,pot.z,r,box.minY-rad,box.maxY+rad),top=false;
            if(a.y>box.maxY+rad&&b.y<=box.maxY+rad){
                const cap=(a.y-box.maxY-rad)/(a.y-b.y);
                const p=_u.copy(a).lerp(b,cap);
                if(Math.hypot(p.x-pot.x,p.z-pot.z)<=r&&(t===null||cap<t)){t=cap;top=true;}
            }
            if(t!==null&&(!best||t<best.t)){
                const p=a.clone().lerp(b,t),n=top?new V3(0,1,0):new V3(p.x-pot.x,0,p.z-pot.z).normalize();
                best={t,p,n,kind:'cauldron',pot};
            }
        }
        const carried=this.massLevitation?.runs.size&&this.massLevitation.trace(a,b,rad,exceptLift);
        if(carried&&(!best||carried.t<best.t))best=carried;
        if(house&&(!best||house.t<best.t))best=house;
        const barrier=!ignoreWard&&this.wards?.list.size?this.wards.hitSegment(a,b):null;
        if(!barrier||best&&best.t<=barrier.s)return best;
        const p=a.clone().lerp(b,barrier.s),c=barrier.w.c,n=new V3(p.x-c.x,p.y-c.y,p.z-c.z).normalize();
        return {kind:'ward',t:barrier.s,p,n,ward:barrier.w};
    }

    _onShield(b, p, sh) {
        b.done = true;
        const G = this.glow;
        if(b.name==='Electrum'){
            sh.mesh.material.uniforms.uHit.value.copy(p);
            sh.mesh.material.uniforms.uHitT.value=this.api.U.uTime.value;
            const target=this._targets().find(t=>(t.kind==='me'?this._myId():t.id)===sh.by);
            this.electrum.contact(b,target,sh);
            this.sound('block',p,.6);
            return;
        }
        if(b.name==='Kidarius'){
            sh.mesh.material.uniforms.uHit.value.copy(p);
            sh.mesh.material.uniforms.uHitT.value=this.api.U.uTime.value;
            this.kidariusBurst(p);
            const net=this.api.net();
            if(!net?.isClient&&sh.by===this._myId())this.kidariusHit(b.dir,b.by,sh);
            else if(net?.isHost&&this.api.remotes().has(sh.by)){
                net.sendTo(sh.by,{t:'opimpact',from:'H',who:sh.by,by:b.by,spell:b.name,dir:b.dir.toArray(),shield:sh.gods?true:sh.castId});
            }
            return;
        }
        if(b.name==='Pilbidrio'||b.name==='Die'){
            sh.mesh.material.uniforms.uHit.value.copy(p);
            sh.mesh.material.uniforms.uHitT.value=this.api.U.uTime.value;
            this.sound('block',p,.8);
            const net=this.api.net();
            if(!net?.isClient&&sh.by===this._myId()){
                if(b.name==='Die')this.die.shieldHit(sh,b.dir,b.by);
                else this.pilbidrio.shieldHit(sh,b.dir,b.by);
            }
            else if(net?.isHost&&this.api.remotes().has(sh.by)){
                net.sendTo(sh.by,{t:'opimpact',from:'H',who:sh.by,by:b.by,spell:b.name,dir:b.dir.toArray(),shield:sh.gods?true:sh.castId});
            }
            return;
        }
        if(sh.gods&&sh.by===this._myId())this.godsShield.hit(b.name,null,1,true);
        for (let i = 0; i < 36; i++) G.spawn(p, _v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(2.5), i % 2 ? b.S.color : sh.gods?PGODS.GOLD:0xcfe8ff, rnd(0.02, 0.05), rnd(0.2, 0.45), { drag: 3 });
        sh.mesh.material.uniforms.uHit.value.copy(p); sh.mesh.material.uniforms.uHitT.value = this.api.U.uTime.value;
        this.sound('block', p, 0.8);
        if(b.S.incendiary&&(b.bounces=(b.bounces||0)+1)<=2){
            const normal=sh.sphere?p.clone().sub(sh.pos).normalize():sh.dir;
            b.v.reflect(normal).multiplyScalar(.73);
            b.dir.copy(b.v).normalize();
            b.p.copy(p).addScaledVector(b.dir,.14);
            b.done=false;
            return;
        }
        if (b.S.kind === 'orb'&&!b.S.incendiary) this._explode(b, p, 0.4); // (a blast on the shield: it still goes off, softened behind it)
    }

    _looseBoltHit(a,end,size,limit) {
        let nearest=null;
        for(const loose of this.api.loose?.()||[]){
            const radius=loose.item.kind==='weapon'?LIQ.WEAPON_R:LIQ.THING_R;
            const contact=segSphere(a,end,loose.model.position,radius+size);
            if(contact!==null&&contact<limit){
                nearest=limit=contact;
            }
        }
        return nearest;
    }

    _liquidationObject(a,end,limit) {
        const loot=this.api.loot?.();
        let hit=null;
        const check=(point,r,object)=>{
            const t=segSphere(a,end,point,r);
            if(t===null||t>=limit)return;
            limit=t;
            hit={...object,point};
        };
        for(const loose of this.api.loose?.()||[]){
            const r=loose.item.kind==='weapon'?LIQ.WEAPON_R:LIQ.THING_R;
            check(loose.model.position,r,{loose});
        }
        for(const crystal of loot?.clusters?.values()||[]){
            if(loot.taken.has(crystal.id)||a.distanceToSquared(crystal.point)>4)continue;
            const point=crystal.mesh?.position||crystal.point.clone().addScaledVector(crystal.axis,Math.min(.93,crystal.h*.75)*.45);
            check(point,LIQ.THING_R,{crystal});
        }
        for(const chest of loot?.records?.values()||[]){
            if(!chest.destroyed&&a.distanceToSquared(chest.pos)<4)check(chest.pos.clone().add(new V3(0,.55,0)),.58,{chest});
        }
        for(const fire of this.campfires)check(fire.root.position.clone().add(new V3(0,.25,0)),LIQ.THING_R,{fire});
        return hit;
    }

    _liquidateObject(b,hit) {
        let dust=false;
        const loot=this.api.loot?.();
        const author=!this.api.net()?.isClient;
        if(hit.fire){this._removeFire(hit.fire);dust=true;}
        else if(hit.crystal){
            if(author)loot.publishTaken(hit.crystal.id,b.by);
            dust=true;
        }else if(hit.chest){
            if(author&&b.S.max)loot.liquidateChest(hit.chest);
            dust=!!b.S.max;
        }else if(!isGodGift(hit.loose.item)&&(b.S.max||hit.loose.item.kind==='crystal'||!liquidationNeedsMaxima(hit.loose.item))&&
            (!hit.loose.onTake||hit.loose.item.uid?.startsWith('cave:'))){
            if(author){
                if(hit.loose.item.kind==='crystal'&&b.mine)this.crystalFound(hit.point,hit.loose.item.count||1);
                if(hit.loose.item.uid?.startsWith('cave:'))loot?.publishTaken(hit.loose.item.uid);
                else this.api.discardLoose?.(hit.loose);
            }
            dust=true;
        }
        this._liquidationDust(b,hit.point,dust);
    }

    _liquidationDust(b,p,dissolved) {
        b.done=true;
        if(dissolved&&b.mine)this._succeeded(b.name);
        const S=b.S;
        for(let i=0;i<(dissolved?22:8);i++)this.smoke.spawn(p,
            _v.set(rnd(-.65,.65),rnd(.15,1.3),rnd(-.65,.65)),i%3?S.color:S.core,
            rnd(.055,.15),rnd(.45,.85),{grow:.6,alpha:.55,drag:2});
        this.sound(dissolved?'dust':'hit',p,.5,S.color);
    }

    kidariusBurst(point) {
        const radius=STRONG.Kidarius.blast;
        for(let i=0;i<112;i++){
            const angle=i*2.39996, speed=rnd(9,21);
            const column=i>=76;
            _v.set(Math.cos(angle)*(column?3:speed),column?rnd(13,31):rnd(.45,3),Math.sin(angle)*(column?3:speed));
            this.glow.spawn(point,_v,i%3?0xffc554:0xfff6df,rnd(.06,.17),rnd(.36,.96),{drag:1.65,grav:7});
        }
        this.flash(point,0xffe08a,7,.52);
        this.shake=Math.max(this.shake,.65*Math.max(0,1-point.distanceTo(this.api.player().pos)/(radius*12)));
        this.sound('fxKidariusBlast',point,1.1);
    }

    shatterShield(shield) {
        shield.dead=true;
        if(shield.castId)this.api.net()?.send({t:'opshield-shatter',id:shield.castId},true);
    }

    kidariusHit(direction, by, shield=null) {
        if(this.me.dead)return;
        if(shield&&!shield.gods){
            if(this.noHarm)return;
            const cost=SPELL_COST.Kidarius/2;
            if(this.mana>=cost){this.mana-=cost;return;}
            this.mana=0;
            this.shatterShield(shield);
        }
        const pass=this.godsShield.hit('Kidarius',direction,1,!!shield?.gods);
        if(pass>0)this._damage(STRONG.Kidarius.dmg*pass,by);
    }

    _onWorld(b, w) {
        if(w.kind==='ward'){
            this.wards.flash(w.ward,w.p);
            if(b.S.power)this._explode(b,w.p.clone().addScaledVector(w.n,.16),1,false);
            else{
                if(b.name==='Electrum')this.electrum.wardContact(b,w.ward);
                else this.wards.chargeHit(w.ward,w.p,b.name,b.by);
                b.p.copy(w.p);
                this._fizzle(b);
                this.sound('block',w.p,.48);
            }
            return;
        }
        if(w.kind==='swarmWall')this.massLevitation?.absorb(w.mass,w.p,b.name);
        if(b.name==='Kidarius'){b.done=true;this.kidariusBurst(w.p);return;}
        spellLog(`${b.name} → ${w.kind} на ${b.age.toFixed(2)} с, ${w.p.distanceTo(b.hand).toFixed(1)} м`);
        if(b.S.kind==='liquidation'){
            const dust=w.kind==='ground'&&this.api.liquidateGround?.(w.p,w.n)||
                w.kind==='house'&&w.town.liquidatePart(w.part,w.p,b.by,!!b.S.max)||
                w.kind==='cauldron'&&b.S.max&&!this.api.net()?.isClient&&this.cauldrons.remove(w.pot.id);
            this._liquidationDust(b,w.p,dust);
            return;
        }
        if(b.S.incendiary){
            b.done=true;
            if(w.kind==='water'){
                this.smoke.spawn(w.p,new V3(0,1.2,0),0xc9e2e9,.25,.7,{grow:1,alpha:.5});
                this.sound('splash',w.p,.3);
            }else if(w.kind==='bridge'&&this.bridge?.isIce(w.cell)){
                this.bridge.heat(w.p,1.48,5);
                if(b.mine)this._succeeded(b.name);
            }else if(w.kind==='ground'&&w.n.y>.38||w.kind==='tree'||w.kind==='house'){
                const wood=w.kind==='tree'||w.part&&['wood','redWood','fadedWood','beam','joinery'].includes(w.part.material);
                this.igniteSpot(w.p.clone().addScaledVector(w.n,.035),wood?BURN.TIME:3.2,w.kind==='ground',b.by);
                if(b.mine)this._succeeded(b.name);
            }
            return;
        }
        if (b.S.kind === 'orb') { this._explode(b, w.kind === 'water' ? w.p : w.p.addScaledVector(w.n, 0.1), 1, w.kind === 'water'); return; }
        b.done = true;
        const G = this.glow, S = b.S;
        for (let i = 0; i < 22; i++) G.spawn(w.p, _v.copy(w.n).multiplyScalar(rnd(0.5, 2.5)).add(_w.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1))), i % 2 ? S.color : S.core, rnd(0.015, 0.035), rnd(0.15, 0.4), { drag: 2, grav: 2 });
        if (w.kind === 'ground') for (let i = 0; i < 5; i++) this.smoke.spawn(w.p, _v.set(rnd(-0.4, 0.4), rnd(0.2, 0.6), rnd(-0.4, 0.4)), 0x6b5a45, rnd(0.1, 0.18), rnd(0.8, 1.4), { grow: 0.5, alpha: 0.45 });
        if (b.name === 'AvadaKedavra') for (let i = 0; i < 8; i++) this.smoke.spawn(w.p, _v.set(rnd(-0.3, 0.3), rnd(0.2, 0.5), rnd(-0.3, 0.3)), 0x1a4a1c, rnd(0.12, 0.2), rnd(1, 1.8), { grow: 0.5, alpha: 0.5 });
        if (b.name.startsWith('Ice')) this._rime(w.p, b.name === 'IceMaxima' ? 1.4 : 0.8);
        if (w.kind === 'tree') this._needles(w.p, 30);
        this.flash(w.p, S.color, 1, 0.1);
        this.sound('hit', w.p, 0.5, S.color);
    }

    _fizzle(b) {
        b.done = true;
        for (let i = 0; i < 12; i++) this.glow.spawn(b.p, _v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)), b.S.color, 0.02, 0.3, { drag: 2 });
    }

    /** A charge reached a body. */
    _onBody(b, p, t) {
        this._applyBodyHit(b,p,t);
        if(b.extra)this._applyBodyHit({...b,name:b.extra,S:SPELLS[b.extra],extra:undefined},p,t);
    }

    _applyBodyHit(b,p,t) {
        spellLog(`${b.name} → ${t.kind} на ${b.age.toFixed(2)} с, ${p.distanceTo(b.hand).toFixed(1)} м`);
        b.done = true;
        const S = b.S, G = this.glow;
        if(b.name==='Electrum'){this.electrum.contact(b,t);return;}
        if(t.snowman){
            if(b.name==='ShardDuel')return;
            if(S.kind==='orb'&&!S.incendiary)this._explode(b,p);
            else{
                const force=S.push?b.dir.clone().multiplyScalar(S.push).add(new V3(0,2,0)):null;
                this.snowman.hit(t.snowman,S.incendiary?'Inferno':b.name,b.name==='AvadaKedavra'?25:S.incendiary?4:S.hp||0,force);
                this.flash(p,S.color,.85,.15);
            }
            return;
        }
        if(t.undead){
            if(S.kind==='orb'&&!S.incendiary)this._explode(b,p);
            else {
                this.alive?.hit(t.undead,S.incendiary?'Inferno':b.name==='NihilisDuel'?'Nihilis':b.name,S.hp||8);
                this.flash(p,S.color,.85,.15);
            }
            return;
        }
        if(b.name==='Kidarius')this.kidariusBurst(p);
        if(S.incendiary){
            if(t.kind==='friend'&&this.api.net()?.isHost)this.api.net().send({t:'opimpact',who:t.id,by:b.by,spell:b.name,dir:b.dir.toArray().map(r3)});
            else if(t.kind==='me'&&!this.api.net()?.isClient||t.kind==='resident'||t.kind==='pig'&&!this.api.net()?.isClient){
                if(this.igniteBody(t,b.by)&&b.mine)this._succeeded(b.name);
            }
            return;
        }
        if(b.mine)this._succeeded(b.name);
        if (S.kind === 'orb') { this._explode(b, p); return; }
        for (let i = 0; i < 30; i++) G.spawn(p, _v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(2), i % 2 ? S.color : S.core, rnd(0.02, 0.04), rnd(0.2, 0.45), { drag: 3 });
        this.flash(p, S.color, 1.4, 0.12);
        if(S.slow)for(let i=0;i<20;i++){
            this.smoke.spawn(p,new V3(rnd(-1.6,1.6),rnd(.2,1.7),rnd(-1.6,1.6)),i%3?0xbc9a72:0xead6ab,
                rnd(.08,.21),rnd(.45,.9),{grav:.55,drag:2,alpha:.63});
        }
        this.sound('hit', p, 0.8, S.color);
        const net = this.api.net();
        if(b.name==='Die'&&(t.kind==='resident'||t.kind==='pig')){
            this.die.hitLiving(t,b.dir,b.by,b.id);
            return;
        }
        if(b.name==='Pilbidrio'&&(t.kind==='resident'||t.kind==='pig')){
            this.pilbidrio.hitLiving(t,b.dir,b.by);
            return;
        }
        if(b.name==='NihilisDuel'&&t.kind==='resident'){
            if(!net?.isClient&&t.npc.mage)this.nihilis.hurtResident(t.npc,b.dir,b.by,b.clash);
            return;
        }
        if(S.confuse&&t.kind!=='me'&&t.kind!=='friend'){
            if(!net?.isClient)this.applyAccentric(t,b.by);
            return;
        }
        if (t.kind === 'me') {
            if (!net?.isClient) this.hurtMe(b.name, b.dir, b.by);
        } else if (t.kind === 'friend' && net?.isHost) {
            this.brainrot?.defend(t.id,b.by);
            this.alive?.defend(t.id,b.by);
            net.send({ t: 'opimpact', who: t.id, by: b.by, spell: b.name, dir: b.dir.toArray().map(r3) });
        }
        else if (t.kind === 'resident') {
            if(b.name==='Kidarius'&&net?.isClient)return;
            if(S.slow)t.npc.slowT=SLOW.TIME;
            const village=this.api.village();
            if(S.lift&&b.mine){
                if(!this.levitating)this.startLift({kind:'resident',subject:t.npc,point:p},b.hand,b.dir);
                return;
            }
            if(S.disarm){
                const disarmed=village.disarm(t.npc);
                village.hit(t.npc,0,b.dir,b.by,{push:disarmed?0:1.6,hostile:true});
                return;
            }
            if(S.strip)village.stripArmor?.(t.npc);
            if(S.kind==='liquidation'&&!net?.isClient)village.liquidateHeld(t.npc,!!S.max);
            village.hit(t.npc,b.name==='AvadaKedavra'?t.npc.hp:S.hp||0,b.dir,b.by,{
                push:S.slow?2.2:S.push||0,hostile:!!S.slow,up:S.push?2.5+S.push*.15:0,stun:S.stun||0,freeze:S.freeze||0,
            });
        }
        else if (t.kind === 'pig') this._pigHit(t.i, b.name, b.dir, 1);
    }

    // ----------------------------------------------------------------------------------------------- the blast
    _explode(b, p, soft = 1, water = p.y <= 0 && !!this.api.waterAt(p.x, p.z)) {
        b.done = true;
        spellLog(`${b.name} взрыв: ${b.age.toFixed(2)} с, ${b.p.distanceTo(b.hand).toFixed(1)} м от руки`);
        const maxi = b.name === 'BombardoMaxima', S = b.S, pw = S.power;
        const R = BLAST.R * Math.sqrt(pw);
        if(b.mine)this._succeeded(b.name);
        const wards=this.wards;
        const enclosed=wards?.list.size?[...wards.list.values()].filter(w=>!inWard(w,p)&&
            Math.hypot(p.x-w.c.x,p.y-w.c.y,p.z-w.c.z)<w.r+R+2):[];
        const block=enclosed.length?(x,y,z)=>enclosed.some(w=>(x-w.c.x)**2+(y-w.c.y)**2+(z-w.c.z)**2<w.r*w.r):null;
        if(enclosed.length)wards.struck(p,R,b.name,b.by);
        this.api.loot?.()?.blast(p,R,b.by,block);
        this.alive?.burst(p,R,b.name,(maxi?40:18)*soft);
        this.snowman?.burst(p,R,b.name,(maxi?40:18)*soft);
        this.cauldrons?.blast(p,R*soft);
        const cover=new Set(b.earthCover?[b.earthCover]:[]);
        if(this.breakthrough?.cells.size)for(const target of this._targets()){
            if(target.c.distanceToSquared(p)<(R+1.6)**2&&this.breakthrough.trace(p,target.c,0))
                cover.add(target.id??target.pg??this._myId());
        }
        this.breakthrough?.blast(p,R*soft,block);
        this.bridge?.blast(p,R*soft,5.5*pw*soft,block);
        this.waterball?.shatter(p,R*soft);
        const G = this.glow, Sm = this.smoke;
        if (water) this.waterBurst(p, R, soft);
        else {
            // the fireball
            const f = this.fires.find((x) => !x.visible) || this.fires[0];
            f.visible = true; f.position.copy(p); f.userData = { t: 0, life: maxi ? 1.9 : 1.3, R: R * 0.62 * soft, y: p.y };
            f.material.uniforms.uSeed.value = Math.random() * 100;
            // sparks and embers
            const n = maxi ? 700 : 320;
            for (let i = 0; i < n; i++) {
                _v.set(rnd(-1, 1), rnd(-0.2, 1), rnd(-1, 1)).normalize().multiplyScalar(rnd(4, maxi ? 24 : 15) * soft);
                G.spawn(p, _v, Math.random() < 0.3 ? 0xffe0a0 : Math.random() < 0.5 ? 0xff7a1a : 0xff3a00, rnd(0.02, 0.06), rnd(0.5, maxi ? 2.6 : 1.7), { drag: 1.0, grav: 4 });
            }
            // smoke: a rising column and a ring of dust running along the ground
            for (let i = 0; i < (maxi ? 110 : 55); i++) Sm.spawn(_w.copy(p).add(_v.set(rnd(-0.5, 0.5), rnd(0, 0.8), rnd(-0.5, 0.5)).multiplyScalar(R * 0.4)), _v.set(rnd(-0.6, 0.6), rnd(0.8, 2.2), rnd(-0.6, 0.6)), Math.random() < 0.5 ? 0x2a241f : 0x4a4038, rnd(0.7, 1.2) * Math.sqrt(pw), rnd(4, maxi ? 10 : 7), { grow: 1.0, alpha: 0.75, delay: rnd(0.15, 0.5) });
            for (let i = 0; i < (maxi ? 40 : 20); i++) { const a = i / (maxi ? 40 : 20) * Math.PI * 2; Sm.spawn(_w.copy(p).add(_v.set(Math.cos(a) * 0.5, 0.1, Math.sin(a) * 0.5)), _v.set(Math.cos(a) * rnd(5, 9), rnd(0.2, 0.6), Math.sin(a) * rnd(5, 9)).multiplyScalar(Math.sqrt(pw) * 0.7), 0x7a6a55, rnd(0.35, 0.6), rnd(1.6, 2.6), { grow: 1.2, alpha: 0.5, drag: 2.2 }); }
            // the ground: a dent, char that glows and cools, burnt grass, clods
            const g = this.api.groundH(p.x, p.z), onGround = p.y - g < R * 0.7;
            if (onGround) {
                // (the author 23.11: «слабый в плане разрушения… при взаимодействии с землёй»): a real crater — bare earth thrown out, a rim of it
                const Rc = (maxi ? BLAST.CRATER_MAX : BLAST.CRATER) * soft, depth = (maxi ? BLAST.DEPTH_MAX : BLAST.DEPTH) * soft;
                const k = clamp(1 - (p.y - g) / (R * 0.7), 0.3, 1); // (an orb going off above the ground digs less)
                this.api.dent(p.x,p.z,Rc*k,depth*k,p.y,block);
                this._scorch(p.x, p.z, R, pw, Rc * k);
                this.clods.burst(p, maxi ? 160 : 80, Rc);
                this._earthFountain(p, Rc * k, maxi);
            }
            this._needlesAround(p, R * 2);
            // the trees near it: broken at the ground and thrown down away from the blast (nearer — surely, further — some; never the whole forest)
            let felled = 0; const reachT = R * 1.35, maxT = maxi ? 9 : 4;
            const near = this.api.trees().filter((t) => !t.fell).map((t) => ({ t, d: Math.hypot(t.x - p.x, t.z - p.z) })).filter((o) => o.d < reachT).sort((a, b) => a.d - b.d);
            for (const { t, d } of near) {
                if (felled >= maxT) break;
                if(block?.(t.x,t.y+.4,t.z))continue;
                const k = 1 - d / reachT, h = ((t.i * 2654435761) >>> 0) / 4294967296; // (the same trees fall on every computer)
                if (d < R * 0.6 || h < k * 1.4) { if (this.api.fell(t.i, p.x, p.z, k * soft)) felled++; }
            }
            this.flash(p, 0xff9a40, (maxi ? 16 : 8) * soft, maxi ? 0.45 : 0.3); this._ember = onGround ? (maxi ? 8 : 4) : 0;
            this.sound(maxi ? 'boomMax' : 'boom', p, 1.6 * soft);
        }
        // who it reaches (each on his own computer; the pigs on the host's)
        const P = this.api.player();
        const dMe = _v.set(P.pos.x, P.pos.y + 0.9, P.pos.z).distanceTo(p);
        this.shake = Math.max(this.shake, clamp((maxi ? 2.4 : 1.5) * (1 - dMe / (R * 14)), 0, 2.4));
        const reach = R + 1.6;
        const village = this.api.village?.();
        if (village) {
            const alarm=water?new Set():village.blast(p,2.4*pw*soft,R,null,b.by,block);
            for (const npc of village.people) {
                if(cover.has(npc.id)||block?.(npc.pos.x,npc.pos.y+.75,npc.pos.z))continue;
                const d = npc.pos.clone().add(new V3(0, 0.9, 0)).distanceTo(p);
                if (d < reach || alarm.has(npc.home.id)) {
                    const force = Math.max(0, 1 - d / reach);
                    const dir = npc.pos.clone().sub(p).setY(0).normalize();
                    village.hit(npc, BLAST.PEAK * pw * force * soft, dir, b.by, {
                        push: (9 + 9 * pw) * force * soft, up: (5 + 2 * pw) * force * soft,
                    });
                }
            }
        }
        if (dMe < reach && !this.me.dead && !cover.has(this._myId())&&!block?.(P.pos.x,P.pos.y+.75,P.pos.z)) {
            const k = 1 - dMe / reach, shielded = this.shields.some((s) => s.by === this._myId() && (s.sphere || _w.copy(p).sub(s.pos).dot(s.dir) > 0));
            const dir = _w.set(P.pos.x - p.x, 0, P.pos.z - p.z).normalize();
            this.hurtMe(b.name, dir, b.by, { hp: BLAST.PEAK * pw * k * soft * (shielded ? 0.25 : 1), push: (9 + 9 * pw) * k * soft * (shielded ? 0.3 : 1), up: (5 + 2 * pw) * k * soft });
        }
        this.api.pigs.forEach((pg, i) => { const d = pg.pos.distanceTo(p); if (!cover.has(pg)&&d < reach * 1.3&&!block?.(pg.pos.x,pg.pos.y+.35,pg.pos.z)) this._pigHit(i, b.name, _w.copy(pg.pos).sub(p).normalize().clone(), 1 - d / (reach * 1.3)); });
    }

    waterBurst(p, radius, strength = 1) {
        const surface = new V3(p.x, 0.045, p.z);
        const ring = this.foam.find((m) => !m.visible) || this.foam[0];
        ring.visible = true; ring.position.copy(surface); ring.scale.setScalar(0.3);
        ring.userData = { age: 0, life: 0.8 + radius * 0.22, radius: radius * 1.25 };
        const jets = Math.ceil(radius * 20);
        for (let i = 0; i < jets; i++) {
            const a = Math.random() * Math.PI * 2, spread = rnd(0.5, radius * 1.3);
            const base = _w.copy(surface).add(_u.set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(rnd(0, radius * 0.16)));
            _v.set(Math.cos(a) * spread, rnd(0.7, 2.4) * radius * strength, Math.sin(a) * spread);
            this.smoke.spawn(base, _v, i % 3 ? 0xa2ced9 : 0xe7f3f2, rnd(0.05, 0.20) * Math.sqrt(radius),
                rnd(0.36, 0.74) + radius * 0.07, { grav: 12, drag: 0.8, grow: 0.15, alpha: 0.78 });
        }
        this._ember = 0;
        this.sound('splash', surface, Math.min(1.3, radius * 0.27));
    }

    _fireStep(f, dt) {
        const u = f.userData; u.t += dt;
        const k = u.t / u.life;
        if (k >= 1) { f.visible = false; return; }
        const s = u.R * (0.25 + 0.75 * (1 - Math.exp(-u.t * 9))) * (1 + k * 0.6);
        f.scale.setScalar(s); f.position.y = u.y + u.t * 1.2;
        f.material.uniforms.uK.value = k; f.material.uniforms.uTime.value += dt;
    }

    /** The scorch on the ground (drawn by the ground's and the grass's own shaders from uBlast): char, embers, burnt grass, the wave. */
    _scorch(x, z, R, pw, crater = 0) {
        const U = this.api.U, i = this._blastI++ % MAX_BLASTS;
        U.uBlast.value[i].set(x, z, R, U.uTime.value);
        U.uBlastP.value[i].set(pw, 0, 1e6, crater); // (a crater stays: the earth does not grow back by itself — w: its radius)
    }

    /** The earth thrown up: a fountain of soil and stones that rains back, turf torn out, a brown cloud rolling out low along the ground. */
    _earthFountain(p, Rc, maxi) {
        const Sm = this.smoke, n = maxi ? 520 : 260;
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, r = Math.random() * Rc * 0.6, up = rnd(5, maxi ? 17 : 12) * (1 - r / Rc * 0.6), out = rnd(1, maxi ? 9 : 6);
            _w.set(p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r);
            Sm.spawn(_w, _v.set(Math.cos(a) * out, up, Math.sin(a) * out), Math.random() < 0.2 ? 0x4a3a28 : Math.random() < 0.5 ? 0x2a1d12 : 0x1c140d, rnd(0.04, 0.12), rnd(1.4, maxi ? 3.2 : 2.4), { drag: 0.25, grav: 9.8, alpha: 1, grow: 0 });
        }
        // the brown cloud: low, wide, slow — dust of earth, not the black smoke of the fire
        for (let i = 0; i < (maxi ? 70 : 36); i++) { const a = Math.random() * Math.PI * 2, r = Rc * rnd(0.2, 1.1);
            Sm.spawn(_w.set(p.x + Math.cos(a) * r, p.y + rnd(0.2, 1.2), p.z + Math.sin(a) * r), _v.set(Math.cos(a) * rnd(1, 4), rnd(0.3, 1.6), Math.sin(a) * rnd(1, 4)), Math.random() < 0.5 ? 0x6e5a44 : 0x857058, rnd(0.8, 1.6) * (maxi ? 1.5 : 1), rnd(5, maxi ? 12 : 8), { drag: 0.7, grav: -0.05, alpha: 0.55, grow: 0.5, delay: rnd(0.05, 0.6) }); }
    }

    igniteBody(target,by,spell=null) {
        const subject=target.npc||target.pg||this.api.player();
        const status=target.kind==='me'?this.me:subject;
        if(status.dead||status.frozen>0||subject.profile?.fireImmune||subject.fireImmune||subject.swimming)return false;
        const key=target.id??target.i??'me';
        const current=this.burning.get(key);
        this.burning.set(key,{target,subject,by,spell,time:BURN.TIME,tick:current?.tick??BURN.TICK,visual:0});
        if(target.npc)this.api.village().hit(subject,0,new V3(),by,{hostile:true});
        if(target.kind==='me')this.api.hud('Вы горите');
        this.flash(subject.pos,0xff8c23,.9,.16);
        return true;
    }

    igniteSpot(point,life=3.2,onGround=true,by=null) {
        const old=this.groundFire.find(f=>f.position.distanceToSquared(point)<.32);
        if(old){old.life=old.age+life;return;}
        if(this.groundFire.length===16){
            const first=this.groundFire.shift();
            first.mesh.removeFromParent();first.mesh.material.dispose();
        }
        const mesh=new THREE.Mesh(this.fireGeo,this.fireMat.clone());
        mesh.position.copy(point).add(new V3(0,.14,0));
        mesh.scale.set(.16,.31,.16);
        mesh.material.uniforms.uK.value=.44;
        this.api.scene.add(mesh);
        this.groundFire.push({mesh,position:point,age:0,life,probe:0,onGround,by});
    }

    bodyFlame(point,radius) {
        const p=point.clone().add(new V3(rnd(-radius,radius),rnd(.04,.81),rnd(-radius,radius)));
        this.glow.spawn(p,new V3(rnd(-.24,.24),rnd(1.4,2.8),rnd(-.24,.24)),
            Math.random()<.45?0xffa225:0xff5412,rnd(.047,.105),rnd(.28,.64),{grav:-.4,drag:.9});
    }

    updateBurning(dt) {
        for(const [key,fire] of this.burning){
            const {target,subject,by}=fire;
            const status=target.kind==='me'?this.me:subject;
            if((fire.time-=dt)<=0||status.dead||status.frozen>0||subject.swimming||
                subject.pos.y<-.36&&this.api.waterAt(subject.pos.x,subject.pos.z)){
                this.burning.delete(key);
                continue;
            }
            if((fire.visual-=dt)<=0){
                fire.visual=.07;
                this.bodyFlame(subject.pos,target.pg?.35:.24);
            }
            if((fire.tick-=dt)>0)continue;
            fire.tick+=BURN.TICK;
            const damage=BURN.DMG*(fire.damageScale??1);
            if(target.kind==='me')this._damage(damage,by,null,1,fire.spell);
            else if(target.npc){
                this.api.village().hit(subject,damage,new V3(),by);
                if(subject.dead&&fire.spell==='Hellfire')this.fireVortex.credit(by,'v',subject.id);
            }
            else if(target.pg){
                subject.hp=(subject.hp??PIG_HP)-damage;
                if(subject.hp<=0){subject.dead=true;subject.ko=1e9;subject.state='ko';subject.deadAt=performance.now();}
            }
        }
        let nearbyBodies;
        this.groundFire=this.groundFire.filter(fire=>{
            fire.age+=dt;
            if((fire.probe-=dt)<=0){
                fire.probe=.16;
                const {x,y,z}=fire.position;
                const floor=this.api.liftFloor?.(x,z,y+.25)??this.api.groundH(x,z);
                if(fire.onGround&&Math.abs(floor-y)>.40||y<0&&this.api.waterAt(x,z))fire.life=Math.min(fire.life,fire.age+.3);
                if(fire.age>.15&&fire.life-fire.age>.3){
                    const client=this.api.net()?.isClient;
                    nearbyBodies ||= this._targets();
                    for(const target of nearbyBodies){
                        if(target.kind==='friend'||client&&target.kind==='pig'||this.burning.has(target.id??target.i??'me'))continue;
                        const feet=target.base||target.pg?.pos;
                        if(feet&&feet.distanceToSquared(fire.position)<.68**2)this.igniteBody(target,fire.by);
                    }
                }
            }
            if(fire.age>=fire.life){fire.mesh.removeFromParent();fire.mesh.material.dispose();return false;}
            const u=fire.mesh.material.uniforms, intensity=Math.min(1,(fire.life-fire.age)*1.5);
            u.uTime.value+=dt;
            fire.mesh.scale.set(.17*intensity,(.24+.04*Math.sin(fire.age*19))*intensity,.17*intensity);
            return true;
        });
    }

    masonryDust(point,radius,collapse) {
        for(let i=0;i<Math.ceil(radius*18);i++){
            const offset=new V3(rnd(-1,1),rnd(-1,1),rnd(-1,1)).multiplyScalar(radius*.4);
            this.smoke.spawn(point.clone().add(offset),new V3(rnd(-.7,.7),collapse?rnd(-1,-.2):rnd(.1,.8),rnd(-.7,.7)),
                i%3?0xa59b83:0xc3b89f,rnd(.15,.34)*radius,rnd(.8,1.7),{alpha:.55,grow:.6,drag:1.4});
        }
    }

    _rime(p, r) {
        const U = this.api.U, i = this._blastI++ % MAX_BLASTS;
        U.uBlast.value[i].set(p.x, p.z, r, U.uTime.value);
        U.uBlastP.value[i].set(0, 1, 40, 0); // (y = 1: frost, not fire)
    }

    /** A trunk broke at the ground: splinters of pale wood fly, the wood cracks. */
    treeBroke(p, r, dir) {
        for (let i = 0; i < 70; i++) this.smoke.spawn(_w.copy(p).add(_v.set(rnd(-r, r), rnd(-0.2, 0.4), rnd(-r, r))), _v.set(dir.x * rnd(1, 5) + rnd(-2, 2), rnd(1, 5), dir.z * rnd(1, 5) + rnd(-2, 2)), Math.random() < 0.6 ? 0xb99a6e : 0x6b4f33, rnd(0.02, 0.06), rnd(1, 2), { drag: 0.4, grav: 9.8, alpha: 1 });
        this.sound('crack', p, 1.2);
    }
    /** A felled tree struck the ground: a long line of dust and needles along it, the thud through the feet. */
    treeLanded(base, dir, H, first) {
        const n = first ? 40 : 12;
        for (let i = 0; i < n; i++) { const t = rnd(0.2, 1) * H * 0.9;
            this.smoke.spawn(_w.set(base.x + dir.x * t + rnd(-1, 1), base.y + rnd(0, 0.8), base.z + dir.z * t + rnd(-1, 1)), _v.set(rnd(-1.5, 1.5), rnd(0.3, 1.2), rnd(-1.5, 1.5)), Math.random() < 0.5 ? 0x7a6a55 : 0x5e5040, rnd(0.6, 1.3), rnd(3, 6), { drag: 0.8, grav: -0.05, alpha: 0.45, grow: 0.5 }); }
        if (first) { this._needles(_w.set(base.x + dir.x * H * 0.7, base.y + 1, base.z + dir.z * H * 0.7), 60);
            const P = this.api.player(), d = Math.hypot(P.pos.x - base.x - dir.x * H * 0.5, P.pos.z - base.z - dir.z * H * 0.5); this.shake = Math.max(this.shake, clamp(1.2 - d / 25, 0, 1.2)); }
        this.sound('thud', _w.set(base.x + dir.x * H * 0.5, base.y, base.z + dir.z * H * 0.5), first ? 1.4 : 0.5);
    }

    _needles(p, n) {
        for (let i = 0; i < n; i++) this.glow.spawn(_w.copy(p).add(_v.set(rnd(-1, 1), rnd(0, 2), rnd(-1, 1))), _v.set(rnd(-0.3, 0.3), rnd(-0.4, 0), rnd(-0.3, 0.3)), 0x2f3a16, 0.012, rnd(2, 4), { drag: 1.5, grav: 0.8, solid: true });
    }
    _needlesAround(p, r) {
        for (const tr of this.api.trees()) {
            const d = Math.hypot(tr.x - p.x, tr.z - p.z); if (d > r) continue;
            for (let i = 0; i < 25 * (1 - d / r); i++) this.glow.spawn(_w.set(tr.x + rnd(-1.5, 1.5), tr.y + tr.h * rnd(0.4, 0.9), tr.z + rnd(-1.5, 1.5)), _v.set(rnd(-0.4, 0.4), rnd(-0.3, 0.1), rnd(-0.4, 0.4)), Math.random() < 0.5 ? 0x2f3a16 : 0x4b4a1c, 0.012, rnd(3, 6), { drag: 1.2, grav: 0.6, solid: true });
        }
    }

    // ----------------------------------------------------------------------------------------------- me: health, falls, ice, the wand
    /** A spell reached me (on my computer: I decide for myself). */
    hurtMe(name, dir, by, o = null, clash = false) {
        const me = this.me, S = SPELLS[name], P = this.api.player();
        if (me.dead) return;
        if(name==='NihilisDuel'){this.nihilis.hurtPlayer(by,clash);return;}
        if(name==='Kidarius'){this.kidariusHit(dir,by);return;}
        const pass=this.godsShield.hit(name,dir,o?.share??1);
        if(pass<=0)return;
        if(pass<1)o={...o,hp:(o?.hp??S.hp??0)*pass,push:(o?.push??S.push??0)*pass,up:(o?.up??S.toss??0)*pass};
        const anchored=this.circle?.visual.busy;
        if(S.slow){
            P.slowT=SLOW.TIME;
            P.vel.addScaledVector(dir,2.6);
            this.api.hud('Даст · песок в глазах, вы движетесь медленнее');
            this.api.pain('sand');
            return;
        }
        if(S.incendiary){this.igniteBody({kind:'me'},by);return;}
        const sphere = this.shields.find((s) => s.by === this._myId() && s.sphere && !s.dead);
        if (sphere && !S.pierce && !o && !clash) return;
        if(name==='Die'){this.die.hitPlayer(by);return;}
        if(S.confuse){this.applyAccentric({kind:'me'},by);return;}
        let hp = o ? o.hp : S.hp || 0, push = o ? o.push : S.push || 0, up = o ? o.up : S.toss || 0;
        if (S.stun) {
            me.stun = Math.max(me.stun, S.stun);
            this.api.hud(S.kind==='wave'?'Волна сбила вас с ног':'💫 Вас оглушили');
        }
        if (S.freeze) { me.frozen = S.freeze; me.burn = S.burn; this.api.hud('❄️ Вы во льду'); this.sound('freeze', P.pos, 0.8); }
        if (S.lift) { P.grounded=false;P.vy=Math.max(P.vy,S.lift);me.stun=Math.max(me.stun,.55); }
        if (S.disarm && !me.wandOut && this.api.wandHeld?.() !== false) this._loseWand(dir);
        if (S.strip)this.api.stripMe?.();
        if (name.startsWith('Jolt')||S.strip) { up = 2.5 + push * 0.15; me.stun = Math.max(me.stun, 0.6); }
        if (!anchored && push > 0) { P.vel.x += dir.x * push; P.vel.z += dir.z * push; P.vy = Math.max(P.vy, up); P.grounded = false; }
        if(S.kind==='liquidation'&&!this.noHarm&&this.api.liquidateHeld?.(!!S.max)==='wand')this._wandLampOff();
        if(name==='Pilbidrio'){this.pilbidrio.hitPlayer(hp,by);return;}
        if (hp > 0) this._damage(hp,by,null,1,o?.cause);
        if (me.dead || !anchored && (o?.stun || S.stun || push >= 4.5)) {
            if (!me.dead) me.stun = Math.max(me.stun, o?.stun || (S.kind==='wave' ? S.stun : push >= 4.5 ? 2.4 : S.stun || 0));
            this._fall(P, dir, push || (me.dead ? 2.1 : 1.4));
        }
    }

    _fall(P, direction, energy) {
        if (direction.lengthSq() < .001) direction = new V3(-Math.sin(P.faceYaw), 0, -Math.cos(P.faceYaw));
        const rig = this.api.rig();
        if (!rig?.limp && P.vel.lengthSq() < .5) P.vel.addScaledVector(direction, energy * .45);
        this.api.fall?.(P, direction, energy);
    }

    captureLegacy() {
        const dark=this.dark.snapshot(),learned=this.api.learning?.()||[];
        if(this.maxMana<=MANA.BASE&&!this.successes.size&&!dark&&!learned.length)return null;
        return {maxMana:this.maxMana,firstSpells:[...this.successes],dark,learned};
    }

    _damage(hp, by, name=null, share=1, cause=null) {
        if(name){
            hp*=this.godsShield.hit(name,null,share,true);
            if(hp<=0)return;
        }
        const me = this.me;
        if (this.noHarm) return; // (Creative: no health, as in the game's Creative — the spells still throw, stun and freeze)
        if(hp>0){
            this.brainrot?.defend(this._myId(),by);
            this.alive?.defend(this._myId(),by);
            this.fireSerpent?.masterHurt(by);
            this.imperius?.release(this._myId(), 'hurt');
        }
        me.hp = Math.max(0, me.hp - hp);
        this.api.pain(Math.min(1, hp / 20));
        if (me.hp <= 0 && !me.dead) {
            me.dead = HERO.RESPAWN; me.stun = 0; me.frozen = 0;
            const who = by && by !== this._myId() ? this.api.nameOf(by) : null;
            this.api.hud(who ? `☠️ Вас победил ${who} — встанете на поляне` : '☠️ Вы погибли — встанете на поляне');
            const {x,y,z}=this.api.player().pos;
            this.lastDeath={x,y,z,t:Date.now()};
            if(!me.burst&&this.pilbidrio?.recordDeath('body'))me.burst=true;
            this.dark.onDeath();
            this.api.restoreLearning?.([]);
            this.mana=this.maxMana=MANA.BASE;this.successes.clear();
            const death=++this._deathSeq;
            this.fireVortex?.playerDeath(this._myId(),by,death,cause);
            this.api.net()?.send({t:'died',by,death,cause:cause==='Hellfire'?cause:undefined},true);
        }
    }

    _loseWand(dir) {
        const rig = this.api.rig(), hand = this.api.wandHand?.() || 'R', wand = rig?.fingers?.[hand]?.wand; if (!wand) return;
        const P = this.api.player();
        wand.updateWorldMatrix(true, false);
        const w = { obj: wand, parent: wand.parent, p: new V3().setFromMatrixPosition(wand.matrixWorld), q: new THREE.Quaternion().setFromRotationMatrix(wand.matrixWorld),
            v: new V3(dir.x * 3.5 + rnd(-1, 1), 4.5, dir.z * 3.5 + rnd(-1, 1)), w: new V3(rnd(-12, 12), rnd(-6, 6), rnd(-12, 12)), rest: false, local: { p: wand.position.clone(), q: wand.quaternion.clone(), s: wand.scale.clone() } };
        w.ws = new V3(); wand.getWorldScale(w.ws);
        this.api.scene.add(wand); wand.position.copy(w.p); wand.quaternion.copy(w.q); wand.scale.copy(w.ws);
        this.me.wandOut = w;
        rig.fingers[hand].gripSaved = rig.fingers[hand].grip; rig.fingers[hand].grip = null; // (the empty hand opens)
        this.api.hud('🪄 Палочку выбили из руки — подойдите к ней');
        void P;
    }

    _wandStep(dt) {
        const w = this.me.wandOut; if (!w) return;
        const o = w.obj, g = this.api.groundH(w.p.x, w.p.z);
        if (!w.rest) {
            w.v.y -= 9.8 * dt; w.p.addScaledVector(w.v, dt);
            _u.copy(w.w).multiplyScalar(dt); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(_u.x, _u.y, _u.z)); w.q.premultiply(q);
            if (w.p.y < g + 0.02) { w.p.y = g + 0.02; if (Math.abs(w.v.y) < 1.2) { w.rest = true; // (lying on the grass: along the ground)
                    const yaw = Math.atan2(w.v.x, w.v.z); w.q.setFromEuler(new THREE.Euler(Math.PI / 2, yaw, 0, 'YXZ')); }
                else { w.v.y *= -0.3; w.v.x *= 0.5; w.v.z *= 0.5; w.w.multiplyScalar(0.5); } }
            o.position.copy(w.p); o.quaternion.copy(w.q);
        }
        // walked up to it: the hand takes it back
        const P = this.api.player();
        if (!this.me.dead && Math.hypot(P.pos.x - w.p.x, P.pos.z - w.p.z) < 0.8 && w.rest) this._takeWand();
    }

    _takeWand() {
        const w = this.me.wandOut; if (!w) return;
        w.parent.add(w.obj); w.obj.position.copy(w.local.p); w.obj.quaternion.copy(w.local.q); w.obj.scale.copy(w.local.s);
        const F = this.api.rig().fingers[this.api.wandHand?.() || 'R']; F.grip = F.gripSaved; this.me.wandOut = null;
        this.api.hud('🪄 Палочка снова в руке');
    }

    _me(dt) {
        if (this._raiseT > 0 && (this._raiseT -= dt) <= 0) { const rig = this.api.rig(); if (rig?.arms === this._raise) rig.arms = null; }
        const me = this.me, P = this.api.player(), root = this.api.charRoot();
        this._wandStep(dt);
        if (me.frozen > 0) {
            me.frozen -= dt; this._damage(me.burn * dt, null);
            this.iceMine.visible = !me.dead; this.iceMine.position.copy(P.pos); this.iceMine.rotation.y = P.faceYaw;
            if (me.frozen <= 0 || me.dead) { this.iceMine.visible = false; me.frozen = 0; this._shatter(P.pos); }
        }
        if (me.stun > 0) me.stun -= dt;
        const rig = this.api.rig();
        if (me.dead && !me.burst && !rig?.limp) this._fall(P, new V3(), 1.4);
        if (!me.dead && me.stun <= 0) this.api.recover?.(P);
        me.fall = rig?.limp ? 1 : 0;
        root.rotation.x = 0;
        this.api.setLocked(me.dead > 0 || me.stun > 0 || me.frozen > 0 || !!rig?.limp || !!this.fireSerpent?.holding || !!this.waterVortex?.bubbles.trap());
        if (me.dead) {
            me.dead -= dt;
            if (me.dead <= 0) { // up again at the meadow
                me.dead = 0; me.hp = HERO.HP; me.fall = 0; me.stun = 0; me.frozen = 0;
                if(me.burst){
                    me.burst=false;
                    this.api.inventory?.()?.newDeathWand();
                }else if (me.wandOut)this._takeWand();
                this.api.stand?.();
                this.sectura?.sever.restore(rig);
                this.api.respawn();
                this.api.hud('✨ Вы снова на поляне');
            }
        }
    }

    _shatter(p) {
        for (let i = 0; i < 60; i++) this.glow.spawn(_w.copy(p).add(_v.set(rnd(-0.4, 0.4), rnd(0, 1.8), rnd(-0.4, 0.4))), _v.set(rnd(-2, 2), rnd(0, 3), rnd(-2, 2)), 0xdff4ff, rnd(0.02, 0.05), rnd(0.4, 0.9), { drag: 1, grav: 6 });
        this.sound('shatter', p, 0.7);
    }

    /** A friend frozen (his own computer said so): the ice round his wizard here. */
    friendIce(R, on) {
        if (on && !R.ice) { R.ice = new THREE.Mesh(this.iceGeo, this.iceMat); this.api.scene.add(R.ice); }
        if (R.ice) { R.ice.visible = on; if (on) { R.ice.position.copy(R.P.pos); R.ice.rotation.y = R.P.faceYaw; } }
    }

    /** What my state is for the others (in my pose): fallen, frozen, the wand out, dead. */
    stateBits() { const m = this.me; return (m.fall > 0.5 ? 1 : 0) | (m.frozen > 0 ? 2 : 0) | (m.wandOut ? 4 : 0) | (m.dead ? 8 : 0) | (this.api.wandHeld?.() === false && !m.wandOut ? 16 : 0) | (this.api.wandHand?.() === 'L' ? 32 : 0) | (this.invisible&&!m.dead ? 64 : 0) | (this.api.wandOwned?.()===false?128:0) | (m.burst?256:0) | (this.mana<=0&&!this.noHarm?512:0); }

    // ----------------------------------------------------------------------------------------------- the pigs (the host decides)
    _pigHit(i, name, dir, k) {
        const net = this.api.net();
        if (net?.isClient) return;
        this.pigHit(i, name, dir, k);
    }

    /** On the host (or alone): what a spell does to a pig. */
    pigHit(i, name, dir, k) {
        const pg = this.api.pigs[i]; if (!pg || pg.dead) return;
        const S = SPELLS[name]; if (!S) return;
        pg.hp = pg.hp ?? PIG_HP;
        const throwIt = (sp, up) => { pg.ko = Math.max(pg.ko || 0, 0.01); pg.vel.set(dir.x * sp, up, dir.z * sp); pg.state = 'ko'; };
        if (S.kind === 'orb') { pg.hp -= BLAST.PEAK * S.power * k * 1.5; throwIt(10 * S.power * k + 3, 5 + 6 * k); pg.ko = 3; }
        else if (name === 'AvadaKedavra') { pg.hp = 0; }
        else if (name === 'Kidarius') { pg.hp -= S.hp; }
        else if(S.kind==='quake'){throwIt(S.push,S.toss);pg.ko=S.stun;pg.hp-=S.hp;}
        else if (S.stun) { throwIt(1, 0); pg.ko = 8; pg.hp -= S.hp; }
        else if (S.push) { throwIt(S.push * 0.9, 3 + S.push * 0.2); pg.ko = 2; pg.hp -= S.hp; }
        else if (S.freeze) { pg.frozen = S.freeze; pg.ko = S.freeze; throwIt(0, 0); pg.hp -= S.burn * S.freeze * 0.5; }
        else if(S.slow){pg.slowT=SLOW.TIME;throwIt(1.85,.55);pg.ko=.45;}
        else if (S.disarm) { throwIt(2, 1); pg.ko = 0.8; } // (a pig has no wand: only the shove)
        else if (S.kind==='liquidation') pg.hp-=S.hp;
        this.api.oink(pg);
        if (pg.hp <= 0) { pg.dead = true; pg.ko = 1e9; pg.state = 'ko'; pg.deadAt = performance.now(); }
    }

    // ----------------------------------------------------------------------------------------------- sound
    /** All the sounds made once, when the sound starts (never in the middle of a fight). */
    makeSounds(C) {
        if (this.snd || !C) return;
        const sr = C.sampleRate, mk = (sec, f) => { const n = Math.floor(sec * sr), b = C.createBuffer(1, n, sr), d = b.getChannelData(0); f(d, n, sr); let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); if (m > 0) for (let i = 0; i < n; i++) d[i] /= m; return b; };
        const noise = () => Math.random() * 2 - 1;
        const lp = (d, a) => { let y = 0; for (let i = 0; i < d.length; i++) { y += (d[i] - y) * a; d[i] = y; } };
        const boom = (sec, sub, bright) => mk(sec, (d, n) => {
            let y = 0, y2 = 0;
            for (let i = 0; i < n; i++) {
                const t = i / sr, env = Math.exp(-t * (2.2 / sec * 2)) * (1 - Math.exp(-t * 400));
                const cut = 0.02 + bright * Math.exp(-t * 5);
                y += (noise() - y) * cut; y2 += (y - y2) * cut;
                const s = Math.sin(2 * Math.PI * (sub * (1 + 1.5 * Math.exp(-t * 8))) * t) * Math.exp(-t * 3.2);
                const crack = t < 0.012 ? noise() * (1 - t / 0.012) : 0;
                const debris = t > 0.25 && Math.random() < 0.0009 * Math.exp(-(t - 0.25) * 1.4) ? 1 : 0;
                d[i] = y2 * env * 3.5 + s * 0.9 + crack * 0.8 + (debris ? noise() * 0.4 : 0) + (i > 40 ? d[i - 40] * 0 : 0);
            }
            for (let i = n - 1; i >= 0; i--) { const j = i - Math.floor(0.33 * sr), k = i - Math.floor(0.81 * sr); if (j > 0) d[i] += d[j] * 0.22; if (k > 0) d[i] += d[k] * 0.12; } // (the forest answers)
        });
        const whoosh = (sec, f0, f1, tone) => mk(sec, (d, n) => {
            let y = 0, ph = 0;
            for (let i = 0; i < n; i++) { const t = i / sr, k = t / sec, env = Math.sin(Math.PI * Math.min(1, k * 1.6)) ** 1.5 * (1 - k);
                const a = clamp((f0 + (f1 - f0) * k) / sr * 6, 0.01, 0.9); y += (noise() - y) * a;
                ph += 2 * Math.PI * (tone * (1 + 0.6 * k)) / sr; d[i] = (y * 1.4 + (tone ? Math.sin(ph) * 0.35 + Math.sin(ph * 2.01) * 0.12 : 0)) * env; }
        });
        this.snd = {
            dust: whoosh(.46,575,185,0),
            fireball: whoosh(.42,250,385,72), sunburst: whoosh(1.8,1450,130,108),
            gust: whoosh(.72,210,610,0),
            creak: whoosh(.48,115,330,98),
            splash: mk(1.65, (samples, n) => {
                let low = 0;
                for (let i = 0; i < n; i++) {
                    const t = i / sr;
                    low += (noise() - low) * 0.08;
                    const bubbles = Math.sin(2 * Math.PI * (76 + 180 * Math.exp(-t * 5)) * t);
                    samples[i] = (low * 2 + noise() * 0.21) * (1 - Math.exp(-t * 70)) * Math.exp(-t * 3.4)
                        + bubbles * (0.4 + 0.6 * Math.sin(t * 53) ** 2) * Math.exp(-t * 11) * 0.18;
                }
            }),
            boom: boom(3.2, 46, 0.6), boomMax: boom(5, 34, 0.75), rumble: boom(3.4, 22, .3),
            cast: whoosh(0.7, 300, 2400, 0), castMax: whoosh(1.1, 120, 1800, 70),
            bolt: whoosh(0.45, 900, 4200, 880), jolt: mk(0.4, (d, n) => { let y = 0; for (let i = 0; i < n; i++) { const t = i / sr; y += (noise() - y) * 0.08; d[i] = (y * 2 + Math.sin(2 * Math.PI * 90 * t) * Math.exp(-t * 18)) * Math.exp(-t * 9); } }),
            avada: mk(1.0, (d, n) => { let y = 0; for (let i = 0; i < n; i++) { const t = i / sr, env = Math.min(1, t * 8) * Math.exp(-t * 2.4); y += (noise() - y) * 0.05;
                d[i] = (y * 1.5 + (Math.sin(2 * Math.PI * 110 * t) + Math.sin(2 * Math.PI * 116.5 * t) + Math.sin(2 * Math.PI * 164.8 * t)) * 0.25 * Math.sin(2 * Math.PI * 6 * t) ** 2) * env; } }),
            ice: mk(0.8, (d, n) => { let y = 0; for (let i = 0; i < n; i++) { const t = i / sr, env = Math.exp(-t * 4); y += (noise() - y) * 0.5;
                d[i] = (y * 0.3 * Math.exp(-t * 9) + [2093, 2637, 3136, 4186].reduce((s, f, j) => s + Math.sin(2 * Math.PI * f * t + j) * Math.exp(-t * (3 + j)), 0) * 0.18) * env; } }),
            hit: mk(0.35, (d, n) => { let y = 0; for (let i = 0; i < n; i++) { const t = i / sr; y += (noise() - y) * 0.3; d[i] = (y * 1.2 + Math.sin(2 * Math.PI * (300 - t * 500) * t)) * Math.exp(-t * 14); } }),
            block: mk(0.6, (d, n) => { for (let i = 0; i < n; i++) { const t = i / sr; d[i] = (Math.sin(2 * Math.PI * 660 * t) * 0.6 + Math.sin(2 * Math.PI * 990 * t) * 0.3 + noise() * 0.3 * Math.exp(-t * 30)) * Math.exp(-t * 6); } }),
            shield: whoosh(0.9, 400, 1400, 330),
            freeze: mk(1.2, (d, n) => { for (let i = 0; i < n; i++) { const t = i / sr; d[i] = (Math.random() < 0.02 * Math.exp(-t * 2) ? noise() : 0) * 1 + noise() * 0.08 * Math.exp(-t * 3); } lp(d, 0.6); }),
            crack: mk(1.1, (d, n) => { for (let i = 0; i < n; i++) { const t = i / sr; d[i] = (Math.random() < 0.06 * Math.exp(-t * 3) ? noise() : 0) * (t < 0.05 ? 1.5 : 0.7) + Math.sin(2 * Math.PI * (180 + 40 * Math.sin(t * 30)) * t) * 0.25 * Math.exp(-t * 4) * (t > 0.08 ? 1 : 0); } }),
            stoneHit: mk(.55,(samples,n)=>{
                let grain=0;
                for(let i=0;i<n;i++){
                    const t=i/n;
                    grain=(grain+.24*noise())/1.15;
                    samples[i]=(grain*.52+Math.sin(t*94)*.38)*Math.exp(-t*16);
                }
            }),
            sealChime: mk(1.4, (samples, count) => {
                const notes=[392,587,784];
                for(let i=0;i<count;i++){
                    const t=i/sr;
                    for(const hz of notes)samples[i]+=Math.sin(t*hz*Math.PI*2)*(1-Math.exp(-t*80))*Math.exp(-3.5*t);
                }
            }),
            thud: mk(1.6, (d, n) => { let y = 0; for (let i = 0; i < n; i++) { const t = i / sr; y += (noise() - y) * 0.03; d[i] = (y * 3 + Math.sin(2 * Math.PI * (55 - 20 * t) * t) * 1.2) * Math.exp(-t * 3.5) + (Math.random() < 0.01 * Math.exp(-t * 2) ? noise() * 0.4 : 0); } }),
            shatter: mk(0.9, (d, n) => { for (let i = 0; i < n; i++) { const t = i / sr; d[i] = (Math.random() < 0.05 * Math.exp(-t * 4) ? noise() : 0) + Math.sin(2 * Math.PI * 3520 * t) * 0.1 * Math.exp(-t * 7); } }),
        };
        for(const kind of ['fxKidarius','fxKidariusBlast','fxElectrum','loopElectrum','fxAxis','fxAxisTurn','fxPilbidrio','fxDie','fxNihilis','fxBrainrot','fxBrainrotMaxima','fxImperius','fxSectura','fxSecturaSwing'])this.prepareSpellSound(C,kind);
    }

    prepareSpellSound(C,kind) {
        if(this.snd[kind])return;
        if(kind==='snowman'){this.snd[kind]=SoundManager.prototype._synthSnowman.call({context:C});return;}
        if(!SPELL_GEN[kind])return;
        const samples=SPELL_GEN[kind](SPELL_SR);
        const buffer=C.createBuffer(1,samples.length,SPELL_SR);
        buffer.getChannelData(0).set(samples);
        this.snd[kind]=buffer;
    }

    sound(kind, p, vol = 1, _color, options = null) {
        const C = this.api.audio(); if (!C) return;
        this.makeSounds(C);
        this.prepareSpellSound(C,kind);
        const buf = this.snd?.[kind]; if (!buf) return;
        const cam = this.api.camera, d = cam.position.distanceTo(p);
        const g = C.createGain(), pan = C.createStereoPanner ? C.createStereoPanner() : null;
        g.gain.value = Math.min(1, vol * 2.4 / (1 + d / (options?.ref??(1/.12))));
        const rel = p.clone().sub(cam.position).applyQuaternion(cam.quaternion.clone().invert());
        const src = C.createBufferSource(); src.buffer = buf;
        if(options?.rate)src.playbackRate.value=options.rate;
        const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 18000 / (1 + d * 0.04);
        src.connect(f).connect(g);
        const output=this.api.effectsGain?.()||C.destination;
        if (pan) { pan.pan.value = clamp(rel.x / Math.max(1, Math.abs(rel.z) + Math.abs(rel.x)), -1, 1); g.connect(pan).connect(output); } else g.connect(output);
        src.start(C.currentTime + (kind.startsWith('boom') || kind==='inspBlast' ? d / 343 : 0));
    }
}

/** The spells' short journal (for checks): the last 40 lines only. */
function spellLog(line) { const L = window.__spellLog || (window.__spellLog = []); L.push(line); if (L.length > 40) L.shift(); }
function r3(v) { return Math.round(v * 1000) / 1000; }
function r4(v) { return Math.round(v * 10000) / 10000; }

/** The share t ∈ [0, 1] of the way a → b where it first comes within r of c (null: never). */
function segSphere(a, b, c, r) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, fx = a.x - c.x, fy = a.y - c.y, fz = a.z - c.z;
    const A = dx * dx + dy * dy + dz * dz, B = 2 * (fx * dx + fy * dy + fz * dz), Cc = fx * fx + fy * fy + fz * fz - r * r;
    if (Cc <= 0) return 0;
    if (A < 1e-12) return null;
    const D = B * B - 4 * A * Cc; if (D < 0) return null;
    const t = (-B - Math.sqrt(D)) / (2 * A);
    return t >= 0 && t <= 1 ? t : null;
}
/** … of an upright capsule standing on `base`, radius r, height h. */
function segCapsule(a, b, base, r, h) {
    let best = null;
    for (let k = 0; k <= 4; k++) { const t = segSphere(a, b, _u.set(base.x, base.y + r + (h - 2 * r) * k / 4, base.z), r); if (t !== null && (best === null || t < best)) best = t; }
    return best;
}
/** … of an upright cylinder (a trunk). */
function segCylinder(a, b, x, z, r, y0, y1) {
    const dx = b.x - a.x, dz = b.z - a.z, fx = a.x - x, fz = a.z - z;
    const A = dx * dx + dz * dz, B = 2 * (fx * dx + fz * dz), Cc = fx * fx + fz * fz - r * r;
    let t;
    if (Cc <= 0) t = 0;
    else { if (A < 1e-12) return null; const D = B * B - 4 * A * Cc; if (D < 0) return null; t = (-B - Math.sqrt(D)) / (2 * A); if (t < 0 || t > 1) return null; }
    const y = a.y + (b.y - a.y) * t;
    return y >= y0 && y <= y1 ? t : null;
}

// ======================================================================================================= the looks
/** A soft round glow (the halo of a charge). */
function haloTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,0.75)'); g.addColorStop(0.45, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const NOISE_GLSL = `
float h3(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);vec3 u=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),u.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),u.x),u.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),u.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),u.x),u.y),u.z);}
float fb3(vec3 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n3(p);p=p*2.07+vec3(3.1,1.7,5.3);a*=.5;}return s;}`;

/** The fireball of a blast: a boiling ball — white-hot inside, orange, deep red, then dark smoke as it cools and rises. */
function fireballMaterial() {
    return new THREE.ShaderMaterial({
        uniforms: { uK: { value: 0 }, uTime: { value: 0 }, uSeed: { value: 0 } },
        transparent: true, depthWrite: false, toneMapped: false,
        vertexShader: NOISE_GLSL + `uniform float uK,uTime,uSeed;varying vec3 vN,vP;varying float vH;
          void main(){vec3 p=position;float h=fb3(p*2.2+vec3(0.,-uTime*2.5,uSeed));vH=h;p*=0.78+0.5*h;vN=normalize(normalMatrix*normal);
            vec4 mv=modelViewMatrix*vec4(p,1.);vP=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
        fragmentShader: NOISE_GLSL + `uniform float uK,uTime,uSeed;varying vec3 vN,vP;varying float vH;
          void main(){float fr=abs(dot(normalize(vN),normalize(vP)));float heat=clamp((1.-uK*1.25)*(0.55+0.7*vH)+fr*0.35-0.1,0.,1.);
            vec3 c=mix(vec3(0.05,0.04,0.035),vec3(0.6,0.07,0.01),smoothstep(0.08,0.3,heat));c=mix(c,vec3(2.6,0.85,0.15),smoothstep(0.3,0.6,heat));c=mix(c,vec3(4.,3.1,1.8),smoothstep(0.65,0.95,heat));
            float a=smoothstep(0.,0.35,fr)*(1.-smoothstep(0.55,1.,uK))*(0.75+0.25*vH);gl_FragColor=vec4(c,a);}`,
    });
}

/** A block of ice round a frozen wizard: clear at the edges, milky inside, cracks and trapped bubbles. */
function iceMaterial() {
    return new THREE.ShaderMaterial({
        uniforms: {}, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: `varying vec3 vN,vP,vO;void main(){vO=position;vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vP=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
        fragmentShader: NOISE_GLSL + `varying vec3 vN,vP,vO;void main(){float fr=1.-abs(dot(normalize(vN),normalize(vP)));
            float crack=smoothstep(0.03,0.0,abs(n3(vO*9.)-0.5))*0.8;float bub=smoothstep(0.86,0.9,n3(vO*40.));
            vec3 c=mix(vec3(0.55,0.78,0.95),vec3(0.92,0.98,1.),fr)+crack*0.5+bub*0.4;float a=0.22+fr*0.5+crack*0.4+bub*0.3;gl_FragColor=vec4(c*1.1,a);}`,
    });
}
function iceGeometry() {
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.85 + 0.3 * Math.abs(Math.sin(x * 7 + y * 3 + z * 5)); p.setXYZ(i, x * 0.55 * k, (y * 0.5 + 0.5) * 2.0 * k, z * 0.55 * k); }
    g.computeVertexNormals(); return g;
}

/** Protection: a shimmering, faintly hexagonal skin of light that rings where it is struck. */
function shieldMaterial() {
    return new THREE.ShaderMaterial({
        uniforms: { uCol:{value:new THREE.Color(.45,.7,1)}, uA: { value: 0 }, uT0: { value: 0 }, uHit: { value: new V3(0, -999, 0) }, uHitT: { value: -99 }, uTime: { value: 0 } },
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
        vertexShader: `varying vec3 vN,vP,vW;void main(){vN=normalize(normalMatrix*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vec4 mv=viewMatrix*w;vP=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
        fragmentShader: NOISE_GLSL + `uniform float uA,uT0,uHitT,uTime;uniform vec3 uHit,uCol;varying vec3 vN,vP,vW;
          float hexd(vec2 p){p=abs(p);return max(p.x*0.866+p.y*0.5,p.y);}
          void main(){float fr=1.-abs(dot(normalize(vN),normalize(vP)));vec2 q=vW.xz*6.+vW.y*3.;vec2 g=vec2(q.x+q.y*0.577,q.y*1.155);vec2 c=floor(g)+0.5;
            float hx=smoothstep(0.42,0.5,hexd(fract(g)-0.5));float t=uTime;
            float hit=max(0.,1.-distance(vW,uHit)*1.5)*exp(-max(0.,(t-uHitT))*3.);
            float a=uA*(0.04+fr*0.35+hx*0.1+hit*1.2+0.05*n3(vW*8.));gl_FragColor=vec4(uCol*a,a);}`,
    });
}

/** A pool of glowing (additive) or smoky (soft) points: one draw each, nothing made while it runs. */
class Sparks {
    constructor(scene, n, add, groundH = null, sun = null) {
        this.n = n; this.i = 0; this.add = add; this.groundH = groundH;
        const g = new THREE.BufferGeometry();
        this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.sz = new Float32Array(n);
        g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
        g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
        g.setAttribute('aSize', new THREE.BufferAttribute(this.sz, 1).setUsage(THREE.DynamicDrawUsage));
        this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n); this.o = new Float32Array(n * 6); this.base = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) this.pos[i * 3 + 1] = -9999;
        const m = new THREE.ShaderMaterial({
            uniforms: { uScale: { value: 600 }, uSun: sun || { value: new V3(0, 1, 0) } }, transparent: true, depthWrite: false, toneMapped: !add, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
            vertexShader: `attribute vec4 aCol;attribute float aSize;uniform float uScale;varying vec4 vC;varying float vS,vD;varying vec3 vTo;void main(){vC=aCol;vec4 mv=modelViewMatrix*vec4(position,1.);vTo=cameraPosition-position;vD=length(vTo);vS=fract(position.x*13.1+position.z*7.7);
              gl_PointSize=clamp(aSize*uScale/max(0.1,-mv.z),0.,256.);gl_Position=projectionMatrix*mv;}`,
            fragmentShader: add
                ? `varying vec4 vC;void main(){vec2 p=gl_PointCoord-0.5;float d=length(p)*2.;float a=smoothstep(1.,0.,d);a*=a;gl_FragColor=vec4(vC.rgb*a*vC.a*2.2,a*vC.a);}`
                : NOISE_GLSL + `uniform vec3 uSun;varying vec4 vC;varying float vS,vD;varying vec3 vTo;
                  void main(){
                    vec2 p=gl_PointCoord-0.5;
                    float n=n3(vec3(p*4.,vS*40.));
                    float a=1.-smoothstep(.18,.99,length(p)*2.+n*.42-.18);
                    if(a*vC.a<.008)discard;
                    float back=pow(max(dot(normalize(-vTo),normalize(uSun)),0.),4.);
                    float edge=(1.-a)*back;
                    vec3 lit=vC.rgb*(.67+.45*(.5-p.y)+.36*edge)+vec3(.15,.14,.12)*edge;
                    float haze=1.-exp(-vD*.007);
                    lit=mix(lit,vec3(.27,.32,.37),haze*.55);
                    gl_FragColor=vec4(lit,a*vC.a*(1.-haze*.45));
                  }`,
        });
        this.pts = new THREE.Points(g, m); this.pts.frustumCulled = false; this.pts.renderOrder = add ? 6 : 5; scene.add(this.pts);
        this.dirty = false;
    }
    /** opt: drag, grav (m/s² down), grow (×/s), alpha, delay (s), solid (not glowing: needles, dust) */
    spawn(p, v, color, size, life, opt = {}) {
        const i = this.i = (this.i + 1) % this.n, c = new THREE.Color(color);
        this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
        this.vel[i * 3] = v.x; this.vel[i * 3 + 1] = v.y; this.vel[i * 3 + 2] = v.z;
        const a = opt.alpha ?? 1;
        this.base[i * 4] = c.r; this.base[i * 4 + 1] = c.g; this.base[i * 4 + 2] = c.b; this.base[i * 4 + 3] = opt.solid && this.add ? -a : a;
        this.sz[i] = size; this.life[i] = -(opt.delay || 0); this.max[i] = life;
        this.o[i * 6] = opt.drag || 0; this.o[i * 6 + 1] = opt.grav || 0; this.o[i * 6 + 2] = opt.grow || 0; this.o[i * 6 + 3] = size; this.o[i * 6 + 4] = (opt.grav || 0) > 3 && this.groundH ? 1 : 0; // (heavy bits — earth, stones — stop on the ground)
        this.col[i * 4 + 3] = 0;
        this.dirty = true;
    }
    update(dt) {
        if (!this.dirty) return;
        let alive = 0;
        for (let i = 0; i < this.n; i++) {
            if (this.max[i] <= 0) continue;
            this.life[i] += dt;
            const L = this.life[i], M = this.max[i];
            if (L < 0) { this.col[i * 4 + 3] = 0; alive++; continue; }
            if (L >= M) { this.max[i] = 0; this.col[i * 4 + 3] = 0; this.pos[i * 3 + 1] = -9999; continue; }
            alive++;
            const k = Math.exp(-this.o[i * 6] * dt);
            this.vel[i * 3] *= k; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - this.o[i * 6 + 1] * dt; this.vel[i * 3 + 2] *= k;
            this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
            if (this.o[i * 6 + 4] && this.vel[i * 3 + 1] < 0) { const g = this.groundH(this.pos[i * 3], this.pos[i * 3 + 2]); if (this.pos[i * 3 + 1] < g) { this.pos[i * 3 + 1] = g; this.vel[i * 3] = this.vel[i * 3 + 1] = this.vel[i * 3 + 2] = 0; this.o[i * 6 + 1] = 0; this.o[i * 6 + 4] = 0; this.life[i] = Math.max(L, M - 0.6); } }
            const f = L / M, a0 = this.base[i * 4 + 3];
            this.sz[i] = this.o[i * 6 + 3] * (1 + this.o[i * 6 + 2] * L);
            const fade = this.add ? (1 - f) * (1 - f) : Math.min(1, L * 3) * (1 - f);
            if (a0 < 0) { this.col[i * 4] = this.base[i * 4] * 0.15; this.col[i * 4 + 1] = this.base[i * 4 + 1] * 0.15; this.col[i * 4 + 2] = this.base[i * 4 + 2] * 0.15; this.col[i * 4 + 3] = -a0 * fade; }
            else { const hot = this.add ? 1 - f * 0.6 : 1; this.col[i * 4] = this.base[i * 4] * hot; this.col[i * 4 + 1] = this.base[i * 4 + 1] * hot * (this.add ? 1 - f * 0.4 : 1); this.col[i * 4 + 2] = this.base[i * 4 + 2] * hot * (this.add ? 1 - f * 0.7 : 1); this.col[i * 4 + 3] = a0 * fade; }
        }
        const g = this.pts.geometry;
        g.attributes.position.needsUpdate = true; g.attributes.aCol.needsUpdate = true; g.attributes.aSize.needsUpdate = true;
        if (!alive) this.dirty = false;
    }
}

/** Clods of earth and turf thrown by a blast: they fly, bounce once or twice and lie where they fell (a minute), then sink into the grass. */
class Clods {
    constructor(scene, groundH) {
        this.groundH = groundH; this.n = 400; this.i = 0;
        const geo = new THREE.DodecahedronGeometry(1, 0), p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.8 + 0.35 * Math.abs(Math.sin(x * 5.1 + y * 3.3 + z * 4.7)); p.setXYZ(i, x * k, y * k * 0.7, z * k); }
        geo.computeVertexNormals();
        this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 }), this.n);
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
        const c = new THREE.Color();
        for (let i = 0; i < this.n; i++) { c.setHSL(0.07 + Math.random() * 0.03, 0.35, 0.08 + Math.random() * 0.06); if (i % 4 === 0) c.setRGB(0.05, 0.08, 0.02); this.mesh.setColorAt(i, c); }
        this.s = Array.from({ length: this.n }, () => ({ p: new V3(0, -999, 0), v: new V3(), q: new THREE.Quaternion(), w: new V3(), size: 0, rest: 0, live: 0 }));
        this._m = new THREE.Matrix4(); this._sc = new V3();
        for (let i = 0; i < this.n; i++) this._put(i);
        scene.add(this.mesh); this.active = 0;
    }
    _put(i) { const s = this.s[i]; this.mesh.setMatrixAt(i, this._m.compose(s.p, s.q, this._sc.setScalar(s.size))); }
    throwClod(p,v,color,size,life) {
        const i=this.i=(this.i+1)%this.n,s=this.s[i];
        s.p.copy(p);s.v.copy(v);s.size=size;s.live=life;s.rest=0;
        s.w.set(rnd(-9,9),rnd(-9,9),rnd(-9,9));
        this.mesh.setColorAt(i,(this._color||=new THREE.Color()).setHex(color));
        this.mesh.instanceColor.needsUpdate=true;
        this.active=this.n;
    }
    burst(p, n, R) {
        for (let k = 0; k < n; k++) {
            const i = this.i = (this.i + 1) % this.n, s = this.s[i], a = Math.random() * Math.PI * 2, sp = rnd(2, 7) * Math.sqrt(R / 4);
            s.p.set(p.x + Math.cos(a) * rnd(0, R * 0.4), p.y + 0.1, p.z + Math.sin(a) * rnd(0, R * 0.4));
            s.v.set(Math.cos(a) * sp, rnd(4, 11) * Math.sqrt(R / 4), Math.sin(a) * sp); s.w.set(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9));
            s.size = rnd(0.04, 0.14) * (Math.random() < 0.15 ? 2.2 : 1); s.rest = 0; s.live = 150 + rnd(0, 40);
        }
        this.active = this.n;
    }
    update(dt) {
        if (!this.active) return;
        let moving = 0; const e = new THREE.Euler(), dq = new THREE.Quaternion();
        for (let i = 0; i < this.n; i++) {
            const s = this.s[i]; if (s.live <= 0) continue;
            s.live -= dt;
            if (s.live <= 0) { s.p.y = -999; this._put(i); continue; }
            if (s.live < 2) { s.p.y -= dt * s.size * 0.6; this._put(i); moving++; continue; } // (sinks into the grass)
            if (s.rest) continue;
            moving++;
            s.v.y -= 9.8 * dt; s.p.addScaledVector(s.v, dt);
            e.set(s.w.x * dt, s.w.y * dt, s.w.z * dt); s.q.multiply(dq.setFromEuler(e));
            const g = this.groundH(s.p.x, s.p.z) + s.size * 0.5;
            if (s.p.y < g) { s.p.y = g; if (s.v.y < -1.5) { s.v.y *= -0.25; s.v.x *= 0.55; s.v.z *= 0.55; s.w.multiplyScalar(0.5); } else s.rest = 1; }
            this._put(i);
        }
        this.mesh.instanceMatrix.needsUpdate = true;
        if (!moving) this.active = 0;
    }
}
