import { EVENT_TIME_ZONE } from './eventDates'

const day = new Intl.DateTimeFormat('en-GB', {
  timeZone: EVENT_TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long',
})
const dayWithYear = new Intl.DateTimeFormat('en-GB', {
  timeZone: EVENT_TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
})
const year = new Intl.DateTimeFormat('en-GB', { timeZone: EVENT_TIME_ZONE, year: 'numeric' })
const time = new Intl.DateTimeFormat('en-GB', {
  timeZone: EVENT_TIME_ZONE, hour: '2-digit', minute: '2-digit',
})

/** "Friday 25 December", with the year only when it is not this year. */
export function messageDay(value: string) {
  const date = new Date(value)
  return (year.format(date) === year.format(new Date()) ? day : dayWithYear).format(date)
}

export function messageTime(value: string) {
  return time.format(new Date(value))
}
