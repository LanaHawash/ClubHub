import {
  useEffect,
  useRef,
  useState,
} from 'react'

import jsQR from 'jsqr'

import {
  Camera,
  X,
} from 'lucide-react'

import { Btn } from './EventAdminUI'

type Props = {
  onDetected: (payload: string) => void
  onClose: () => void
}

export default function EventQrScanner({
  onDetected,
  onClose,
}: Props) {
  const videoRef =
    useRef<HTMLVideoElement>(null)

  const detectedRef =
    useRef(onDetected)

  const [loading, setLoading] =
    useState(true)

  const [error, setError] =
    useState('')

  useEffect(() => {
    detectedRef.current = onDetected
  }, [onDetected])

  useEffect(() => {
    let cancelled = false
    let completed = false

    let stream: MediaStream | null = null
    let frameId: number | null = null

    let lastScan = 0

    const video = videoRef.current

    const canvas =
      document.createElement('canvas')

    const context =
      canvas.getContext('2d', {
        willReadFrequently: true,
      })

    function stopCamera() {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId)
        frameId = null
      }

      stream?.getTracks().forEach(track => {
        track.stop()
      })

      stream = null

      if (video) {
        video.srcObject = null
      }
    }

    function scanFrame(timestamp: number) {
      if (
        cancelled ||
        completed ||
        !video ||
        !context
      ) {
        return
      }

      try {
        if (
          video.readyState >=
            HTMLMediaElement.HAVE_CURRENT_DATA &&
          video.videoWidth > 0 &&
          video.videoHeight > 0 &&
          timestamp - lastScan >= 150
        ) {
          lastScan = timestamp

          const scale = Math.min(
            1,
            960 / Math.max(
              video.videoWidth,
              video.videoHeight,
            ),
          )

          canvas.width = Math.max(
            1,
            Math.round(video.videoWidth * scale),
          )

          canvas.height = Math.max(
            1,
            Math.round(video.videoHeight * scale),
          )

          context.drawImage(
            video,
            0,
            0,
            canvas.width,
            canvas.height,
          )

          const imageData =
            context.getImageData(
              0,
              0,
              canvas.width,
              canvas.height,
            )

          const result = jsQR(
            imageData.data,
            imageData.width,
            imageData.height,
            {
              inversionAttempts: 'attemptBoth',
            },
          )

          if (result?.data) {
            completed = true

            stopCamera()

            detectedRef.current(result.data)

            return
          }
        }

        frameId =
          window.requestAnimationFrame(
            scanFrame,
          )
      } catch {
        stopCamera()

        setError(
          'Unable to read the QR code. Close the scanner and try again, or use the invitation code.',
        )
      }
    }

    async function startCamera() {
      try {
        if (
          !navigator.mediaDevices?.getUserMedia
        ) {
          throw new Error(
            'Camera access is unavailable in this browser.',
          )
        }

        if (!video || !context) {
          throw new Error(
            'Unable to initialize the scanner.',
          )
        }

        const cameraStream =
          await navigator.mediaDevices.getUserMedia({
            audio: false,

            video: {
              facingMode: {
                ideal: 'environment',
              },

              width: {
                ideal: 1280,
              },

              height: {
                ideal: 720,
              },
            },
          })

        if (cancelled) {
          cameraStream
            .getTracks()
            .forEach(track => track.stop())

          return
        }

        stream = cameraStream

        video.srcObject = cameraStream

        await video.play()

        if (cancelled) {
          stopCamera()
          return
        }

        setLoading(false)

        frameId =
          window.requestAnimationFrame(
            scanFrame,
          )
      } catch (cause) {
        stopCamera()

        if (cancelled) return

        setLoading(false)

        if (
          cause instanceof DOMException &&
          cause.name === 'NotAllowedError'
        ) {
          setError(
            'Camera permission was denied. Allow camera access or enter the invitation code.',
          )
        } else if (
          cause instanceof DOMException &&
          cause.name === 'NotFoundError'
        ) {
          setError(
            'No camera was found. Please enter the invitation code instead.',
          )
        } else {
          setError(
            'Unable to open the camera. Please use the invitation code or try again.',
          )
        }
      }
    }

    void startCamera()

    return () => {
      cancelled = true
      stopCamera()
    }
  }, [])

  return (
    <div className="mt-4 rounded-3xl border border-ink/10 bg-paper p-3 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Camera size={18} className="text-rose" aria-hidden="true" />

          <h3 className="font-display text-2xl leading-none">
            Scan QR code
          </h3>
        </div>

        <Btn
          v="ghost"
          size="sm"
          className="min-h-11 bg-card"
          onClick={onClose}
          type="button"
        >
          <X size={16} />
          Close
        </Btn>
      </div>

      <div className="relative mx-auto aspect-video w-full max-w-xl overflow-hidden rounded-2xl bg-black">
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          aria-label="QR scanner camera preview"
          className="h-full w-full object-contain"
        />

        {!loading && !error && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <div className="aspect-square h-3/4 rounded-2xl border-2 border-white" />
          </div>
        )}
      </div>

      {loading && (
        <p
          role="status"
          className="mt-3 text-sm text-ink-2"
        >
          Opening camera…
        </p>
      )}

      {error ? (
        <p
          role="alert"
          className="mt-3 rounded-xl bg-rose-soft px-4 py-2.5 text-sm font-semibold text-[#8a1f47]"
        >
          {error}
        </p>
      ) : (
        <p className="mt-3 text-center text-sm text-ink-2">
          Position the participant's QR code
          inside the scanning area.
        </p>
      )}
    </div>
  )
}