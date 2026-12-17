import { lazy, StrictMode, Suspense, useEffect, useLayoutEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { isLanding } from "@/landing/where"
import "@/index.css"

/** Shown when a page's code can't be loaded: offline, or the site was updated while this tab was open. */
function Reload() {
  return (
    <div className="app">
      <main>
        <div className="page-head"><div><h1>This page didn’t load</h1><p className="quiet">Either you’re offline, or Realm Tap was updated while this tab was open.</p></div></div>
        <div className="row"><button type="button" className="btn" onClick={() => window.location.reload()}>Load it again</button></div>
      </main>
    </div>
  )
}

// Two separate downloads, so that the landing page never waits for the wallet, the chain or the 3D code. The app is
// only loaded once it is opened, because the address it is opened with decides which network it reads (lib/config.ts).
const Landing = lazy(() => import("@/landing/landing").catch(() => ({ default: Reload })))
const App = lazy(() => import("@/App").catch(() => ({ default: Reload })))

function Root() {
  const [landing, setLanding] = useState(() => isLanding(window.location))
  useEffect(() => {
    const onChange = () => {
      const next = isLanding(window.location)
      if (next === landing) return
      setLanding(next)
      window.scrollTo(0, 0)
    }
    window.addEventListener("hashchange", onChange)
    return () => window.removeEventListener("hashchange", onChange)
  }, [landing])
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("on-landing", landing)
  }, [landing])
  return <Suspense fallback={null}>{landing ? <Landing /> : <App />}</Suspense>
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
