/** The sections of the landing page that can be linked to. None of them is the name of a page of the app. */
export const SECTIONS = { top: "top", how: "how-it-works", get: "what-you-can-get", proof: "the-proof", build: "for-builders" } as const

/**
 * Whether the address is the landing page: the bare address, or one of its sections. Everything else is the app, where
 * "#/" is the market. Links that choose a network were made for the app, so they open it even without a page.
 * index.html makes the same choice for the bare address, to paint the right background before this runs.
 */
export function isLanding({ hash, search }: Location): boolean {
  const id = hash.replace(/^#/, "")
  if (id) return (Object.values(SECTIONS) as string[]).includes(id)
  const params = new URLSearchParams(search)
  return !params.has("network") && !params.has("rpc")
}
