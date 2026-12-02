import { useEffect, useRef } from "react"
import * as THREE from "three"
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js"
import type { GnomeTraits } from "@/lib/gnome-traits"
import { buildScene, makeRenderer } from "@/lib/gnome-scene"
import { cn } from "@/lib/utils"

/** A live 3D gnome: drag to turn it, it bobs and its lantern flickers. */
export default function Gnome3D({ traits, className, autoRotate = true, label }: { traits: GnomeTraits; className?: string; autoRotate?: boolean; label?: string }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = ref.current
    if (!host) return
    const canvas = document.createElement("canvas")
    canvas.className = "block h-full w-full touch-none outline-none"
    host.appendChild(canvas)
    const renderer = makeRenderer(canvas)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    const s = buildScene(traits, 1)
    const controls = new OrbitControls(s.camera, canvas)
    controls.target.set(0, 1.4, 0)
    controls.enablePan = false
    controls.enableZoom = false
    controls.enableDamping = true
    controls.minPolarAngle = Math.PI * 0.32
    controls.maxPolarAngle = Math.PI * 0.55
    controls.autoRotate = autoRotate && !matchMedia("(prefers-reduced-motion: reduce)").matches
    controls.autoRotateSpeed = 1.2
    controls.update()

    const resize = () => {
      const { width, height } = host.getBoundingClientRect()
      if (!width || !height) return
      renderer.setSize(width, height, false)
      s.camera.aspect = width / height
      s.camera.updateProjectionMatrix()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(host)
    resize()

    const clock = new THREE.Clock()
    let frame = 0
    let visible = true
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting))
    io.observe(host)
    const loop = () => {
      frame = requestAnimationFrame(loop)
      if (!visible) return
      const t = clock.getElapsedTime()
      s.gnome.position.y = Math.sin(t * 2) * 0.025
      s.gnome.rotation.z = Math.sin(t * 1.3) * 0.015
      for (const l of s.flicker) l.intensity = 2 + Math.sin(t * 13) * 0.25 + Math.sin(t * 7.3) * 0.2
      controls.update()
      renderer.render(s.scene, s.camera)
    }
    loop()

    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
      io.disconnect()
      controls.dispose()
      s.dispose()
      renderer.dispose()
      canvas.remove()
    }
  }, [traits, autoRotate])

  return <div ref={ref} role="img" aria-label={label ?? `Sats Gnome ${traits.id} in 3D. Drag to turn it.`} className={cn("relative overflow-hidden", className)} />
}
