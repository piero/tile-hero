import { describe, expect, it } from 'vitest';
import { countTiles, tilesForPieces } from './count';
import { borderRegion, findAlcoves } from './alcoves';
import { drawingExtender, findRepeat } from './extend';
import { borderBand, distToSegment, intersection, multiArea, pointInMulti, pointInRing, rectRing, ringArea } from './geometry';
import { cellsIn } from './grid';
import { computeLayout, toTileFrame, type PlacedCell } from './layout';
import { motifsFor, motifTile } from './motifs';
import { surfaceFrame, toWorld } from './space';
import { canReplace, replaceTile, defaultProject, libraryFile, mergeTiles, readLibrary, newGrid, newRoom, newTile, newZone, normalizeProject, tileArea, type Grid, type Tile } from './model';
import { addVariant, removeVariant, renameSurfaces, switchVariant, withVariant } from './variants';
import { interiorAngles, lShapePoints, ringOf, setInteriorAngle, setSideLength, sideLengths, surfaces, syncWalls } from './rooms';

const settings = { waste: 0, reuseOffcuts: true };

function floorLayout(w: number, h: number, tile: Tile, grid: Partial<Grid> = {}) {
  const room = newRoom('r', w, h);
  room.floor.zones.push(newZone('z', { kind: 'all' }, tile));
  Object.assign(room.floor.zones[0].grid, { grout: 0, ...grid });
  return { room, layout: computeLayout(surfaces(room)[0], [tile]) };
}

describe('geometry', () => {
  it('measures a border band with mitred inner corners', () => {
    expect(multiArea(borderBand(rectRing(0, 0, 100, 100), 10))).toBeCloseTo(100 * 100 - 80 * 80);
    // L shape 200×200 less a 100×100 corner: inner ring of the band is an L offset by 10.
    const L = ringOf(lShapePoints(200, 200));
    const inner = 180 * 80 + 80 * 100; // 180×80 bottom strip + 80×100 left column
    expect(multiArea(borderBand(L, 10))).toBeCloseTo(ringArea(L) - inner);
  });
});

describe('alcoves', () => {
  // 400×300, with a tapered alcove 40 deep at the bottom (mouth 100–200) and a square one,
  // 60 deep, at the end of the bottom wall (300–400).
  const room: [number, number][] = [[0, 0], [100, 0], [120, -40], [180, -40], [200, 0], [300, 0], [300, -60], [400, -60], [400, 300], [0, 300]];
  const main = 400 * 300;

  it('finds the recesses, and not the parts of a plain or L-shaped room', () => {
    for (const r of [room, [...room].reverse()]) expect(new Set(findAlcoves(r).map((a) => Math.round(a.depth)))).toEqual(new Set([40, 60]));
    expect(findAlcoves(rectRing(0, 0, 400, 300))).toEqual([]);
    expect(findAlcoves(ringOf(lShapePoints(400, 300)))).toEqual([]);
  });

  it('fills them up to a depth, running straight across their mouths', () => {
    const inner = 360 * 260;
    const square = 100 * 60;
    expect(multiArea(borderRegion(room, 20, 60))).toBeCloseTo(main + 80 * 40 + square - inner);
    // The shallow one only: the border follows the walls of the other.
    const follows = multiArea(borderRegion(room, 20, 40));
    expect(follows).toBeCloseTo(main + 80 * 40 + square - inner - 60 * 60);
    expect(borderRegion(room, 20, 10)).toEqual(borderBand(room, 20));
  });

  it('keeps the whole border in rooms with alcoves of any shape', () => {
    let seed = 1;
    const rnd = (a: number, b: number) => a + (b - a) * ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const tenth = (v: number) => Math.round(v * 10) / 10;
    for (let k = 0; k < 400; k++) {
      const n = (a: number, b: number) => (k % 2 ? tenth(rnd(a, b)) : rnd(a, b));
      const [x1, x2] = [n(40, 70), n(220, 260)];
      const recess = (x: number): [number, number][] => {
        const [w, d, l, r] = [n(70, 110), n(25, 60), n(0, 25), n(0, 25)];
        return [[x, 0], [x + l, -d], [x + w - r, -d], [x + w, 0]];
      };
      const shape: [number, number][] = [[0, 0], ...recess(x1), ...recess(x2), [428, 0], [428, 561], [0, 561]];
      const width = n(10, 24);
      const band = borderBand(shape, width);
      // By sampling: in the border if within its width of a wall (corners are mitred, so
      // points close to the limit are left out).
      for (let q = 0; q < 60; q++) {
        const p: [number, number] = [rnd(0, 428), rnd(-60, 561)];
        if (q < 30) p[1] = rnd(-60, 30);
        if (!pointInRing(p, shape)) continue;
        const near = Math.min(...shape.map((a, i) => distToSegment(p, a, shape[(i + 1) % shape.length])));
        if (near < width - 0.01) expect(pointInMulti(p, band)).toBe(true);
        if (near > width * 1.5) expect(pointInMulti(p, band)).toBe(false);
      }
      expect(multiArea(borderRegion(shape, width, 60))).toBeCloseTo(ringArea(shape) - (428 - 2 * width) * (561 - 2 * width), 0);
    }
  });

  it('leaves no spikes where a wall turns by less than 90°', () => {
    // Nothing of the border is farther than a mitre from the walls.
    const top = Math.max(...borderBand(room, 20).flatMap((p) => p.slice(1).concat([p[0]]).flatMap((r) => r.filter(([x, y]) => x > 60 && x < 240 && y < 150).map(([, y]) => y))));
    expect(top).toBeCloseTo(20);
  });
});

describe('grids', () => {
  function overlapAndDensity(tile: Tile, grid: Grid) {
    const box = { minX: 0, minY: 0, maxX: 300, maxY: 300 };
    const cells = cellsIn(tile, grid, [0, 0], box);
    let overlap = 0;
    for (let a = 0; a < cells.length; a++)
      for (let b = a + 1; b < cells.length; b++) {
        const A = cells[a].bbox;
        const B = cells[b].bbox;
        if (A.maxX <= B.minX || B.maxX <= A.minX || A.maxY <= B.minY || B.maxY <= A.minY) continue;
        overlap += multiArea(intersection([[cells[a].ring]], [[cells[b].ring]]));
      }
    const covered = cells.reduce((s, c) => s + multiArea(intersection([[c.ring]], [[rectRing(0, 0, 300, 300)]])), 0);
    return { overlap, coverage: covered / (300 * 300) };
  }

  it('lays herringbone without overlaps, covering the plane', () => {
    const tile = newTile({ shape: 'rect', width: 40, height: 10 });
    const r = overlapAndDensity(tile, { ...newGrid(tile), pattern: 'herringbone', grout: 0, rotation: 17 });
    expect(r.overlap).toBeLessThan(1e-6);
    expect(r.coverage).toBeCloseTo(1, 6);
  });

  it('lays hexagons without overlaps, leaving room for the joints', () => {
    const tile = newTile({ shape: 'hex', width: 10 });
    const g = 0.5;
    const r = overlapAndDensity(tile, { ...newGrid(tile), grout: g });
    expect(r.overlap).toBeLessThan(1e-6);
    const s = tile.width;
    const ratio = tileArea(tile) / ((Math.sqrt(3) * s + g) ** 2 * (Math.sqrt(3) / 2));
    expect(r.coverage).toBeCloseTo(ratio, 2);
  });

  it('keeps cell keys when the grid moves', () => {
    const tile = newTile({ shape: 'square', width: 30 });
    const box = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
    const a = cellsIn(tile, newGrid(tile), [0, 0], box).find((c) => c.key === '1,1,0')!;
    const b = cellsIn(tile, { ...newGrid(tile), originX: 5 }, [0, 0], box).find((c) => c.key === '1,1,0')!;
    expect(b.center[0] - a.center[0]).toBeCloseTo(5);
  });
});

describe('layout and count', () => {
  const tile = newTile({ shape: 'square', width: 30, perBox: 10 });

  it('lays whole tiles when the room is a multiple of the tile', () => {
    const { layout } = floorLayout(300, 210, tile);
    const cells = layout.zones[0].cells;
    expect(cells.length).toBe(70);
    expect(cells.every((c) => c.full)).toBe(true);
    expect(countTiles([layout], [tile], settings)[0]).toMatchObject({ full: 70, cuts: 0, net: 70, total: 70, boxes: 7 });
  });

  it('cuts at the walls and reuses offcuts', () => {
    const { layout } = floorLayout(310, 200, tile);
    const [c] = countTiles([layout], [tile], settings);
    expect(c.full).toBe(60);
    expect(c.cuts).toBe(17);
    expect(c.area).toBeCloseTo(310 * 200);
    // Ten 30×20 pieces; their 30×10 offcuts take the six 10×30 and the 10×20 piece.
    expect(c.cutTiles).toBe(10);
    expect(countTiles([layout], [tile], { waste: 0, reuseOffcuts: false })[0].net).toBe(77);
    expect(countTiles([layout], [tile], { waste: 10, reuseOffcuts: true })[0].total).toBe(77);
  });

  it('takes two strips from one tile, one from each side', () => {
    const strip = (x0: number) => ({ m: [[rectRing(x0, -15, 10, 30)]], area: 300 });
    expect(tilesForPieces(tile, [strip(-15), strip(-15), strip(-15)], true)).toBe(1);
  });

  it('leaves out holes and puts upper zones over lower ones', () => {
    const room = newRoom('r', 300, 300);
    room.floor.zones.push(newZone('centro', { kind: 'all' }, tile));
    room.floor.zones[0].grid.grout = 0;
    room.floor.holes.push({ id: 'h', name: 'piatto doccia', x: 0, y: 0, w: 90, h: 90 });
    const border = newZone('bordo', { kind: 'border', width: 30 }, tile);
    border.grid.grout = 0;
    room.floor.zones.push(border);
    const layout = computeLayout(surfaces(room)[0], [tile]);
    expect(layout.area).toBeCloseTo(300 * 300 - 90 * 90);
    expect(layout.zones[1].area).toBeCloseTo(300 * 300 - 240 * 240 - 2 * 60 * 30 - 30 * 30);
    expect(layout.zones[0].area + layout.zones[1].area).toBeCloseTo(layout.area);
  });

  describe('a border laid along the walls', () => {
    const square = newTile({ shape: 'square', width: 20 });
    const border = (w: number, h: number, width: number, grout = 0, room = newRoom('r', w, h)) => {
      const z = newZone('bordo', { kind: 'border', width }, square);
      z.grid.grout = grout;
      room.floor.zones.push(z);
      return computeLayout(surfaces(room)[0], [square]).zones[0];
    };
    // Extent of a cell's laid part along the wall and across it, in the tile's frame.
    const size = (c: PlacedCell) => {
      const pts = toTileFrame(c).flat(2);
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    };

    it('has whole rows across it on every side, and whole corners', () => {
      const zl = border(571, 471, 20);
      expect(zl.area).toBeCloseTo(571 * 471 - 531 * 431);
      expect(zl.cells.reduce((a, c) => a + c.area, 0)).toBeCloseTo(zl.area);
      // Every piece is 20 across the border: cuts only along the walls.
      for (const c of zl.cells) expect(size(c)[1]).toBeCloseTo(20);
      for (const [x, y] of [[10, 10], [561, 10], [561, 461], [10, 461]])
        expect(zl.cells.find((c) => pointInRing([x, y], c.ring))?.full).toBe(true);
    });

    it('centres the tiles between the corners, so the cuts of a wall are the same', () => {
      const zl = border(571, 471, 20);
      // Bottom wall: 531 cm between the corners. A tile on the middle leaves 15.5 cm cuts, a joint 5.5 cm ones.
      const bottom = zl.cells.filter((c) => c.center[1] < 20 && c.center[0] > 20 && c.center[0] < 551);
      expect(bottom.filter((c) => c.full).length).toBe(25);
      const cuts = bottom.filter((c) => !c.full).map((c) => size(c)[0]);
      expect(cuts.length).toBe(2);
      expect(cuts[0]).toBeCloseTo(15.5);
      expect(cuts[1]).toBeCloseTo(15.5);
    });

    it('lays two rows with joints, whole across', () => {
      const zl = border(300, 250, 2 * 20.2, 0.2);
      for (const c of zl.cells) expect(size(c)[1]).toBeCloseTo(20);
    });

    it('turns with the walls of a room that is not square to the axes', () => {
      const room = newRoom('r', 200, 200);
      // A trapezoid: the right wall leans.
      room.points[2].x = 260;
      const zl = border(0, 0, 20, 0, room);
      const right = zl.cells.filter((c) => c.full && c.center[0] > 200 && c.center[1] > 40 && c.center[1] < 160);
      expect(right.length).toBeGreaterThan(0);
      for (const c of right) expect(Math.abs(c.angle % (Math.PI / 2))).toBeGreaterThan(0.1);
    });
  });

  it('starts with an empty grid until cells are painted', () => {
    const { room } = floorLayout(90, 90, tile);
    const z = room.floor.zones[0];
    z.fill = '';
    z.paint = { '0,0,0': tile.id };
    const layout = computeLayout(surfaces(room)[0], [tile]);
    expect(layout.zones[0].cells.length).toBe(9);
    expect(countTiles([layout], [tile], settings).map((c) => c.full)).toEqual([1]);
  });

  it('lets the zones below a hidden zone cover its area', () => {
    const room = newRoom('r', 300, 300);
    room.floor.zones.push(newZone('centro', { kind: 'all' }, tile), newZone('bordo', { kind: 'border', width: 30 }, tile));
    const border = room.floor.zones[1];
    const shown = computeLayout(surfaces(room)[0], [tile], new Set([border.id]));
    expect(shown.zones[0].area).toBeCloseTo(300 * 300);
    expect(shown.zones[1].cells.length).toBe(0);
    expect(shown.zones[1].area).toBeCloseTo(300 * 300 - 240 * 240); // still known, to draw its outline
    expect(computeLayout(surfaces(room)[0], [tile]).zones[0].area).toBeCloseTo(240 * 240);
  });

  it('honours painted cells, including empty ones', () => {
    const other = newTile({ shape: 'square', width: 30, color: '#000' });
    const hex = newTile({ shape: 'hex', width: 10 });
    const { room } = floorLayout(90, 90, tile);
    room.floor.zones[0].paint = { '0,0,0': other.id, '1,0,0': '', '2,0,0': hex.id };
    const layout = computeLayout(surfaces(room)[0], [tile, other, hex]);
    const ids = Object.fromEntries(layout.zones[0].cells.map((c) => [c.key, c.tileId]));
    expect(ids['0,0,0']).toBe(other.id);
    expect(ids['1,0,0']).toBe('');
    expect(ids['2,0,0']).toBe(tile.id); // a hexagon does not fit a square cell
    const counts = countTiles([layout], [tile, other, hex], settings);
    expect(counts.map((c) => c.full)).toEqual([7, 1]);
  });
});

describe('continuing a drawing when the grid moves', () => {
  const [p, q] = ['p', 'q'].map((id) => newTile({ id, shape: 'hex', width: 10 }));
  const [s, u] = ['s', 'u'].map((id) => newTile({ id, shape: 'square', width: 10 }));
  type Draw = (i: number, j: number) => string;

  /** A zone painted by hand over what is in view, with nothing beyond. */
  function drawn(tiles: Tile[], draw: Draw) {
    const room = newRoom('r', 200, 200);
    const z = newZone('z', { kind: 'all' }, tiles[0]);
    room.floor.zones.push(z);
    z.fill = '';
    z.grid.grout = 0;
    const layout = () => computeLayout(surfaces(room)[0], tiles);
    for (const c of layout().zones[0].cells) {
      const [i, j] = c.key.split(',').map(Number);
      z.paint[c.key] = draw(i, j);
    }
    const start = () => drawingExtender(z, tiles[0], layout().zones[0].cells);
    const box = { minX: 0, minY: 0, maxX: 200, maxY: 200 };
    const move = (extend: ReturnType<typeof start>, x: number, y: number) => {
      z.grid.originX = x;
      z.grid.originY = y;
      extend([0, 0], box);
    };
    const wrong = (d: Draw) =>
      layout().zones[0].cells.filter((c) => {
        const [i, j] = c.key.split(',').map(Number);
        return c.tileId !== d(i, j);
      }).length;
    return { z, start, move, wrong, layout };
  }
  const mod = (a: number, n: number) => ((a % n) + n) % n;
  // The pattern of hexagons repeats every 4 cells along a row and every 4 rows.
  const hexes: Draw = (i, j) => (mod(j, 2) ? (mod(i + (j - 1) / 2, 2) ? 'p' : 'q') : mod(i + j / 2 + j, 4) < 2 ? 'p' : 'q');
  const checks: Draw = (i, j) => (mod(i + j, 2) ? 's' : 'u');

  it('repeats patterns of hexagons and squares, also far from where they were drawn', () => {
    for (const [tiles, draw] of [[[p, q], hexes], [[s, u], checks]] as [Tile[], Draw][]) {
      const d = drawn(tiles, draw);
      d.move(d.start(), 37, -52);
      expect(d.wrong(draw)).toBe(0);
      d.move(d.start(), 500, 300);
      expect(d.wrong(draw)).toBe(0);
    }
  });

  it('ignores details added by hand, and keeps them', () => {
    const detail: Draw = (i, j) => (i === 5 && j === 5 ? 'u' : checks(i, j) === 'u' && i === 8 && j === 4 ? 's' : checks(i, j));
    const odd: Draw = (i, j) => (i === 6 && j === 5 ? 'u' : detail(i, j));
    const d = drawn([s, u], odd);
    d.move(d.start(), 33, 41);
    expect(d.wrong(odd)).toBe(0);
    d.move(d.start(), 300, 0);
    d.move(d.start(), 0, 0);
    expect(d.wrong(odd)).toBe(0);
  });

  it('gives back the same drawing when the same drag returns', () => {
    const d = drawn([s, u], checks);
    const before = { ...d.z.paint };
    const extend = d.start();
    d.move(extend, 40, 40);
    expect(Object.keys(d.z.paint).length).toBeGreaterThan(Object.keys(before).length);
    d.move(extend, 0, 0);
    for (const [k, v] of Object.entries(before)) expect(d.z.paint[k]).toBe(v);
    expect(d.wrong(checks)).toBe(0);
  });

  it('repeats the pattern over gaps left at an edge', () => {
    for (const width of [1, 2, 4]) {
      const gap: Draw = (i, j) => (i < width ? '' : checks(i, j));
      const d = drawn([s, u], gap);
      d.move(d.start(), -45, 0);
      expect(d.wrong(gap)).toBe(0);
    }
  });

  it('repeats cells left empty on purpose, and a pattern along a single row', () => {
    const holes: Draw = (i, j) => (mod(i, 3) === 1 && mod(j, 3) === 1 ? '' : 's');
    const d = drawn([s, u], holes);
    d.move(d.start(), 47, -38);
    expect(d.wrong(holes)).toBe(0);
    const row = Array.from({ length: 12 }, (_, i) => ({ key: `${i},0,0`, tileId: 'ssu'[i % 3] }));
    const repeat = findRepeat(row);
    expect([12, 13, 14, -1].map((i) => repeat?.(`${i},0,0`))).toEqual(['s', 's', 'u', 'u']);
  });

  it('continues the drawing painted over a motif, not the motif under it', () => {
    const d = drawn([p, q], hexes);
    // As the editor does, cells painted as the motif has them are not kept; the fill's tile
    // is no longer in the zone.
    const motif = { kind: 'flowers', tile: 'p' } as const;
    for (const [k, v] of Object.entries(d.z.paint)) if (motifTile(motif, k) === v) delete d.z.paint[k];
    d.z.motif = motif;
    expect(d.wrong(hexes)).toBe(0);
    d.move(d.start(), 60, -70);
    expect(d.wrong(hexes)).toBe(0);
  });

  it('continues a motif that fades into plain colours, keeping flowers and fade', () => {
    const motif = { kind: 'flowers', tile: 'p' } as const;
    const flowers: Draw = (i, j) => motifTile(motif, `${i},${j},0`) ?? 'q';
    const fade: Draw = (i, j) => (j < 3 ? 'q' : j > 8 ? 'p' : flowers(i, j));
    const d = drawn([p, q], fade);
    d.z.motif = motif;
    d.z.fill = 'q';
    for (const [k, v] of Object.entries(d.z.paint)) if (flowers(...(k.split(',').map(Number) as [number, number])) === v) delete d.z.paint[k];
    expect(findRepeat(d.layout().zones[0].cells)).toBeUndefined();
    const start = { ...d.z.paint };
    for (const y of [45, -45]) {
      d.z.paint = { ...start };
      d.z.extended = [];
      d.move(d.start(), 0, y);
      expect(d.wrong(fade)).toBe(0);
      d.z.grid.originY = 0;
    }
  });

  it('continues a drawing that does not repeat with the nearest tile', () => {
    const disc: Draw = (i, j) => ((i - 10) ** 2 + (j - 10) ** 2 < 36 ? 'u' : 's');
    const d = drawn([s, u], disc);
    expect(findRepeat(d.layout().zones[0].cells)).toBeUndefined();
    d.move(d.start(), 50, 50);
    expect(d.wrong(disc)).toBe(0);
  });
});

describe('replacing a tile of a zone', () => {
  const hex = (id: string, width = 10) => newTile({ id, shape: 'hex', width });
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id) => hex(id));
  const big = hex('big', 15);
  const square = newTile({ id: 'sq', shape: 'square', width: 10 });
  const all = [a, b, c, d, big, square];

  it('takes its place in the palette, grid, fill, motif and cells, and nowhere else', () => {
    const z = newZone('z', { kind: 'all' }, a);
    z.tiles = ['a', 'b', 'c'];
    z.motif = { kind: 'flowersCentre', tile: 'b', centre: 'a' };
    z.paint = { '0,0,0': 'a', '1,0,0': 'b', '2,0,0': '' };
    replaceTile(z, 'a', 'd');
    expect(z.tiles).toEqual(['d', 'b', 'c']);
    expect(z.grid.tileId).toBe('d');
    expect(z.fill).toBe('d');
    expect(z.motif).toEqual({ kind: 'flowersCentre', tile: 'b', centre: 'd' });
    expect(z.paint).toEqual({ '0,0,0': 'd', '1,0,0': 'b', '2,0,0': '' });
  });

  it('offers tiles that fit the others of the zone, or of the same shape for a tile on its own', () => {
    const z = newZone('z', { kind: 'all' }, a);
    z.tiles = ['a', 'b'];
    expect(all.filter((t) => canReplace(z, 'a', t, all)).map((t) => t.id)).toEqual(['c', 'd']);
    z.tiles = ['a'];
    expect(all.filter((t) => canReplace(z, 'a', t, all)).map((t) => t.id)).toEqual(['b', 'c', 'd', 'big']);
  });
});

describe('rooms', () => {
  it('edits sides and angles, closing with the last side', () => {
    const room = newRoom('r', 400, 300);
    setSideLength(room.points, 0, 500);
    expect(sideLengths(room.points).map(Math.round)).toEqual([500, 300, 500, 300]);
    setInteriorAngle(room.points, 1, 120);
    expect(interiorAngles(room.points)[1]).toBeCloseTo(120);
    expect(sideLengths(room.points)[1]).toBeCloseTo(300);
  });

  it('keeps one wall per side', () => {
    const room = newRoom('r', 400, 300);
    const first = room.walls[0];
    room.points.splice(2, 0, { id: 'new', x: 450, y: 150 });
    syncWalls(room);
    expect(room.walls.length).toBe(5);
    expect(room.walls[0]).toBe(first);
    expect(surfaces(room)[1].outline).toEqual(rectRing(0, 0, 400, 120));
  });
});

describe('room sides', () => {
  it('keeps the angles of an L shape when a side changes', () => {
    const pts = lShapePoints(200, 200);
    setSideLength(pts, 0, 300);
    expect(interiorAngles(pts).map(Math.round)).toEqual([90, 90, 90, 270, 90, 90]);
    expect(sideLengths(pts).map(Math.round)).toEqual([300, 100, 200, 100, 100, 200]);
    setSideLength(pts, 5, 250); // the closing side
    expect(sideLengths(pts).map(Math.round)).toEqual([300, 150, 200, 100, 100, 250]);
  });
});

describe('motifs', () => {
  it('lays flowers: a ring of petals round each centre, rings apart, half and half', () => {
    const petal = newTile({ shape: 'hex', width: 10, color: '#aaa' });
    const ground = newTile({ shape: 'hex', width: 10, color: '#246' });
    const room = newRoom('r', 600, 600);
    const z = newZone('centro', { kind: 'all' }, ground);
    z.tiles.push(petal.id);
    z.motif = { kind: 'flowers', tile: petal.id };
    room.floor.zones.push(z);
    const cells = computeLayout(surfaces(room)[0], [petal, ground]).zones[0].cells;
    const tileOf = new Map(cells.map((c) => [c.key.split(',').slice(0, 2).join(','), c.tileId]));
    const at = (i: number, j: number) => tileOf.get(`${i},${j}`);
    const ring: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];
    // A centre, its six petals, and the next centres along the lattice.
    for (const [ci, cj] of [[10, 10], [16, 10], [12, 12]]) {
      expect(at(ci, cj)).toBe(ground.id);
      for (const [di, dj] of ring) expect(at(ci + di, cj + dj)).toBe(petal.id);
    }
    const whole = cells.filter((c) => c.full);
    const petals = whole.filter((c) => c.tileId === petal.id).length;
    expect(petals / whole.length).toBeCloseTo(0.5, 1);
    // Painting by hand wins over the motif.
    z.paint = { '13,10,0': ground.id };
    const again = computeLayout(surfaces(room)[0], [petal, ground]).zones[0].cells;
    expect(again.find((c) => c.key === '13,10,0')!.tileId).toBe(ground.id);
  });

  it('gives the flowers a centre of a third colour', () => {
    const petal = newTile({ shape: 'hex', width: 10, color: '#aaa' });
    const ground = newTile({ shape: 'hex', width: 10, color: '#246' });
    const middle = newTile({ shape: 'hex', width: 10, color: '#a33' });
    const room = newRoom('r', 600, 600);
    const z = newZone('centro', { kind: 'all' }, ground);
    z.tiles.push(petal.id, middle.id);
    z.motif = { kind: 'flowersCentre', tile: petal.id, centre: middle.id };
    room.floor.zones.push(z);
    const cells = computeLayout(surfaces(room)[0], [petal, ground, middle]).zones[0].cells;
    const at = new Map(cells.map((c) => [c.key.split(',').slice(0, 2).join(','), c.tileId]));
    expect(at.get('10,10')).toBe(middle.id);
    expect(at.get('11,10')).toBe(petal.id);
    expect(at.get('13,10')).toBe(ground.id);
    expect(motifsFor('hex', 2)).toEqual(['flowers']);
    expect(motifsFor('hex', 3)).toEqual(['flowers', 'flowersCentre']);
  });
});

describe('space', () => {
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const close = (a: number[], b: number[]) => a.forEach((x, k) => expect(x).toBeCloseTo(b[k]));

  for (const clockwise of [false, true]) {
    it(`puts every wall on its side, facing in (${clockwise ? 'clockwise' : 'counter-clockwise'} outline)`, () => {
      const room = newRoom('r', 400, 300);
      if (clockwise) room.points.reverse();
      syncWalls(room);
      const centre = [200, 0, -150];
      for (const s of surfaces(room).filter((x) => x.kind === 'wall')) {
        const f = surfaceFrame(room, s);
        close(cross(f.u, f.v), f.n);
        const len = s.outline[1][0];
        // Both ends on the floor, on the room's outline.
        const ends = [toWorld(f, [0, 0]), toWorld(f, [len, 0])];
        for (const e of ends) expect(room.points.some((p) => Math.abs(p.x - e[0]) < 1e-9 && Math.abs(-p.y - e[2]) < 1e-9)).toBe(true);
        // The normal points to the middle of the room.
        const mid = toWorld(f, [len / 2, 0]);
        expect(f.n[0] * (centre[0] - mid[0]) + f.n[2] * (centre[2] - mid[2])).toBeGreaterThan(0);
        // Seen from the middle, x runs left to right: (n × u) points up... u is to the right of -n.
        close(cross([-f.n[0], -f.n[1], -f.n[2]], f.u), [0, -1, 0]);
      }
    });
  }
});

describe('variants', () => {
  const tile = newTile({ width: 30, height: 30 });

  it('keeps each variant tiling apart, and the shape shared', () => {
    const room = newRoom('r', 300, 300);
    room.floor.enabled = true;
    room.floor.zones.push(newZone('A', { kind: 'all' }, tile));
    const a = room.variant;
    const b = addVariant(room, true);
    expect(room.variant).toBe(b.id);
    expect(room.floor.zones).toHaveLength(1);
    expect(room.floor.zones[0].id).not.toBe(room.variants[0].tiling[room.floor.id].zones[0].id);
    room.floor.zones.push(newZone('B', { kind: 'border', width: 30 }, tile));
    room.walls[0].enabled = true;
    room.points[1].x = 400;

    expect(withVariant(room, a).floor.zones).toHaveLength(1);
    expect(withVariant(room, a).walls[0].enabled).toBe(false);
    expect(withVariant(room, a).points[1].x).toBe(400);
    expect(room.floor.zones).toHaveLength(2);

    switchVariant(room, a);
    expect(room.floor.zones.map((z) => z.name)).toEqual(['A']);
    expect(room.walls[0].enabled).toBe(false);
    switchVariant(room, b.id);
    expect(room.floor.zones.map((z) => z.name)).toEqual(['A', 'B']);

    removeVariant(room, b.id);
    expect(room.variants).toHaveLength(1);
    expect(room.floor.zones.map((z) => z.name)).toEqual(['A']);
  });

  it('starts an empty variant, and follows a copy of the room', () => {
    const room = newRoom('r', 300, 300);
    room.floor.enabled = true;
    room.floor.zones.push(newZone('A', { kind: 'all' }, tile));
    addVariant(room, false);
    expect(room.floor.enabled).toBe(false);
    expect(room.floor.zones).toHaveLength(0);
    const ids = new Map([[room.floor.id, 'new-floor']]);
    renameSurfaces(room, ids);
    room.floor.id = 'new-floor';
    switchVariant(room, room.variants[0].id);
    expect(room.floor.zones.map((z) => z.name)).toEqual(['A']);
  });

  it('gives older projects one variant', () => {
    const room = newRoom('r', 300, 300) as Partial<ReturnType<typeof newRoom>>;
    delete room.variants;
    delete room.variant;
    const p = normalizeProject({ tiles: [], rooms: [room] });
    expect(p.rooms[0].variants).toHaveLength(1);
    expect(p.rooms[0].variant).toBe(p.rooms[0].variants[0].id);
  });
});

describe('example project', () => {
  it('tiles every surface it enables, in every variant, with every tile of the library', () => {
    const p = defaultProject();
    const used = new Set<string>();
    for (const room of p.rooms)
      for (const v of room.variants)
        for (const s of surfaces(withVariant(room, v.id))) {
          if (!s.surface.enabled) continue;
          const counts = countTiles([computeLayout(s, p.tiles)], p.tiles, p.settings);
          expect(counts.length).toBeGreaterThan(0);
          for (const c of counts) used.add(c.tile.id);
        }
    expect([...used].sort()).toEqual(p.tiles.map((t) => t.id).sort());
    expect(JSON.parse(JSON.stringify(normalizeProject(JSON.parse(JSON.stringify(p)))))).toEqual(JSON.parse(JSON.stringify(p)));
  });
});

describe('holes', () => {
  it('older projects get a kind for each hole: obstacles on the floor, doors at the foot of a wall', () => {
    const room = newRoom('R', 300, 200);
    room.floor.holes.push({ id: 'a', name: 'Tray', x: 0, y: 0, w: 80, h: 80 } as never);
    room.walls[0].holes.push({ id: 'b', name: 'D', x: 10, y: 0, w: 80, h: 200 } as never, { id: 'c', name: 'W', x: 150, y: 90, w: 80, h: 60 } as never);
    const r = normalizeProject({ tiles: [], rooms: [room] }).rooms[0];
    expect(r.floor.holes[0].kind).toBe('obstacle');
    expect(r.walls[0].holes.map((h) => h.kind)).toEqual(['door', 'window']);
  });
});

describe('tile library files', () => {
  it('adds new tiles, updates those from the same library and leaves out identical ones', () => {
    const p = defaultProject();
    const lib = readLibrary(JSON.parse(JSON.stringify(libraryFile(p.tiles))));
    lib[0].color = '#123456';
    lib.push(newTile({ name: 'Brand new' }));
    lib.push({ ...p.tiles[1], id: 'other-id' });
    const into = defaultProject().tiles.concat(p.tiles.slice(0, 3).map((t) => ({ ...t })));
    const before = into.length;
    expect(mergeTiles(into, lib)).toEqual({ added: 1, updated: 1, same: lib.length - 2 });
    expect(into.length).toBe(before + 1);
    expect(into.find((t) => t.id === p.tiles[0].id)!.color).toBe('#123456');
  });

  it('reads the tiles of a project too, and refuses anything else', () => {
    const p = defaultProject();
    expect(readLibrary(JSON.parse(JSON.stringify(p))).map((t) => t.id)).toEqual(p.tiles.map((t) => t.id));
    expect(() => readLibrary({ hello: 1 })).toThrow();
  });
});
