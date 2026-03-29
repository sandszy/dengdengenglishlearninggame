import { cn } from "../../lib/utils";

export function Card({ className, ...props }) {
  return (
    <div
      className={cn(
        "rounded-[32px] border border-white/60 bg-white/80 shadow-[0_20px_50px_rgba(72,118,160,0.18)] backdrop-blur",
        className
      )}
      {...props}
    />
  );
}

export function CardContent({ className, ...props }) {
  return <div className={cn("p-6 md:p-7", className)} {...props} />;
}
