/**
 * Which export variants in user_access count as a paid plan.
 *
 * Paid plans save 'text_only' (£3.99, £11.99) or 'with_images' (£7.99,
 * £17.99, £79). Until December 2026, redeemed gifts saved the gift's own
 * variant instead: 'all' for the £11.99 gift and 'premium' for the £17.99
 * and £79 gifts. Nothing recognised those, so those recipients were asked to
 * pay again after 5 answers. Gifts now save the paid variant, and these
 * checks accept the old values so gifts redeemed earlier work too.
 *
 * Only for rows where access_type === 'export': 'premium' is also a print
 * variant, which means something else.
 */
export function isImageExportVariant(variant: string | null | undefined): boolean {
  return variant === 'with_images' || variant === 'premium'
}

export function isTextExportVariant(variant: string | null | undefined): boolean {
  return variant === 'text_only' || variant === 'all'
}

export function isPaidExportVariant(variant: string | null | undefined): boolean {
  return isTextExportVariant(variant) || isImageExportVariant(variant)
}
