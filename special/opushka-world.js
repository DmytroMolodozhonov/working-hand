/** The main world's geography, sampled as continuous surfaces for Opushka. */
import { createHeightField } from '../src/world/Terrain.js';
import { SeaIndex } from '../src/world/Sea.js';
import { CAVES, CAVE_CELL, naturalCaveSystem, noise3, systemIn } from '../src/world/CaveSystems.js';
import { hash01, inRuin, RUIN } from '../src/world/Ruin.js';
import { smoothstep } from '../src/core/math.js';

export const WATER_KIND = { NONE: 0, RIVER: 1, LAKE: 2, SEA: 3 };
export const OPUSHKA_SEED = 1337;
export const SHORE_SAND = 3;
const TILE = 20;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const key = (x, z) => x + ',' + z;

export function geography(meadowHeight, seed = OPUSHKA_SEED) {
    // The creative preview places the coast within walking distance of its clearing.
    const sea = new SeaIndex(seed, { x: 0, z: -418 });
    const sample = createHeightField(seed, true, sea, false, true, true, true, true, (x, z, dist, land) => {
        const near = 1 - smoothstep(75, 200, dist);
        if (near === 1) return meadowHeight(x, z);
        const hills = land.height(x, z, dist);
        return Math.max(0.06, hills) * (1 - near) + meadowHeight(x, z) * near;
    });
    return sample;
}

/** Terrain triangles in the main grid go from northwest to southeast. */
export function heightTriangle(array, size, gx, gz) {
    const x = clamp(gx, 0, size - 1.000001), z = clamp(gz, 0, size - 1.000001);
    const i = Math.floor(x), j = Math.floor(z), a = j * size + i;
    const u = x - i, v = z - j;
    const sw = array[a + size], ne = array[a + 1];
    return u + v <= 1
        ? array[a] * (1 - u - v) + ne * u + sw * v
        : array[a + size + 1] * (u + v - 1) + ne * (1 - v) + sw * (1 - u);
}

/** Give eligible shorelines discontinuous sandy stretches. Dry upland and the lake bed
 * are excluded, and the same mask drives both the surface material and Gather. */
export function markShoreSand(sand, heights, water, banks, size, half, step, keepClear) {
    const lakeSand = new Uint8Array(water.length);
    const cells = [];
    for (let k = 0; k < water.length; k++) {
        if (water[k] !== WATER_KIND.LAKE || lakeSand[k]) continue;
        const x = k % size * step - half, z = Math.floor(k / size) * step - half;
        const key = (Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) >>> 0;
        const shore = ((key ^ (key >>> 16)) & 3) === 0 ? 2 : 1;
        cells.length = 0;
        cells.push(k);
        lakeSand[k] = shore;
        for (let i = 0; i < cells.length; i++) {
            const node = cells[i], col = node % size, row = Math.floor(node / size);
            for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
                if (col + dx < 0 || col + dx >= size || row + dz < 0 || row + dz >= size) continue;
                const next = node + dz * size + dx;
                if (water[next] !== WATER_KIND.LAKE || lakeSand[next]) continue;
                lakeSand[next] = shore;
                cells.push(next);
            }
        }
    }
    for (let j = 2; j < size - 2; j++) for (let i = 2; i < size - 2; i++) {
        const k = j * size + i;
        if (water[k] || heights[k] < 0 || heights[k] > 2.4) continue;
        const x = i * step - half, z = j * step - half;
        if (keepClear(x, z)) continue;
        const patch = Math.sin(x * .027 + Math.sin(z * .035) * 1.7) + Math.cos(z * .041 - x * .013) * .65;
        if (patch < -.15) continue;
        let near = 0;
        for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
            if (dx * dx + dz * dz > 5) continue;
            const next = k + dz * size + dx, kind = water[next];
            if (kind !== WATER_KIND.LAKE || lakeSand[next] === 1) near |= 1 << kind;
        }
        if ((banks[k] && (near & ((1 << WATER_KIND.RIVER) | (1 << WATER_KIND.SEA))))
            || ((near & (1 << WATER_KIND.LAKE)) && heights[k] <= .95 && patch > .35)) sand[k] = SHORE_SAND;
    }
}

export class OpushkaCaves {
    constructor(height, blocked, limit, seed = OPUSHKA_SEED) {
        this.height = height;
        this.systems = [];
        this.tiles = new Map();
        const cells = Math.ceil(limit / CAVE_CELL);
        const keep = (x, z) => Math.abs(x) > limit - 10 || Math.abs(z) > limit - 10
            || Math.hypot(x, z) < CAVES.KEEP_SPAWN || blocked(x, z);
        for (let gz = -cells; gz < cells; gz++) for (let gx = -cells; gx < cells; gx++) {
            const cave = naturalCaveSystem(gx, gz, seed, height, keep);
            if (cave) this.systems.push(cave);
        }
        for (const cave of this.systems) {
            for (let iz = Math.floor(cave.z0 / TILE); iz <= Math.floor(cave.z1 / TILE); iz++) {
                for (let ix = Math.floor(cave.x0 / TILE); ix <= Math.floor(cave.x1 / TILE); ix++) {
                    const x = ix * TILE, z = iz * TILE;
                    const part = systemIn(cave, x - 1, z - 1, x + TILE + 1, z + TILE + 1);
                    if (!part.segs.length && !part.chambers.length) continue;
                    const id = key(ix, iz);
                    if (!this.tiles.has(id)) this.tiles.set(id, { x, z, parts: [], low: Infinity, high: -Infinity });
                    const tile = this.tiles.get(id);
                    tile.parts.push(part);
                    tile.open ||= part.segs.some((seg) => !!seg.open);
                    for (const seg of part.segs) {
                        tile.low = Math.min(tile.low, seg.ay - seg.r * 1.75, seg.by - seg.r * 1.75);
                        tile.high = Math.max(tile.high, seg.ay + seg.r * 2.6, seg.by + seg.r * 2.6);
                    }
                    for (const c of part.chambers) {
                        tile.low = Math.min(tile.low, c.F - 2);
                        tile.high = Math.max(tile.high, c.F + c.h + 2);
                    }
                }
            }
        }
    }

    tile(x, z) { return this.tiles.get(key(Math.floor(x / TILE), Math.floor(z / TILE))); }

    rubbleColumn(x,z,tile=this.tile(x,z)) {
        return tile?.rubble?.get(key(2*Math.floor(x/2)+1,2*Math.floor(z/2)+1));
    }

    rubbleTop(x,y,z) {
        const column=this.rubbleColumn(x,z);
        if(column&&y>=column[2]-.5&&y<column[3])return column[3]+.03;
        return null;
    }

    collapse(center,radius,wet) {
        const edge=radius*(1+RUIN.EDGE);
        const bottom=center.y-RUIN.DEEP;
        let changed=false;
        for(let z=2*Math.floor((center.z-edge)/2)+1;z<=center.z+edge;z+=2){
            for(let x=2*Math.floor((center.x-edge)/2)+1;x<=center.x+edge;x+=2){
                const tile=this.tile(x,z);
                if(!tile||!inRuin(x,z,center.x,center.z,radius)||wet(x,z))continue;
                const height=this.height(x,z),low=Math.max(tile.low,bottom),high=Math.min(tile.high,height-1.8);
                let floor=null, aboveSolid=false;
                for(let y=Math.ceil(low*2)/2;y<=high;y+=.5){
                    if(this.density(x,y,z,tile,height)<-.05){
                        if(aboveSolid&&floor===null)floor=y-.45;
                    }else if(floor!==null){
                        const depth=Math.min((y-floor)*.57,.8+hash01(x,0,z,391)*1.9);
                        if(depth>=.75){
                            const previous=this.rubbleColumn(x,z,tile);
                            const cap=Math.min(height-1.1,tile.high,y+depth*.65);
                            const entry=[x,z,previous?.[2]??floor,floor+depth,previous?.[4]??y-.6,cap];
                            (tile.rubble??=new Map()).set(key(x,z),entry);
                            changed=true;
                        }
                        break;
                    }else aboveSolid=true;
                }
            }
        }
        return changed;
    }

    rubbleSnapshot() {
        const out=[];
        for(const tile of this.tiles.values())if(tile.rubble)out.push(...tile.rubble.values());
        return out;
    }

    restoreRubble(entries) {
        if(!Array.isArray(entries))return [];
        const touched=new Set();
        for(const entry of entries||[]){
            if(!Array.isArray(entry)||entry.length!==6||!entry.every(Number.isFinite))continue;
            const [x,z,floor,top,roof,cut]=entry,tile=this.tile(x,z);
            if(!tile||x%2===0||z%2===0||!Number.isInteger(x)||!Number.isInteger(z)||
                floor<tile.low-1||floor>=top||top>roof||roof>=cut||cut>tile.high)continue;
            (tile.rubble??=new Map()).set(key(x,z),entry);
            touched.add(tile);
        }
        return [...touched];
    }

    carveRock(x,y,z) {
        const tile=this.tile(x,z),column=key(x,z);
        if(!tile||!Number.isSafeInteger(x)||!Number.isSafeInteger(y)||!Number.isSafeInteger(z)||
            y<tile.low+.5||y>tile.high-.5||y>this.height(x,z)-1.3)return [];
        const mined=tile.mined??=new Map();
        if(!mined.has(column))mined.set(column,new Set());
        if(mined.get(column).has(y))return [];
        mined.get(column).add(y);
        const affected=new Set([tile]);
        for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
            const neighbor=this.tile(x+dx,z+dz);
            if(neighbor)affected.add(neighbor);
        }
        for(const part of affected)part.minedNearby=true;
        return [...affected];
    }

    minedSnapshot() {
        const saved=[];
        for(const tile of this.tiles.values())for(const [column,layers] of tile.mined||[]){
            const [x,z]=column.split(',').map(Number);
            for(const y of layers)saved.push([x,y,z]);
        }
        return saved;
    }

    carvedDensity(rock,x,y,z,tile) {
        const rx=Math.round(x),ry=Math.round(y),rz=Math.round(z);
        for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
            const bx=rx+dx,bz=rz+dz;
            const near=bx>=tile.x&&bx<tile.x+TILE&&bz>=tile.z&&bz<tile.z+TILE?tile:this.tile(bx,bz);
            const layers=near?.mined?.get(key(bx,bz));
            if(!layers)continue;
            for(let dy=-1;dy<=1;dy++){
                const by=ry+dy;
                if(layers.has(by))rock=Math.min(rock,Math.hypot(x-bx,y-by,z-bz)-.88);
            }
        }
        return rock;
    }

    /** Positive is rock. Its zero surface is used for both the mesh and movement. */
    density(x, y, z, tile = this.tile(x, z), h = this.height(x, z)) {
        const ground = h - y;
        if (!tile || y < tile.low || y > tile.high || ground < 0) return ground;
        let rock = ground;
        for (const part of tile.parts) {
            let rough;
            for (const g of part.segs) {
                const dx = g.bx - g.ax, dz = g.bz - g.az;
                const t = clamp(((x - g.ax) * dx + (z - g.az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
                const u = x - g.ax - t * dx, w = z - g.az - t * dz;
                const d = y - (g.ay + (g.by - g.ay) * t);
                const v = d * (d < 0 ? 1.24 : g.open ? 0.94 : Math.sqrt(CAVES.UP));
                const d2 = u * u + v * v + w * w;
                if (d2 >= (g.r + 0.4) ** 2) continue;
                rough ??= noise3(x * 0.30, y * 0.29, z * 0.30, part.seed) * 0.40;
                const air = g.r + rough - Math.sqrt(d2);
                // Retain a roof except at the open tunnel segments allowed by the shared recipe.
                rock = Math.min(rock, -Math.min(air, g.open ? y - (g.minL ?? -1e6) + 0.95 : ground - 1.8));
            }
            for (const c of part.chambers) {
                if (y < c.F - 1 || y > c.F + c.h) continue;
                const dx = x - c.x, dz = z - c.z;
                const d2 = dx * dx + dz * dz;
                if (d2 > (c.r * (1 + c.w1 + c.w2) + 0.8) ** 2) continue;
                rough ??= noise3(x * 0.30, y * 0.29, z * 0.30, part.seed) * 0.40;
                const a = Math.atan2(dz, dx);
                const wall = c.r * (1 + c.w1 * Math.sin(a * 3 + c.p1) + c.w2 * Math.sin(a * 5 + c.p2));
                const radial = Math.sqrt(d2);
                const floor = c.F + rough * 0.55;
                const roof = c.F + c.h * (0.58 + 0.42 * Math.sqrt(Math.max(0, 1 - (radial / wall) ** 2)));
                rock = Math.min(rock, -Math.min(wall + rough * 2 - radial, y - floor, roof - y, ground - 1.8));
            }
        }
        const rubble=this.rubbleColumn(x,z,tile);
        if(rubble){
            const raised=Math.min(y-rubble[2]+.45,rubble[3]-y);
            const opened=Math.min(y-rubble[4],rubble[5]-y);
            rock=Math.min(Math.max(rock,raised),-opened);
        }
        return tile.minedNearby ? this.carvedDensity(rock,x,y,z,tile) : rock;
    }

    /** Floor below a point in air; separate from the outdoor height used by plants and animals. */
    floor(x, z, y) {
        const h = this.height(x, z), tile = this.tile(x, z);
        if (!tile || y > h + 0.6 && this.density(x, h - 0.15, z, tile, h) >= 0) return h;
        let upper = Math.min(y + 0.1, h + 0.2);
        for (let lower = upper - 0.25; lower >= tile.low - 1; lower -= 0.25) {
            if (this.density(x, lower, z, tile, h) < 0) { upper = lower; continue; }
            let lo = lower, hi = upper;
            for (let i = 0; i < 5; i++) {
                const mid = (lo + hi) / 2;
                if (this.density(x, mid, z, tile, h) >= 0) lo = mid;
                else hi = mid;
            }
            return hi;
        }
        return h;
    }

    canStand(x, y, z, head = 1.7) {
        if (!this.tile(x, z)) return y >= this.height(x, z) - 0.42;
        return this.density(x, y + 0.42, z) <= 0 && this.density(x, y + head, z) <= 0;
    }
}

export const CAVE_TILE = TILE;
