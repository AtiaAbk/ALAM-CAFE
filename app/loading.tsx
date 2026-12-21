import { Coffee } from "lucide-react";

export default function Loading() {
  return (
    <div
      className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 py-16 text-stone-600"
      role="status"
      aria-live="polite"
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#D2600F]/10 text-[#D2600F]">
        <Coffee className="h-6 w-6 animate-pulse" strokeWidth={1.9} />
      </span>
      <p className="text-sm font-medium text-stone-600">Loading page...</p>
    </div>
  );
}
