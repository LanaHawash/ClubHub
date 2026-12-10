export const cx = (
  ...a: (string | false | undefined | null)[]
) => a.filter(Boolean).join(' ')

export const inputCls =
  'w-full rounded-xl border border-ink/20 bg-white px-4 py-3 text-[15px] outline-none transition placeholder:text-ink/40 focus:border-ink focus:ring-4 focus:ring-rose/25'
