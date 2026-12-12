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
