import { isAddress } from '@solana/kit'
import { z } from 'zod'

import { SUPPORTED_FIATS } from '../constants.js'

/** A base58 Solana address. Validated before it is ever placed in an upstream URL path. */
export const SolanaAddress = z.string().refine((s) => isAddress(s), { message: 'Invalid Solana address' })

export const Fiat = z
  .string()
  .transform((s) => s.toUpperCase())
  .pipe(z.enum(SUPPORTED_FIATS))

/** A positive decimal string such as "15000" or "12.50" (no exponent, max 12 fraction digits). */
export const DecimalString = z.string().regex(/^(0|[1-9]\d{0,15})(\.\d{1,12})?$/, 'Invalid decimal amount')

export class HttpError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 410 | 422 | 429 | 502 | 503,
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'HttpError'
  }
}

export function parseOr400<T>(schema: z.ZodType<T>, value: unknown, what: string): T {
  const r = schema.safeParse(value)
  if (!r.success) throw new HttpError(400, 'invalid_request', `${what}: ${r.error.issues[0]?.message ?? 'invalid'}`)
  return r.data
}
