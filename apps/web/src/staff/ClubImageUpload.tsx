import { useRef, useState } from 'react'
import { Trash2, Upload } from 'lucide-react'
import { adminInput } from '../utils/clubAdminFormat'
import { AdminField, OptionalMark, Pill } from './ClubAdminUI'
type Props = {
  value: string
  onChange: (url: string) => void
  accessToken: string
  /** Tells the form that a photo is on its way. */
  onBusyChange?: (busy: boolean) => void
}

export default function ClubImageUpload({
  value,
  onChange,
  accessToken,
  onBusyChange,
}: Props) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  async function uploadImage(file: File) {
    setError('')

    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(
        file.type,
      )
    ) {
      setError('Choose a JPG, PNG, or WebP image.')
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be smaller than 5 MB.')
      return
    }

    const formData = new FormData()
    formData.append('file', file)

    setUploading(true)
    onBusyChange?.(true)

    try {
      const response = await fetch(
        '/api/clubs/images/upload',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
          body: formData,
        },
      )

      if (!response.ok) {
        throw new Error(
          `Image upload failed (${response.status}).`,
        )
      }

      const result: { url: string } =
        await response.json()

      onChange(result.url)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to upload image.',
      )
    } finally {
      setUploading(false)
      onBusyChange?.(false)
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-1.5 font-semibold">Club photo<OptionalMark /></p>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={uploading}
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose a club image from your computer"
          onChange={(event) => {
            const file = event.target.files?.[0]

            if (file) {
              void uploadImage(file)
            }

            event.target.value = ''
          }}
        />

        {value ? (
          <>
            <img
              src={value}
              alt="Club image preview"
              className="h-[210px] w-full rounded-[20px] bg-paper-2 object-cover"
            />
            <div className="mt-3 flex flex-wrap gap-2.5">
              <Pill tone="ghost" disabled={uploading} onClick={() => fileInputRef.current?.click()}>
                <Upload size={17} aria-hidden="true" />
                {uploading ? 'Uploading…' : 'Change photo'}
              </Pill>
              <Pill tone="ghost" className="!text-rose" disabled={uploading} onClick={() => { setError(''); onChange('') }}>
                <Trash2 size={17} aria-hidden="true" />
                Remove image
              </Pill>
            </div>
          </>
        ) : (
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="grid min-h-[168px] w-full place-content-center justify-items-center gap-2 rounded-[20px] border-2 border-dashed border-ink/25 bg-paper p-5 font-semibold transition hover:border-ink/50 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-rose disabled:opacity-60"
          >
            <Upload size={20} aria-hidden="true" />
            {uploading ? 'Uploading…' : 'Upload from computer'}
            <span className="text-sm font-normal text-ink-2">JPG, PNG or WebP, up to 5 MB</span>
          </button>
        )}

        {error && (
          <p role="alert" className="mt-2 text-sm font-semibold text-[#6e1630]">
            {error}
          </p>
        )}
      </div>

      <AdminField label="Or paste a photo link" optional>
        <input
          type="url"
          value={value}
          onChange={(event) => {
            setError('')
            onChange(event.target.value)
          }}
          placeholder="https://example.com/image.jpg"
          className={`${adminInput} block w-full min-w-0`}
        />
      </AdminField>
    </div>
  )
}
