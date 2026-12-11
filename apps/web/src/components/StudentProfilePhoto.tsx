import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  Camera,
  LoaderCircle,
  Trash2,
  UserRound,
} from 'lucide-react'

import {
  createPortal,
} from 'react-dom'

import {
  removeStudentPhoto,
  uploadStudentPhoto,
} from '../api/studentPhoto'

import ProfilePhotoCropModal from './ProfilePhotoCropModal'

type StudentProfilePhotoProps = {
  accessToken: string

  fullName: string

  profilePhotoUrl: string | null

  onPhotoChanged: (url: string | null) => void

  onError: (message: string) => void
}

const ACCEPTED_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
]

const MAX_PHOTO_SIZE = 5 * 1024 * 1024

export default function StudentProfilePhoto({
  accessToken,
  fullName,
  profilePhotoUrl,
  onPhotoChanged,
  onError,
}: StudentProfilePhotoProps) {
  const fileInput =
    useRef<HTMLInputElement>(null)

  const operationInProgress =
    useRef(false)

  const [busy, setBusy] =
    useState(false)

  const [imageSrc, setImageSrc] =
    useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (imageSrc) {
        URL.revokeObjectURL(imageSrc)
      }
    }
  }, [imageSrc])

  function handleSelect(file?: File) {
    if (!file || operationInProgress.current) {
      return
    }

    onError('')

    if (!ACCEPTED_TYPES.includes(file.type)) {
      onError('Use a JPG, PNG or WebP image.')
      return
    }

    if (file.size === 0) {
      onError('Choose a valid image.')
      return
    }

    if (file.size > MAX_PHOTO_SIZE) {
      onError('Photo must not exceed 5 MB.')
      return
    }

    setImageSrc(
      URL.createObjectURL(file),
    )
  }

  async function handleSave(file: File) {
    if (operationInProgress.current) {
      return
    }

    operationInProgress.current = true

    setBusy(true)
    onError('')

    try {
      const result =
        await uploadStudentPhoto(
          accessToken,
          file,
        )

      onPhotoChanged(
        result.profilePhotoUrl,
      )

      setImageSrc(null)
    } finally {
      operationInProgress.current = false

      setBusy(false)
    }
  }

  async function handleRemove() {
    if (
      !profilePhotoUrl ||
      operationInProgress.current
    ) {
      return
    }

    operationInProgress.current = true

    setBusy(true)
    onError('')

    try {
      const result =
        await removeStudentPhoto(
          accessToken,
        )

      onPhotoChanged(
        result.profilePhotoUrl,
      )
    } catch (error) {
      onError(
        error instanceof Error
          ? error.message
          : 'Unable to remove your photo.',
      )
    } finally {
      operationInProgress.current = false

      setBusy(false)
    }
  }

  return (
    <>

      <div className="relative">

        <div className="relative grid h-52 w-full place-items-center overflow-hidden rounded-2xl bg-lilac">

          {profilePhotoUrl ? (
            <img
              src={profilePhotoUrl}
              alt={`${fullName}'s profile`}
              className="absolute inset-0 block h-full w-full object-cover object-center"
              draggable={false}
            />
          ) : (
            <UserRound
              size={90}
              strokeWidth={1.3}
              aria-label="Default profile picture"
            />
          )}

        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => fileInput.current?.click()}
          className="absolute bottom-2 right-2 grid size-10 place-items-center rounded-full bg-ink text-paper shadow-lg transition hover:bg-rose hover:text-white disabled:cursor-wait disabled:opacity-60"
          aria-label={
            profilePhotoUrl
              ? 'Change photo'
              : 'Upload photo'
          }
          title={
            profilePhotoUrl
              ? 'Change photo'
              : 'Upload photo'
          }
        >
          {busy ? (
            <LoaderCircle
              size={17}
              className="animate-spin"
            />
          ) : (
            <Camera size={17} />
          )}
        </button>

        {profilePhotoUrl && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              void handleRemove()
            }}
            className="absolute bottom-2 left-2 grid size-10 place-items-center rounded-full bg-ink text-paper shadow-lg transition hover:bg-rose hover:text-white disabled:cursor-wait disabled:opacity-60"
            aria-label="Remove photo"
            title="Remove photo"
          >
            <Trash2 size={17} />
          </button>
        )}

        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          disabled={busy}
          onChange={event => {
            const file =
              event.target.files?.[0]

            event.target.value = ''

            handleSelect(file)
          }}
        />

      </div>

      {imageSrc &&
        createPortal(
          <ProfilePhotoCropModal
            imageSrc={imageSrc}
            onClose={() => {
              setImageSrc(null)
            }}
            onSave={handleSave}
          />,

          document.body,
        )}

    </>
  )
}