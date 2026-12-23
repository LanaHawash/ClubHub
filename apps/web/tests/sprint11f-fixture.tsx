import { createRoot } from 'react-dom/client'
import App from '../src/App'
import StaffApp from '../src/staff/StaffApp'
import Management from '../src/staff/AnnouncementsManagementPage'
import Feed from '../src/components/HomeAnnouncements'
import { Modal } from '../src/components/PaymentUI'
import '../src/index.css'
const root = createRoot(document.getElementById('root')!)
function show([view, token, id, role]: string[]) {
  const leave = () => show(['feed', ''])
  root.render(
    view === 'app' ? (
      <App />
    ) : view === 'staff' ? (
      <StaffApp
        role={role as 'DEANSHIP' | 'SUPERVISOR'}
        accountId={id}
        accessToken={token}
        onStudentSite={leave}
        onSignOut={leave}
      />
    ) : view === 'manage' ? (
      <Management accessToken={token} />
    ) : view === 'feed' ? (
      <Feed accessToken={token || null} />
    ) : view === 'payment' ? (
      <Modal open onClose={() => show(['none'])}>
        Payment test
      </Modal>
    ) : null,
  )
}
Object.assign(window, { show })
