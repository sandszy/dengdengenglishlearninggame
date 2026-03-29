import { cn } from "../../lib/utils";

export function Progress({ className, value = 0 }) {
  return (
    <div className={cn("h-3 w-full overflow-hidden rounded-full bg-slate-100", className)}>
      <div
        className="h-full rounded-full bg-[linear-gradient(90deg,#34d399,#22c55e,#facc15)] transition-all duration-500"
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}
