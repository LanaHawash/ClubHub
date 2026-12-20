// Only invoked by an explicit administrator request. Validate before creating a blob URL.
export async function requestPdfPreview(
  load: (signal: AbortSignal) => Promise<Blob>,
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  const blob = await load(signal)
  signal.throwIfAborted()
  const signature = await blob.slice(0, 5).text()
  signal.throwIfAborted()
  if (blob.type.split(';')[0].trim().toLowerCase() !== 'application/pdf' || signature !== '%PDF-') {
    throw new Error('The server returned an invalid certificate preview.')
  }
  return blob
}
