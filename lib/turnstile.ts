type Turnstile = { render: (box: HTMLElement, options: Record<string, unknown>) => string; remove: (id: string) => void }

const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
if (!siteKey) throw new Error("Set NEXT_PUBLIC_TURNSTILE_SITE_KEY in .env.local (see .env.example)")

let script: Promise<Turnstile | undefined> | undefined

/** Safe to call early, so the script is there by the time someone submits. A failed load is tried again on the next call. */
export function loadTurnstile() {
  return (script ??= new Promise((resolve) => {
    const el = document.createElement("script")
    el.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
    const giveUp = () => {
      clearTimeout(timer)
      el.remove()
      script = undefined
      resolve(undefined)
    }
    const timer = setTimeout(giveUp, 10_000) // some networks drop the request without an error, which would leave the form stuck
    el.onload = () => {
      clearTimeout(timer)
      resolve((window as unknown as { turnstile?: Turnstile }).turnstile)
    }
    el.onerror = giveUp
    document.head.appendChild(el)
  }))
}

/**
 * Cloudflare's bot check. Shows in `box` only if it needs a click. Gives a token that works for one Supabase Auth call, or
 * undefined if the check didn't load or pass: send that too, since Supabase is what enforces the check (error "captcha_failed").
 */
export async function botCheck(box: HTMLElement) {
  const turnstile = await loadTurnstile()
  if (!turnstile) return undefined
  let id = ""
  const token = await new Promise<string | undefined>((resolve) => {
    id = turnstile.render(box, {
      sitekey: siteKey,
      appearance: "interaction-only",
      theme: "light", // the site has no dark mode
      callback: resolve,
      "error-callback": () => resolve(undefined),
      "unsupported-callback": () => resolve(undefined),
    })
  })
  turnstile.remove(id)
  return token
}
