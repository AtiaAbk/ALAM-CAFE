import React from "react";
import { Clock, Mail, MapPin, Phone } from "lucide-react";
import { formatTime12h } from "@/lib/constants";

interface AppFooterProps {
  cafeName: string;
  cafeContact: string;
  pickupHoursStart: string;
  pickupHoursEnd: string;
}

export function AppFooter({
  cafeName,
  cafeContact,
  pickupHoursStart,
  pickupHoursEnd,
}: AppFooterProps) {
  const pickupWindow = `${formatTime12h(pickupHoursStart)} – ${formatTime12h(pickupHoursEnd)}`;
  const emailDisplay = cafeContact?.trim() || "hello@alamcafe.com";

  return (
    <footer
      className="relative w-full overflow-hidden bg-[#FDF3EC] pt-8 pb-8 text-[#2B1A10] sm:pt-10 sm:pb-10"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 65% 80% at 88% 12%, rgba(247, 212, 198, 0.52), transparent 68%), radial-gradient(ellipse 55% 75% at 12% 88%, rgba(246, 214, 202, 0.45), transparent 65%)",
      }}
    >
      {/* Blurred green plant corner — footer bottom-left only */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/footer-leaf-v2.webp"
        alt=""
        aria-hidden="true"
        width={162}
        height={137}
        loading="lazy"
        decoding="async"
        className="pointer-events-none absolute bottom-0 left-0 z-0 h-auto w-[125px] select-none sm:w-[165px]"
      />

      {/* Subtle coffee beans & steam accent — footer top-right */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/cream-beans-accent.webp"
        alt=""
        aria-hidden="true"
        width={324}
        height={300}
        loading="lazy"
        decoding="async"
        className="pointer-events-none absolute right-2 top-0 z-0 h-auto w-[120px] select-none opacity-80 sm:right-6 sm:w-[155px]"
      />

      <div className="relative z-10 mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-10">
        <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end lg:gap-10">
          {/* Left hairline + 4-column info strip */}
          <div className="flex-1 border-t border-[#D8C5B4]/80 pt-5 sm:pt-6">
            <div className="grid grid-cols-1 gap-y-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-[#D8C5B4]/80">
              <div className="flex items-center gap-3 lg:pr-5">
                <MapPin className="h-[22px] w-[22px] shrink-0 text-[#A45921]" strokeWidth={1.6} />
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold leading-tight text-[#2B1A10]">
                    Visit Us
                  </p>
                  <p className="mt-0.5 truncate text-[12px] text-[#5D4B3E]">
                    123 Cafe Street, Dhaka
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 lg:px-5">
                <Phone className="h-[22px] w-[22px] shrink-0 text-[#A45921]" strokeWidth={1.6} />
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold leading-tight text-[#2B1A10]">
                    Call Us
                  </p>
                  <p className="mt-0.5 truncate text-[12px] text-[#5D4B3E]">
                    +880 1700-000000
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 lg:px-5">
                <Mail className="h-[22px] w-[22px] shrink-0 text-[#A45921]" strokeWidth={1.6} />
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold leading-tight text-[#2B1A10]">
                    Email Us
                  </p>
                  <p className="mt-0.5 truncate text-[12px] text-[#5D4B3E]">
                    {emailDisplay}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 lg:pl-5">
                <Clock className="h-[22px] w-[22px] shrink-0 text-[#A45921]" strokeWidth={1.6} />
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold leading-tight text-[#2B1A10]">
                    Open Daily
                  </p>
                  <p className="mt-0.5 truncate text-[12px] text-[#5D4B3E]">
                    {pickupWindow}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right cursive signature with subtle hand-drawn underline */}
          <div className="shrink-0 self-end pb-1 lg:pl-6">
            <span
              className="block text-[32px] font-bold leading-none tracking-tight text-[#A45921] sm:text-[36px]"
              style={{ fontFamily: "'Dancing Script', Georgia, cursive" }}
            >
              {cafeName}
            </span>
            <svg
              aria-hidden="true"
              viewBox="0 0 140 14"
              className="mt-0.5 h-3 w-32 text-[#A45921] sm:w-36"
              fill="none"
            >
              <path
                d="M4 10 C42 4, 92 2, 134 5"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>
      </div>
    </footer>
  );
}
