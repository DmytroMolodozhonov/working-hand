import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { crackNodes, QuakeFx } from '../../src/fx/QuakeFx.js';
import { OpushkaQuake, quakeStrip } from '../../special/opushka-quake.js';

function rng(seed) { let s = seed; return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; }

test('the crack runs the whole length, opens narrow, widens, thins to a hairline at its tip and stays near its line', () => {
    const n = crackNodes(rng(7), 20, 0.9, 0.5);
    assert.ok(n.length >= 20);
    assert.ok(n[0].w < n[8].w, 'narrow at the foot');
    assert.ok(n.at(-1).w < n[8].w * 0.6, 'a hairline at the tip');
    for (let i = 1; i < n.length; i++) assert.ok(n[i].d > n[i - 1].d, 'nodes go forward');
    assert.ok(n.every((q) => Math.abs(q.lat) < 4), 'it wanders but does not leave its line');
    assert.ok(n.every((q) => q.w > 0));
});
test('two cracks are not the same crack', () => {
    const a = crackNodes(rng(1), 20, 0.9, 0.5), b = crackNodes(rng(2), 20, 0.9, 0.5);
    assert.notDeepEqual(a.map((q) => q.lat.toFixed(3)), b.map((q) => q.lat.toFixed(3)));
});

test('the same seed reproduces the wave and its aftershocks follow the edited ground', () => {
    const origin = new Vector3(), direction = new Vector3(1, 0, 0), side = new Vector3(0, 0, 1);
    let ground = 2, aftershocks = 0;
    const fx = new QuakeFx(new Scene(), { smoke: { spawn() {} } }, () => ground);
    const other = new QuakeFx(new Scene(), {}, () => ground);
    assert.deepEqual(fx.build(origin, direction, side, 20, 1, rng(7)), other.build(origin, direction, side, 20, 1, rng(7)));
    fx.onTremor = () => aftershocks++;
    ground = 1;
    fx.followTerrain();
    assert.ok(Math.abs(fx.lines[0].geo.attributes.position.getY(0) - 1.04) < 1e-6);
    fx.update(.016, 4, 64);
    assert.equal(aftershocks, 2);
    fx.dispose();
    other.dispose();
});

test('the host validates the guest origin, attributes the wave and replays duplicate requests', () => {
    const sent = [], starts = [], guestPos = new Vector3(0, 2, 0);
    const quake = new OpushkaQuake({
        api: { groundH: () => 2, waterAt: () => false },
        _bodyOf: () => guestPos,
    }, { Earthquake: { kind: 'quake' } });
    quake.start = data => starts.push(data);
    const net = { isHost: true, send: m => sent.push(m), sendTo: (id, m) => sent.push(m) };
    const data = { id: 1, name: 'Earthquake', origin: [99, 2, 0], dir: [1, 0, 0], seed: 1, by: 'H' };
    quake.message({ from: 'guest', mode: 'ask', data }, net);
    assert.equal(sent.at(-1).mode, 'reject');
    assert.equal(starts.length, 0);
    quake.clock = 2;
    const request = { from: 'guest', mode: 'ask', data: { ...data, id: 2, origin: [0, 2, 0] } };
    quake.message(request, net);
    quake.message(request, net);
    assert.equal(starts.length, 1);
    assert.equal(starts[0].by, 'guest');
    assert.deepEqual(sent.at(-1), sent.at(-2));
});

test('the ground wave only reaches targets inside its forward strip', () => {
    const origin = new Vector3(), direction = new Vector3(1, 0, 0);
    assert.equal(quakeStrip(origin, direction, new Vector3(5, 0, 2), 5, 20, 2.4), true);
    assert.equal(quakeStrip(origin, direction, new Vector3(6, 0, 2), 5, 20, 2.4), false);
    assert.equal(quakeStrip(origin, direction, new Vector3(3, 0, 3), 5, 20, 2.4), false);
    assert.equal(quakeStrip(origin, direction, new Vector3(-1, 0, 0), 5, 20, 2.4), false);
});

test('the guest only accepts Maxima terrain edits from the host', () => {
    const edits = [[11, 3]], applied = [], starts = [], followed = [];
    const quake = new OpushkaQuake({
        api: { applySubsidence: (...args) => { applied.push(args); return true; } },
    }, { EarthquakeMaxima: { kind: 'quake' } });
    quake.start = data => starts.push(data);
    quake.waves.set('H:3', { fx: { followTerrain: () => followed.push(true) } });
    const net = { isClient: true };
    const data = { id: 3, name: 'EarthquakeMaxima', origin: [0, 2, 0], dir: [1, 0, 0], seed: 1, by: 'H' };
    quake.message({ from: 'H', mode: 'start', data }, net);
    quake.message({ from: 'other', mode: 'ground', key: 'H:3', edits, rise: true }, net);
    assert.equal(applied.length, 0);
    quake.message({ from: 'H', mode: 'ground', key: 'H:3', edits, rise: true }, net);
    assert.deepEqual(starts, [data]);
    assert.deepEqual(applied, [[edits, null, 0, undefined, true]]);
    assert.equal(followed.length, 1);
});
