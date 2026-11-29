import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { OpushkaLevitationMaxima } from '../../special/opushka-levitation-maxima.js';

test('a guest keeps aiming upward between network updates', () => {
    const body = new Vector3();
    const spells = {
        api: { liftFloor: () => 0, remotes: () => new Map() },
        _bodyOf: () => body,
        _worldHit: () => null,
    };
    const lift = new OpushkaLevitationMaxima(spells);
    const run = {
        by: 'guest',
        kind: 'group',
        stage: 'hold',
        o: new Vector3(0, 1.5, 0),
        d: new Vector3(0, 0, 1),
        pos: new Vector3(0, 3.4, 8),
        v: new Vector3(),
        offset: { dy: 0, dp: 0 },
        steady: {},
        reach: 8,
        last: 0,
        members: [],
    };
    lift.move(run, 0.05);
    run.d.set(0, 0.6, 0.8);
    for (let i = 0; i < 24; i++) {
        lift.clock += 0.05;
        lift.move(run, 0.05);
    }
    assert.deepEqual(run.d.toArray(), [0, 0.6, 0.8]);
    assert.ok(run.pos.y > 6.5, 'the group followed the new aim');
});

test('a lifted house can clear the ground it was resting on', () => {
    const body = new Vector3();
    const spells = {
        api: { liftFloor: () => 0, remotes: () => new Map() },
        _bodyOf: () => body,
        _worldHit: (from, to, radius) => Math.min(from.y, to.y) < radius ? { kind: 'ground' } : null,
    };
    const lift = new OpushkaLevitationMaxima(spells);
    const run = {
        by: 'host',
        kind: 'house',
        stage: 'hold',
        o: new Vector3(0, 1.5, 0),
        d: new Vector3(0, 0, 1),
        pos: new Vector3(0, -0.35, 8),
        v: new Vector3(),
        offset: { dy: 0, dp: 0 },
        steady: {},
        reach: 8,
        last: 0,
        freed: 0,
        hist: [],
        members: [],
        asset: { radius: 3, model: { position: new Vector3() } },
    };

    lift.move(run, 0.05);
    assert.ok(run.pos.y > -0.35);
    assert.deepEqual(run.asset.model.position.toArray(), run.pos.toArray());
});
