import { createRoot } from 'react-dom/client'
import Dashboard from '../src/pages/Dashboard'

const root = createRoot(document.getElementById('root')!)
const noop = () => {}
Object.assign(window, {
  show: (id: string | null) =>
    root.render(
      id ? (
        <Dashboard
          account={{
            id,
            role: 'STUDENT',
            status: 'ACTIVE',
            email: id + '@example.test',
          }}
          accessToken={id}
          onProfile={noop}
          onClubs={noop}
          onEvents={noop}
          onClub={(club) => Object.assign(window, { chosen: club })}
        />
      ) : null,
    ),
})
