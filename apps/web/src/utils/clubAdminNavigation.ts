/** The part of an event page to land on. */
export type EventTab = 'summary' | 'registrations' | 'attendance' | 'certificates' | 'money'
export type InboxTab = 'messages' | 'notifications' | 'invitations' | 'changes'
export type OpenEvent = (eventId: string, tab?: EventTab) => void
