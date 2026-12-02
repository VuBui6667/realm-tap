import * as THREE from "three"
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js"
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js"
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js"
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js"
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js"
import type { GnomeTraits } from "@/lib/gnome-traits"

// A Sats Gnome in three.js: felt and fur with sheen, soft image-based light and shadows, bloom on
// what glows, and a little scene that moves. Everything is drawn from the gnome's traits, the same
// ones its on-chain SVG uses; the few web-only details (iris colour, flowers) come from spare bytes.

// ---- small helpers ----------------------------------------------------------------------------

/** Cheap smooth 3D noise in about [-1, 1] (sum of sines; good enough for fur and felt). */
function noise(x: number, y: number, z: number) {
  return (
    Math.sin(x * 1.7 + Math.sin(y * 2.3)) * 0.5 +
    Math.sin(y * 2.9 + Math.sin(z * 1.9)) * 0.3 +
    Math.sin(z * 3.7 + Math.sin(x * 2.7)) * 0.2
  )
}

/** Pushes each vertex along its normal by amount(position, normal). */
function displace(geo: THREE.BufferGeometry, amount: (p: THREE.Vector3, n: THREE.Vector3) => number) {
  geo.computeVertexNormals()
  const pos = geo.attributes.position
  const nor = geo.attributes.normal
  const p = new THREE.Vector3()
  const n = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i)
    n.fromBufferAttribute(nor, i)
    p.addScaledVector(n, amount(p, n))
    pos.setXYZ(i, p.x, p.y, p.z)
  }
  geo.computeVertexNormals()
  return geo
}

const felt = (color: string, sheen?: string, extra: THREE.MeshPhysicalMaterialParameters = {}) =>
  new THREE.MeshPhysicalMaterial({
    color, roughness: 0.92, sheen: 0.6, sheenRoughness: 0.6,
    sheenColor: new THREE.Color(sheen ?? color).offsetHSL(0, 0, 0.08), ...extra,
  })
const plain = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra })

function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material)
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  parent.add(m)
  return m
}

function radialTexture(inner: string, outer: string) {
  const c = document.createElement("canvas")
  c.width = c.height = 128
  const g = c.getContext("2d")!
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, inner)
  grad.addColorStop(1, outer)
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** A waxing crescent: a disc with a second, offset disc cut out of it, softly lit. */
function crescentTexture() {
  const c = document.createElement("canvas")
  c.width = c.height = 256
  const g = c.getContext("2d")!
  const lit = g.createRadialGradient(100, 120, 10, 128, 128, 96)
  lit.addColorStop(0, "#fffbe6")
  lit.addColorStop(1, "#f3e3a6")
  g.fillStyle = lit
  g.beginPath()
  g.arc(128, 128, 92, 0, Math.PI * 2)
  g.fill()
  g.globalCompositeOperation = "destination-out"
  g.beginPath()
  g.arc(168, 104, 84, 0, Math.PI * 2)
  g.fill()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function skyTexture(top: string, bottom: string) {
  const c = document.createElement("canvas")
  c.width = 4
  c.height = 512
  const g = c.getContext("2d")!
  const grad = g.createLinearGradient(0, 0, 0, 512)
  grad.addColorStop(0, top)
  grad.addColorStop(0.75, bottom)
  grad.addColorStop(1, new THREE.Color(bottom).offsetHSL(0.02, 0.05, 0.14).getStyle())
  g.fillStyle = grad
  g.fillRect(0, 0, 4, 512)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function bitcoinTexture() {
  const c = document.createElement("canvas")
  c.width = c.height = 256
  const g = c.getContext("2d")!
  const grad = g.createRadialGradient(100, 90, 10, 128, 128, 128)
  grad.addColorStop(0, "#ffc46b")
  grad.addColorStop(1, "#f7931a")
  g.fillStyle = grad
  g.beginPath()
  g.arc(128, 128, 126, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = "#ffd89a"
  g.lineWidth = 8
  g.beginPath()
  g.arc(128, 128, 108, 0, Math.PI * 2)
  g.stroke()
  g.fillStyle = "#fff"
  g.font = "bold 160px Arial, sans-serif"
  g.textAlign = "center"
  g.textBaseline = "middle"
  g.fillText("₿", 128, 140)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

// ---- the hat --------------------------------------------------------------------------------

const HAT_H = 1.6
const HAT_R = 0.68

/** Where the hat's axis is at height fraction t (it bends over toward `lean`). */
function hatAxis(t: number, lean: number) {
  const k = t > 0.38 ? (t - 0.38) / 0.62 : 0
  return { x: lean * 0.7 * k * k, y: t * HAT_H - 0.36 * k * k * k }
}

function hatPoint(t: number, a: number, lean: number, out = 0.01) {
  const r = HAT_R * (1 - t) * (1 - 0.08 * Math.sin(t * Math.PI)) + out
  const ax = hatAxis(t, lean)
  return new THREE.Vector3(ax.x + Math.sin(a) * r, ax.y, Math.cos(a) * r)
}

function hatGeometry(lean: number) {
  const radial = 64
  const rings = 56
  const verts: number[] = []
  const idx: number[] = []
  for (let j = 0; j <= rings; j++) {
    const t = j / rings
    const ax = hatAxis(t, lean)
    for (let i = 0; i <= radial; i++) {
      const a = (i / radial) * Math.PI * 2
      const p = hatPoint(t, a, lean, 0)
      // felt: soft lumps and faint vertical creases, fading toward the tip
      const bump = (0.012 * noise(p.x * 6, p.y * 6, p.z * 6) + 0.006 * Math.sin(a * 9 + t * 4)) * (1 - t)
      verts.push(p.x + Math.sin(a) * bump, p.y, p.z + Math.cos(a) * bump)
      void ax
    }
  }
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < radial; i++) {
      const a = j * (radial + 1) + i
      const b = a + radial + 1
      idx.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

function starShape(outer: number, inner: number) {
  const s = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  s.closePath()
  return s
}

function buildHat(t: GnomeTraits) {
  const hat = new THREE.Group()
  const felted = felt(t.hat[0], undefined, { side: THREE.DoubleSide })
  add(hat, hatGeometry(t.lean), felted)
  // rolled brim
  const brim = add(hat, displace(new THREE.TorusGeometry(HAT_R, 0.11, 24, 96), (p) => 0.012 * noise(p.x * 9, p.y * 9, p.z * 9)), felt(t.hat[1], t.hat[0]), 0, 0.03, 0)
  brim.rotation.x = Math.PI / 2
  // fluffy pompom
  const tip = hatPoint(1, 0, t.lean, 0)
  add(hat, displace(new THREE.IcosahedronGeometry(0.14, 5), (p) => 0.012 * noise(p.x * 55, p.y * 55, p.z * 55) + 0.006 * noise(p.x * 120, p.y * 120, p.z * 120)), felt("#e6e4dc", undefined, { roughness: 1 }), tip.x, tip.y, tip.z)

  const white = felt("#e8e6de")
  if (t.hatPattern === "band") {
    for (const tt of [0.26, 0.31]) {
      const ax = hatAxis(tt, t.lean)
      const r = HAT_R * (1 - tt) * (1 - 0.08 * Math.sin(tt * Math.PI)) + 0.012
      const band = add(hat, new THREE.TorusGeometry(r, 0.022, 10, 80), white, ax.x, ax.y, 0)
      band.rotation.x = Math.PI / 2
    }
  } else if (t.hatPattern === "dots") {
    const spots: [number, number][] = [[0.14, -0.55], [0.2, 0.5], [0.32, -0.1], [0.12, 1.1], [0.44, 0.55], [0.4, -0.75], [0.26, 1.6], [0.55, 0]]
    for (const [tt, a] of spots) {
      const p = hatPoint(tt, a, t.lean, 0.0)
      const ax = hatAxis(tt, t.lean)
      const dot = add(hat, new THREE.SphereGeometry(0.05 * (1 - tt * 0.6), 16, 10), white, p.x, p.y, p.z)
      dot.lookAt(new THREE.Vector3(ax.x, p.y, 0).lerp(p, 3))
      dot.scale.z = 0.45
    }
  } else if (t.hatPattern === "star") {
    const p = hatPoint(0.24, 0, t.lean, 0.0)
    const star = add(hat, new THREE.ExtrudeGeometry(starShape(0.13, 0.055), { depth: 0.025, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 2 }),
      new THREE.MeshStandardMaterial({ color: "#d9a845", metalness: 0.8, roughness: 0.38 }), p.x, p.y, p.z - 0.005)
    star.rotation.x = -0.38
  }
  return hat
}

// ---- the held items ----------------------------------------------------------------------------

function mushroomGroup(scale: number, spotSeed = 0) {
  const g = new THREE.Group()
  const lathe = new THREE.LatheGeometry([new THREE.Vector2(0.06, 0), new THREE.Vector2(0.05, 0.1), new THREE.Vector2(0.045, 0.2), new THREE.Vector2(0.055, 0.24)], 24)
  add(g, lathe, plain("#f3e6cc", { roughness: 0.8 }))
  const cap = add(g, new THREE.SphereGeometry(0.17, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: "#d62828", roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.4 }), 0, 0.22, 0)
  cap.scale.set(1, 0.72, 1)
  const gills = add(g, new THREE.CircleGeometry(0.168, 40), plain("#f0dcc0", { side: THREE.DoubleSide }), 0, 0.221, 0)
  gills.rotation.x = Math.PI / 2
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + spotSeed
    const tt = 0.25 + ((i * 37 + spotSeed * 11) % 7) / 10
    const x = Math.cos(a) * 0.16 * Math.sin((tt * Math.PI) / 2)
    const z = Math.sin(a) * 0.16 * Math.sin((tt * Math.PI) / 2)
    const y = 0.22 + 0.122 * Math.cos((tt * Math.PI) / 2)
    const spot = add(g, new THREE.SphereGeometry(0.022 + (i % 3) * 0.006, 12, 8), plain("#ffffff", { roughness: 0.6 }), x, y, z)
    spot.scale.y = 0.5
  }
  g.scale.setScalar(scale)
  return g
}

type Glow = { light: THREE.PointLight; base: number }

/**
 * The item the right hand holds. The returned group's origin is the grip, the centre of the
 * mitten's fist: a handle passes through it, a lantern hangs from it, a candlestick sits on it.
 * `swing` is how far the item may rock about the grip when idle.
 */
function buildItem(t: GnomeTraits, glows: Glow[]): { item: THREE.Group; swing: number } {
  const g = new THREE.Group()
  const iron = new THREE.MeshStandardMaterial({ color: "#3a2a1e", metalness: 0.75, roughness: 0.35 })
  const steel = new THREE.MeshStandardMaterial({ color: "#aeb6bf", metalness: 0.9, roughness: 0.28 })
  const wood = new THREE.MeshPhysicalMaterial({ color: "#8a5a3b", roughness: 0.7, clearcoat: 0.15 })
  let swing = 0.05
  switch (t.item) {
    case "lantern": {
      // a bail through the fist, the lantern hanging below it
      add(g, new THREE.TorusGeometry(0.075, 0.013, 8, 24, Math.PI), iron, 0, -0.075, 0)
      add(g, new THREE.CylinderGeometry(0.035, 0.16, 0.12, 6), iron, 0, -0.19, 0)
      add(g, new THREE.CylinderGeometry(0.16, 0.16, 0.025, 6), iron, 0, -0.255, 0)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6
        add(g, new THREE.CylinderGeometry(0.011, 0.011, 0.36, 6), iron, Math.cos(a) * 0.145, -0.44, Math.sin(a) * 0.145)
      }
      const glass = add(g, new THREE.CylinderGeometry(0.138, 0.138, 0.34, 6, 1, true), new THREE.MeshStandardMaterial({ color: "#fff4cc", emissive: "#ffcf70", emissiveIntensity: 0.55, transparent: true, opacity: 0.42, side: THREE.DoubleSide }), 0, -0.44, 0)
      glass.castShadow = false
      add(g, new THREE.CylinderGeometry(0.17, 0.15, 0.04, 6), iron, 0, -0.63, 0)
      add(g, new THREE.CylinderGeometry(0.03, 0.035, 0.08, 12), new THREE.MeshPhysicalMaterial({ color: "#fdf6e3", roughness: 0.5 }), 0, -0.57, 0)
      const flame = add(g, new THREE.SphereGeometry(0.05, 16, 12), new THREE.MeshStandardMaterial({ color: "#ffd166", emissive: "#ffb703", emissiveIntensity: 7 }), 0, -0.48, 0)
      flame.scale.set(0.8, 1.6, 0.8)
      flame.castShadow = false
      const light = new THREE.PointLight("#ffbe5c", 3, 4, 1.5)
      light.position.y = -0.46
      g.add(light)
      glows.push({ light, base: 3 })
      swing = 0.14 // it hangs, so it sways
      break
    }
    case "mug": {
      // held by its handle; the mug stands out to the side of the fist
      const oak = new THREE.MeshPhysicalMaterial({ color: "#b5733a", roughness: 0.55, clearcoat: 0.3 })
      const handle = add(g, new THREE.TorusGeometry(0.085, 0.026, 12, 24, Math.PI), oak, 0.1, 0.02, 0)
      handle.rotation.z = Math.PI / 2
      add(g, new THREE.CylinderGeometry(0.15, 0.14, 0.32, 32), oak, 0.27, 0.02, 0)
      for (const y of [-0.08, 0.12]) {
        const hoop = add(g, new THREE.TorusGeometry(0.152, 0.012, 8, 40), iron, 0.27, y, 0)
        hoop.rotation.x = Math.PI / 2
      }
      add(g, displace(new THREE.SphereGeometry(0.15, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), (p) => 0.02 * Math.max(0, noise(p.x * 30, p.y * 30, p.z * 30))), felt("#ece6d8", undefined, { roughness: 1 }), 0.27, 0.17, 0).scale.y = 0.6
      break
    }
    case "pickaxe": {
      // the haft runs through the fist and leans on the shoulder; a two-pointed head on top
      const tool = new THREE.Group()
      add(tool, new THREE.CylinderGeometry(0.03, 0.036, 1.08, 14), wood, 0, 0.12, 0)
      add(tool, new THREE.BoxGeometry(0.085, 0.13, 0.085), iron, 0, 0.64, 0)
      const bar = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.36, 0.55, 0),
        new THREE.Vector3(-0.18, 0.66, 0),
        new THREE.Vector3(0, 0.69, 0),
        new THREE.Vector3(0.18, 0.66, 0),
        new THREE.Vector3(0.36, 0.55, 0),
      ])
      const segs = 40
      const radial = 12
      const head = new THREE.TubeGeometry(bar, segs, 0.04, radial, false)
      const pos = head.attributes.position
      const v = new THREE.Vector3()
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i)
        const u = Math.floor(i / (radial + 1)) / segs
        const c = bar.getPointAt(u)
        const taper = Math.pow(Math.sin(Math.PI * u), 0.55) // thick in the middle, pointed at both ends
        v.sub(c).multiplyScalar(0.15 + 0.85 * taper).add(c)
        pos.setXYZ(i, v.x, v.y, v.z)
      }
      head.computeVertexNormals()
      add(tool, head, steel)
      tool.rotation.z = 0.32 // the top leans in over the shoulder
      g.add(tool)
      swing = 0.03
      break
    }
    case "coin": {
      // pinched between thumb and fingers, face out
      const face = new THREE.MeshStandardMaterial({ map: bitcoinTexture(), metalness: 0.55, roughness: 0.3 })
      const edge = new THREE.MeshStandardMaterial({ color: "#c46f0c", metalness: 0.8, roughness: 0.25 })
      const coin = add(g, new THREE.CylinderGeometry(0.22, 0.22, 0.045, 64), [edge, face, face], 0.04, 0.2, 0.08)
      coin.rotation.x = Math.PI / 2
      coin.rotation.z = -0.15
      break
    }
    case "mushroom": {
      // held by the stem
      const m = mushroomGroup(1.3, 3)
      m.position.y = -0.1
      g.add(m)
      break
    }
    case "candle": {
      // a chamberstick resting on the palm
      add(g, new THREE.CylinderGeometry(0.17, 0.19, 0.035, 32), new THREE.MeshStandardMaterial({ color: "#b87333", metalness: 0.8, roughness: 0.3 }), 0, 0.13, 0)
      const ring = add(g, new THREE.TorusGeometry(0.045, 0.012, 8, 20), new THREE.MeshStandardMaterial({ color: "#b87333", metalness: 0.8, roughness: 0.3 }), 0.2, 0.13, 0)
      ring.rotation.y = Math.PI / 2
      add(g, new THREE.CylinderGeometry(0.075, 0.075, 0.32, 24), new THREE.MeshPhysicalMaterial({ color: "#fdf6e3", roughness: 0.5, sheen: 0.5 }), 0, 0.31, 0)
      add(g, new THREE.TorusGeometry(0.07, 0.02, 8, 24), new THREE.MeshPhysicalMaterial({ color: "#fdf6e3", roughness: 0.4 }), 0, 0.46, 0).rotation.x = Math.PI / 2
      add(g, new THREE.CylinderGeometry(0.006, 0.006, 0.04, 6), plain("#2b1d14"), 0, 0.49, 0)
      const flame = add(g, new THREE.SphereGeometry(0.045, 16, 12), new THREE.MeshStandardMaterial({ color: "#ffd166", emissive: "#ff9f1c", emissiveIntensity: 8 }), 0, 0.54, 0)
      flame.scale.set(0.8, 1.7, 0.8)
      flame.castShadow = false
      const light = new THREE.PointLight("#ffb347", 2.2, 3, 1.5)
      light.position.y = 0.56
      g.add(light)
      glows.push({ light, base: 2.2 })
      break
    }
  }
  return { item: g, swing }
}

// ---- the scene --------------------------------------------------------------------------------

export type GnomeScene = {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  /** Advances the idle animation to time t (seconds). */
  update: (t: number) => void
  dispose: () => void
}

export function buildScene(t: GnomeTraits, aspect = 1): GnomeScene {
  const scene = new THREE.Scene()
  scene.background = skyTexture(t.sky[0], t.sky[1])
  scene.fog = new THREE.Fog(t.sky[1], 10, 24)
  const glows: Glow[] = []
  const byte = (i: number) => t.stars[i % t.stars.length]

  // Sky: stars at two depths, a moon with a halo.
  const starLayers: THREE.Points[] = []
  for (const [count, depth, size, seed] of [[60, -9, 0.06, 1], [30, -7, 0.1, 2]] as const) {
    const p: number[] = []
    for (let i = 0; i < count; i++) {
      const u = Math.abs(Math.sin(i * 12.9898 + byte(i) * 0.3 + seed) * 43758.5453) % 1
      const v = Math.abs(Math.sin(i * 78.233 + byte(i + 5) * 0.7 + seed) * 12543.1234) % 1
      p.push(u * 14 - 7, 2.3 + v * 4.2, depth)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3))
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: "#ffffff", size, transparent: true, opacity: 0.9, sizeAttenuation: true, fog: false }))
    scene.add(pts)
    starLayers.push(pts)
  }
  if (t.moon) {
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture("rgba(255,244,200,0.45)", "rgba(255,244,200,0)"), depthWrite: false, fog: false }))
    halo.position.set(2.7, 4.5, -8.2)
    halo.scale.setScalar(3)
    scene.add(halo)
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: crescentTexture(), depthWrite: false, fog: false, color: new THREE.Color(1.6, 1.55, 1.3) }))
    moon.position.set(2.7, 4.5, -8.1)
    moon.scale.setScalar(1.15)
    scene.add(moon)
  }

  // Ground: a soft hill, grass, flowers, pebbles, mushrooms.
  const hillGeo = displace(new THREE.SphereGeometry(3.4, 96, 48, 0, Math.PI * 2, 0, Math.PI / 2), (p) => 0.05 * noise(p.x * 2, p.y * 2, p.z * 2))
  const hill = add(scene, hillGeo, new THREE.MeshStandardMaterial({ color: t.ground[0], roughness: 0.95 }), 0, -1.05, 0)
  hill.scale.set(1, 0.34, 0.82)
  const groundAt = (x: number, z: number) => -1.05 + 3.4 * 0.34 * Math.sqrt(Math.max(0, 1 - (x / 3.4) ** 2 - (z / (3.4 * 0.82)) ** 2))
  const blade = new THREE.ConeGeometry(0.018, 0.16, 3)
  blade.translate(0, 0.08, 0)
  const grassCount = 520
  const grass = new THREE.InstancedMesh(blade, new THREE.MeshStandardMaterial({ roughness: 0.9 }), grassCount)
  const m4 = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const col = new THREE.Color()
  let placed = 0
  for (let i = 0; i < grassCount; i++) {
    const a = i * 2.39996 + byte(i) * 0.01
    const r = 0.55 + Math.sqrt((i + 0.5) / grassCount) * 2.4
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r * 0.8
    if (Math.abs(x) < 0.6 && z > -0.35 && z < 0.5) continue // not through the boots
    q.setFromEuler(new THREE.Euler((byte(i + 1) / 255 - 0.5) * 0.6, a, (byte(i + 2) / 255 - 0.5) * 0.6))
    const s = 0.6 + (byte(i + 3) / 255) * 0.9
    m4.compose(new THREE.Vector3(x, groundAt(x, z) - 0.01, z), q, new THREE.Vector3(s, s, s))
    grass.setMatrixAt(placed, m4)
    grass.setColorAt(placed, col.set(t.ground[0]).offsetHSL((byte(i + 4) / 255 - 0.5) * 0.04, 0.04, -0.02 + (byte(i) / 255) * 0.08))
    placed++
  }
  grass.count = placed
  grass.receiveShadow = true
  scene.add(grass)
  const flowerColors = ["#ffd6e0", "#fff3b0", "#cdb4db", "#ffffff"]
  for (let i = 0; i < 9; i++) {
    const a = byte(i) * 0.05 + i * 0.7
    const r = 1.2 + (byte(i + 9) / 255) * 1.3
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r * 0.75
    const fl = new THREE.Group()
    add(fl, new THREE.CylinderGeometry(0.008, 0.008, 0.12, 5), plain(t.ground[1]), 0, 0.06, 0)
    for (let k = 0; k < 5; k++) {
      const pa = (k / 5) * Math.PI * 2
      add(fl, new THREE.SphereGeometry(0.022, 8, 6), plain(flowerColors[(i + byte(i)) % 4], { roughness: 0.6 }), Math.cos(pa) * 0.025, 0.125, Math.sin(pa) * 0.025)
    }
    add(fl, new THREE.SphereGeometry(0.016, 8, 6), plain("#ffb703"), 0, 0.13, 0)
    fl.position.set(x, groundAt(x, z), z)
    scene.add(fl)
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 1.9 + byte(i + 2) * 0.02
    const r = 1.0 + (byte(i + 4) / 255) * 1.4
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r * 0.75
    const peb = add(scene, new THREE.DodecahedronGeometry(0.05 + (byte(i) / 255) * 0.04, 0), plain("#8d8d93", { roughness: 0.9 }), x, groundAt(x, z) + 0.01, z)
    peb.scale.y = 0.55
    peb.rotation.y = byte(i)
  }
  if (t.mushrooms >= 1) {
    const m = mushroomGroup(1, 1)
    m.position.set(-1.3, groundAt(-1.3, 0.45) - 0.02, 0.45)
    m.rotation.z = 0.1
    scene.add(m)
    const m2 = mushroomGroup(0.6, 5)
    m2.position.set(-1.05, groundAt(-1.05, 0.65) - 0.02, 0.65)
    scene.add(m2)
  }
  if (t.mushrooms === 2) {
    const m = mushroomGroup(0.85, 2)
    m.position.set(1.4, groundAt(1.4, 0.15) - 0.02, 0.15)
    m.rotation.z = -0.12
    scene.add(m)
  }

  // Background: far hills in the haze, mist, a mushroom house with lit windows, glowing
  // mushrooms and mossy rocks. The house sits on the side the hat doesn't lean toward.
  const farHill = (x: number, z: number, r: number, sx: number) => {
    const h = add(scene, new THREE.SphereGeometry(r, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), plain(new THREE.Color(t.ground[1]).lerp(new THREE.Color(t.sky[1]), 0.35).getStyle(), { roughness: 1 }), x, -1.4, z)
    h.scale.set(sx, 0.42, 1)
    h.castShadow = false
  }
  farHill(-4.5, -8, 4.2, 1.5)
  farHill(5, -10, 5, 1.6)
  for (const [y, z, w, o] of [[0.45, -3.5, 9, 0.16], [0.9, -6.5, 14, 0.12]] as const) {
    const mist = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)"), transparent: true, opacity: o, depthWrite: false }))
    mist.position.set(0, y, z)
    mist.scale.set(w, w * 0.18, 1)
    scene.add(mist)
  }
  const side = -t.lean
  {
    const house = new THREE.Group()
    const wall = felt("#efe2c7", "#ffffff", { roughness: 0.95 })
    add(house, displace(new THREE.CylinderGeometry(0.34, 0.42, 0.74, 40), (p) => 0.01 * noise(p.x * 12, p.y * 12, p.z * 12)), wall, 0, 0.37, 0)
    const roof = add(house, displace(new THREE.SphereGeometry(0.66, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), (p) => 0.01 * noise(p.x * 9, p.y * 9, p.z * 9)), new THREE.MeshPhysicalMaterial({ color: "#c9302c", roughness: 0.45, clearcoat: 0.5 }), 0, 0.72, 0)
    roof.scale.set(1, 0.68, 1)
    for (let i = 0; i < 9; i++) {
      const a = i * 2.3
      const tt = 0.2 + (i % 4) * 0.17
      const spot = add(house, new THREE.SphereGeometry(0.05 + (i % 3) * 0.015, 12, 8), plain("#fff8ef"), Math.cos(a) * 0.66 * Math.cos(tt), 0.72 + 0.66 * 0.68 * Math.sin(tt), Math.sin(a) * 0.66 * Math.cos(tt))
      spot.scale.y = 0.5
    }
    const door = add(house, new THREE.CapsuleGeometry(0.11, 0.16, 6, 16), plain("#6b4226", { roughness: 0.8 }), 0, 0.2, 0.39)
    door.scale.z = 0.35
    add(house, new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshStandardMaterial({ color: "#ffcf5c", metalness: 0.9, roughness: 0.25 }), 0.06, 0.2, 0.43)
    const windowMat = new THREE.MeshStandardMaterial({ color: "#ffd27a", emissive: "#ffb347", emissiveIntensity: 3.2 })
    for (const [wx, wy] of [[-0.2, 0.52], [0.21, 0.5]] as const) {
      const win = add(house, new THREE.CircleGeometry(0.07, 24), windowMat, wx, wy, Math.sqrt(0.36 ** 2 - wx * wx) + 0.005)
      win.lookAt(wx * 3, wy, 3)
      win.castShadow = false
      const frame = add(house, new THREE.TorusGeometry(0.075, 0.012, 8, 24), plain("#6b4226"), wx, wy, Math.sqrt(0.36 ** 2 - wx * wx) + 0.008)
      frame.lookAt(wx * 3, wy, 3)
    }
    const hl = new THREE.PointLight("#ffb347", 1.2, 2.5, 1.6)
    hl.position.set(0, 0.5, 0.6)
    house.add(hl)
    glows.push({ light: hl, base: 1.2 })
    for (let i = 0; i < 4; i++) {
      const stone = add(house, new THREE.CylinderGeometry(0.07, 0.08, 0.03, 10), plain("#9a9aa0", { roughness: 0.9 }), 0.08 * Math.sin(i), 0.01, 0.55 + i * 0.17)
      stone.castShadow = false
    }
    const hx = side * 2.0
    const hz = -2.6
    house.position.set(hx, groundAt(hx, hz) - 0.05, hz)
    house.rotation.y = -side * 0.45
    scene.add(house)
  }
  {
    // glowing toadstools on the other side, softly lit from inside
    const glowCap = new THREE.MeshStandardMaterial({ color: "#5fbfb3", emissive: "#3fb3a6", emissiveIntensity: 0.65, roughness: 0.5 })
    const stemMat = felt("#e8e0cc", undefined, { roughness: 0.9 })
    for (const [dx, dz, sc] of [[0, 0, 1], [0.42, 0.35, 0.6], [-0.3, 0.4, 0.45]] as const) {
      const m = new THREE.Group()
      add(m, new THREE.CylinderGeometry(0.06, 0.09, 0.62, 16), stemMat, 0, 0.31, 0)
      const cap = add(m, new THREE.SphereGeometry(0.3, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), glowCap, 0, 0.6, 0)
      cap.scale.set(1, 0.6, 1)
      cap.castShadow = false
      for (let i = 0; i < 5; i++) {
        const a = i * 1.3
        add(m, new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: "#e9fffb" }), Math.cos(a) * 0.2, 0.7, Math.sin(a) * 0.2).scale.y = 0.5
      }
      const x = -side * 2.1 + dx
      const z = -2.4 + dz
      m.position.set(x, groundAt(x, z) - 0.03, z)
      m.scale.setScalar(sc * 1.15)
      scene.add(m)
    }
    const gl = new THREE.PointLight("#6fe0d0", 0.9, 2.2, 1.6)
    gl.position.set(-side * 2.0, 0.9, -1.9)
    scene.add(gl)
    glows.push({ light: gl, base: 0.9 })
  }
  for (const [rx, rz, rs] of [[-1.7, 0.6, 1], [1.75, 0.45, 0.8], [-0.9, -1.2, 0.7]] as const) {
    const rock = new THREE.Group()
    const stone = add(rock, displace(new THREE.IcosahedronGeometry(0.2, 3), (p) => 0.04 * noise(p.x * 9, p.y * 9, p.z * 9)), plain("#7d7f86", { roughness: 0.95 }))
    stone.scale.set(1.3, 0.75, 1)
    const moss = add(rock, displace(new THREE.SphereGeometry(0.21, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2.6), (p) => 0.02 * noise(p.x * 30, p.y * 30, p.z * 30)), felt("#5e8c3a", undefined, { roughness: 1 }), 0, 0.04, 0)
    moss.scale.set(1.3, 0.7, 1)
    rock.position.set(rx, groundAt(rx, rz) + 0.03, rz)
    rock.scale.setScalar(rs)
    scene.add(rock)
  }

  // Fireflies.
  const flies: THREE.Mesh[] = []
  for (let i = 0; i < 7; i++) {
    const f = add(scene, new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshStandardMaterial({ color: "#fff3a0", emissive: "#fff3a0", emissiveIntensity: 5 }))
    f.castShadow = false
    f.userData = { a: byte(i) / 40, r: 1.3 + (byte(i + 3) / 255) * 1.2, h: 0.6 + (byte(i + 6) / 255) * 1.6, s: 0.25 + (byte(i + 1) / 255) * 0.35 }
    flies.push(f)
  }

  // ---- the gnome (chibi proportions: a big head, a stubby round body, big boots) ----
  const g = new THREE.Group()
  const coatMat = felt(t.coat[0])
  const coatDark = felt(t.coat[1], t.coat[0])
  const skinMat = new THREE.MeshPhysicalMaterial({ color: t.skin, roughness: 0.55, sheen: 0.6, sheenColor: new THREE.Color("#ffd0c0"), sheenRoughness: 0.5 })
  // fur a touch below pure white, so it reads as fur and doesn't bloom
  const furMat = felt(new THREE.Color(t.beard[0]).multiplyScalar(0.88).getStyle(), t.beard[1], { roughness: 1 })
  const furDark = felt(new THREE.Color(t.beard[1]).multiplyScalar(0.88).getStyle(), undefined, { roughness: 1 })
  const leather = new THREE.MeshPhysicalMaterial({ color: "#4a3020", roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.5 })
  const gold = new THREE.MeshStandardMaterial({ color: "#c99a3e", metalness: 0.75, roughness: 0.42 }) // brass: shines without blooming
  const mittenMat = felt(t.hat[1], t.hat[0])

  // Boots with soles and curled toes.
  for (const side of [-1, 1]) {
    const boot = new THREE.Group()
    const shoe = add(boot, new THREE.SphereGeometry(0.24, 32, 20), leather)
    shoe.scale.set(0.95, 0.62, 1.4)
    add(boot, new THREE.CylinderGeometry(0.24, 0.24, 0.045, 32), plain("#24160d", { roughness: 0.9 }), 0, -0.13, 0.02).scale.set(0.95, 1, 1.4)
    const curl = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0.29), new THREE.Vector3(0, 0.07, 0.4), new THREE.Vector3(0, 0.17, 0.39), new THREE.Vector3(0, 0.18, 0.32)])
    add(boot, new THREE.TubeGeometry(curl, 16, 0.042, 10, false), leather)
    boot.position.set(side * 0.27, 0.13, 0.08)
    boot.rotation.y = side * 0.15
    g.add(boot)
  }

  // Coat: a short, round lathe with a hem, a belt with a gold buckle, a button.
  const coatProfile = [
    [0.0, 0.2], [0.72, 0.2], [0.76, 0.24], [0.72, 0.3], [0.7, 0.45], [0.64, 0.62], [0.54, 0.76], [0.42, 0.86], [0.0, 0.9],
  ].map(([r, y]) => new THREE.Vector2(r, y))
  add(g, displace(new THREE.LatheGeometry(coatProfile, 72), (p) => 0.006 * noise(p.x * 10, p.y * 10, p.z * 10)), coatMat)
  const hem = add(g, new THREE.TorusGeometry(0.74, 0.045, 12, 72), coatDark, 0, 0.24, 0)
  hem.rotation.x = Math.PI / 2
  add(g, new THREE.CylinderGeometry(0.704, 0.716, 0.1, 72, 1, true), leather, 0, 0.43, 0)
  const buckle = new THREE.Group()
  for (const [w, h, x, y] of [[0.2, 0.03, 0, 0.07], [0.2, 0.03, 0, -0.07], [0.03, 0.17, 0.085, 0], [0.03, 0.17, -0.085, 0]] as const) {
    add(buckle, new THREE.BoxGeometry(w, h, 0.03), gold, x, y, 0)
  }
  buckle.position.set(0, 0.43, 0.725)
  g.add(buckle)
  add(g, new THREE.SphereGeometry(0.034, 16, 10), gold, 0, 0.3, 0.75).scale.z = 0.6

  // Arms: sleeves with fur cuffs and mittens. The right fist is the grip the item hangs from or
  // passes through; its thumb closes in front. A lantern is held up so it hangs clear of the grass.
  const grip = t.item === "lantern" ? new THREE.Vector3(0.88, 0.84, 0.5) : new THREE.Vector3(0.8, 0.5, 0.48)
  for (const side of [-1, 1]) {
    const hand = side === 1 ? grip : new THREE.Vector3(-0.78, 0.48, 0.44)
    const sleeve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.4, 0.8, 0.04),
      new THREE.Vector3(side * 0.62, 0.72, 0.16),
      new THREE.Vector3(hand.x - side * 0.07, hand.y + 0.1, hand.z - 0.1),
    ])
    add(g, new THREE.TubeGeometry(sleeve, 24, 0.14, 20, false), coatMat)
    const cuff = add(g, displace(new THREE.TorusGeometry(0.13, 0.058, 14, 32), (p) => 0.012 * noise(p.x * 30, p.y * 30, p.z * 30)), furMat, hand.x - side * 0.06, hand.y + 0.09, hand.z - 0.08)
    cuff.lookAt(hand.x + side * 0.2, hand.y - 0.2, hand.z + 0.2)
    const mitten = add(g, new THREE.SphereGeometry(0.13, 24, 16), mittenMat, hand.x, hand.y, hand.z)
    mitten.scale.set(1, 1.05, 0.95)
    const thumb = add(g, new THREE.SphereGeometry(0.055, 16, 10), mittenMat, hand.x - side * 0.05, hand.y + 0.05, hand.z + 0.11)
    thumb.scale.set(1, 0.8, 1.1)
  }
  const { item: heldItem, swing } = buildItem(t, glows)
  const held = new THREE.Group()
  held.position.copy(grip)
  held.add(heldItem)
  g.add(held)

  // Head: big and round, with ears, rosy cheeks, a big nose, sparkling eyes with lids, brows.
  const head = new THREE.Group()
  head.position.set(0, 1.42, 0)
  add(head, new THREE.SphereGeometry(0.64, 64, 40), skinMat)
  const blush = new THREE.MeshPhysicalMaterial({ color: "#ff7f9a", roughness: 0.6, transparent: true, opacity: 0.6 })
  for (const side of [-1, 1]) {
    const ear = add(head, new THREE.SphereGeometry(0.15, 24, 16), skinMat, side * 0.62, -0.02, -0.02)
    ear.scale.set(0.55, 1, 0.8)
    const cheek = add(head, new THREE.SphereGeometry(0.16, 24, 16), blush, side * 0.36, -0.1, 0.49)
    cheek.scale.z = 0.35
  }
  add(head, displace(new THREE.SphereGeometry(0.25, 48, 32), (p) => 0.006 * noise(p.x * 20, p.y * 20, p.z * 20)),
    new THREE.MeshPhysicalMaterial({ color: "#ee8a72", roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.3, sheen: 0.5, sheenColor: new THREE.Color("#ffc0b0") }), 0, -0.1, 0.63)
  const irises = ["#5b3a29", "#3b6ea5", "#3a7d44", "#7a5230"]
  const lids: THREE.Mesh[] = []
  const sparkle = new THREE.MeshBasicMaterial({ color: "#ffffff" })
  for (const side of [-1, 1]) {
    const ex = side * 0.24
    if (t.eyes === "bright") {
      add(head, new THREE.SphereGeometry(0.11, 32, 20), plain("#fbfbfb", { roughness: 0.15 }), ex, 0.1, 0.52)
      add(head, new THREE.SphereGeometry(0.078, 32, 20), new THREE.MeshPhysicalMaterial({ color: irises[byte(17) % 4], roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 }), ex, 0.1, 0.6)
      add(head, new THREE.SphereGeometry(0.045, 20, 12), new THREE.MeshPhysicalMaterial({ color: "#0b0b0b", roughness: 0.1, clearcoat: 1 }), ex, 0.1, 0.645)
      add(head, new THREE.SphereGeometry(0.024, 12, 8), sparkle, ex + 0.03, 0.135, 0.68)
      add(head, new THREE.SphereGeometry(0.012, 8, 6), sparkle, ex - 0.022, 0.072, 0.677)
      const lid = add(head, new THREE.SphereGeometry(0.115, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), skinMat, ex, 0.1, 0.52)
      lid.rotation.x = 0.35
      lid.scale.y = 0.15 // open; a blink closes it
      lids.push(lid)
    } else {
      const arc = add(head, new THREE.TorusGeometry(0.09, 0.025, 12, 28, Math.PI), plain("#1b1b1b", { roughness: 0.3 }), ex, 0.1, 0.58)
      if (t.eyes === "sleepy") arc.rotation.z = Math.PI
      // happy or sleepy, a little lash flick at the outer corner
      const lash = add(head, new THREE.CapsuleGeometry(0.012, 0.05, 4, 8), plain("#1b1b1b"), ex + side * 0.095, 0.1 + (t.eyes === "happy" ? 0.02 : -0.02), 0.56)
      lash.rotation.z = side * (t.eyes === "happy" ? -0.9 : 0.9)
    }
    const brow = add(head, displace(new THREE.TorusGeometry(0.095, 0.032, 10, 20, Math.PI * 0.75), (p) => 0.006 * noise(p.x * 60, p.y * 60, p.z * 60)), furDark, ex, 0.25, 0.55)
    brow.rotation.z = Math.PI * 0.125 + side * 0.08
    brow.rotation.x = -0.25
  }
  g.add(head)

  // Beard: a curly mass under the face, a scalloped hem of curls, a tapered moustache, and a smile.
  const beard = new THREE.Group()
  const mass = add(beard, displace(new THREE.SphereGeometry(0.5, 96, 64), (p) => 0.03 * noise(p.x * 14, p.y * 14, p.z * 14) + 0.012 * noise(p.x * 41, p.y * 41, p.z * 41)), furMat, 0, 0.98, 0.3)
  mass.scale.set(1.12, 1.02, 0.7)
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 0.15
    const curl = add(beard, displace(new THREE.SphereGeometry(0.16, 40, 28), (p) => 0.02 * noise(p.x * 30 + i, p.y * 30, p.z * 30)), i % 2 ? furDark : furMat, x, 0.52 + Math.abs(i - 3) * 0.05, 0.38 - Math.abs(i - 3) * 0.03)
    curl.scale.set(1, 1.2, 0.8)
  }
  for (const side of [-1, 1]) {
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 1.27, 0.76),
      new THREE.Vector3(side * 0.17, 1.24, 0.74),
      new THREE.Vector3(side * 0.33, 1.17, 0.62),
      new THREE.Vector3(side * 0.42, 1.24, 0.5),
    ])
    const segs = 32
    const radial = 16
    const tube = new THREE.TubeGeometry(path, segs, 0.075, radial, false)
    const pos = tube.attributes.position
    const v = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      const u = Math.floor(i / (radial + 1)) / segs
      const c = path.getPointAt(u)
      v.sub(c).multiplyScalar(1 - u * 0.7).add(c)
      pos.setXYZ(i, v.x, v.y, v.z)
    }
    tube.computeVertexNormals()
    add(beard, tube, furDark)
  }
  // a small open smile just under the moustache
  const mouth = add(beard, new THREE.SphereGeometry(0.08, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), plain("#7a2b33", { roughness: 0.5 }), 0, 1.03, 0.74)
  mouth.scale.set(1.25, 0.95, 0.45)
  add(beard, new THREE.SphereGeometry(0.038, 16, 10), plain("#e5737f", { roughness: 0.5 }), 0, 0.985, 0.765).scale.set(1.3, 0.6, 0.5)
  g.add(beard)

  const hat = buildHat(t)
  hat.scale.setScalar(1.18)
  hat.position.set(0, 1.84, 0)
  g.add(hat)
  scene.add(g)

  // ---- light: warm key and bounce, a cool rim, soft sky fill ----
  const key = new THREE.DirectionalLight("#ffe2bf", 2.3)
  key.position.set(3.2, 5.5, 4.2)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.camera.left = key.shadow.camera.bottom = -3
  key.shadow.camera.right = key.shadow.camera.top = 3
  key.shadow.bias = -0.0008
  key.shadow.normalBias = 0.045
  key.shadow.radius = 5
  scene.add(key)
  const rim = new THREE.DirectionalLight("#9ec5ff", 1.3)
  rim.position.set(-4, 3.5, -4)
  scene.add(rim)
  const fill = new THREE.DirectionalLight("#fff1e0", 0.45)
  fill.position.set(0, 2.2, 8)
  scene.add(fill)
  const bounce = new THREE.DirectionalLight("#ffcf99", 0.35)
  bounce.position.set(0, -1, 5)
  scene.add(bounce)
  scene.add(new THREE.HemisphereLight(t.sky[1], t.ground[1], 0.6))

  const camera = new THREE.PerspectiveCamera(30, aspect, 0.1, 60)
  camera.position.set(0, 1.75, 8.6)
  camera.lookAt(0, 1.3, 0)

  const update = (time: number) => {
    g.position.y = Math.sin(time * 1.8) * 0.02
    g.rotation.z = Math.sin(time * 1.1) * 0.012
    beard.rotation.z = Math.sin(time * 1.6 + 0.6) * 0.012
    held.rotation.z = Math.sin(time * 1.3) * swing
    for (const glow of glows) glow.light.intensity = glow.base * (1 + Math.sin(time * 13) * 0.08 + Math.sin(time * 7.7) * 0.06)
    const phase = time % 4.3 // a blink every few seconds
    const blink = phase < 0.16 ? Math.sin((phase / 0.16) * Math.PI) : 0
    for (const lid of lids) lid.scale.y = 0.15 + blink * 1.0
    for (const f of flies) {
      const u = f.userData as { a: number; r: number; h: number; s: number }
      const a = u.a + time * u.s
      f.position.set(Math.cos(a) * u.r, u.h + Math.sin(time * 1.7 + u.a * 3) * 0.15, Math.sin(a) * u.r * 0.6 + 0.3)
      ;(f.material as THREE.MeshStandardMaterial).emissiveIntensity = 3 + Math.sin(time * 4 + u.a * 7) * 2
    }
    for (const [i, layer] of starLayers.entries()) (layer.material as THREE.PointsMaterial).opacity = 0.75 + Math.sin(time * (1.3 + i) + i) * 0.15
  }
  update(0.8)

  const dispose = () => {
    scene.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose?.()
      const ms = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []
      for (const x of ms) {
        ;(x as THREE.MeshStandardMaterial).map?.dispose()
        x.dispose()
      }
    })
    ;(scene.background as THREE.Texture | null)?.dispose()
  }
  return { scene, camera, update, dispose }
}

// ---- rendering ----------------------------------------------------------------------------------

const envCache = new WeakMap<THREE.WebGLRenderer, THREE.Texture>()

/** Soft image-based light (a neutral studio room), shared per renderer. */
function environment(renderer: THREE.WebGLRenderer) {
  let env = envCache.get(renderer)
  if (!env) {
    const pmrem = new THREE.PMREMGenerator(renderer)
    env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()
    envCache.set(renderer, env)
  }
  return env
}

export function makeRenderer(canvas?: HTMLCanvasElement) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" })
  r.outputColorSpace = THREE.SRGBColorSpace
  r.toneMapping = THREE.ACESFilmicToneMapping
  r.toneMappingExposure = 1.12
  r.shadowMap.enabled = true
  r.shadowMap.type = THREE.PCFSoftShadowMap
  return r
}

/** Renders a scene through bloom, so lanterns, candles, the moon and fireflies glow. */
export function makeComposer(renderer: THREE.WebGLRenderer, s: GnomeScene, width: number, height: number) {
  s.scene.environment = environment(renderer)
  s.scene.environmentIntensity = 0.35
  const composer = new EffectComposer(renderer)
  composer.setPixelRatio(renderer.getPixelRatio())
  composer.setSize(width, height)
  composer.addPass(new RenderPass(s.scene, s.camera))
  // only truly bright things bloom: flames, the lantern, the moon, fireflies
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(width, height), 0.5, 0.45, 0.97))
  composer.addPass(new OutputPass())
  return composer
}

let shared: THREE.WebGLRenderer | null = null

/** Renders gnome traits to a PNG data URL with one shared offscreen renderer (for galleries). */
export function snapshot(t: GnomeTraits, size = 400): string {
  shared ??= makeRenderer()
  shared.setPixelRatio(2)
  shared.setSize(size, size, false)
  const s = buildScene(t, 1)
  const composer = makeComposer(shared, s, size, size)
  composer.render()
  const url = shared.domElement.toDataURL("image/png")
  composer.dispose()
  s.dispose()
  return url
}
