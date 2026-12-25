import { createContext, useContext, type CSSProperties, type ReactNode } from 'react'
import { participantStyle, useParticipantTheme, type Theme, type ThemeRole } from '@/db/theme'

type Styles = { viewer?: CSSProperties; counterpart?: CSSProperties }
const ParticipantStyles = createContext<Styles>({})

export function useParticipantStyles() {
  return useContext(ParticipantStyles)
}

export function ParticipantThemes({
  themes,
  userId,
  workspaceId,
  role,
  shared = false,
  children,
}: {
  themes: Theme[] | null
  userId: string
  workspaceId: string
  role: ThemeRole
  shared?: boolean
  children: ReactNode
}) {
  // Private preparation already applies the viewer's palette to the page.
  const viewer = useParticipantTheme(themes, userId, shared ? workspaceId : '', role, 'viewer')
  const counterpart = useParticipantTheme(themes, userId, workspaceId, role, 'counterpart')
  const styles = {
    viewer: participantStyle(viewer),
    counterpart: participantStyle(counterpart),
  }

  return <ParticipantStyles.Provider value={styles}>{children}</ParticipantStyles.Provider>
}
