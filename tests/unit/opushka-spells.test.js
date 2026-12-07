import test from 'node:test';
import assert from 'node:assert/strict';
import { CylinderGeometry, Scene, Vector3 } from 'three';
import { OpushkaSpells, SPELLS } from '../../special/opushka-spells.js';
import { OpushkaInventory } from '../../special/opushka-inventory.js';
import { OpushkaWhirl } from '../../special/opushka-whirl.js';
import { pressSurface } from '../../special/opushka-drawdown.js';
import { OpushkaBridge, ROOF_SLAB } from '../../special/opushka-bridge.js';
import { BLOCK } from '../../src/world/Terrain.js';
import { SHAPE } from '../../src/world/BlockShapes.js';
import { ICE_BLOCK } from '../../src/world/IceCastle.js';
import { OpushkaFlasks } from '../../special/opushka-flasks.js';
import { OpushkaCauldrons } from '../../special/opushka-cauldrons.js';
import { OpushkaAirBubble } from '../../special/opushka-air-bubble.js';
import { OpushkaWave, waveWater } from '../../special/opushka-wave.js';
import { OpushkaGodsShield } from '../../special/opushka-gods-shield.js';
import { OpushkaElectrum } from '../../special/opushka-electrum.js';
import { axisPresetPhase, axisSun } from '../../special/opushka-axis.js';
import { OpushkaPilbidrio } from '../../special/opushka-pilbidrio.js';
import { OpushkaReperio } from '../../special/opushka-reperio.js';
import { OpushkaNihilis } from '../../special/opushka-nihilis.js';
import { OpushkaInspirius } from '../../special/opushka-inspirius.js';
import { OpushkaWounds } from '../../special/opushka-wounds.js';
import { OpushkaBrainrot } from '../../special/opushka-brainrot.js';

const landscape = {
    groundH: () => -5,
    waterAt: () => 2,
    trees: () => [],
    rocks: () => [],
};

test('destroying a ceiling removes its disconnected panels from both worlds', () => {
    const client = { isClient: true };
    const world = () => ({ scene: new Scene(), solid: () => -1, wallWorld: { blocked: () => false } });
    const guest = new OpushkaBridge({ api: { ...world(), net: () => client } });
    const hostNet = { send: message => guest.receive({ ...message, from: 'H' }, client) };
    const host = new OpushkaBridge({ api: { ...world(), net: () => hostNet } });
    for (const bridge of [host, guest]) bridge.fragment = () => {};
    for (const x of [0, 1, 2, 20, 21]) {
        host.placeBuild({ x, y: 4, z: 0, hp: 2, material: BLOCK.PLANKS, shape: SHAPE.SLAB });
    }

    const underside = host.trace(new Vector3(0, 3, 0), new Vector3(0, 5, 0), 0);
    assert.deepEqual(underside.n.toArray(), [0, -1, 0]);
    host.blast(new Vector3(0, 4.35, 0), 2.2, 2.5);
    assert.deepEqual(host.snapshot().map(row => row[0]), [20, 21]);
    assert.deepEqual(guest.snapshot(), host.snapshot());
});

test('ice decking keeps its slope and warm or cold lifetime through a snapshot', () => {
    const world = () => ({ scene: new Scene(), net: () => null });
    const bridge = new OpushkaBridge({ api: world() });
    const ice = { y: 2, z: 0, hp: 2, material: ICE_BLOCK.FLOOR, shape: SHAPE.SLAB, sx: .4, sz: 0 };
    bridge.add({ ...ice, x: 0, until: 2500 });
    bridge.add({ ...ice, x: 2 });
    const restored = new OpushkaBridge({ api: world() });
    restored.restore(bridge.snapshot());
    assert.deepEqual(restored.snapshot(), bridge.snapshot());
    assert(Math.abs(restored.floor(.35, 2.4, 0, -2) - 2.48) < 1e-6);
    assert.equal(restored.solidCell(.35, 2.22, 0, 0, .1)?.material, ICE_BLOCK.FLOOR);
    restored.clock = 2501;
    restored.melt();
    assert.deepEqual(restored.snapshot().map(row => row[0]), [2]);
});

test('reshaping a roof moves its existing panels without duplicating or refreshing them', () => {
    const client = { isClient: true };
    const guest = new OpushkaBridge({ api: { scene: new Scene(), net: () => client } });
    const net = { send: m => guest.receive({ ...m, from: 'H' }, client) };
    const host = new OpushkaBridge({ api: { scene: new Scene(), net: () => net } });
    const from = { x: 0, y: 4, z: 0, material: BLOCK.ICE, shape: ROOF_SLAB, hp: 1.1, until: 1230 };
    const wood = { ...from, x: 1, material: BLOCK.PLANKS, until: undefined };
    host.placeBuilds([from,wood]);
    host.moveBuilds([{ from, to: { y: 4.32, sx: 0, sz: .64 } }, { from:wood, to:{ y:4.32,sx:0,sz:-.64 } }]);
    assert.deepEqual(host.snapshot(), [[0, 4.32, 0, BLOCK.ICE, ROOF_SLAB, 1.1, 1230, 0, .64],
        [1, 4.32, 0, BLOCK.PLANKS, ROOF_SLAB, 1.1, 0, 0, -.64]]);
    assert.deepEqual(guest.snapshot(), host.snapshot());
});

test('Gods shield holds an area hit and lets only the unpaid portion of a divine blow through', () => {
    const spells = Object.create(OpushkaSpells.prototype);
    spells.api = { net: () => null, pain: () => {} };
    spells.glow = { spawn: () => {} };
    spells.flash = spells.sound = () => {};
    spells.me = { hp: 100 };
    spells.mana = 500;
    const shield = { by: 'me', gods: true, dir: new Vector3(-1, 0, 0), pos: new Vector3() };
    spells.shields = [shield];
    spells.godsShield = new OpushkaGodsShield(spells, SPELLS);

    assert.equal(spells.godsShield.hit('Jolt', new Vector3(-1, 0, 0)), 1);
    spells._damage(30, 'other', 'CircleAttack');
    assert.equal(spells.me.hp, 100);
    assert.equal(spells.mana, 500);

    spells._damage(80, 'other', 'Boom', .5);
    assert.equal(spells.me.hp, 100);
    assert.equal(spells.mana, 312.5);
    spells.mana = 93.75;
    spells._damage(80, 'other', 'Boom', .5);
    assert.equal(spells.me.hp, 60);
    assert.equal(spells.mana, 0);
    assert.equal(shield.dead, true);
});

test('Kidarius charges a struck shield once and applies its remainder only to the holder', () => {
    const spells=Object.create(OpushkaSpells.prototype);
    const packets=[];
    spells.api={net:()=>({send:packet=>packets.push(packet)}),pain:()=>{}};
    spells.glow={spawn:()=>{}};
    spells.flash=spells.sound=()=>{};
    spells.me={hp:1000};
    const direction=new Vector3(1,0,0);
    const ordinary={by:'me',castId:'blue'};
    spells.shields=[ordinary];
    spells.godsShield=new OpushkaGodsShield(spells,SPELLS);

    spells.mana=550;
    spells.kidariusHit(direction,'other',ordinary);
    assert.equal(spells.mana,50);
    assert.equal(spells.me.hp,1000);
    spells.kidariusHit(direction,'other',ordinary);
    assert.equal(spells.me.hp,500);
    assert.equal(ordinary.dead,true);
    assert.deepEqual(packets,[{t:'opshield-shatter',id:'blue'}]);

    const divine={by:'me',gods:true,dir:direction.clone().negate(),pos:new Vector3()};
    spells.shields=[divine];
    spells.mana=250;
    spells.kidariusHit(direction,'other',divine);
    assert.equal(spells.mana,0);
    assert.equal(spells.me.hp,250);
    assert.equal(divine.dead,true);
});

test('Electrum spends half the launch price on an ordinary shield contact and 2.5 mana per second while held', () => {
    const spells=Object.create(OpushkaSpells.prototype);
    spells.api={net:()=>null,pain:()=>{}};
    spells.me={hp:100};
    spells.mana=50;
    const shield={by:'me'};
    spells.shields=[shield];
    spells.godsShield=new OpushkaGodsShield(spells,SPELLS);
    const electrum=new OpushkaElectrum(spells),direction=new Vector3(1,0,0);

    electrum.hitLocal(25,direction,'other',true,true);
    for(let i=0;i<4;i++)electrum.hitLocal(5,direction,'other',true,false);
    assert.equal(spells.mana,7.5);
    assert.equal(spells.me.hp,100);

    spells.mana=.2;
    electrum.hitLocal(5,direction,'other',true,false);
    assert.equal(shield.dead,true);
    assert.equal(spells.mana,0);
    assert.equal(spells.me.hp,95);
});

test('Wave Attack needs enough connected mapped water, even when humidity magic is active', () => {
    const point=new Vector3(), groundH=()=>-4;
    assert.equal(waveWater({ groundH, waterAt: () => false, humidity: true }, point), false);
    assert.equal(waveWater({ groundH, waterAt: (x,z) => Math.abs(x)<2&&Math.abs(z)<2 }, point), false);
    assert.equal(waveWater({ groundH, waterAt: (x,z) => Math.abs(z)<2 }, point), true);
});

test('Wave Attack hits a guest once and only on the host decision', () => {
    const hits=[];
    const wave=new OpushkaWave({ api: {}, _myId: ()=>'guest', hurtMe: (...hit)=>hits.push(hit) }, SPELLS);
    const guest={isClient:true};
    const msg={mode:'hit',who:'guest',by:'caster',id:2,name:'WaveAttack',dir:[0,0,1],push:12,up:2.5};
    wave.message({...msg,from:'caster'},guest);
    assert.equal(hits.length,0);
    wave.message({...msg,from:'H'},guest);
    wave.message({...msg,from:'H'},guest);
    assert.equal(hits.length,1);
    assert.deepEqual(hits[0],['WaveAttack',new Vector3(0,0,1),'caster',{hp:0,push:12,up:2.5}]);
});

test('Air Bubble reserves the guest cost once and only the host can confirm it', () => {
    const pos = new Vector3(2, -2.2, 2);
    const requests = [], replies = [], successes = [];
    const guestNet = { isClient: true, send: msg => requests.push(msg) };
    const hostNet = {
        isHost: true, send: msg => replies.push({ ...msg, from: 'H' }),
        sendTo: (id, msg) => replies.push(msg),
    };
    const setup = (id, net) => ({
        api: {
            scene: new Scene(), player: () => ({ pos }), waterAt: () => true,
            net: () => net, armsLive: () => false, hud() {},
        },
        mana: 20, maxMana: 20, _seq: 0, _myId: () => id, _bodyOf: () => pos,
        _succeeded: name => successes.push(name), sound() {},
    });
    const guestState = setup('guest', guestNet);
    const guest = new OpushkaAirBubble(guestState);
    const host = new OpushkaAirBubble(setup('H', hostNet));
    guest.cast('AirBubble');
    guest.cast('AirBubble');
    assert.equal(guestState.mana, 16);
    assert.equal(requests.length, 1);
    const packet = { ...requests[0], from: 'guest' };
    host.message(packet, hostNet);
    host.message(packet, hostNet);
    assert.equal(host.bubbles.size, 1);
    assert.deepEqual(replies[0], replies[1]);
    guest.message({ ...replies[0], from: 'another guest' }, guestNet);
    assert.equal(guest.bubbles.size, 0);
    guest.message(replies[0], guestNet);
    guest.message(replies[1], guestNet);
    assert.equal(guest.bubbles.get('guest').left, 30);
    assert.equal(guest.pending, null);
    assert.deepEqual(successes, ['AirBubble']);
    assert.equal(guestState.mana, 16);
});

test('Drawdown caps cumulative depth at six and preserves protected grid nodes',()=>{
    const point=new Vector3(),grid={step:2,half:10,size:11},pressure=new Map(),total=new Map();
    for(let pulse=0;pulse<12;pulse++){
        for(const [key,depth] of pressSurface('Drawdown',point,pressure,grid,(x,z)=>x>=0&&z>=0))
            total.set(key,(total.get(key)||0)+depth);
    }
    assert.equal(total.get(60),6);
    assert.equal(total.has(59),false);
    assert.equal(total.has(61),true);
    assert.equal(total.has(62),false);
    assert.ok([...total.values()].every(depth=>depth<=6));
});

test('Drawdown Maxima affects distant nodes and stops at nine units of depth',()=>{
    const point=new Vector3(),grid={step:2,half:10,size:11},pressure=new Map(),total=new Map();
    for(let pulse=0;pulse<16;pulse++){
        for(const [key,depth] of pressSurface('DrawdownMaxima',point,pressure,grid,()=>true))
            total.set(key,(total.get(key)||0)+depth);
    }
    assert.equal(total.get(60),9);
    assert.ok(total.get(63)>0);
    assert.equal(total.has(64),false);
    assert.ok([...total.values()].every(depth=>depth<=9));
});

test('a guest pays for a shore flask only once and recovers mana when the host refuses',()=>{
    const requests=[];
    const net={localId:'guest',isClient:true,send:message=>requests.push(message)};
    const spells=new OpushkaSpells({
        net:()=>net,inventory:()=>({loose:[],slots:[]}),flaskSand:()=>({n:1}),hud(){},
    });
    spells.maxMana=spells.mana=20;
    spells._worldHit=()=>null;
    const flasks=new OpushkaFlasks(spells);
    let produced=0;
    flasks.complete=message=>produced+=message.n;
    const o=new Vector3(0,2,0),d=new Vector3(0,-1,0);
    flasks.cast(o,d);
    flasks.cast(o,d);
    assert.equal(spells.mana,15);
    assert.equal(requests.length,1);
    flasks.grant({id:requests[0].id,cast:null});
    assert.equal(spells.mana,20);
    flasks.cast(o,d);
    const result={id:requests[1].id,cast:{n:1}};
    flasks.grant(result);
    flasks.grant(result);
    assert.equal(produced,1);
    assert.equal(spells.mana,15);
});

test('repeated guest dip requests consume only one portion of cauldron potion',()=>{
    const replies=[];
    const net={isHost:true,localId:'H',send() {},sendTo:(_id,m)=>replies.push(m)};
    const spells=new OpushkaSpells({net:()=>net});
    spells._bodyOf=()=>new Vector3();
    const pots=new OpushkaCauldrons(spells);
    const pot={id:'pot',tilt:0,group:{position:new Vector3()},st:{phase:'ready',rec:'heal',por:3,water:6,color:0xbb8899}};
    pots.list.set(pot.id,pot);
    const request={from:'guest',mode:'dip',id:7,pot:pot.id};
    pots.message(request,net);
    pots.message(request,net);
    assert.equal(pot.st.por,2);
    assert.equal(replies[0].recipe,'heal');
    assert.deepEqual(replies[0],replies[1]);
});

test('Liquidation checks the first held item, including the active wand', () => {
    const inventory=Object.create(OpushkaInventory.prototype);
    const released=[];
    Object.assign(inventory,{main:'R',off:'L',held:{R:null,L:{item:{kind:'apple'}}},api:{disarmed:()=>false},
        wandItem:{kind:'wand'},wandStowed:false,release:hand=>released.push(hand),_render() {}});
    inventory.liquidateHeld();
    assert.deepEqual(released,[]);
    inventory.wandStowed=true;
    inventory.held.R={item:{kind:'wand'}};
    inventory.liquidateHeld();
    assert.deepEqual(released,[]);
    inventory.held.R=null;
    inventory.liquidateHeld();
    assert.deepEqual(released,['L']);
});

test('Bombardo stops at the water surface while a beam can cross it', () => {
    const spells = new OpushkaSpells(landscape);
    const start = new Vector3(0, 2, 0), end = new Vector3(0, -1, 0);
    assert.equal(spells._worldHit(start, end, 0.1), null);
    const hit = spells._worldHit(start, end, 0.1, true);
    assert.equal(hit.kind, 'water');
    assert.ok(Math.abs(hit.p.y) < 1e-9);
    assert.equal(hit.t, 2 / 3);
});

test('the host turns opposing charges into a single synchronized beam clash', () => {
    const messages = [];
    const network = { isHost: true, localId: 'H', send: (message) => messages.push(message) };
    const remotes = new Map([['guest', { P: { pos: new Vector3(12, 0, 0) } }]]);
    const spells = new OpushkaSpells({
        ...landscape,
        scene: new Scene(),
        player: () => ({ pos: new Vector3() }),
        remotes: () => remotes,
        net: () => network,
        hud() {},
    });
    spells.beamGeo = new CylinderGeometry();
    const cast = (by, name, direction, from, to) => ({
        by, id: by + ':1', name, S: SPELLS[name], age: 0.5,
        dir: new Vector3(direction, 0, 0), previous: new Vector3(from, 1, 0), p: new Vector3(to, 1, 0),
    });
    const a = cast('H', 'AvadaKedavra', 1, 4, 6);
    const b = cast('guest', 'Jolt', -1, 8, 6.2);
    spells.bolts = [a, b];

    network.isHost = false;
    assert.equal(spells._tryClash(a, a.previous, a.p), false);
    network.isHost = true;
    assert.equal(spells._tryClash(a, a.previous, a.p), true);
    assert.ok(a.done && b.done);
    assert.equal(spells.clashes.size, 1);
    assert.equal(messages[0].mode, 'start');

    spells.netClash({ id: messages[0].id, mode: 'end' });
    assert.equal(spells.clashes.size, 0);
    assert.equal(spells.api.scene.children.length, 0);
});

test('duel Maxima charges the caster and the host counts each participant independently', () => {
    const messages=[];
    const network={isHost:true,localId:'H',send:message=>messages.push(message)};
    const spells=new OpushkaSpells({net:()=>network,hud() {}});
    spells.flash=()=>{};
    spells.sound=()=>{};
    spells.mana=15;
    const duel={a:{by:'H'},b:{by:'guest'},time:0,point:new Vector3()};
    spells.clashes.set('duel',duel);
    spells.castMaxima();
    spells.castMaxima();
    assert.equal(spells.mana,10);
    assert.equal(duel.boostA,1);
    assert.equal(spells.duelMaxima('duel','spectator'),false);
    assert.equal(spells.duelMaxima('duel','guest'),true);
    assert.equal(spells.duelMaxima('duel','guest'),false);
    duel.time=3;
    assert.equal(spells.duelMaxima('duel','guest'),true);
    assert.equal(duel.boostB,2);
    assert.deepEqual(messages.map(({mode,by})=>[mode,by]),[['maxima','H'],['maxima','guest'],['maxima','guest']]);
});

test('a guest gets the Spiralis cost back only once if the duel ended before the request arrived', () => {
    const messages=[];
    const net={isClient:true,localId:'guest',send:message=>messages.push(message)};
    const spells=new OpushkaSpells({net:()=>net,hud() {}});
    spells.mana=spells.maxMana=300;
    spells.clashes.set('duel',{a:{by:'guest',spell:'Jolt'},b:{by:'H',spell:'Stupefy'}});
    const whirl=new OpushkaWhirl(spells,SPELLS);
    whirl.cast();
    whirl.cast();
    assert.equal(spells.mana,50);
    assert.deepEqual(messages,[{t:'opwhirl-ask',id:'duel'}]);
    whirl.receive({mode:'refused',id:'different-duel'});
    assert.equal(spells.mana,50);
    whirl.receive({mode:'refused',id:'duel'});
    spells.mana-=20;
    whirl.receive({mode:'refused',id:'duel'});
    assert.equal(spells.mana,280);
});

test('Accentric applies half-second damage ticks, caps damage and clears the visual haze', () => {
    const player = { pos: new Vector3() };
    const spells = new OpushkaSpells({
        player: () => player,
        hud() {},
        pain() {},
        audio: () => null,
    });
    spells.me.hp = 100;
    spells.applyAccentric({ kind: 'me' }, 'another-wizard');

    for (let frame = 0; frame < 120; frame++) spells.stepAccentric(1 / 60);
    assert.equal(spells.me.hp, 90);
    assert.equal(spells.accentricView(), 1);

    for (let second = 0; second < 52; second++) spells.stepAccentric(1);
    assert.equal(spells.me.hp, 60);
    assert.ok(spells.accentricView() > 0 && spells.accentricView() < 0.4);

    for (let second = 0; second < 7; second++) spells.stepAccentric(1);
    assert.equal(spells.me.hp, 60);
    assert.equal(spells.accentricView(), 0);
    assert.equal(spells.accentricEffects.size, 0);
});

test('Axis starts on the selected lighting preset and follows the right side of the solar arc', () => {
    for (const [elevation, setting, azimuth] of [[13, true, 228], [54, false, 200], [5.5, false, 112]]) {
        const el = elevation * Math.PI / 180, az = azimuth * Math.PI / 180;
        const direction = new Vector3(Math.cos(el)*Math.sin(az), Math.sin(el), Math.cos(el)*Math.cos(az));
        const phase = axisPresetPhase(elevation, setting);
        const start = axisSun(phase, phase, direction, new Vector3());
        const after = axisSun(phase + 0.01, phase, direction, new Vector3());
        assert.ok(start.distanceTo(direction) < 0.005);
        assert.equal(after.y < start.y, setting);
    }
});

test('Pilbidrio carries the former mana only into the victim’s bones at the lethal threshold', () => {
    const position = new Vector3(2, 4, 6);
    const spells = {
        _myId: () => 'H', _seq: 0, me: { hp: 81, dead: 0 }, maxMana: 970,
        captureLegacy() { return { maxMana: this.maxMana, firstSpells: [...this.successes] }; },
        successes: new Set(['Jolt']), _wandLampOff: () => {}, sound: () => {},
        _damage(amount) {
            this.me.hp = Math.max(0, this.me.hp - amount);
            if (!this.me.hp) {
                this.me.dead = 6;
                this.maxMana = 30;
                this.successes.clear();
            }
        },
        api: {
            net: () => null, scene: new Scene(), liftFloor: () => 3,
            player: () => ({ pos: position, faceYaw: 1.25 }),
        },
    };
    const pilbidrio = new OpushkaPilbidrio(spells);
    pilbidrio.burstAt = () => {};

    pilbidrio.hitPlayer(80, 'opponent');
    assert.equal(spells.me.hp, 1);
    assert.equal(pilbidrio.bones.size, 0);
    spells.me.hp = 80;
    pilbidrio.hitPlayer(80, 'opponent');
    assert.equal(spells.me.dead, 6);
    assert.equal(spells.maxMana, 30);
    assert.equal(pilbidrio.bones.size, 1);
    const [bones] = pilbidrio.snapshot();
    assert.deepEqual(bones.p, [2, 3, 6]);
    assert.deepEqual(bones.legacy, { maxMana: 970, firstSpells: ['Jolt'] });
    pilbidrio.hitPlayer(80, 'opponent');
    assert.equal(pilbidrio.bones.size, 1);
});

test('Die pierces an ordinary shield and drains mana only during its beam clash', () => {
    const spells = Object.create(OpushkaSpells.prototype);
    spells.api = { net: () => null };
    spells.mana = 1200;
    spells.noHarm = false;
    spells.shields = [{ by: 'rival', sphere: true, pos: new Vector3(1, 0, 0) }];
    const a = new Vector3(0, 0, 0), b = new Vector3(3, 0, 0);
    assert.equal(spells._shieldHit(a, b, 'me', true, true), null);
    const divine = { by: 'rival', gods: true, sphere: true, pos: new Vector3(2, 0, 0) };
    spells.shields.push(divine);
    assert.equal(spells._shieldHit(a, b, 'me', true, true).sh, divine);

    const rival = { by: 'rival', spell: 'Die' }, mine = { by: 'me', spell: 'Die' };
    spells.clashes = new Map([['clash', {
        a: mine, b: rival, p: 0.5, time: 0, lostA: 0, lostB: 0, aim: new Vector3(), point: new Vector3(),
    }]]);
    spells._beamHand = side => ({
        point: side === mine ? a : b,
        dir: side === mine ? new Vector3(1, 0, 0) : new Vector3(-1, 0, 0),
    });
    spells._worldHit = () => null;
    spells._setBeam = () => {};
    spells.glow = { spawn: () => {} };
    for (let i = 0; i < 10; i++) spells._stepClashes(0.1);
    assert.ok(Math.abs(spells.mana - 1189) < 0.0001);
    assert.equal(spells.clashes.size, 1);
});

test('Reperio guides only to the caster’s own remains or last recorded death', () => {
    const hero = { pos: new Vector3(0, 1, 0) };
    const bones = new Map([['foreign:bones:zz:1', {
        id: 'foreign:bones:zz:1', owner: 'foreign', p: [12, 0, 0],
    }]]);
    const spells = {
        api: { scene: new Scene(), player: () => hero, hud: () => {}, groundH: () => 0, waterAt: () => 0 },
        _myId: () => 'me', _succeeded: () => {}, sound: () => {},
        pilbidrio: { bones }, me: { dead: 0 }, mana: 30, glow: { spawn: () => {} },
        recordDarkCast(name) { this.darkCast = name; },
    };
    const reperio = new OpushkaReperio(spells);
    assert.equal(reperio.cast(), false);
    assert.equal(spells.mana, 30);

    spells.lastDeath = { x: 27, y: 0, z: 0 };
    assert.equal(reperio.cast(), true);
    assert.equal(spells.mana, 20);
    assert.equal(spells.darkCast, 'Reperio');
    assert.equal(reperio.target.from, 'record');
    assert.ok(reperio.game.hud.seekPath.points.length > 3);
    const mine = { id: 'me:bones:zz:2', owner: 'me', p: [22, 0, 1] };
    bones.set(mine.id, mine);
    reperio.update(0.5);
    assert.equal(reperio.target.from, 'body');
    assert.equal(reperio.target.x, 22);
    hero.pos.set(19, 1, 1);
    reperio.update(0.5);
    assert.equal(reperio.active, false);
    assert.equal(reperio.game.hud.seekPath, null);
});

test('Nihilis identifies both the host caster and a guest caster relayed by the host', () => {
    const packets = [], casts = [];
    const host = { isHost: true, send: packet => packets.push({ ...packet, from: 'H' }) };
    const guestId = 'guest';
    const hostSpell = new OpushkaNihilis({
        api: { armsLive: () => false, net: () => host,
            remotes: () => new Map([[guestId, { target: {}, P: { pos: new Vector3() } }]]) },
        aim: () => ({ o: new Vector3(0, 1, 0), d: new Vector3(0, 0, 1) }),
        mana: 40, _myId: () => 'H', _succeeded: () => {}, _targets: () => [],
    });
    const guestSpell = new OpushkaNihilis({ api: {}, _myId: () => 'another-guest' });
    hostSpell.fire = () => {};
    guestSpell.fire = (origin, dir, by) => casts.push(by);

    assert.equal(hostSpell.cast(), true);
    guestSpell.message(packets[0], { isClient: true });
    hostSpell.message({ ...packets[0], from: guestId }, host);
    guestSpell.message(packets[1], { isClient: true });
    assert.deepEqual(casts, ['H', guestId]);
});

test('a joining Opushka guest applies the Inspirius blast once even without the orb', () => {
    const spell = new OpushkaInspirius({ api: {} });
    const blasts = [], net = { isClient: true };
    spell.explode = (point, by) => blasts.push([point.toArray(), by]);
    const message = { t: 'opinspirius', mode: 'boom', by: 'guest-a', id: 4, p: [10, 5, 7] };
    spell.receive({ ...message, from: 'guest-a' }, net);
    assert.deepEqual(blasts, []);
    spell.receive({ ...message, from: 'H' }, net);
    spell.receive({ ...message, from: 'H' }, net);
    assert.deepEqual(blasts, [[[10, 5, 7], 'guest-a']]);
});

test('an Opushka resident who reaches a wounded neighbour slows the bleeding', () => {
    const victim = { hp: 20, pos: new Vector3(), rig: {}, profile: { role: 'resident' } };
    const helper = { pos: new Vector3(1.1, 0, 0), rig: {}, profile: { role: 'resident' } };
    const calls = [];
    const town = {
        people: [victim, helper], say: who => calls.push(who),
        hit: (who, hp) => { who.hp -= hp; },
    };
    const wounds = new OpushkaWounds({
        me: {}, api: { village: () => town, remotes: () => new Map() },
        _worldHit: () => null, smoke: { spawn: () => {} },
    });
    wounds.wound(victim, new Vector3(0, 1, 0), 'knight');
    for (let i = 0; i < 81; i++) wounds.update(.025);
    assert.equal(victim.hp, 19);
    assert.equal(helper.rescueTarget, victim);
    assert.deepEqual(calls, [helper]);
    assert.ok(wounds.stop(victim));
    assert.equal(helper.rescueTarget, null);
});

test('Brainrot recognizes the host as a humanoid target when judging a guest cast', () => {
    const host = { kind: 'me', c: new Vector3(0, 1, 4) };
    const animal = { kind: 'pig', i: 0, c: new Vector3(0, 1, 8) };
    const brainrot = new OpushkaBrainrot({
        api: { scene: new Scene() }, _myId: () => 'H',
        _targets: () => [host, animal], _worldHit: () => null,
    });
    const from = new Vector3(0, 1, 0), look = new Vector3(0, 0, 1);
    assert.equal(brainrot.target(from, look, 'guest'), host);
    assert.equal(brainrot.target(from, look, 'H'), animal);
});

test('Brainrot Maxima picks up to eight visible nearby animals and skips humanoids and allies', () => {
    const animals = Array.from({length: 12}, (_, i) => ({ kind: 'pig', i, c: new Vector3(0, 1, 4 + i) }));
    const resident = { kind: 'resident', id: 'resident', c: new Vector3(0, 1, 2) };
    const brainrot = new OpushkaBrainrot({
        api: { scene: new Scene() }, _myId: () => 'H',
        _targets: () => [resident, ...animals], _worldHit: (from, to) => to === animals[1].c,
    });
    brainrot.followers.set(0, { by: 'H' });
    const found = brainrot.targets(new Vector3(0, 1, 0), new Vector3(0, 0, 1), 'H', true);
    assert.deepEqual(found.map(a => a.i), [2, 3, 4, 5, 6, 7, 8, 9]);
});
