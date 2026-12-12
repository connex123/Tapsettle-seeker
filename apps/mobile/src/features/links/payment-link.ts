/**
 * Payment links: a web address anyone can tap in a message. The page (docs/pay/ on the TapSettle
 * site) opens the request in TapSettle, or in any Solana wallet through the plain solana: request.
 * The Solana Pay request travels in the #fragment, so it never reaches a server log.
 */
export const SITE = 'https://connex123.github.io/Tapsettle-seeker/'
const PAY_PAGE = `${SITE}pay/`

export function paymentLink(solanaUri: string): string {
  return `${PAY_PAGE}#${encodeURIComponent(solanaUri)}`
}

export function paymentLinkMessage(p: { label: string; fiatDisplay: string; uri: string }): string {
  return `${p.label} is requesting ${p.fiatDisplay}. Pay in TapSettle or any Solana wallet:\n${paymentLink(p.uri)}`
}

/**
 * Pull a Solana Pay request out of whatever was pasted or scanned: a bare solana: URI, a TapSettle
 * payment link, or a whole message that contains either. Null when there is none.
 */
export function extractPaymentUri(text: string): string | null {
  const t = text.trim()
  if (!t) return null
  const link = t.match(/https?:\/\/[^\s]*\/pay\/?#([^\s]+)/i)
  if (link?.[1]) {
    try {
      const inner = decodeURIComponent(link[1])
      if (/^solana:/i.test(inner)) return inner
    } catch {
      return null
    }
  }
  const raw = t.match(/solana:[^\s"'<>]+/i)
  return raw ? raw[0] : null
}

const B64URL = /^[A-Za-z0-9_-]+$/

/** base64url of the request: survives every layer of link decoding (browser, Android, router). */
export function encodeRequestParam(solanaUri: string): string {
  const bytes = new TextEncoder().encode(solanaUri)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function decodeRequestParam(param: string): string | null {
  if (!B64URL.test(param)) return null
  try {
    const b64 = param.replace(/-/g, '+').replace(/_/g, '/')
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
    const text = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
    return /^solana:/i.test(text) ? text : null
  } catch {
    return null
  }
}

const REQUEST_KEYS = ['amount', 'spl-token', 'reference', 'label', 'message', 'memo']

/**
 * The request a checkout was opened with. `r` is the base64url form the web page sends. Older
 * links passed `uri` raw, and a deep link can arrive with it decoded and split at every `&`
 * (spl-token, reference… as separate params): put those back so the request is whole again.
 */
export function requestFromParams(params: Record<string, string | string[] | undefined>): string {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? ''
  const r = one(params.r)
  if (r) return decodeRequestParam(r) ?? ''
  let uri = one(params.uri)
  if (!uri) return ''
  for (const key of REQUEST_KEYS) {
    const v = one(params[key])
    if (v && !new RegExp(`[?&]${key}=`).test(uri))
      uri += `${uri.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(v)}`
  }
  return uri
}
