const MAX_PHOTO_SIZE = 5 * 1024 * 1024

const ACCEPTED_PHOTO_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
]

type StudentPhotoResponse = {
  profilePhotoUrl: string | null
}

async function photoRequest(
  accessToken: string,
  method: 'POST' | 'DELETE',
  body?: FormData,
): Promise<StudentPhotoResponse> {
  const response = await fetch(
    '/api/uploads/student-photo',
    {
      method,

      headers: {
        Authorization: `Bearer ${accessToken}`,
      },

      body,

      cache: 'no-store',
    },
  )

  if (!response.ok) {
    let message = 'Unable to update your profile photo.'

    try {
      const data = await response.json()

      if (typeof data.message === 'string') {
        message = data.message
      } else if (Array.isArray(data.message)) {
        message = data.message.join(', ')
      }
    } catch {
      // Preserve the fallback error message.
    }

    if (response.status === 413) {
      message = 'Photo must not exceed 5 MB.'
    }

    throw new Error(message)
  }

  return response.json()
}

export function uploadStudentPhoto(
  accessToken: string,
  file: File,
): Promise<StudentPhotoResponse> {
  if (!ACCEPTED_PHOTO_TYPES.includes(file.type)) {
    throw new Error(
      'Use a JPG, PNG or WebP image.',
    )
  }

  if (file.size === 0) {
    throw new Error('Choose a valid image.')
  }

  if (file.size > MAX_PHOTO_SIZE) {
    throw new Error(
      'Photo must not exceed 5 MB.',
    )
  }

  const formData = new FormData()

  formData.append('file', file)

  return photoRequest(
    accessToken,
    'POST',
    formData,
  )
}

export function removeStudentPhoto(
  accessToken: string,
): Promise<StudentPhotoResponse> {
  return photoRequest(
    accessToken,
    'DELETE',
  )
}