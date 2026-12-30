import {
  Color, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, DoubleSide, Quaternion, Vector3, BufferAttribute, BufferGeometry, type Texture,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { noise, randomSource } from './noise.ts'
import { DEPTH, Ground } from './ground.ts'
import { CROSSINGS, LENGTH } from '../../shared/route.ts'
import { rawGeometry } from './model.ts'
import { dress, type Models, type Part } from './assets.ts'

type Placement = { at: Vector3; turn: Euler; size: Vector3; tone: Color }
const scratch = new Matrix4(), quaternion = new Quaternion()
function batch(part: Part, material: Part['material'], list: Placement[], shadow: boolean) {
  const mesh = new InstancedMesh(part.geometry, material, list.length)
  list.forEach((p, i) => {
    mesh.setMatrixAt(i, scratch.compose(p.at, quaternion.setFromEuler(p.turn), p.size))
    mesh.setColorAt(i, p.tone)
  })
  mesh.castShadow = shadow
  mesh.receiveShadow = true
  mesh.computeBoundingSphere()
  return mesh
}
class Scatter {
  private kinds = new Map<string, Placement[]>()
  put(kind: string, at: Vector3, turn: Euler, size: number | Vector3, tone: Color) {
    const list = this.kinds.get(kind) ?? []
    list.push({ at, turn, size: size instanceof Vector3 ? size : new Vector3(size, size, size), tone })
    this.kinds.set(kind, list)
  }
  build(models: Models['rocks'], material: Part['material'], shadow: (kind: string) => boolean) {
    const g = new Group()
    for (const [kind, list] of this.kinds) g.add(batch(models[kind], material, list, shadow(kind)))
    return g
  }
}

export function debris(g: Ground, models: Models, stone: Texture, frost: Texture) {
  const rng = randomSource(1447)
  const root = new Group()
  const stoneCoat = dress(models.rocks.boulder_a.material, { snow: .82, grain: stone })
  const pebbleCoat = dress(models.rocks.pebble_a.material, { snow: .5, anisotropy: 1 })
  const glacier = dress(models.ice.serac_a.material, { ice: true, grain: frost })
  const abyss = dress(models.ice.serac_a.material, { ice: true, deep: true, grain: frost })
  const boulders = ['boulder_a', 'boulder_b', 'boulder_c', 'slab_a']
  const seracs = ['serac_a', 'serac_b', 'serac_c', 'serac_d']
  const turn = (tilt: number) => new Euler((rng() - .5) * tilt, rng() * Math.PI * 2, (rng() - .5) * tilt)
  for (let block = 0; block < 17; ++block) {
    const group = new Group()
    const start = block === 0 ? -18 : (block - .86) * 120, reach = block === 0 ? 34 : 120
    const big = new Scatter(), small = new Scatter()
    const tone = () => new Color().setHSL(.07 + rng() * .03, .06 + rng() * .1, .5 + rng() * .28).multiplyScalar(1.25)
    // Boulders sit in fields rather than an even sprinkle: one parent, a skirt of broken pieces.
    for (let i = 0, n = block === 0 ? 7 : 6; i < n; i++) {
      const s = Math.min(LENGTH[g.route] + 30, start + rng() * reach), q = g.q(s)
      const side = rng() < .5 ? -1 : 1, span = (g.route === 'free' ? 31 : block === 0 ? 17 : 10) + rng() ** 1.4 * 32
      if (g.gap(q) > .001) continue
      const r = .8 + rng() ** 2 * 2.6, x = g.axis(q) + side * span
      big.put(boulders[Math.floor(rng() * 4)], new Vector3(x, g.terrain(x, q) + r * .12, -q), turn(.5), new Vector3(r * (.8 + rng() * .5), r * (.7 + rng() * .5), r), tone())
      for (let j = 0; j < 7; j++) {
        const a = rng() * 6.3, d = r * (1 + rng() * 1.7), px = x + Math.cos(a) * d, pq = q + Math.sin(a) * d, size = r * (.10 + rng() ** 2 * .42)
        if (g.gap(pq) > .001 || Math.abs(px - g.axis(pq)) < 7) continue
        big.put(size > .55 ? 'stone_a' : rng() < .5 ? 'stone_b' : 'stone_a', new Vector3(px, g.terrain(px, pq) + size * .15, -pq), turn(1.1), size, tone())
      }
    }
    // Above the col the mountain's bones break through: bedded outcrops lined up along the slope.
    if (block >= 8) for (let i = 0; i < 9; i++) {
      const s = Math.min(LENGTH[g.route] - 26, start + (i + rng()) / 9 * reach), q = g.q(s), side = i % 2 ? 1 : -1
      const step = Math.abs(s / LENGTH[g.route] - .885) < .022
      const span = (g.route === 'free' ? 33 : step ? 6.5 : 11) + rng() ** 1.5 * (step ? 7 : 34), long = 3.2 + rng() * 5.4, face = rng() * .5 - .25
      for (let j = 0; j < 5; j++) {
        const size = long * (j ? .34 + rng() * .42 : 1), x = g.axis(q) + side * (span + size * .7 + (rng() - .5) * long * .8), pq = q + (j - 2) * long * .62 + (rng() - .5) * 2
        if (g.gap(pq) > .001 || Math.abs(x - g.axis(pq)) < 5 + size * .9) continue
        const drop = g.terrain(x + side * 2, pq) - g.terrain(x - side * 2, pq)
        big.put(j % 2 ? 'slab_a' : boulders[Math.floor(rng() * 4)], new Vector3(x, g.terrain(x, pq) - size * .2, -pq),
          new Euler((rng() - .5) * .3, face + (rng() - .5) * .7, side * Math.atan(drop / 4) * .5 + (rng() - .5) * .25), new Vector3(size * (.8 + rng() * .4), size * (.55 + rng() * .5), size * (.9 + rng() * .6)), tone().multiplyScalar(.82))
      }
    }
    for (let i = 0, n = block === 0 ? 520 : 150; i < n; i++) {
      const s = Math.min(LENGTH[g.route] + 30, start + rng() * reach), q = g.q(s), side = rng() < .5 ? -1 : 1
      const span = .3 + rng() ** 1.7 * (block === 0 ? 12 : 20), size = (.022 + rng() ** 3.2 * (.05 + span * .035)) * (span < 1.6 ? .5 : 1)
      if (g.gap(q) > .001) continue
      const x = g.axis(q) + side * span
      small.put(rng() < .5 ? 'pebble_a' : 'pebble_b', new Vector3(x, g.terrain(x, q) + size * .12, -q), turn(1.4), size, tone())
    }
    group.add(big.build(models.rocks, stoneCoat, () => true), small.build(models.rocks, pebbleCoat, () => false))
    if (block >= 4 && block <= 10) {
      const ice = new Scatter()
      for (let i = 0; i < 6; i++) {
        const s = start + (i + rng()) / 6 * reach, q = g.q(s), side = i % 2 ? 1 : -1
        const span = (g.route === 'free' ? 32 : 12) + rng() ** 1.3 * 26
        for (let j = 0; j < 3; j++) {
          const x = g.axis(q) + side * (span + j * (2.4 + rng() * 2.6)), qq = q + (rng() - .5) * 9, size = (.55 + rng() * .85) * (j ? .72 : 1.12)
          if (g.gap(qq) > .001 || Math.abs(x - g.axis(qq)) < 8.5 + size * 2) continue
          ice.put(seracs[Math.floor(rng() * 4)], new Vector3(x, g.terrain(x, qq) - .35 * size, -qq), new Euler((rng() - .5) * .16, rng() * 6.28, (rng() - .5) * .16),
            new Vector3(size, size * (.8 + rng() * .5), size), new Color('#ffffff').multiplyScalar(.9 + rng() * .2))
        }
      }
      group.add(ice.build(models.ice, glacier, () => true))
    }
    group.userData.begin = start
    group.userData.end = start + reach
    root.add(group)
  }
  if (g.route !== 'free') for (const t of CROSSINGS[g.route]) {
    const walls = crevasse(g, t * DEPTH, models.ice.ice_wall, abyss)
    // The glacier breaks up around a crevasse: towers crowd both lips and lean toward the gap.
    const field = new Group(), towers = new Scatter(), at = t * DEPTH
    for (const side of [-1, 1]) for (let i = 0; i < 15; i++) {
      const lip = i % 3 ? 1 : -1, x = side * (8.5 + (i % 5) * 6.4 + rng() * 4), q = at + lip * (11 + rng() * (i < 6 ? 9 : 26))
      const size = 1.15 + rng() ** 1.6 * (1.1 + Math.abs(x) * .045), px = g.axis(q) + x
      if (g.gap(q) > .001 || Math.abs(px - g.axis(q)) < 6.5 + size * 1.3) continue
      towers.put(seracs[Math.floor(rng() * 4)], new Vector3(px, g.terrain(px, q) - .3 * size, -q), new Euler(lip * .05 + (rng() - .5) * .14, rng() * 6.28, (rng() - .5) * .16),
        new Vector3(size, size * (.95 + rng() * .8), size), new Color('#ffffff').multiplyScalar(.9 + rng() * .2))
      for (let j = 0; j < 3; j++) {
        const bx = px + (rng() - .5) * size * 6, bq = q + (rng() - .5) * size * 5, s = size * (.12 + rng() * .2)
        if (g.gap(bq) > .001 || Math.abs(bx - g.axis(bq)) < 4) continue
        towers.put(seracs[Math.floor(rng() * 4)], new Vector3(bx, g.terrain(bx, bq) - .2 * s, -bq), turn(1.6), s, new Color('#ffffff'))
      }
    }
    field.add(towers.build(models.ice, glacier, () => true))
    field.userData.begin = field.userData.end = t * LENGTH[g.route]
    root.add(field)
    walls.userData.begin = walls.userData.end = t * LENGTH[g.route]
    root.add(walls)
  }
  return root
}

/** Sculpted panels bent to follow the lip on both sides of the gap. */
function crevasse(g: Ground, q: number, panel: Part, material: Part['material']) {
  const axis = g.axis(q), width = 7, pieces: BufferGeometry[] = []
  // Three tiers step inward as they drop, so the walls close toward the dark.
  for (const tier of [0, 1, 2]) for (const side of [-1, 1]) for (let n = -4; n <= 4; n++) {
    const geo = panel.geometry.clone(), p = geo.getAttribute('position'), normal = geo.getAttribute('normal'), sunk = new Float32Array(p.count)
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) + (n + tier * .37) * width, wobble = .55 * noise(u / 6.5, q + side * 9) * Math.min(1, Math.abs(u) / 5)
      const x = axis + side * u, lip = g.terrain(x, q + side * 8.2)
      // side = +1 is the far wall. It faces back toward the climber (+z).
      const drop = p.getY(i) - tier * 7.4
      sunk[i] = Math.min(1, Math.max(0, -drop) / 22)
      p.setXYZ(i, x, drop + lip - .03, -(q + side * (6.75 + wobble - tier * (1.15 + .7 * noise(u / 4.3, q + tier * 7)))) + side * p.getZ(i))
      normal.setXYZ(i, side * normal.getX(i), normal.getY(i), side * normal.getZ(i))
    }
    geo.setAttribute('sunk', new BufferAttribute(sunk, 1))
    pieces.push(geo)
  }
  // Mirroring x and z together is a half turn, so winding stays correct for both sides.
  const merged = mergeGeometries(pieces)!
  pieces.forEach(p => p.dispose())
  const mesh = new Mesh(merged, material)
  mesh.receiveShadow = true
  return mesh
}

// Individual heel and toe impressions follow the actual surface, including the trail bend.
export function tracks(g: Ground) {
  const rng = randomSource(737)
  const vertices: number[] = [], indices: number[] = []
  const length = LENGTH[g.route]
  for (let s = 17, count = 0; s < length; s += .79 + rng()*.11, count++) {
    const t = g.q(s)
    if (g.gap(t) > .01 || (rng() < .09)) continue
    const side = (count % 2 ? .118 : -.118) + Math.sin(s*.17)*.26 + Math.sin(s*.39)*.07
    const width = .079 + rng()*.019
    for (const [offset, depth] of [[.062,.10],[-.112,.052]]) {
      const first=vertices.length/3
      for(let i=0;i<8;i++) {
        const a=i*Math.PI*.25
        const u=Math.sin(a)*width, v=Math.cos(a)*depth+offset
        const p=g.position(s+v,side+u,.025)
        vertices.push(...p.toArray())
      }
      for(let j=1;j<7;j++)indices.push(first,first+j,first+j+1)
    }
  }
  return new Mesh(rawGeometry(vertices,indices),new MeshBasicMaterial({
    color:'#1b3557',transparent:true,opacity:.34,side:DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
  }))
}

export function visibility(root: Group, s: number, maxRange: number) {
  for(const m of root.children){
    const {begin,end} = m.userData
    m.visible = !Number.isFinite(begin) || (s >= begin-maxRange && s <= end+maxRange)
  }
}
