import { cn } from "../../lib/utils";

const variants = {
  default:
    "bg-[linear-gradient(135deg,#ff8a47,#ff5f6d)] text-white shadow-[0_14px_30px_rgba(255,111,97,0.28)] hover:brightness-105",
  secondary:
    "bg-white/80 text-slate-700 ring-1 ring-sky-200 hover:bg-white",
  ghost: "bg-transparent text-slate-700 hover:bg-white/50"
};

const sizes = {
  default: "h-11 px-5 py-2.5",
  sm: "h-9 px-3.5 text-sm",
  lg: "h-12 px-6 text-base"
};

export function Button({ className, variant = "default", size = "default", ...props }) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center rounded-full font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 disabled:pointer-events-none disabled:opacity-60",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
}
