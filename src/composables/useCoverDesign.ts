// ─── A story's printed-cover design: load, save, photos ──────────────────────
//
// The design lives in story_projects.cover_design (server/sql/cover_design.sql).
// Photos are referenced by their path in the private story-images bucket and
// signed only when needed, because signed links expire after a week.

import { supabase } from '../lib/supabase'
import { defaultDesign, normaliseDesign, type CoverDesign } from '../lib/coverDesign'
import { extractStoragePath } from '../lib/storyImageUrls'

const BUCKET = 'story-images'
const SIGN_SECONDS = 60 * 60   // an hour: long enough to preview and print

export interface CoverPhotoOption {
  path: string
  url: string
  /** Where it came from, for the picker's label. */
  source: 'cover' | 'answer' | 'upload'
}

interface StoryLike {
  id: string
  title?: string | null
  cover_image_url?: string | null
  cover_design?: unknown
}

/** The design to use for a story: its saved one, or Original with today's defaults. */
export function designForStory(story: StoryLike, defaultSubtitle: string | null): CoverDesign {
  const coverPath = story.cover_image_url ? extractStoragePath(story.cover_image_url) : null
  const fallback = defaultDesign({ title: story.title || 'My Story', subtitle: defaultSubtitle, photoPath: coverPath })
  return normaliseDesign(story.cover_design, fallback)
}

/** True if the story has a design of its own (not just the defaults). */
export const hasSavedDesign = (story: StoryLike) =>
  !!story.cover_design && typeof story.cover_design === 'object'

/**
 * The saved design, read fresh from the database (used after payment, so the
 * cover is made from exactly what was saved). null if there isn't one, or if
 * the column doesn't exist yet.
 */
export async function fetchSavedDesign(storyId: string): Promise<unknown | null> {
  const { data, error } = await supabase
    .from('story_projects')
    .select('cover_design')
    .eq('id', storyId)
    .maybeSingle()
  if (error) {
    console.warn('Could not read the saved cover design:', error.message)
    return null
  }
  return (data as any)?.cover_design ?? null
}

export async function saveDesign(storyId: string, design: CoverDesign): Promise<boolean> {
  const { error } = await supabase
    .from('story_projects')
    .update({ cover_design: design })
    .eq('id', storyId)
  if (error) console.error('Could not save the cover design:', error.message)
  return !error
}

export async function signPhoto(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, SIGN_SECONDS)
  if (error || !data?.signedUrl) {
    console.warn('Could not sign a cover photo:', error?.message)
    return null
  }
  return data.signedUrl
}

/**
 * Photos the customer can put on the cover: one uploaded for the cover (the
 * saved design's, if it isn't one of the others), the cover image, then
 * every answer's photo.
 */
export async function storyPhotos(story: StoryLike, chosenPath?: string | null): Promise<CoverPhotoOption[]> {
  const paths: Array<{ path: string; source: CoverPhotoOption['source'] }> = []
  const coverPath = story.cover_image_url ? extractStoragePath(story.cover_image_url) : null
  if (coverPath) paths.push({ path: coverPath, source: 'cover' })

  const { data } = await supabase
    .from('story_images')
    .select('image_url, created_at')
    .eq('project_id', story.id)
    .order('created_at', { ascending: true })
  for (const row of (data as Array<{ image_url: string | null }> | null) ?? []) {
    const p = row.image_url ? extractStoragePath(row.image_url) : null
    if (p && !paths.some((x) => x.path === p)) paths.push({ path: p, source: 'answer' })
  }
  if (chosenPath && !paths.some((x) => x.path === chosenPath)) paths.unshift({ path: chosenPath, source: 'upload' })
  if (!paths.length) return []

  const { data: signed } = await supabase.storage
    .from(BUCKET)
    .createSignedUrls(paths.map((p) => p.path), SIGN_SECONDS)
  const byPath = new Map((signed ?? []).filter((s) => s.signedUrl && s.path).map((s) => [s.path as string, s.signedUrl]))
  return paths.flatMap((p) => (byPath.has(p.path) ? [{ ...p, url: byPath.get(p.path)! }] : []))
}

/**
 * A photo uploaded just for the printed cover. It sits beside the story's
 * cover images (same folder, same access rules) but doesn't replace the
 * cover image used in the PDF download.
 */
export async function uploadCoverPhoto(storyId: string, file: File): Promise<CoverPhotoOption> {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
  const path = `covers/${storyId}-print-${Date.now()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { upsert: false, contentType: file.type || undefined })
  if (error) throw new Error(error.message)
  const url = await signPhoto(path)
  if (!url) throw new Error('The photo was uploaded but could not be opened. Please try again.')
  return { path, url, source: 'upload' }
}
