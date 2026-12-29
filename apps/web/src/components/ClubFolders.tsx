import EmptyScene from './EmptyScene'
import type { ReactNode } from 'react'
import type { ClubFolder, ClubFolderKind, ClubFolderTile } from '../utils/clubFolders'
import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, FolderOpen } from 'lucide-react'
import { clubTone, getClubInitials } from '../utils/clubPresentation'

const kindLabel: Record<ClubFolderKind, string> = {
  general: 'University-wide',
  faculty: 'Faculty',
  archived: 'Archived',
  other: 'Unfiled',
}

const bandClass: Record<ClubFolderKind, string> = {
  general: 'bg-rose',
  faculty: 'bg-plum',
  archived: 'bg-ink-2',
  other: 'bg-ink-2',
}

function shortName(name: string) {
  return name.replace(/^Faculty of\s+/i, '')
}

function countLabel(count: number) {
  return `${count} ${count === 1 ? 'club' : 'clubs'}`
}

type Props = {
  folders: ClubFolder[]
  tiles: ClubFolderTile[]
  onOpenClub: (clubId: string) => void
  /** Remembers the open folder, so coming back from a club returns to it. */
  storageKey: string
  query?: string
  emptyText?: string
  /** Shown under the folders, e.g. how many faculties have no clubs. */
  footnote?: ReactNode
}

export default function ClubFolders({
  folders,
  tiles,
  onOpenClub,
  storageKey,
  query = '',
  emptyText = 'No clubs here yet.',
  footnote,
}: Props) {
  const [openId, setOpenId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(storageKey)
    } catch {
      return null
    }
  })

  useEffect(() => {
    try {
      if (openId) sessionStorage.setItem(storageKey, openId)
      else sessionStorage.removeItem(storageKey)
    } catch {
      // Storage can be unavailable (private mode); the folder simply won't be remembered.
    }
  }, [openId, storageKey])

  const filledFolders = useMemo(
    () =>
      folders
        .map((folder) => ({
          folder,
          clubs: tiles.filter((tile) => tile.folderIds.includes(folder.id)),
        }))
        .filter((entry) => entry.clubs.length > 0),
    [folders, tiles],
  )

  const openEntry = filledFolders.find((entry) => entry.folder.id === openId) ?? null
  const search = query.trim().toLowerCase()
  const searchResults = search
    ? tiles.filter((tile) => tile.name.toLowerCase().includes(search))
    : []

  const folderNames = useMemo(
    () => new Map(folders.map((folder) => [folder.id, shortName(folder.name)])),
    [folders],
  )

  function renderTile(tile: ClubFolderTile, currentFolderId: string | null) {
    const [bg, fg] = clubTone(tile.id)
    const others = tile.folderIds
      .filter((id) => id !== currentFolderId)
      .map((id) => folderNames.get(id))
      .filter(Boolean)
    const showOthers = tile.folderIds.length > 1 && others.length > 0

    return (
      <button
        key={tile.id}
        type="button"
        onClick={() => onOpenClub(tile.id)}
        aria-label={`Open ${tile.name}`}
        className="club-tile flex flex-col overflow-hidden rounded-[20px] border border-ink/10 bg-card text-left text-ink"
      >
        {tile.logoUrl ? (
          <img src={tile.logoUrl} alt="" className="block h-33 w-full object-cover" />
        ) : (
          <span
            className="grid h-33 place-items-center font-display text-5xl italic"
            style={{ background: bg, color: fg }}
          >
            {getClubInitials(tile.name)}
          </span>
        )}
        <span className="flex flex-1 flex-col gap-1.5 px-4.5 pt-4 pb-4.5">
          <span className="text-base leading-snug font-bold">{tile.name}</span>
          <span className="text-[13px] leading-relaxed text-ink-2">{tile.subtitle}</span>
          {tile.footer && (
            <span className="mt-auto flex items-center gap-2 border-t border-ink/10 pt-3 text-[13px] text-ink-2">
              {tile.footer}
            </span>
          )}
          {showOthers && (
            <span className="self-start rounded-full bg-rose-soft px-2.5 py-1 text-xs font-semibold text-[#6e1630]">
              {currentFolderId ? 'Also in ' : 'In '}
              {others.join(', ')}
            </span>
          )}
        </span>
      </button>
    )
  }

  const tileGrid = 'grid gap-5 [grid-template-columns:repeat(auto-fill,minmax(230px,1fr))]'

  if (search) {
    return (
      <div className="mt-9">
        <p className="font-mono text-xs uppercase tracking-[0.12em] text-rose">
          {searchResults.length} result{searchResults.length === 1 ? '' : 's'} across all folders
        </p>
        {searchResults.length ? (
          <div className={`mt-6 ${tileGrid}`}>
            {searchResults.map((tile) => renderTile(tile, null))}
          </div>
        ) : (
          <EmptyScene
            className="mt-6"
            scene="search"
            title="Looked everywhere, found nothing"
            text="No club matches that name."
          />
        )}
      </div>
    )
  }

  if (openEntry) {
    const { folder, clubs } = openEntry
    return (
      <div className="mt-9">
        <div className={`flex flex-wrap items-center gap-4 rounded-[20px] px-6 py-5 text-paper ${bandClass[folder.kind]}`}>
          <button
            type="button"
            onClick={() => setOpenId(null)}
            className="inline-flex items-center gap-2 rounded-full bg-paper px-4 py-2 text-sm font-semibold text-ink transition hover:bg-white"
          >
            <ArrowLeft size={16} aria-hidden="true" /> All folders
          </button>
          <FolderOpen size={26} strokeWidth={1.6} aria-hidden="true" />
          <h2 className="min-w-[200px] flex-1 font-display text-[32px] leading-tight">{folder.name}</h2>
          <span className="font-mono text-xs uppercase tracking-[0.12em]">{countLabel(clubs.length)}</span>
        </div>
        <div className={`mt-6 ${tileGrid}`}>
          {clubs.map((tile) => renderTile(tile, folder.id))}
        </div>
      </div>
    )
  }

  if (!filledFolders.length) {
    return (
      <EmptyScene className="mt-10" scene="search" title="Nobody here yet" text={emptyText} />
    )
  }

  return (
    <div className="mt-10">
      <div className="grid gap-x-7 gap-y-9 [grid-template-columns:repeat(auto-fill,minmax(240px,1fr))]">
        {filledFolders.map(({ folder, clubs }) => (
          <button
            key={folder.id}
            type="button"
            className="club-folder"
            data-kind={folder.kind}
            onClick={() => setOpenId(folder.id)}
            aria-label={`Open ${folder.name}, ${countLabel(clubs.length)}`}
          >
            <span className="club-folder-tab" />
            <span className="club-folder-back" />
            {clubs.slice(0, 3).map((club, index) => (
              <span key={club.id} className="club-folder-sheet" data-i={index} aria-hidden="true">
                {getClubInitials(club.name)}
              </span>
            ))}
            <span className="club-folder-front">
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-rose">
                {kindLabel[folder.kind]} · {countLabel(clubs.length)}
              </span>
              <span className="font-display text-[23px] leading-[1.05] text-ink">{shortName(folder.name)}</span>
            </span>
          </button>
        ))}
      </div>
      {footnote && <p className="mt-9 text-[13px] text-ink-2">{footnote}</p>}
    </div>
  )
}
