import { StrictMode, useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Trans, useTranslation } from 'react-i18next'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import { useAuth } from './db/auth'
import { db, supabase } from './db/supabase'
import { useFixedTheme, useThemeCatalog } from './db/theme'
import './i18n'
import { AboutScreen } from './screens/AboutScreen'
import { ChatScreen } from './screens/ChatScreen'
import { InviteScreen } from './screens/InviteScreen'
import { LoggedInScreen } from './screens/LoggedInScreen'
import { LoggedOutScreen } from './screens/LoggedOutScreen'
import { MessageScreen } from './screens/MessageScreen'
import { SharedWorkspaceScreen } from './screens/SharedWorkspaceScreen'
import { UserMenu } from './screens/UserMenu'
import './style.css'
import { Layout } from './ui/Layout'
import { hasOAuthCallback, withoutOAuthCallback } from './util/oauthCallback'
import { getStoredRole, type Role } from './util/roleRoute'
import { getStoredTopic } from './util/topicPreference'
import { useAppRoute } from './util/useAppRoute'
import { getStoredWorkspace } from './util/workspaceData'

type AppRouteProps = {
  role: Role
  isInvitationRoute?: boolean
  isMessageRoute?: boolean
  isChatRoute?: boolean
  isSharedRoute?: boolean
}

function AuthenticatedApp({
  role,
  isInvitationRoute = false,
  isMessageRoute = false,
  isChatRoute = false,
  isSharedRoute = false,
}: AppRouteProps) {
  const { t } = useTranslation()
  const { chooseRole, workspaceId, invitationToken, location, navigate } = useAppRoute(
    role,
    isInvitationRoute,
    isChatRoute,
    isSharedRoute,
  )
  // Standalone routes derive their workspace and role from data, not the URL.
  const isStandaloneRoute = isMessageRoute || isChatRoute || isSharedRoute
  const wideHeader = isStandaloneRoute || workspaceId !== null
  const [callbackExpected] = useState(() => hasOAuthCallback(location))
  const { session, initialized, busy, error, signIn, signOut } = useAuth(callbackExpected)
  const callbackHandled = useRef(false)
  const [unavailableWorkspace, setUnavailableWorkspace] = useState<string | null>(null)
  const chatKey = isChatRoute && session ? `${session.user.id}:${location.pathname}` : null
  const [chat, setChat] = useState<{ key: string; role: Role } | null>(null)
  const handleChatRole = useCallback((resolved: Role | null) => {
    setChat(chatKey && resolved ? { key: chatKey, role: resolved } : null)
  }, [chatKey])
  const chatRole = chat && chat.key === chatKey ? chat.role : undefined

  // The shared route's verified role, resolved from workspace membership
  // data (never from the URL or the remembered role). Null while
  // unresolved, signed out, unavailable, or on error — used to keep header
  // navigation from restoring private preparation in those cases.
  const [sharedRole, setSharedRole] = useState<Role | null>(null)
  const workspaceKey = session && workspaceId !== null ? `${session.user.id}:${workspaceId}` : null
  const handleWorkspaceUnavailable = useCallback(
    (unavailable: boolean) => {
      setUnavailableWorkspace(unavailable ? workspaceKey : null)
    },
    [workspaceKey],
  )

  // Reset as soon as the destination or account changes, so a stale role
  // from a previous shared workspace can't enable header navigation early.
  useEffect(() => {
    setSharedRole(null)
  }, [isSharedRoute, workspaceId, session?.user.id])

  useEffect(() => {
    if (!initialized || session === undefined || callbackHandled.current) return
    callbackHandled.current = true
    const clean = withoutOAuthCallback(location)
    // Supabase may already have removed code through history.replaceState;
    // navigating also synchronizes React Router's location with the browser.
    if (clean.search !== location.search || clean.hash !== location.hash) {
      navigate({ pathname: location.pathname, ...clean }, { replace: true })
    }
  }, [initialized, session, location, navigate])

  function handleSignIn() {
    const clean = withoutOAuthCallback(location)
    void signIn(window.location.origin + location.pathname + clean.search)
  }

  async function handleSignOut() {
    // Keep an unavailable link for account switching; ordinary logout returns
    // to the overview. Scope the result to the current account and workspace.
    const keepDestination =
      isInvitationRoute ||
      isStandaloneRoute ||
      (workspaceKey !== null && unavailableWorkspace === workspaceKey)
    const signedOut = await signOut()
    if (signedOut && !keepDestination) navigate(`/${role}`, { replace: true })
  }

  const themes = useThemeCatalog()

  // LoggedInScreen owns theming, but only while it's actually mounted (signed
  // in with a specific workspace in the URL). Signed out always wins here,
  // regardless of the URL, since LoggedInScreen never renders in that case —
  // otherwise signing out while viewing a workspace left its theme stuck.
  // The invitation route gets its own fixed theme; it must be decided here
  // (not in InviteScreen) because this effect runs after the child's.
  // Chat routes are the exception: ChatScreen owns their signed-in fallback
  // and workspace theme.
  useFixedTheme(
    themes,
    !session
      ? 'signed_out'
      : isInvitationRoute
        ? 'invitation'
        : isChatRoute
          ? null
          : isSharedRoute
            ? 'signed_in'
            : workspaceId === null
              ? 'signed_in'
              : null,
  )

  if (!initialized || session === undefined)
    return (
      <Layout wideHeader={wideHeader} homeTo={null}>
        <p role='status'>{t('auth.checking')}</p>
      </Layout>
    )

  // The shared route never navigates home via the remembered role: while
  // membership is unresolved, signed out, unavailable, or on error, the
  // logo is disabled rather than risk restoring private preparation.
  const homeTo = isSharedRoute ? (sharedRole ? `/${sharedRole}?shared=1` : null) : undefined
  const sharedOverviewHref = isSharedRoute && sharedRole ? `/${sharedRole}?shared=1` : undefined

  return (
    <Layout
      wideHeader={wideHeader}
      homeTo={homeTo}
      roleLabel={
        session
          ? isSharedRoute
            ? t('shared.navLabel')
            : !isStandaloneRoute
              ? t(`connections.roles.${role}`)
              : undefined
          : undefined
      }
      narrow={!session || (workspaceId === null && !isChatRoute && !isSharedRoute)}
      actions={
        session && (
          <UserMenu
            db={db}
            userId={session.user.id}
            role={isSharedRoute ? (sharedRole ?? undefined) : isStandaloneRoute ? chatRole : role}
            overviewHref={isChatRoute ? `/${chatRole ?? role}` : sharedOverviewHref}
            busy={busy}
            onSignOut={handleSignOut}
          />
        )
      }>
      {error && <p role='alert'>{error}</p>}
      {session ? (
        isChatRoute ? (
          <ChatScreen
            onRoleResolved={handleChatRole}
            key={`${session.user.id}:${location.pathname}`}
            userId={session.user.id}
            themes={themes}
          />
        ) : isMessageRoute ? (
          <MessageScreen key={`${session.user.id}:${location.pathname}`} userId={session.user.id} />
        ) : isSharedRoute ? (
          <SharedWorkspaceScreen
            key={`${session.user.id}:${workspaceId}`}
            userId={session.user.id}
            workspaceId={workspaceId}
            onRoleResolved={setSharedRole}
          />
        ) : isInvitationRoute ? (
          <InviteScreen
            key={`${session.user.id}:${session.user.email ?? ''}:${invitationToken}`}
            token={invitationToken}
            userEmail={session.user.email ?? ''}
          />
        ) : (
          <LoggedInScreen
            key={`${session.user.id}:${role}:${workspaceId}`}
            userId={session.user.id}
            role={role}
            workspaceId={workspaceId}
            onWorkspaceUnavailable={handleWorkspaceUnavailable}
            themes={themes}
          />
        )
      ) : (
        <LoggedOutScreen
          role={role}
          busy={busy}
          isInvitationRoute={isInvitationRoute}
          hideRoleSwitch={isStandaloneRoute}
          onChooseRole={chooseRole}
          onSignIn={handleSignIn}
        />
      )}
    </Layout>
  )
}

function App(props: AppRouteProps) {
  const { t } = useTranslation()
  if (supabase) return <AuthenticatedApp {...props} />
  return (
    <Layout>
      <h1>{t('setup.title')}</h1>
      <p>
        <Trans i18nKey='setup.text' components={{ code: <code /> }} />
      </p>
    </Layout>
  )
}

function RememberedDestination({ restoreWorkspace = false }: { restoreWorkspace?: boolean }) {
  const { search, hash } = useLocation()
  // Only the root route with no search restores a workspace. Explicit links
  // and unknown paths retain their query parameters and use the remembered role.
  const workspace = restoreWorkspace && !search ? getStoredWorkspace() : null

  const params = new URLSearchParams()

  if (workspace) {
    params.set('workspace', workspace.id)

    const topicId = getStoredTopic(workspace.id)
    if (topicId) params.set('topic', topicId)
  }

  const destination = workspace
    ? `/${workspace.role}?${params.toString()}`
    : `/${getStoredRole() ?? 'client'}${search}`

  return <Navigate to={destination + hash} replace />
}

function ChatRoute() {
  // The remembered role only chooses the signed-out/sign-in shell; the chat
  // page derives the real role from the workspace owner in the database.
  return <App role={getStoredRole() ?? 'client'} isChatRoute />
}

function SharedRoute() {
  // The remembered role only chooses the signed-out/sign-in shell; the
  // shared workspace page derives the real role from verified membership.
  return <App role={getStoredRole() ?? 'client'} isSharedRoute />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path='/about' element={<AboutScreen />} />
        <Route path='/' element={<RememberedDestination restoreWorkspace />} />
        <Route path='/client' caseSensitive element={<App role='client' />} />
        <Route path='/therapist' caseSensitive element={<App role='therapist' />} />
        <Route path='/invite' caseSensitive element={<App role='client' isInvitationRoute />} />
        <Route
          path='/message/:messageId'
          caseSensitive
          element={<App role='client' isMessageRoute />}
        />
        <Route path='/chat/:messageId' caseSensitive element={<ChatRoute />} />
        <Route path='/shared' caseSensitive element={<SharedRoute />} />
        <Route path='*' element={<RememberedDestination />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
