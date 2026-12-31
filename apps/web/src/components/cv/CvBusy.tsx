import Mini from '../Mini'

export default function CvBusy() {
  return (
    <div role="status" className="mt-[26px] flex flex-col items-center rounded-[28px] border border-ink/10 bg-card px-6 py-[50px] text-center">
      <Mini name="hourglass" className="w-[190px]" />
      <p className="mt-4 font-display text-4xl leading-none">Making your CV</p>
      <p className="mt-1.5 text-ink-2">Collecting your newest achievements.</p>
    </div>
  )
}
