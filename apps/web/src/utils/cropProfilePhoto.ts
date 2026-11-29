type CropArea = {
  x: number
  y: number
  width: number
  height: number
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()

    image.onload = () => resolve(image)

    image.onerror = () => {
      reject(new Error('Unable to open the selected photo.'))
    }

    image.src = src
  })
}

export async function cropProfilePhoto(
  imageSrc: string,
  crop: CropArea,
): Promise<File> {
  const image = await loadImage(imageSrc)

  const canvas = document.createElement('canvas')

  canvas.width = 512
  canvas.height = 512

  const context = canvas.getContext('2d')

  if (!context) {
    throw new Error('Unable to crop your photo.')
  }

  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'

  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)

  context.drawImage(
    image,

    crop.x,
    crop.y,
    crop.width,
    crop.height,

    0,
    0,
    canvas.width,
    canvas.height,
  )

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      result => {
        if (!result) {
          reject(new Error('Unable to save the cropped photo.'))
          return
        }

        resolve(result)
      },

      'image/jpeg',

      0.92,
    )
  })

  return new File(
    [blob],
    'profile-photo.jpg',
    {
      type: 'image/jpeg',
    },
  )
}