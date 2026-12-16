import Link from "next/link";
import { Coffee, ArrowLeft } from "lucide-react";

export default function NotFoundPage() {
  return (
    <div className="mx-auto my-16 max-w-md rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-xs">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
        <Coffee className="h-6 w-6" />
      </div>
      <p className="font-mono text-xs font-bold uppercase tracking-wider text-amber-700">
        404 — Not Found
      </p>
      <h1 className="mt-1 text-xl font-bold text-stone-900">Page not found</h1>
      <p className="mt-2 text-sm text-stone-500">
        The cafe page or order you requested could not be found. It may have been
        removed during scheduled storage cleanup.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex items-center gap-2 rounded-xl bg-amber-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-800"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Home
      </Link>
    </div>
  );
}
