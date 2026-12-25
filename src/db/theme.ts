import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { db } from './supabase'

export type ThemeCategory = 'signed_out' | 'signed_in' | 'workspace' | 'invitation'
export type ThemeRole = 'therapist' | 'client'

export type Theme = {
  id: string
  category: ThemeCategory
  hue: number
  saturation: number
  default_for_role: ThemeRole | null
}

function applyTheme(theme: Pick<Theme, 'hue' | 'saturation'>) {
  const root = document.documentElement.style
  root.setProperty('--brand-h', String(theme.hue))
  root.setProperty('--brand-s', `${theme.saturation}%`)
}

// Fetches the small, shared theme catalog once. Open to read for every
// session (even signed out), so no auth dependency here.
export function useThemeCatalog() {
  const [themes, setThemes] = useState<Theme[] | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    db.from('themes')
      .select('id, category, hue, saturation, default_for_role')
      .abortSignal(controller.signal)
      .then(({ data }) => {
        if (!controller.signal.aborted && data) setThemes(data as Theme[])
      })
    return () => controller.abort()
  }, [db])

  return themes
}

// Applies the single fixed theme for signed_out/signed_in. Pass category
// as null to opt out (used when a specific workspace view owns theming
// instead).
export function useFixedTheme(themes: Theme[] | null, category: ThemeCategory | null) {
  useEffect(() => {
    if (!themes || !category) return
    const theme = themes.find((candidate) => candidate.category === category)
    if (theme) applyTheme(theme)
  }, [themes, category])
}

export function resolveWorkspaceTheme(
  themes: Theme[] | null,
  themeId: string | null | undefined,
  role: ThemeRole,
) {
  if (!themes || themeId === undefined) return undefined
  return (
    themes.find((theme) => theme.category === 'workspace' && theme.id === themeId) ??
    themes.find((theme) => theme.category === 'workspace' && theme.default_for_role === role)
  )
}

// Apply only to the participant's card. The document theme stays unchanged.
export function participantStyle(theme: Theme | undefined): CSSProperties | undefined {
  if (!theme) return undefined
  return {
    '--brand-h': String(theme.hue),
    '--brand-s': `${theme.saturation}%`,
  } as CSSProperties
}

type Preference = { key: string; id: string | null }

function usePreference(userId: string, workspaceId: string, owner: 'viewer' | 'counterpart') {
  const key = `${userId}:${workspaceId}:${owner}`
  const pending = useRef<AbortController | null>(null)
  const [preference, setPreference] = useState<Preference | null>(null)

  useEffect(() => {
    if (!workspaceId || !userId) return
    const controller = new AbortController()
    pending.current = controller
    const { signal } = controller

    async function load() {
      if (owner === 'counterpart') {
        const { data, error } = await db
          .rpc('get_counterpart_workspace_theme', { p_workspace_id: workspaceId })
          .abortSignal(signal)
        if (error) throw error
        return typeof data === 'string' ? data : null
      }

      const { data, error } = await db
        .from('workspace_theme_preferences')
        .select('theme_id')
        .eq('user_id', userId)
        .eq('workspace_id', workspaceId)
        .abortSignal(signal)
        .maybeSingle()
      if (error) throw error
      return typeof data?.theme_id === 'string' ? data.theme_id : null
    }

    void load()
      .catch((error) => {
        if (!signal.aborted) console.warn('Workspace theme unavailable', error)
        return null
      })
      .then((id) => {
        if (!signal.aborted) setPreference({ key, id })
      })
    return () => controller.abort()
  }, [key, owner, userId, workspaceId])

  // undefined while loading, null for the role default.
  const themeId = preference?.key === key ? preference.id : undefined
  function select(id: string) {
    // A late initial lookup must not overwrite the viewer's new choice.
    pending.current?.abort()
    setPreference({ key, id })
  }

  return { themeId, select }
}

// Read-only lookup for shared cards and the other participant in private preparation.
export function useParticipantTheme(
  themes: Theme[] | null,
  userId: string,
  workspaceId: string,
  viewerRole: ThemeRole,
  owner: 'viewer' | 'counterpart',
) {
  const { themeId } = usePreference(userId, workspaceId, owner)
  const role = owner === 'viewer' ? viewerRole : viewerRole === 'client' ? 'therapist' : 'client'
  return resolveWorkspaceTheme(themes, themeId, role)
}

// Applies the viewer's saved theme for one workspace, or their role's
// default when nothing is saved yet. Pass workspaceId as '' to opt out
// (no valid single workspace in view right now).
export function useWorkspaceTheme(
  themes: Theme[] | null,
  userId: string,
  workspaceId: string,
  role: ThemeRole,
) {
  const { themeId, select } = usePreference(userId, workspaceId, 'viewer')
  const active = resolveWorkspaceTheme(themes, themeId, role)

  useEffect(() => {
    if (workspaceId && active) applyTheme(active)
  }, [workspaceId, active])

  async function choose(nextThemeId: string) {
    select(nextThemeId)
    await db
      .from('workspace_theme_preferences')
      .upsert({ user_id: userId, workspace_id: workspaceId, theme_id: nextThemeId })
  }

  return { themeId, choose }
}
