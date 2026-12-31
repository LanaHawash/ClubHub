import { useEffect, useState } from 'react'
import Cropper, {
  type Area,
} from 'react-easy-crop'

import {
  Minus,
  Plus,
} from 'lucide-react'

import { Modal } from './PaymentUI'
import {
  WindowBody,
  WindowButton,
  WindowError,
  WindowFoot,
  WindowHead,
} from './WindowParts'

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
      flush
      onClose={handleClose}
    >
      <WindowHead title="Place your photo" sub="Drag and zoom until your face is in the middle." />
      <WindowBody>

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
          className="grid size-11 shrink-0 place-items-center rounded-full bg-paper-2 disabled:opacity-40"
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
          className="grid size-11 shrink-0 place-items-center rounded-full bg-paper-2 disabled:opacity-40"
          aria-label="Zoom in"
        >
          <Plus size={18} />
        </button>

      </div>

      {error && <WindowError>{error}</WindowError>}

      <WindowFoot>
        <WindowButton tone="ghost" disabled={saving} onClick={handleClose}>
          Cancel
        </WindowButton>

        <WindowButton
          disabled={saving || !croppedArea}
          onClick={() => {
            void handleSave()
          }}
        >
          {saving
            ? 'Saving...'
            : 'Save photo'}
        </WindowButton>
      </WindowFoot>
      </WindowBody>
    </Modal>
  )
}
