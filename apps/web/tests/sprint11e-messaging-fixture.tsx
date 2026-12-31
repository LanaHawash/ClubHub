import { StrictMode } from 'react'
import { ConfirmationProvider } from '../src/components/ConfirmationProvider'
import { setMessagingSession } from '../src/api/messagingPending'
import { createRoot } from 'react-dom/client'
import Dashboard from '../src/pages/Dashboard'
import ClubAdminDashboard from '../src/staff/ClubAdminDashboard'
import ClubPage from '../src/pages/ClubPage'
import MessagingConversation from '../src/components/MessagingConversation'
import '../src/index.css'

const root = createRoot(document.getElementById('root')!)
const noop = () => {}
Object.assign(window, {
  show: (
    view: string,
    id: string,
    clubId: string,
    nav: number,
    token?: string,
  ) => {
    const accessToken = token ?? 'test-token-' + id
    // As in App, a navigation alone does not terminate the session.
    setMessagingSession(id ? accessToken : null, id || null)
    const content =
      view === 'admin' ? (
        <ClubAdminDashboard
          accessToken={accessToken}
          clubId={clubId}
          onBack={() =>
            (window as any).show('dashboard', id, clubId, 0, accessToken)
          }
          onSignOut={() => (window as any).show('closed', '', clubId, 0)}
        />
      ) : view === 'dashboard' ? (
        <Dashboard
          key={id}
          account={{
            id,
            email: id + '@example.test',
            role: 'STUDENT',
            status: 'ACTIVE',
          }}
          accessToken={accessToken}
          onProfile={noop}
          onClubs={noop}
          onEvents={noop}
          onClub={noop}
          communicationRequest={nav ? "notifications" : null}
        />
      ) : view === 'club' ? (
        <ClubPage
          clubId={clubId}
          accessToken={id ? accessToken : null}
          isSignedIn={!!id}
          onSignIn={() => Object.assign(window, { signIn: true })}
          onBack={noop}
          onDashboard={noop}
          onClubClick={noop}
        />
      ) : view === 'closed' ? null : (
        <MessagingConversation
          accessToken={accessToken}
          conversationId={clubId}
          context={
            view === 'staff' ? { side: 'CLUB', clubId } : { side: 'STUDENT' }
          }
        />
      )
   root.render(
  <StrictMode>
    <ConfirmationProvider>
      {content}
    </ConfirmationProvider>
  </StrictMode>,
)
  },
})
