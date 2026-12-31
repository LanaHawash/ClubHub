import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
} from 'react'

import type {
  SignedInAccount,
} from './pages/SignIn'

import { setMessagingSession } from './api/messagingPending'

import Home from './pages/Home'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import AuthLayout from './components/AuthLayout'
import { PageBoundary, PageWaiting } from './components/PageLoading'
import { useWaitingCounts } from './hooks/useWaitingCounts'

const SignIn = lazy(() => import('./pages/SignIn'))
const SignUp = lazy(() => import('./pages/SignUp'))

const CreatePassword = lazy(
  () => import('./pages/CreatePassword'),
)

const ForgotPassword = lazy(
  () => import('./pages/ForgotPassword'),
)

const ResetPassword = lazy(
  () => import('./pages/ResetPassword'),
)

const VerifyEmail = lazy(
  () => import('./pages/VerifyEmail'),
)

const loadEvents = () => import('./pages/Events')
const Events = lazy(loadEvents)
const loadClubs = () => import('./pages/Clubs')
const Clubs = lazy(loadClubs)

const loadDashboard = () => import('./pages/Dashboard')
const Dashboard = lazy(loadDashboard)

const loadClubPage = () => import('./pages/ClubPage')
const ClubPage = lazy(loadClubPage)

const StaffApp = lazy(
  () => import('./staff/StaffApp'),
)

const ChangePassword = lazy(
  () => import('./pages/ChangePassword'),
)

const loadStudentProfile = () => import('./pages/StudentProfile')
const StudentProfile = lazy(loadStudentProfile)

const loadClubAdminDashboard = () => import('./staff/ClubAdminDashboard')
const ClubAdminDashboard = lazy(loadClubAdminDashboard)

type Page =
  | 'home'
  | 'clubs'
  | 'club'
  | 'events'
  | 'dashboard'
  | 'admin'
  | 'club-admin'
  | 'signin'
  | 'signup'
  | 'forgot'
  | 'reset'
  | 'verify'
  | 'password'
  | 'change-password'
  | 'profile'
  | 'staff'
  

type Session = {
  account: SignedInAccount
  accessToken: string
  expiresAt: number
}
type RefreshResponse = {
  accessToken: string
  expiresIn: number
}

type ClubAdminAssignment = {
  id: string
  clubId: string
  position: 'PRESIDENT' | 'SECOND_ADMIN'
  club: {
    id: string
    name: string
    logoUrl: string | null
  }
}

// Remembers only the kind of account, so a refresh opens the right page at once.
const ROLE_KEY = 'clubhub:last-role'
// Where to return after "Try again" reloads the site.
const RETURN_KEY = 'clubhub:return-to'
const RETURN_PAGES: Page[] = ['home', 'clubs', 'club', 'events', 'dashboard', 'profile']

function readStored(storage: 'localStorage' | 'sessionStorage', key: string) {
  try {
    return window[storage].getItem(key)
  } catch {
    return null
  }
}

function writeStored(storage: 'localStorage' | 'sessionStorage', key: string, value: string | null) {
  try {
    if (value === null) window[storage].removeItem(key)
    else window[storage].setItem(key, value)
  } catch {
    // The site works without storage.
  }
}

function readReturnPage(): { page: Page; clubId: string | null } | null {
  const [page, clubId] = (readStored('sessionStorage', RETURN_KEY) ?? '').split(' ')
  const known = RETURN_PAGES.find(item => item === page)
  if (!known || (known === 'club' && !clubId)) return null
  return { page: known, clubId: clubId || null }
}

function prepare(loaders: (() => Promise<unknown>)[]) {
  const run = () => loaders.forEach(load => void load().catch(() => {}))
  if ('requestIdleCallback' in window) {
    const id = window.requestIdleCallback(run, { timeout: 3000 })
    return () => window.cancelIdleCallback(id)
  }
  const id = setTimeout(run, 1200)
  return () => clearTimeout(id)
}

let refreshPromise: Promise<RefreshResponse> | null = null

function refreshAccessToken(): Promise<RefreshResponse> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const response = await fetch('/api/auth/refresh-token', {
        method: 'POST',
        credentials: 'same-origin',
      })

      if (!response.ok) {
        throw new Error('Session expired')
      }

      const result: RefreshResponse = await response.json()

      if (
        !result.accessToken ||
        !Number.isFinite(result.expiresIn) ||
        result.expiresIn <= 0
      ) {
        throw new Error('Invalid refresh response')
      }

      return result
    })().finally(() => {
      refreshPromise = null
    })
  }

  return refreshPromise
}
function App() {
  const [registrationUniversityId, setRegistrationUniversityId] = useState('')
  const [registrationToken, setRegistrationToken] = useState('')
  const [eventsOnPast, setEventsOnPast] = useState(false)
  const [page, setPage] = useState<Page>(() => {
  const params = new URLSearchParams(window.location.search)

    return params.has('resetToken') ? 'reset' : readReturnPage()?.page ?? 'home'
  })

  const [resetToken, setResetToken] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    return params.get('resetToken') ?? ''
  })
  useEffect(() => {
  if (window.location.search.includes('resetToken=')) {
    window.history.replaceState(
      {},
      '',
      window.location.pathname,
    )
  }
}, [])
  const [session, setSession] = useState<Session | null>(null)
  const [restoring, setRestoring] = useState(true)
  const [lastRole] = useState(() => readStored('localStorage', ROLE_KEY))
  const [selectedClubId, setSelectedClubId] = useState<string | null>(() => readReturnPage()?.clubId ?? null)

  // Which part of the dashboard or staff pages the nav bar asked for.
  const [communicationRequest, setCommunicationRequest] =
    useState<'notifications' | 'messages' | null>(null)

  useEffect(() => {
    writeStored('sessionStorage', RETURN_KEY, null)
  }, [])

  const sessionVersionRef = useRef(0)
 const [clubAdminResult, setClubAdminResult] =
  useState<{
    accountId: string
    accessToken: string
    assignment: ClubAdminAssignment | null
  } | null>(null)

const studentAccountId =
  session?.account.role === 'STUDENT'
    ? session.account.id
    : null

const studentAccessToken =
  session?.account.role === 'STUDENT'
    ? session.accessToken
    : null

const clubAdminAssignment =
  studentAccountId &&
  studentAccessToken &&
  clubAdminResult?.accountId === studentAccountId &&
  clubAdminResult.accessToken === studentAccessToken
    ? clubAdminResult.assignment
    : null


  const [managedClubId, setManagedClubId] =
    useState<string | null>(null)
useEffect(() => {
  let cancelled = false
  const version = sessionVersionRef.current

  async function restoreSession() {
    try {
      const result = await refreshAccessToken()

      const meResponse = await fetch('/api/auth/me', {
        headers: {
          Authorization: `Bearer ${result.accessToken}`,
        },
      })

      if (!meResponse.ok) {
        throw new Error('Unable to verify session')
      }

      const account: SignedInAccount = await meResponse.json()

      if (
        !cancelled &&
        version === sessionVersionRef.current &&
        account.status === 'ACTIVE'
      ) {
        setMessagingSession(result.accessToken, account.id)
        setSession({
          account,
          accessToken: result.accessToken,
          expiresAt: Date.now() + result.expiresIn * 1000,
        })

      if (
  account.role === 'DEANSHIP' ||
  account.role === 'SUPERVISOR' ||
  account.role === 'CLUB'
) {
  setPage((currentPage) =>
    currentPage === 'reset'
      ? 'reset'
      : account.role === 'DEANSHIP'
        ? 'admin'
        : account.role === 'SUPERVISOR'
          ? 'staff'
          : 'club-admin'
  )
}
      }
    } catch {
      // No valid session exists.
      if (!cancelled && version === sessionVersionRef.current) {
        writeStored('localStorage', ROLE_KEY, null)
        setPage(current => current === 'dashboard' || current === 'profile' ? 'home' : current)
      }
    } finally {
      if (!cancelled) setRestoring(false)
    }
  }

  void restoreSession()

  return () => {
    cancelled = true
  }
}, [])

const accountRole = session?.account.role

useEffect(() => {
  if (accountRole) writeStored('localStorage', ROLE_KEY, accountRole)
}, [accountRole])

const runsClub = Boolean(clubAdminAssignment)

// The likely next pages are fetched while nothing else happens, so they open at once.
useEffect(() => prepare([
  loadClubs, loadClubPage, loadEvents,
  ...(accountRole === 'STUDENT' ? [loadDashboard, loadStudentProfile] : []),
  ...(runsClub ? [loadClubAdminDashboard] : []),
]), [accountRole, runsClub])

useEffect(() => {
  if (!session) return

  let cancelled = false

  const remainingMs = Math.max(
    0,
    session.expiresAt - Date.now() - 60_000,
  )

  const timeout = window.setTimeout(async () => {
    const version = sessionVersionRef.current

    try {
      const result = await refreshAccessToken()

      if (cancelled || version !== sessionVersionRef.current) {
        return
      }

      setMessagingSession(result.accessToken, session.account.id)
      setSession((current) =>
        current
          ? {
              ...current,
              accessToken: result.accessToken,
              expiresAt: Date.now() + result.expiresIn * 1000,
            }
          : null,
      )
    } catch {
      if (!cancelled && version === sessionVersionRef.current) {
        setMessagingSession(null)
        writeStored('localStorage', ROLE_KEY, null)
        setSession(null)
        setPage('home')
      }
    }
  }, remainingMs)

  return () => {
    cancelled = true
    window.clearTimeout(timeout)
  }
}, [session])
useEffect(() => {
  if (!studentAccountId || !studentAccessToken) {
    return
  }

  const controller = new AbortController()

  const accountId = studentAccountId
  const accessToken = studentAccessToken

  let inProgress = false

  async function loadAssignment() {
    if (
      inProgress ||
      controller.signal.aborted
    ) {
      return
    }

    inProgress = true

    try {
      const response = await fetch(
        '/api/clubs/my-admin-assignments',
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
          signal: controller.signal,
          cache: 'no-store',
        },
      )

      if (!response.ok) {
        throw new Error('Unable to load club assignment')
      }

      const assignments: ClubAdminAssignment[] =
        await response.json()

      if (!controller.signal.aborted) {
        setClubAdminResult({
          accountId,
          accessToken,
          assignment: assignments[0] ?? null,
        })
      }
    } catch {
      if (!controller.signal.aborted) {
        setClubAdminResult({
          accountId,
          accessToken,
          assignment: null,
        })
      }
    } finally {
      inProgress = false
    }
  }

  void loadAssignment()

  function refreshOnFocus() {
    void loadAssignment()
  }

  window.addEventListener('focus', refreshOnFocus)

  return () => {
    controller.abort()

    window.removeEventListener(
      'focus',
      refreshOnFocus,
    )
  }
}, [
  studentAccountId,
  studentAccessToken,
])

  function handleSignedIn(
  account: SignedInAccount,
  accessToken: string,
  expiresIn: number,
) {
  sessionVersionRef.current += 1

  setMessagingSession(null)
  setMessagingSession(accessToken, account.id)
  setSession({
    account,
    accessToken,
    expiresAt: Date.now() + expiresIn * 1000,
  })

setPage(
  account.role === 'DEANSHIP'
    ? 'admin'
    : account.role === 'SUPERVISOR'
      ? 'staff'
      : account.role === 'CLUB'
        ? 'club-admin'
        : 'home'
)
}
async function handleSignOut() {
  setMessagingSession(null)
  sessionVersionRef.current += 1

  setSession(null)
  setClubAdminResult(null)
  setManagedClubId(null)
  setSelectedClubId(null)
  setCommunicationRequest(null)
  writeStored('localStorage', ROLE_KEY, null)
  setPage('home')

  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    })
  } catch {
    // Local session has already been cleared.
  }
}

  function openClub(clubId: string) {
  setSelectedClubId(clubId)
  setPage('club')
  window.scrollTo(0, 0)
}

const onStudentSite = !['club-admin', 'admin', 'staff'].includes(page)
const waiting = useWaitingCounts(session?.accessToken ?? null, accountRole, onStudentSite)

// A page that could not be fetched is fetched again by loading the site afresh.
function reloadHere() {
  writeStored('sessionStorage', RETURN_KEY, `${page} ${page === 'club' ? selectedClubId ?? '' : ''}`.trim())
  window.location.reload()
}

function openCommunication(mode: 'notifications' | 'messages') {
  setCommunicationRequest(mode)
  setPage(accountRole === 'DEANSHIP' ? 'admin' : accountRole === 'SUPERVISOR' ? 'staff' : 'dashboard')
}

// Staff go straight to their own pages, without seeing Home first.
if (restoring && page === 'home' && (lastRole === 'DEANSHIP' || lastRole === 'SUPERVISOR')) {
  return <StaffWaiting />
}

if (page === 'club-admin') {
  if (
    !session ||
    session.account.role !== 'STUDENT' ||
    !managedClubId
  ) {
    return null
  }

  return (
    <PageBoundary key={page} onRetry={reloadHere}>
      <Suspense fallback={<StaffWaiting light />}>
        <ClubAdminDashboard
          accessToken={session.accessToken}
          accountId={session.account.id}
          clubId={managedClubId}
          onBack={() => setPage('dashboard')}
          onSignOut={handleSignOut}
        />
      </Suspense>
    </PageBoundary>
  )
}

if (page === 'admin' || page === 'staff') {
  if (
    !session ||
    !(
      session.account.role === 'DEANSHIP' ||
      session.account.role === 'SUPERVISOR'
    )
  ) {
    return null
  }

  // Prevent a supervisor from rendering the
  // Deanship administration route.
  if (
    (page === 'admin' && session.account.role !== 'DEANSHIP') ||
    (page === 'staff' && session.account.role !== 'SUPERVISOR')
  ) {
    return null
  }

  return (
    <PageBoundary key={page} onRetry={reloadHere}>
      <Suspense fallback={<StaffWaiting />}>
        <StaffApp
          role={session.account.role}
          accountId={session.account.id}
          name={session.account.supervisorProfile?.fullName}
          accessToken={session.accessToken}
          initialSection={communicationRequest ?? 'overview'}
          onStudentSite={() => {
            setCommunicationRequest(null)
            setPage('home')
          }}
          onSignOut={handleSignOut}
        />
      </Suspense>
    </PageBoundary>
  )
}
  const isSignUp = page === 'signup' || page === 'verify' || page === 'password'

  if (
  page === 'home' ||
  page === 'clubs' ||
  page === 'club' ||
  page === 'events' ||
  page === 'dashboard' || 
  page === 'profile'
) {
    return (
      <div className="flex min-h-screen flex-col bg-paper text-ink">
        <Navbar
          page={page === 'club' ? 'clubs' : page}
          onHome={() => setPage('home')}
          onClubs={() => setPage('clubs')}
          onEvents={() => {
            setEventsOnPast(false)
            setPage('events')
          }}
          restoring={restoring && Boolean(lastRole)}
          onNotifications={accountRole && accountRole !== 'CLUB' ? () => openCommunication('notifications') : undefined}
          onMessages={accountRole && accountRole !== 'CLUB' ? () => openCommunication('messages') : undefined}
          unreadNotifications={waiting.notifications}
          unreadMessages={waiting.messages}
          onSignIn={() => setPage('signin')}
          accountRole={session?.account.role}
          profilePhotoUrl={session?.account.profilePhotoUrl}
          onDashboard={() => {
            if (session?.account.role === 'DEANSHIP') {
              setPage('admin')
            } else if (session?.account.role === 'SUPERVISOR') {
              setPage('staff')
            }
           else if (session?.account.role === 'CLUB') {
            setPage('club-admin')
          } else if (session?.account.role === 'STUDENT') {
              setPage('dashboard')
            } else {
              setPage('signin')
            }
          }}
          onProfile={() => {
            if (session?.account.role === 'STUDENT') {
              setPage('profile')
            } else {
              setPage('signin')
            }
          }}
          signedInEmail={session?.account.email}
          onSignOut={handleSignOut}

          hasClubAdminAccess={Boolean(clubAdminAssignment)}

          onManageClub={() => {
            if (!clubAdminAssignment) return

            setManagedClubId(clubAdminAssignment.clubId)
            setPage('club-admin')
            window.scrollTo(0, 0)
          }}
        />
        <main className="flex-1">
          <PageBoundary key={page} onRetry={reloadHere}>
          <Suspense fallback={<PageWaiting page={page} />}>
          <div className="page-in">
        {page === 'home' ? (
          <Home
            onSignIn={() => setPage('signin')}
            onEvents={() => {
              setEventsOnPast(false)
              setPage('events')
            }}
            onPastEvents={() => {
              setEventsOnPast(true)
              setPage('events')
              window.scrollTo(0, 0)
            }}
            onClubClick={openClub}
            isSignedIn={Boolean(session)}
            accessToken={
              session?.account.role === 'STUDENT'
                ? session.accessToken
                : null
            }
            announcementAccessToken={session?.accessToken ?? null}
          />
        ) : page === 'clubs' ? (
          <Clubs
            onClubClick={openClub}
            accessToken={
              session?.account.role === 'STUDENT'
                ? session.accessToken
                : null
            }
          />
        ) : page === 'club' && selectedClubId ? (
          <ClubPage
  clubId={selectedClubId}

  accessToken={
    session?.account.role === 'STUDENT'
      ? session.accessToken
      : null
  }
  key={selectedClubId}
onClubClick={openClub}
isSignedIn={Boolean(session)}

  onSignIn={() => setPage('signin')}

  onBack={() => {
    setPage('clubs')

    window.scrollTo(0, 0)
  }}

  onDashboard={() => {
    setPage('dashboard')

    window.scrollTo(0, 0)
  }}
/>
        ) : page === 'events' ? (
<Events
  startWithPast={eventsOnPast}
  isSignedIn={Boolean(session)}
  onSignIn={() => setPage('signin')}
  onClubClick={openClub}
  accessToken={
    session?.account.role === 'STUDENT'
      ? session.accessToken
      : null
  }
/>
          ) : page === 'profile' && session?.account.role === 'STUDENT' ? (
<StudentProfile
  key={session.account.id}
  accessToken={session.accessToken}
  onBack={() => {
    setPage('dashboard')
    window.scrollTo(0, 0)
  }}
  onClub={openClub}
            onPhotoChanged={profilePhotoUrl => {
              const accountId = session.account.id

              setSession(current => {
                if (
                  !current ||
                  current.account.id !== accountId
                ) {
                  return current
                }

                return {
                  ...current,

                  account: {
                    ...current.account,

                    profilePhotoUrl,
                  },
                }
              })
            }}
          />
               ) : session?.account.role === 'STUDENT' ? (
                <Dashboard
                  account={session.account}
                  key={session.account.id}
                  communicationRequest={communicationRequest}
                  onCommunicationOpened={() => setCommunicationRequest(null)}
                  onUnreadChanged={waiting.refresh}
                  onEvents={() => {
                    setEventsOnPast(false)
                    setPage('events')
                    window.scrollTo(0, 0)
                  }}
                  onClubs={() => {setPage('clubs') 
                     window.scrollTo(0, 0)
                     }}
                  onProfile={() => {
                        setPage('profile')

                        window.scrollTo(0, 0)
                      }}
                  accessToken={session.accessToken}

                  onClub={(clubId) => {
                    setSelectedClubId(clubId)

                    setPage('club')

                    window.scrollTo(0, 0)
                  }}
                />
              ) : restoring ? <PageWaiting page={page} /> : null}
          </div>
          </Suspense>
          </PageBoundary>
        </main>

        <Footer />
      </div>
    )
  }

  let content
  if (page === 'signup') {
    content = (
      <SignUp
        onSignIn={() => setPage('signin')}
        onHome={() => setPage('home')}
        onContinue={(universityId) => {
          setRegistrationUniversityId(universityId)
          setRegistrationToken('')
          setPage('verify')
        }}
      />
    )
  } else if (page === 'forgot') {
  content = (
    <ForgotPassword
      onSignIn={() => setPage('signin')}
      onHome={() => setPage('home')}
    />
  )
} else if (page === 'reset') {
  content = (
    <ResetPassword
      token={resetToken}
      onSignIn={() => {
        setResetToken('')
        setPage('signin')
      }}
    />
  )
} 
else if (page === 'change-password') {
  content = session ? (
    <ChangePassword
      accessToken={session.accessToken}
      onBack={() => setPage('dashboard')}
      onPasswordChanged={() => {
        void handleSignOut()
        setPage('signin')
      }}
    />
  ) : (
    <SignIn
      onSignUp={() => setPage('signup')}
      onForgotPassword={() => setPage('forgot')}
      onHome={() => setPage('home')}
      onSignedIn={handleSignedIn}
    />
  )
}
else if (page === 'verify') {
    content = (
      <VerifyEmail
        universityId={registrationUniversityId}
        onBack={() => setPage('signup')}
        onVerified={(token) => {
          setRegistrationToken(token)
          setPage('password')
        }}
        onHome={() => setPage('home')}
      />
    )
  } else if (page === 'password') {
    content = (
      <CreatePassword
        universityId={registrationUniversityId}
        registrationToken={registrationToken}
        onHome={() => setPage('home')}
        onSignIn={() => {
          setRegistrationUniversityId('')
          setRegistrationToken('')
          setPage('signin')
        }}
      />
    )
  } else {
    content = (
      <SignIn
        onSignUp={() => { setRegistrationUniversityId(''); setRegistrationToken(''); setPage('signup') }}
        onForgotPassword={() => setPage('forgot')}
        onHome={() => setPage('home')}
        onSignedIn={handleSignedIn}
      />
    )
  }

  return (
    <AuthLayout isSignUp={isSignUp} pageKey={page}>
      <PageBoundary key={page} onRetry={reloadHere}>
        <Suspense fallback={<PageWaiting page="plain" />}>{content}</Suspense>
      </PageBoundary>
    </AuthLayout>
  )
}

/** The staff pages while they open: the side menu stays, the page fills in. */
function StaffWaiting({ light = false }: { light?: boolean }) {
  return (
    <div className="min-h-screen bg-paper text-ink lg:grid lg:grid-cols-[17rem_1fr]">
      <div aria-hidden="true" className={`h-[72px] lg:h-screen ${light ? 'bg-paper-2' : 'bg-ink'}`} />
      <main className="min-w-0 px-5 py-10 sm:px-8 lg:px-12">
        <PageWaiting page="staff" />
      </main>
    </div>
  )
}

export default App
