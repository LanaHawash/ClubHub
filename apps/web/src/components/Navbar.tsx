import { type ReactNode, useState } from 'react'
import { Bell, LogOut, Mail, Menu, UserRound, X } from 'lucide-react'

type PublicPage = 'home' | 'clubs' | 'events'
type Page = PublicPage | 'dashboard' | 'profile' | 'club-admin'
type NavbarProps = {
  page: Page
  /** The sign-in is still being checked. */
  restoring?: boolean
  unreadNotifications?: number | null
  unreadMessages?: number | null
  onMessages?: () => void
  onHome: () => void
  onClubs: () => void
  onEvents: () => void
  onDashboard: () => void
  onNotifications?: () => void
  onSignIn: () => void
  onSignOut: () => void
  signedInEmail?: string
  accountRole?: string
  profilePhotoUrl?: string | null
  onProfile: () => void
  hasClubAdminAccess?: boolean
  onManageClub?: () => void
}

function NavIcon({ label, unread, onClick, children }: {
  label: string
  unread?: number | null
  onClick: () => void
  children: ReactNode
}) {
  const waiting = unread ?? 0
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={waiting > 0 ? `${label}, ${waiting} unread` : label}
      title={label}
      className="relative grid size-11 place-items-center rounded-full transition hover:bg-ink/10 focus-visible:outline-2 focus-visible:outline-rose"
    >
      {children}
      {waiting > 0 && (
        <span
          aria-hidden="true"
          className="absolute right-0 top-0 min-w-5 rounded-full bg-rose px-1 text-center text-xs font-bold leading-5 text-white ring-2 ring-paper"
        >
          {waiting > 99 ? '99+' : waiting}
        </span>
      )}
    </button>
  )
}

export default function Navbar({
  page,
  restoring = false,
  unreadNotifications,
  unreadMessages,
  onMessages,
  onHome,
  onClubs,
  onEvents,
  onDashboard,
  onNotifications,
  onSignIn,
  onSignOut,
  signedInEmail,
  accountRole,
  profilePhotoUrl,
  onProfile,
  hasClubAdminAccess = false,
  onManageClub,
}: NavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const authenticated = Boolean(signedInEmail)
  const links: { id: Page; label: string; action: () => void }[] = [
    { id: 'home', label: 'Home', action: onHome },
    { id: 'clubs', label: 'Clubs', action: onClubs },
    { id: 'events', label: 'Events', action: onEvents },
   ...(authenticated
  ? [{
      id: 'dashboard' as const,
      label:
  accountRole === 'DEANSHIP' || accountRole === 'SUPERVISOR'
    ? 'Admin'
    : 'Dashboard',
      action: onDashboard,
    }]
  : []),
  ]
  if (
  authenticated &&
  accountRole === 'STUDENT' &&
  hasClubAdminAccess &&
  onManageClub
) {
  links.push({
    id: 'club-admin',
    label: 'Manage Club',
    action: onManageClub,
  })
}
  function navigate(action: () => void) {
    setMenuOpen(false)
    action()
  }
  const desktopLink = (selected: boolean) =>
    `whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition-[padding,background-color,color] duration-300 ease-[cubic-bezier(0.34,1.4,0.64,1)] hover:px-8 motion-reduce:transition-none ${selected ? 'bg-ink text-paper' : 'hover:bg-ink/10'}`

  return (
    <header className="sticky top-0 z-40 border-b border-ink/10 bg-paper/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:gap-6 sm:px-8">
        <button type="button" onClick={() => navigate(onHome)} className="flex items-center gap-2 font-display text-2xl">
          <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-ink font-display text-lg italic text-butter">CH</span>
          ClubHub
        </button>
        <nav className="ml-6 hidden items-center gap-1 md:flex" aria-label="Main navigation">
          {links.map((link) => (
            <button key={link.id} type="button" onClick={() => navigate(link.action)} aria-current={page === link.id ? 'page' : undefined} className={desktopLink(page === link.id)}>
              {link.label}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-0.5 sm:gap-2">
          {authenticated ? (
            <>
              {onNotifications && (
                <NavIcon label="Notifications" unread={unreadNotifications} onClick={() => navigate(onNotifications)}>
                  <Bell size={19} aria-hidden="true" />
                </NavIcon>
              )}
              {onMessages && (
                <NavIcon label="Messages" unread={unreadMessages} onClick={() => navigate(onMessages)}>
                  <Mail size={19} aria-hidden="true" />
                </NavIcon>
              )}
              <button type="button" onClick={() => navigate(
                accountRole === 'STUDENT' ? onProfile : onDashboard
              )} aria-label={
                  accountRole === 'STUDENT'
                    ? 'My profile'
                    : accountRole === 'DEANSHIP' || accountRole === 'SUPERVISOR'
                      ? 'Admin interface'
                      : 'My dashboard'
                } title={signedInEmail} className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-rose bg-lilac text-ink transition hover:ring-2 hover:ring-rose/40">
                {accountRole === 'STUDENT' && profilePhotoUrl ? (
<img
  src={profilePhotoUrl}
  alt=""
  className="absolute inset-0 block h-full w-full rounded-full object-cover object-center"
  draggable={false}
/>
                ) : (
                  <UserRound
                    size={19}
                    aria-hidden="true"
                  />
                )}
              </button>
              <button type="button" onClick={() => navigate(onSignOut)} aria-label="Sign out" title="Sign out" className="hidden size-11 place-items-center rounded-full transition hover:bg-paper-2 md:grid">
                <LogOut size={18} aria-hidden="true" />
              </button>
            </>
          ) : restoring ? (
            <span aria-hidden="true" className="bone block size-11 rounded-full" />
          ) : (
            <button type="button" onClick={() => navigate(onSignIn)} className="inline-flex min-h-10 items-center justify-center rounded-full bg-ink px-4 text-sm font-semibold text-paper transition-colors hover:bg-plum-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose">Sign in</button>
          )}
          <button type="button" onClick={() => setMenuOpen((open) => !open)} aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen} aria-controls="mobile-navigation" className="grid size-11 place-items-center rounded-full hover:bg-ink/10 md:hidden">
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>
      {menuOpen && (
        <nav id="mobile-navigation" aria-label="Mobile navigation" className="border-t border-ink/10 bg-paper px-5 py-4 sm:px-8 md:hidden">
          <div className="mx-auto flex max-w-7xl flex-col gap-1">
            {links.map((link) => (
              <button key={link.id} type="button" onClick={() => navigate(link.action)} aria-current={page === link.id ? 'page' : undefined} className={`rounded-xl px-4 py-3 text-left font-display text-3xl ${page === link.id ? 'bg-ink text-paper' : 'hover:bg-ink/10'}`}>
                {link.label}
              </button>
            ))}
            {authenticated && <button type="button" onClick={() => navigate(onSignOut)} className="rounded-xl px-4 py-3 text-left text-sm font-semibold text-ink-2">Sign out</button>}
          </div>
        </nav>
      )}
    </header>
  )
} 