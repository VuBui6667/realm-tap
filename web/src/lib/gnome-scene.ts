import * as THREE from "three"
import type { GnomeTraits } from "@/lib/gnome-traits"

// Builds a Sats Gnome in three.js from its traits: soft toy-like materials, a bent felt hat, a
// fluffy beard, and the item it carries, on a little hill under its sky.

const mat = (color: string, opts: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...opts })

function mesh(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material)
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  return m
}

/** A tall felt cone whose upper part bends over to one side. */
function hatGeometry(lean: number) {
  const h = 1.55
  const geo = new THREE.ConeGeometry(0.66, h, 48, 40, true)
  const pos = geo.attributes.position
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const t = (v.y + h / 2) / h // 0 at the brim, 1 at the tip
    if (t > 0.4) {
      const k = (t - 0.4) / 0.6
      v.x += lean * 0.62 * k * k
      v.y -= 0.32 * k * k * k
    }
    // a soft wobble so it reads as felt, not plastic
    v.x += Math.sin(v.y * 9) * 0.012
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  geo.computeVertexNormals()
  geo.translate(0, h / 2, 0)
  return geo
}

/** Point on the hat's surface at height fraction t, angle a (0 faces the camera). */
function hatPoint(t: number, a: number, lean: number) {
  const h = 1.55
  const r = 0.66 * (1 - t) + 0.02
  let x = Math.sin(a) * r
  let y = t * h
  if (t > 0.4) {
    const k = (t - 0.4) / 0.6
    x += lean * 0.62 * k * k
    y -= 0.32 * k * k * k
  }
  return new THREE.Vector3(x, y, Math.cos(a) * r)
}

function starShape(outer: number, inner: number) {
  const s = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2
    const p = [Math.cos(a) * r, Math.sin(a) * r] as const
    if (i === 0) s.moveTo(p[0], p[1])
    else s.lineTo(p[0], p[1])
  }
  s.closePath()
  return s
}

function bitcoinTexture() {
  const c = document.createElement("canvas")
  c.width = c.height = 128
  const g = c.getContext("2d")!
  g.fillStyle = "#f7931a"
  g.beginPath()
  g.arc(64, 64, 62, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = "#fff"
  g.font = "bold 84px Arial, sans-serif"
  g.textAlign = "center"
  g.textBaseline = "middle"
  g.fillText("₿", 64, 70)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function skyTexture(top: string, bottom: string) {
  const c = document.createElement("canvas")
  c.width = 4
  c.height = 256
  const g = c.getContext("2d")!
  const grad = g.createLinearGradient(0, 0, 0, 256)
  grad.addColorStop(0, top)
  grad.addColorStop(1, bottom)
  g.fillStyle = grad
  g.fillRect(0, 0, 4, 256)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function mushroom(scale: number) {
  const g = new THREE.Group()
  g.add(mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.2, 12), mat("#f1e3c8"), 0, 0.1, 0))
  const cap = mesh(new THREE.SphereGeometry(0.16, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat("#d62828", { roughness: 0.5 }), 0, 0.18, 0)
  cap.scale.set(1, 0.75, 1)
  g.add(cap)
  for (const [x, z] of [[0.06, 0.08], [-0.07, 0.05], [0, -0.09], [0.09, -0.03]]) {
    g.add(mesh(new THREE.SphereGeometry(0.025, 8, 6), mat("#ffffff"), x, 0.27, z))
  }
  g.scale.setScalar(scale)
  return g
}

function item(t: GnomeTraits, lights: THREE.Group) {
  const g = new THREE.Group()
  switch (t.item) {
    case "lantern": {
      const frame = mat("#3d2b1f", { roughness: 0.6, metalness: 0.3 })
      g.add(mesh(new THREE.BoxGeometry(0.26, 0.04, 0.26), frame, 0, 0.18, 0))
      g.add(mesh(new THREE.BoxGeometry(0.26, 0.04, 0.26), frame, 0, -0.18, 0))
      for (const [x, z] of [[0.11, 0.11], [-0.11, 0.11], [0.11, -0.11], [-0.11, -0.11]]) {
        g.add(mesh(new THREE.BoxGeometry(0.03, 0.36, 0.03), frame, x, 0, z))
      }
      g.add(mesh(new THREE.BoxGeometry(0.2, 0.32, 0.2), mat("#ffd166", { emissive: "#ffb703", emissiveIntensity: 2.2 })))
      g.add(mesh(new THREE.TorusGeometry(0.06, 0.015, 8, 16, Math.PI), frame, 0, 0.21, 0))
      const light = new THREE.PointLight("#ffcc66", 2.4, 3, 1.6)
      light.userData.flicker = true
      g.add(light)
      lights.add(g)
      break
    }
    case "mug": {
      g.add(mesh(new THREE.CylinderGeometry(0.15, 0.14, 0.32, 24), mat("#e9a03b", { roughness: 0.35 })))
      g.add(mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.08, 24), mat("#fffaf0"), 0, 0.18, 0))
      const handle = mesh(new THREE.TorusGeometry(0.09, 0.025, 10, 20, Math.PI), mat("#e9a03b", { roughness: 0.35 }), 0.15, 0, 0)
      handle.rotation.z = -Math.PI / 2
      g.add(handle)
      break
    }
    case "pickaxe": {
      const handle = mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.95, 10), mat("#7f5539"), 0, 0.2, 0)
      g.add(handle)
      const head = mesh(new THREE.TorusGeometry(0.28, 0.035, 10, 24, Math.PI * 0.8), mat("#adb5bd", { metalness: 0.6, roughness: 0.35 }), 0, 0.55, 0)
      head.rotation.z = Math.PI * 0.1
      g.add(head)
      break
    }
    case "coin": {
      const tex = bitcoinTexture()
      const face = mat("#ffffff", { map: tex, metalness: 0.4, roughness: 0.35 })
      const edge = mat("#c46f0c", { metalness: 0.6, roughness: 0.3 })
      const coin = mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 40), [edge, face, face] as unknown as THREE.Material)
      coin.rotation.x = Math.PI / 2
      g.add(coin)
      break
    }
    case "mushroom":
      g.add(mushroom(1.3))
      g.position.y -= 0.1
      break
    case "candle": {
      g.add(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 16), mat("#fefae0")))
      g.add(mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.04, 20), mat("#bc6c25"), 0, -0.16, 0))
      const flame = mesh(new THREE.ConeGeometry(0.04, 0.12, 12), mat("#ffb703", { emissive: "#ff9f1c", emissiveIntensity: 3 }), 0, 0.22, 0)
      flame.castShadow = false
      g.add(flame)
      const light = new THREE.PointLight("#ffb347", 1.8, 2.5, 1.6)
      light.position.y = 0.25
      light.userData.flicker = true
      g.add(light)
      lights.add(g)
      break
    }
  }
  return g
}

export type GnomeScene = {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  gnome: THREE.Group
  flicker: THREE.PointLight[]
  dispose: () => void
}

export function buildScene(t: GnomeTraits, aspect = 1): GnomeScene {
  const scene = new THREE.Scene()
  scene.background = skyTexture(t.sky[0], t.sky[1])
  const lit = new THREE.Group()

  // Stars and moon, far behind.
  const starPos: number[] = []
  for (let i = 0; i < 18; i++) {
    const x = ((t.stars[i] / 255) * 2 - 1) * 4.5
    const y = 2.4 + (t.stars[(i + 7) % 18] / 255) * 2.2
    starPos.push(x, y, -6)
  }
  const starGeo = new THREE.BufferGeometry()
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3))
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: "#ffffff", size: 0.07, transparent: true, opacity: 0.85 })))
  if (t.moon) {
    const moon = mesh(new THREE.SphereGeometry(0.42, 32, 16), new THREE.MeshBasicMaterial({ color: "#fdf0c4" }), 2.4, 3.9, -6)
    moon.castShadow = false
    scene.add(moon)
    const bite = mesh(new THREE.SphereGeometry(0.4, 32, 16), new THREE.MeshBasicMaterial({ color: t.sky[0] }), 2.58, 4.02, -5.9)
    bite.castShadow = false
    scene.add(bite)
  }

  // A little hill with grass tufts and mushrooms.
  const hill = mesh(new THREE.SphereGeometry(3.2, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2), mat(t.ground[0], { roughness: 0.95 }), 0, -1.0, 0)
  hill.scale.set(1, 0.35, 0.8)
  scene.add(hill)
  const tuft = mat(new THREE.Color(t.ground[0]).offsetHSL(0, 0.05, 0.08).getStyle(), { roughness: 1 })
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + t.stars[i % 18] / 80
    const r = 0.95 + (t.stars[(i + 3) % 18] / 255) * 1.3
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r * 0.75
    const y = -1.0 + 1.12 * Math.sqrt(Math.max(0, 1 - (x / 3.2) ** 2 - (z / 2.56) ** 2))
    const blade = mesh(new THREE.ConeGeometry(0.03, 0.14, 4), tuft, x, y + 0.05, z)
    blade.rotation.z = (t.stars[i % 18] / 255 - 0.5) * 0.6
    scene.add(blade)
  }
  if (t.mushrooms >= 1) {
    const m = mushroom(1)
    m.position.set(-1.25, 0.0, 0.45)
    scene.add(m)
  }
  if (t.mushrooms === 2) {
    const m = mushroom(0.8)
    m.position.set(1.35, -0.02, 0.1)
    scene.add(m)
  }

  // The gnome.
  const g = new THREE.Group()
  const coat = mat(t.coat[0])
  const coatDark = mat(t.coat[1])
  const skin = mat(t.skin, { roughness: 0.6 })
  const beard = mat(t.beard[0], { roughness: 0.95 })
  const beardDark = mat(t.beard[1], { roughness: 0.95 })
  const hatMat = mat(t.hat[0], { roughness: 0.9, side: THREE.DoubleSide })
  const hatDark = mat(t.hat[1], { roughness: 0.9 })
  const boot = mat("#3d2b1f", { roughness: 0.5 })

  for (const x of [-0.22, 0.22]) {
    const b = mesh(new THREE.SphereGeometry(0.2, 24, 16), boot, x, 0.1, 0.08)
    b.scale.set(1, 0.65, 1.4)
    g.add(b)
  }
  g.add(mesh(new THREE.CylinderGeometry(0.42, 0.64, 1.0, 40), coat, 0, 0.66, 0))
  g.add(mesh(new THREE.CylinderGeometry(0.61, 0.62, 0.1, 40), mat("#2b1d14", { roughness: 0.5 }), 0, 0.46, 0))
  g.add(mesh(new THREE.BoxGeometry(0.16, 0.14, 0.05), mat("#ffd166", { metalness: 0.7, roughness: 0.3 }), 0, 0.46, 0.62))
  for (const y of [0.3, 0.2]) g.add(mesh(new THREE.SphereGeometry(0.035, 10, 8), coatDark, 0, y, 0.62))

  // Arms and mittens; the right hand holds the item.
  for (const side of [-1, 1]) {
    const arm = mesh(new THREE.CapsuleGeometry(0.11, 0.42, 6, 12), coat, side * 0.5, 0.88, 0.05)
    arm.rotation.z = side * 0.55
    arm.rotation.x = -0.25
    g.add(arm)
    g.add(mesh(new THREE.SphereGeometry(0.13, 16, 12), hatDark, side * 0.68, 0.62, 0.2))
  }
  const held = item(t, lit)
  held.position.set(0.8, 0.6, 0.42)
  g.add(held)

  // Head: face, cheeks, nose, eyes.
  g.add(mesh(new THREE.SphereGeometry(0.52, 48, 32), skin, 0, 1.62, 0))
  for (const x of [-0.29, 0.29]) {
    const cheek = mesh(new THREE.SphereGeometry(0.12, 16, 12), mat("#ff8fa3", { roughness: 0.6, transparent: true, opacity: 0.85 }), x, 1.53, 0.38)
    cheek.scale.z = 0.5
    g.add(cheek)
  }
  g.add(mesh(new THREE.SphereGeometry(0.18, 32, 20), mat("#ee8f78", { roughness: 0.35 }), 0, 1.52, 0.52))
  const black = mat("#1b1b1b", { roughness: 0.25 })
  for (const x of [-0.18, 0.18]) {
    if (t.eyes === "bright") {
      g.add(mesh(new THREE.SphereGeometry(0.07, 16, 12), black, x, 1.7, 0.46))
      g.add(mesh(new THREE.SphereGeometry(0.024, 8, 6), mat("#ffffff", { emissive: "#ffffff", emissiveIntensity: 0.6 }), x + 0.022, 1.725, 0.522))
    } else {
      const arc = mesh(new THREE.TorusGeometry(0.065, 0.018, 8, 16, Math.PI), black, x, 1.69, 0.48)
      if (t.eyes === "sleepy") arc.rotation.z = Math.PI
      g.add(arc)
    }
  }

  // Beard: one soft mass, ruffled like fur, with a scalloped hem; then a moustache.
  const beardGeo = new THREE.SphereGeometry(0.5, 64, 48)
  {
    const pos = beardGeo.attributes.position
    const v = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      const n = v.clone().normalize()
      const fluff = 0.022 * Math.sin(n.x * 23 + n.y * 17) * Math.cos(n.y * 19 - n.z * 13)
      v.addScaledVector(n, fluff)
      pos.setXYZ(i, v.x, v.y, v.z)
    }
    beardGeo.computeVertexNormals()
  }
  const beardMass = mesh(beardGeo, beard, 0, 1.12, 0.2)
  beardMass.scale.set(0.98, 1.12, 0.66)
  g.add(beardMass)
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.17
    const lobe = mesh(new THREE.SphereGeometry(0.17, 24, 16), beard, x, 0.66 + Math.abs(i - 2) * 0.06, 0.3 - Math.abs(i - 2) * 0.03)
    lobe.scale.set(1, 1.15, 0.75)
    g.add(lobe)
  }
  for (const side of [-1, 1]) {
    const m = mesh(new THREE.SphereGeometry(0.16, 24, 16), beardDark, side * 0.16, 1.4, 0.5)
    m.scale.set(1.35, 0.55, 0.7)
    m.rotation.z = side * -0.4
    g.add(m)
  }

  // Hat: bent felt cone, brim, pompom, pattern.
  const hat = new THREE.Group()
  hat.position.set(0, 1.9, 0)
  hat.add(mesh(hatGeometry(t.lean), hatMat))
  const brim = mesh(new THREE.TorusGeometry(0.66, 0.1, 16, 48), hatDark, 0, 0.02, 0)
  brim.rotation.x = Math.PI / 2
  hat.add(brim)
  const tip = hatPoint(1, 0, t.lean)
  hat.add(mesh(new THREE.SphereGeometry(0.13, 20, 14), mat("#ffffff", { roughness: 1 }), tip.x, tip.y, tip.z))
  const white = mat("#ffffff", { roughness: 0.9 })
  if (t.hatPattern === "band") {
    const band = mesh(new THREE.TorusGeometry(0.66 * 0.72 + 0.02, 0.045, 10, 48), white, 0, 0.28 * 1.55, 0)
    band.rotation.x = Math.PI / 2
    hat.add(band)
  } else if (t.hatPattern === "dots") {
    for (const [tt, a] of [[0.2, -0.5], [0.3, 0.6], [0.45, -0.1], [0.15, 0.9], [0.55, 0.5]]) {
      const p = hatPoint(tt, a, t.lean)
      hat.add(mesh(new THREE.SphereGeometry(0.05, 10, 8), white, p.x, p.y, p.z))
    }
  } else if (t.hatPattern === "star") {
    const p = hatPoint(0.28, 0, t.lean)
    const star = mesh(new THREE.ExtrudeGeometry(starShape(0.14, 0.06), { depth: 0.03, bevelEnabled: false }), mat("#ffd166", { metalness: 0.5, roughness: 0.35 }), p.x, p.y, p.z + 0.01)
    star.rotation.x = -0.4
    hat.add(star)
  }
  g.add(hat)
  scene.add(g)
  scene.add(lit)

  // Light: soft sky fill, a warm key with soft shadows, a cool rim.
  scene.add(new THREE.HemisphereLight(t.sky[1], t.ground[1], 1.4))
  const key = new THREE.DirectionalLight("#fff4e0", 2.2)
  key.position.set(3, 5, 4)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.camera.left = key.shadow.camera.bottom = -3
  key.shadow.camera.right = key.shadow.camera.top = 3
  key.shadow.radius = 4
  scene.add(key)
  const rim = new THREE.DirectionalLight("#9ec9ff", 1.2)
  rim.position.set(-4, 3, -4)
  scene.add(rim)

  const fill = new THREE.DirectionalLight("#ffffff", 0.9)
  fill.position.set(0, 2.2, 8)
  scene.add(fill)

  const camera = new THREE.PerspectiveCamera(30, aspect, 0.1, 50)
  camera.position.set(0, 1.9, 8.6)
  camera.lookAt(0, 1.4, 0)

  const flicker: THREE.PointLight[] = []
  scene.traverse((o) => {
    if ((o as THREE.PointLight).isPointLight && o.userData.flicker) flicker.push(o as THREE.PointLight)
  })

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
  return { scene, camera, gnome: g, flicker, dispose }
}

export function makeRenderer(canvas?: HTMLCanvasElement) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true })
  r.outputColorSpace = THREE.SRGBColorSpace
  r.toneMapping = THREE.ACESFilmicToneMapping
  r.toneMappingExposure = 1.05
  r.shadowMap.enabled = true
  r.shadowMap.type = THREE.PCFSoftShadowMap
  return r
}

let shared: THREE.WebGLRenderer | null = null

/** Renders gnome traits to a PNG data URL with one shared offscreen renderer (for galleries). */
export function snapshot(t: GnomeTraits, size = 400): string {
  shared ??= makeRenderer()
  shared.setPixelRatio(1)
  shared.setSize(size, size, false)
  const s = buildScene(t, 1)
  shared.render(s.scene, s.camera)
  const url = shared.domElement.toDataURL("image/png")
  s.dispose()
  return url
}
