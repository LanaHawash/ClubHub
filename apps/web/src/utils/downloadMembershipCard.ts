import { toPng } from 'html-to-image'

export async function downloadMembershipCard(
  element: HTMLElement,
  membershipNumber: string,
) {
  /*
   * Wait for the actual fonts to finish loading.
   */
  await document.fonts.ready

  /*
   * Wait for the card's profile images.
   */
  const images = Array.from(
    element.querySelectorAll('img'),
  )

  await Promise.all(
    images.map(image => image.decode()),
  )

  /*
   * Capture the existing membership card.
   * No separate card design is generated.
   */
  const dataUrl = await toPng(element, {
    pixelRatio: 3,
    cacheBust: false,
  })

  const safeNumber = membershipNumber.replace(
    /[^a-zA-Z0-9-]/g,
    '_',
  )

  const link = document.createElement('a')

  link.download = `ClubHub-${safeNumber}.png`

  link.href = dataUrl

  document.body.appendChild(link)

  try {
    link.click()
  } finally {
    link.remove()
  }
}