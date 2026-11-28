import test from 'node:test';
import assert from 'node:assert/strict';
import { CylinderGeometry, Scene, Vector3 } from 'three';
import { OpushkaSpells, SPELLS } from '../../special/opushka-spells.js';
import { OpushkaInventory } from '../../special/opushka-inventory.js';
import { OpushkaWhirl } from '../../special/opushka-whirl.js';
import { pressSurface } from '../../special/opushka-drawdown.js';
import { OpushkaFlasks } from '../../special/opushka-flasks.js';

const landscape = {
    groundH: () => -5,
    waterAt: () => 2,
    trees: () => [],
    rocks: () => [],
};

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
