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
  const isAlamBrand = cafeName.trim().toLowerCase() === "alam cafe";

  return (
    <footer className="relative w-full overflow-hidden bg-[#FAF2E9] pt-24 pb-10 text-[#2B1A10] sm:pt-28 sm:pb-11 lg:pt-32 lg:pb-12">
      {/* Peachy-pink cream S-swirl & roasted coffee beans — gracefully above Alam Cafe on the right */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/cream-swirl-beans-v3.webp"
        alt=""
        aria-hidden="true"
        width={328}
        height={315}
        decoding="async"
        className="pointer-events-none absolute right-0 -top-2 z-0 h-auto w-[145px] select-none mix-blend-multiply sm:w-[175px] lg:w-[200px]"
      />

      {/* Blurred green plant corner — exclusively in footer bottom-left, clear of Visit Us */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/footer-leaf-v3.webp"
        alt=""
        aria-hidden="true"
        width={170}
        height={177}
        decoding="async"
        className="pointer-events-none absolute bottom-0 left-0 z-0 h-auto w-[105px] select-none mix-blend-multiply sm:w-[155px] lg:w-[195px]"
      />

      <div className="relative z-10 mx-auto max-w-[1480px] px-5 sm:px-8 lg:px-10">
        <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end lg:gap-10">
          {/* Left hairline + 4-column info strip indented cleanly past the bottom-left plant */}
          <div className="flex-1 border-t border-[#DFCBB9] pt-6 pl-16 sm:pl-28 lg:ml-[88px] lg:pt-7 lg:pl-[52px]">
            <div className="grid grid-cols-1 gap-y-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-[#DFCBB9]">
              <div className="flex items-center gap-3.5 lg:pr-6">
                <MapPin className="h-[23px] w-[23px] shrink-0 text-[#A45921]" strokeWidth={1.65} />
                <div className="min-w-0">
                  <p className="text-[13.5px] font-semibold leading-tight text-[#2B1A10]">
                    Visit Us
                  </p>
                  <p className="mt-1 truncate text-[12.5px] text-[#4E3E32]">
                    123 Cafe Street, Dhaka
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3.5 lg:px-6">
                <Phone className="h-[23px] w-[23px] shrink-0 text-[#A45921]" strokeWidth={1.65} />
                <div className="min-w-0">
                  <p className="text-[13.5px] font-semibold leading-tight text-[#2B1A10]">
                    Call Us
                  </p>
                  <p className="mt-1 truncate text-[12.5px] text-[#4E3E32]">
                    +880 1700-000000
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3.5 lg:px-6">
                <Mail className="h-[23px] w-[23px] shrink-0 text-[#A45921]" strokeWidth={1.65} />
                <div className="min-w-0">
                  <p className="text-[13.5px] font-semibold leading-tight text-[#2B1A10]">
                    Email Us
                  </p>
                  <p className="mt-1 truncate text-[12.5px] text-[#4E3E32]">
                    {emailDisplay}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3.5 lg:pl-6">
                <Clock className="h-[23px] w-[23px] shrink-0 text-[#A45921]" strokeWidth={1.65} />
                <div className="min-w-0">
                  <p className="text-[13.5px] font-semibold leading-tight text-[#2B1A10]">
                    Open Daily
                  </p>
                  <p className="mt-1 truncate text-[12.5px] text-[#4E3E32]">
                    {pickupWindow}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right handwritten Alam Cafe calligraphy signature */}
          <div className="shrink-0 self-end lg:pl-6 lg:pr-2">
            {isAlamBrand ? (
              <>
                <span className="sr-only">{cafeName}</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/footer-alam-sig-alpha.webp"
                  alt=""
                  aria-hidden="true"
                  width={205}
                  height={115}
                  decoding="async"
                  className="-mb-2 h-auto w-[165px] select-none sm:w-[195px]"
                />
              </>
            ) : (
              <div className="pb-1">
                <span
                  className="block -rotate-6 text-[32px] font-bold leading-none tracking-tight text-[#A45921] sm:text-[36px]"
                  style={{ fontFamily: "'Dancing Script', Georgia, cursive" }}
                >
                  {cafeName}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
}
