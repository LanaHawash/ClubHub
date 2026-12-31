import { lazy } from 'react'

export const monthCurves = {
  arch: 'M20 150Q320 50 620 150',
  smile: 'M20 92Q320 186 620 92',
  wave: 'M20 124C130 76 220 84 320 112S510 146 620 104',
  rise: 'M20 162Q360 142 620 64',
}

/** The colours of each month, January first. `day` tints the empty days. */
export const monthThemes = [
  { name: 'January', band: '#27507f', text: '#ffffff', shadow: '#7fb0e0', curve: 'smile', day: '#e4edf8', Drawing: lazy(() => import('./months/January')) },
  { name: 'February', band: '#7a2341', text: '#ffe3ea', shadow: '#cf6480', curve: 'rise', day: '#f8eaee', Drawing: lazy(() => import('./months/February')) },
  { name: 'March', band: '#463a70', text: '#fdf6e6', shadow: '#c93a4a', curve: 'rise', day: '#edebf6', Drawing: lazy(() => import('./months/March')) },
  { name: 'April', band: '#1f5c8c', text: '#f8df7c', shadow: '#0c3152', curve: 'arch', day: '#e2eef8', Drawing: lazy(() => import('./months/April')) },
  { name: 'May', band: '#80590d', text: '#fff3c4', shadow: '#442c02', curve: 'rise', day: '#a87a1c14', Drawing: lazy(() => import('./months/May')) },
  { name: 'June', band: '#98402c', text: '#ffe9c8', shadow: '#541c10', curve: 'arch', day: '#98402c14', Drawing: lazy(() => import('./months/June')) },
  { name: 'July', band: '#0f5e69', text: '#f8df7c', shadow: '#062f36', curve: 'smile', day: '#def0f0', Drawing: lazy(() => import('./months/July')) },
  { name: 'August', band: '#4d2b5c', text: '#ffd8cf', shadow: '#c94b5c', curve: 'smile', day: '#efe9f4', Drawing: lazy(() => import('./months/August')) },
  { name: 'September', band: '#59331f', text: '#f8df7c', shadow: '#a8480f', curve: 'wave', day: '#8a5a3414', Drawing: lazy(() => import('./months/September')) },
  { name: 'October', band: '#4a5422', text: '#f7f2d8', shadow: '#1f260a', curve: 'arch', day: '#5d6a2a14', Drawing: lazy(() => import('./months/October')) },
  { name: 'November', band: '#a3450e', text: '#fff0d6', shadow: '#54200a', curve: 'smile', day: '#a3450e14', Drawing: lazy(() => import('./months/November')) },
  { name: 'December', band: '#1b2a4a', text: '#f5d968', shadow: '#8a1c3b', curve: 'arch', day: '#e9eef8', Drawing: lazy(() => import('./months/December')) },
] as const
