// ─── iPhone photos (HEIC) to JPEG, in the browser ────────────────────────────
//
// iPhones save photos as HEIC. Safari usually hands a website a JPEG copy,
// but not always (Files app, some share sheets, Chrome on iPhone, photos sent
// to an Android phone), and only Safari can show a HEIC itself. So a HEIC is
// converted to JPEG before it's uploaded. The converter (heic-to, ~3MB) loads
// only when a HEIC is actually picked.

const HEIC_NAME = /\.(heic|heif)$/i
const HEIC_TYPE = /^image\/(heic|heif)(-sequence)?$/i
/** The HEIF "brands" that mean HEVC-coded (HEIC) images. AVIF isn't here: browsers show those. */
const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis'])

/** True if the file is a HEIC, going by its type, its name or its first bytes. */
export async function isHeicFile(file: File): Promise<boolean> {
  if (HEIC_TYPE.test(file.type) || HEIC_NAME.test(file.name)) return true
  // Some phones send a HEIC with no type, or with a .jpg name.
  if (file.type && file.type !== 'application/octet-stream' && !/^image\/jpe?g$/i.test(file.type)) return false
  try {
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
    const text = String.fromCharCode(...head)
    return text.slice(4, 8) === 'ftyp' && HEIC_BRANDS.has(text.slice(8, 12).toLowerCase())
  } catch {
    return false
  }
}

/** The file itself, or a JPEG copy of it if it's a HEIC. */
export async function toJpegIfHeic(file: File): Promise<File> {
  if (!(await isHeicFile(file))) return file
  const { heicTo } = await import('heic-to')
  const jpeg = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.92 })
  const name = `${file.name.replace(/\.[^.]*$/, '') || 'photo'}.jpg`
  return new File([jpeg], name, { type: 'image/jpeg', lastModified: file.lastModified })
}
