import { useEffect, useRef } from "react"
import * as THREE from "three"
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js"
import type { GnomeTraits } from "@/lib/gnome-traits"
import { buildScene, makeComposer, makeRenderer } from "@/lib/gnome-scene"
import { cn } from "@/lib/utils"

/** A live 3D gnome: drag to turn it; it bobs, blinks, its light flickers and fireflies drift. */
export default function Gnome3D({ traits, className, autoRotate = true, label }: { traits: GnomeTraits; className?: string; autoRotate?: boolean; label?: string }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = ref.current
    if (!host) return
    const canvas = document.createElement("canvas")
    canvas.className = "block h-full w-full touch-none outline-none cursor-grab active:cursor-grabbing"
    host.appendChild(canvas)
    const renderer = makeRenderer(canvas)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    const s = buildScene(traits, 1)
    const { width: w0, height: h0 } = host.getBoundingClientRect()
    const composer = makeComposer(renderer, s, Math.max(1, w0), Math.max(1, h0))
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches

    const controls = new OrbitControls(s.camera, canvas)
    controls.target.set(0, 1.3, 0)
    controls.enablePan = false
    controls.enableZoom = false
    controls.enableDamping = true
    controls.minPolarAngle = Math.PI * 0.34
    controls.maxPolarAngle = Math.PI * 0.54
    controls.autoRotate = autoRotate && !reduced
    controls.autoRotateSpeed = 0.9
    controls.update()

    const resize = () => {
      const { width, height } = host.getBoundingClientRect()
      if (!width || !height) return
      renderer.setSize(width, height, false)
      composer.setSize(width, height)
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
      if (!reduced) s.update(clock.getElapsedTime())
      controls.update()
      composer.render()
    }
    loop()

    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
      io.disconnect()
      controls.dispose()
      composer.dispose()
      s.dispose()
      renderer.dispose()
      canvas.remove()
    }
  }, [traits, autoRotate])

  return <div ref={ref} role="img" aria-label={label ?? `Sats Gnome ${traits.id} in 3D. Drag to turn it.`} className={cn("relative overflow-hidden", className)} />
}
