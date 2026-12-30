import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry,
  DoubleSide, Euler, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Shape, ExtrudeGeometry,
  SphereGeometry, TorusGeometry, TubeGeometry, Vector3, type Material,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export type P = [number, number, number]
export type Ring = [number, number, number, number?, number?]
export type Paint = string | number
export const V = (p: P) => new Vector3(...p)
const up = new Vector3(0, 1, 0)
const zero: P = [0, 0, 0]
const unit: P = [1, 1, 1]

/** Per-part indexed geometry with a common material and linear vertex colors. */
export class Model {
  private xyz: number[] = []
  private normals: number[] = []
  private colors: number[] = []
  private triangles: number[] = []

  add(g: BufferGeometry, color: Paint, loc: P = zero, rot: P | Quaternion = zero, size: P = unit) {
    const offset = this.xyz.length / 3
    const c = new Color(color)
    const q = rot instanceof Quaternion ? rot : new Quaternion().setFromEuler(new Euler(...rot))
    g.applyMatrix4(new Matrix4().compose(V(loc), q, V(size)))
    if (!g.getAttribute('normal')) g.computeVertexNormals()
    const pos = g.getAttribute('position'), normal = g.getAttribute('normal'), col = g.getAttribute('color')
    for (let i = 0; i < pos.count; i++) {
      this.xyz.push(pos.getX(i), pos.getY(i), pos.getZ(i))
      this.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i))
      if (col) this.colors.push(c.r * col.getX(i), c.g * col.getY(i), c.b * col.getZ(i))
      else this.colors.push(c.r, c.g, c.b)
    }
    const count = g.index?.count ?? pos.count
    for (let i = 0; i < count; i++) this.triangles.push(offset + (g.index?.getX(i) ?? i))
    return this
  }
  box(center: P, size: P, paint: Paint, radius = 0, rot: P = zero) {
    const g = radius ? new RoundedBoxGeometry(...size, 1, radius) : new BoxGeometry(...size)
    return this.add(g, paint, center, rot)
  }
  oval(center: P, radii: P, paint: Paint, rot: P = zero, steps = 12) {
    return this.add(new SphereGeometry(1, steps, Math.max(6, Math.ceil(steps * 0.65))), paint, center, rot, radii)
  }
  rod(from: P, to: P, bottom: number, paint: Paint, top = bottom, segments = 8, open = false) {
    const a = V(from), b = V(to), dir = b.clone().sub(a)
    const len = dir.length()
    if (len < .00001) return this
    const rot = new Quaternion().setFromUnitVectors(up, dir.normalize())
    return this.add(new CylinderGeometry(top, bottom, len, segments, 1, open), paint, a.lerp(b, 0.5).toArray(), rot)
  }
  tube(points: P[], radius: number, paint: Paint, segments = Math.max(5, points.length * 2), sides = 6, closed = false) {
    const path = new CatmullRomCurve3(points.map(V), closed)
    return this.add(new TubeGeometry(path, segments, radius, sides, closed), paint)
  }
  ring(center: P, major: number, minor: number, paint: Paint, rot: P = zero, scale: P = unit, detail = 18) {
    return this.add(new TorusGeometry(major, minor, 5, detail), paint, center, rot, scale)
  }
  ribbon(points: P[], width: P, paint: Paint) {
    const v: number[] = [], faces: number[] = []
    for (const [i, p] of points.entries()) {
      for (const sign of [-.5, .5]) v.push(p[0] + width[0] * sign, p[1] + width[1] * sign, p[2] + width[2] * sign)
      if (i) { const k = i * 2; faces.push(k - 2, k - 1, k, k, k - 1, k + 1) }
    }
    return this.add(rawGeometry(v, faces), paint)
  }
  plate(points: [number, number][], depth: number, paint: Paint, loc: P = zero, rot: P = zero) {
    const path = new Shape()
    points.forEach(([x, y], i) => { if (i === 0) path.moveTo(x, y); else path.lineTo(x, y) })
    path.closePath()
    const g = new ExtrudeGeometry(path, { depth, bevelSize: .001, bevelThickness: .001, bevelSegments: 1 })
    return this.add(g, paint, loc, rot)
  }
  /** Tapered textile panels. Ring coordinates are y, half-width, half-depth, dx, dz. */
  loft(rings: Ring[], paint: Paint, steps = 16, wrinkling = 0) {
    const v: number[] = [], faces: number[] = [], shade: number[] = []
    for (const [j, [y, rx, rz, cx = 0, cz = 0]] of rings.entries()) {
      for (let i = 0; i < steps; i++) {
        const a = 2 * Math.PI * i / steps
        const fold = Math.sin(a * 6 + y * 13) * .45 + Math.sin(a * 9 - y * 17) * .32 + Math.cos(a * 3 - y * 2) * .23
        const bulge = 1 + fold * wrinkling
        v.push(cx + rx * Math.sin(a) * bulge, y + wrinkling * .054 * Math.sin(a * 3 + j * .77), cz + rz * Math.cos(a) * bulge)
        const seam = j && j + 1 < rings.length && rx < rings[j - 1][1] && rx < rings[j + 1][1]
        const s = (seam ? .67 : 1) + wrinkling * fold
        shade.push(s, s, s)
        const k = j * steps + i, n = j * steps + (i + 1) % steps
        if (j < rings.length - 1) faces.push(k, n, k + steps, k + steps, n, n + steps)
      }
    }
    for (const index of [0, rings.length - 1]) {
      for (let i = 1; i < steps - 1; i++) {
        const base = index * steps
        if (index === 0) faces.push(base, base + i + 1, base + i)
        else faces.push(base, base + i, base + i + 1)
      }
    }
    const geo = rawGeometry(v, faces)
    geo.setAttribute('color', new BufferAttribute(new Float32Array(shade), 3))
    return this.add(geo, paint)
  }
  build() {
    const g = rawGeometry(this.xyz, this.triangles, this.normals)
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.colors), 3))
    return g
  }
  mesh(material: Material) { return new Mesh(this.build(), material) }
}

export function rawGeometry(positions: number[], faces: number[], normals?: number[]) {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  g.setIndex(faces)
  if (normals) g.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3))
  else g.computeVertexNormals()
  return g
}
export function paint(roughness = 0.79, metalness = 0.04) {
  return new MeshStandardMaterial({ vertexColors: true, roughness, metalness, side: DoubleSide })
}

/** Map fine textile creases in object space so they move with each articulated panel. */
export function woven(texture: import('three').Texture, scale = 1.1) {
  const material = paint(.72, .03)
  material.onBeforeCompile = program => {
    program.uniforms.threadMap = { value: texture }
    program.uniforms.weaveScale = { value: scale }
    program.vertexShader = 'varying vec3 fabricPos;\n' + program.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n fabricPos = position;')
    program.fragmentShader = 'varying vec3 fabricPos; uniform sampler2D threadMap; uniform float weaveScale;\n' + program.fragmentShader.replace(
      '#include <color_fragment>', `#include <color_fragment>
        vec2 foldUV = vec2(fabricPos.x+.62*fabricPos.z, fabricPos.y+.43*fabricPos.z)*weaveScale;
        float folds = texture2D(threadMap,foldUV).r;
        diffuseColor.rgb *= clamp(1.+(folds-.814)*3.4,.37,1.54);
        diffuseColor.rgb += max(0.,folds-.85)*.15;`)
  }
  return material
}
