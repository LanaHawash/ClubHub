import {
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { cx } from "./figmaUIUtils";

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  v?: "ink" | "rose" | "ghost" | "light" | "butter" | "primary";
  size?: "sm" | "md" | "lg";
};

export function Btn({
  v = "ink",
  size = "md",
  className,
  type = "button",
  ...p
}: BtnProps) {
  const vs = {
    ink: "bg-ink text-paper hover:bg-plum-2",
    rose: "bg-rose text-white hover:bg-[#a33a55]",
    butter: "bg-butter text-ink hover:bg-[#f8e283]",
    ghost: "border border-ink/25 text-ink hover:bg-ink hover:text-paper",
    light: "border border-white/30 text-white hover:bg-white hover:text-ink",
    primary: "bg-ink text-paper hover:bg-plum-2",
  }[v];

  const ss = { sm: "px-3.5 py-1.5 text-sm", md: "px-5 py-2.5 text-sm", lg: "px-7 py-3.5 text-base" }[size];

  return (
  <button
  type={type}
  {...p}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose",
        vs,
        ss,
        className,
      )}
    />
  );
}

export function Chip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", className)}>
      {children}
    </span>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cx("font-mono text-[11px] uppercase tracking-[0.18em] opacity-70", className)}>{children}</p>
  );
}

export function SectionHead({ eyebrow, title, action }: { eyebrow: string; title: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <Eyebrow className="mb-2 text-rose opacity-100">{eyebrow}</Eyebrow>
        <h2 className="font-display text-4xl leading-none sm:text-5xl">{title}</h2>
      </div>
      {action}
    </div>
  );
}

export const inputCls =
  "w-full rounded-xl border border-ink/20 bg-white px-4 py-3 text-[15px] outline-none transition placeholder:text-ink/40 focus:border-ink focus:ring-4 focus:ring-rose/25";