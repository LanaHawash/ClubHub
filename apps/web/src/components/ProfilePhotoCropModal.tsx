import { useEffect, useState } from 'react'
import Cropper, {
  type Area,
} from 'react-easy-crop'

import {
  Minus,
  Plus,
} from 'lucide-react'

import {
  Btn,
  Eyebrow,
  Modal,
} from './PaymentUI'

import {
  cropProfilePhoto,
} from '../utils/cropProfilePhoto'

type ProfilePhotoCropModalProps = {
  imageSrc: string

  onClose: () => void

  onSave: (file: File) => Promise<void>
}

export default function ProfilePhotoCropModal({
  imageSrc,
  onClose,
  onSave,
}: ProfilePhotoCropModalProps) {
  const [crop, setCrop] = useState({
    x: 0,
    y: 0,
  })

  const [zoom, setZoom] = useState(1)

  const [croppedArea, setCroppedArea] =
    useState<Area | null>(null)

  const [saving, setSaving] =
    useState(false)

  const [error, setError] =
    useState('')
useEffect(() => {
  const image = new Image()

  image.onerror = () => {
    setCroppedArea(null)
    setError('Unable to open this photo.')
  }

  image.src = imageSrc

  return () => {
    image.onerror = null
  }
}, [imageSrc])
  async function handleSave() {
    if (!croppedArea || saving) {
      return
    }

    setSaving(true)
    setError('')

    try {
      const file = await cropProfilePhoto(
        imageSrc,
        croppedArea,
      )

      await onSave(file)
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Unable to save your photo.',
      )
    } finally {
      setSaving(false)
    }
  }

  function handleClose() {
    if (!saving) {
      onClose()
    }
  }

  return (
    <Modal
      open={true}
      onClose={handleClose}
    >
      <Eyebrow>
        Profile photo
      </Eyebrow>

      <h2 className="mb-2 mt-2 font-display text-4xl">
        Adjust your photo
      </h2>

      <p className="mb-5 text-sm text-ink-2">
        Drag and zoom to position your face.
      </p>

      <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-ink">

        <Cropper
          image={imageSrc}
          crop={crop}
          zoom={zoom}
          aspect={1}
          cropShape="rect"
          minZoom={1}
          maxZoom={4}
          showGrid={true}
          restrictPosition={true}
          onCropChange={setCrop}
          onZoomChange={setZoom}
          onCropComplete={(_, pixels) => {
            setCroppedArea(pixels)
          }}
         
        />

      </div>

      <div className="mt-5 flex items-center gap-4">

        <button
          type="button"
          disabled={saving || zoom <= 1}
          onClick={() => {
            setZoom(current =>
              Math.max(1, current - 0.1),
            )
          }}
          className="grid size-9 shrink-0 place-items-center rounded-full bg-paper-2 disabled:opacity-40"
          aria-label="Zoom out"
        >
          <Minus size={18} />
        </button>

        <input
          type="range"
          min={1}
          max={4}
          step={0.01}
          value={zoom}
          disabled={saving}
          onChange={event => {
            setZoom(Number(event.target.value))
          }}
          aria-label="Photo zoom"
          className="min-w-0 flex-1 accent-rose"
        />

        <button
          type="button"
          disabled={saving || zoom >= 4}
          onClick={() => {
            setZoom(current =>
              Math.min(4, current + 0.1),
            )
          }}
          className="grid size-9 shrink-0 place-items-center rounded-full bg-paper-2 disabled:opacity-40"
          aria-label="Zoom in"
        >
          <Plus size={18} />
        </button>

      </div>

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-rose-soft p-3 text-sm text-ink"
        >
          {error}
        </p>
      )}

      <div className="mt-6 flex gap-3">

        <Btn
          type="button"
          disabled={saving}
          onClick={handleClose}
          className="flex-1"
          v="rose"
        >
          Cancel
        </Btn>

        <Btn
          type="button"
          disabled={saving || !croppedArea}
          onClick={() => {
            void handleSave()
          }}
          className="flex-1"
        >
          {saving
            ? 'Saving...'
            : 'Save photo'}
        </Btn>

      </div>

    </Modal>
  )
}