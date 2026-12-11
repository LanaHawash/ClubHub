import { useEffect, useRef, useState } from 'react'
import SignIn, { type SignedInAccount } from './pages/SignIn'
import SignUp from './pages/SignUp'
import CreatePassword from './pages/CreatePassword'
import AuthLayout from './components/AuthLayout'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'
import VerifyEmail from './pages/VerifyEmail'
import Home from './pages/Home'
import Events from './pages/Events'
import Navbar from './components/Navbar'
import Clubs from './pages/Clubs'
import Dashboard from './pages/Dashboard'
import ClubPage from './pages/ClubPage'
import Footer from './components/Footer'
import StaffApp from './staff/StaffApp'
import ChangePassword from './pages/ChangePassword'
import StudentProfile from './pages/StudentProfile'
import ClubAdminDashboard from './staff/ClubAdminDashboard'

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
  const [page, setPage] = useState<Page>(() => {
  const params = new URLSearchParams(window.location.search)

    return params.has('resetToken') ? 'reset' : 'home'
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
  const [selectedClubId, setSelectedClubId] = useState<string | null>(null)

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
    }
  }

  void restoreSession()

  return () => {
    cancelled = true
  }
}, [])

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
  sessionVersionRef.current += 1

  setClubAdminResult(null)
  setManagedClubId(null)

  setSession(null)
  setClubAdminResult(null)
  setManagedClubId(null)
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

if (page === 'club-admin') {
  if (
    !session ||
    session.account.role !== 'STUDENT' ||
    !managedClubId
  ) {
    return null
  }

  return (
    <ClubAdminDashboard
  accessToken={session.accessToken}
  clubId={managedClubId}
  onBack={() => setPage('dashboard')}
  onSignOut={handleSignOut}
/>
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
    <StaffApp
      role={session.account.role}
      
      name={session.account.supervisorProfile?.fullName}
      accessToken={session.accessToken}
      onStudentSite={() => setPage('home')}
      onSignOut={handleSignOut}
    />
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
          onEvents={() => setPage('events')}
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
        {page === 'home' ? (
          <Home
            onSignIn={() => setPage('signin')}
            onEvents={() => setPage('events')}
            onClubClick={openClub}
            isSignedIn={Boolean(session)}
            accessToken={
              session?.account.role === 'STUDENT'
                ? session.accessToken
                : null
            }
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
                  onEvents={() => {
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
              ) : null}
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

  return <AuthLayout isSignUp={isSignUp} pageKey={page}>{content}</AuthLayout>
}

export default App
