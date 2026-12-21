import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  Clock,
  Coffee,
  QrCode,
  UtensilsCrossed,
} from "lucide-react";
import { getSession, type SessionUser } from "@/lib/auth";
import { ensureBootstrap } from "@/lib/bootstrap";
import { DEFAULT_SETTINGS, formatTime12h } from "@/lib/constants";
import { prisma } from "@/lib/prisma";
import {
  compareByPopularity,
  getMenuItemRatingSummaries,
  type ItemRatingSummary,
} from "@/lib/ratings";
import { getSettings, type CafeSettings } from "@/lib/settings";
import { toUploadSrc } from "@/lib/upload-url";
import { HeroFrontLeaf } from "@/components/HeroFrontLeaf";
import { HeroSteamFlow } from "@/components/HeroSteamFlow";
import { ScrollReveal } from "@/components/HomeMotion";
import {
  HomeFeaturedMenu,
  type FeaturedMenuItem,
} from "@/components/HomeFeaturedMenu";

export const dynamic = "force-dynamic";

function fallbackSettings(): CafeSettings {
  const now = new Date();
  return {
    cafeName: DEFAULT_SETTINGS.cafeName,
    cafeContact: DEFAULT_SETTINGS.cafeContact,
    pickupHoursStart: DEFAULT_SETTINGS.pickupHoursStart,
    pickupHoursEnd: DEFAULT_SETTINGS.pickupHoursEnd,
    cafeOpen: true,
    paymentQrPath: "",
    paymentInstructions: DEFAULT_SETTINGS.paymentInstructions,
    refreshIntervalSec: 10,
    dataRetentionDays: 7,
    lastCleanupAt: now.toISOString(),
    nextCleanupAt: new Date(now.getTime() + 7 * 86400_000).toISOString(),
    notifyBrowser: true,
    notifySound: true,
    emailProvider: "auto",
    emailFrom: "",
    emailConfigured: false,
    emailSource: "none",
  };
}

function getCategoryPhoto(categoryName: string, itemName: string): { src: string; alt: string } {
  const combined = `${categoryName} ${itemName}`.toLowerCase();
  if (
    combined.includes("drink") ||
    combined.includes("coffee") ||
    combined.includes("latte") ||
    combined.includes("espresso") ||
    combined.includes("americano") ||
    combined.includes("tea")
  ) {
    return {
      src: "/images/signature-latte.jpg",
      alt: `${itemName} served in warm ceramic stoneware`,
    };
  }
  if (
    combined.includes("snack") ||
    combined.includes("pastry") ||
    combined.includes("bakery") ||
    combined.includes("croissant") ||
    combined.includes("muffin") ||
    combined.includes("cake")
  ) {
    return {
      src: "/images/artisan-bakery.jpg",
      alt: `${itemName} fresh from the morning bakery`,
    };
  }
  return {
    src: "/images/gourmet-meals.jpg",
    alt: `${itemName} freshly plated for campus pickup`,
  };
}

export default async function HomePage() {
  await ensureBootstrap();

  let session: SessionUser | null = null;
  let settings: CafeSettings = fallbackSettings();
  let categories: Array<{
    id: string;
    name: string;
    items: Array<{
      id: string;
      name: string;
      description: string | null;
      basePrice: number;
      imagePath: string | null;
      isAvailable: boolean;
      sortOrder: number;
      variants: Array<{ id: string; label: string; price: number }>;
    }>;
  }> = [];
  let ratingSummaries = new Map<string, ItemRatingSummary>();

  try {
    const [resolvedSession, resolvedSettings, resolvedCategories, resolvedRatings] =
      await Promise.all([
        getSession({ allowTokenFallback: true }).catch(() => null),
        getSettings().catch(() => fallbackSettings()),
        prisma.category
          .findMany({
            orderBy: { sortOrder: "asc" },
            include: {
              items: {
                where: { isAvailable: true },
                orderBy: { sortOrder: "asc" },
                include: { variants: true },
              },
            },
          })
          .catch(() => []),
        getMenuItemRatingSummaries().catch(() => new Map()),
      ]);

    session = resolvedSession;
    settings = resolvedSettings;
    categories = resolvedCategories;
    ratingSummaries = resolvedRatings;
  } catch (err) {
    console.error("[HomePage] Failed to load storefront data:", err);
  }

  const allItems = categories.flatMap((cat) =>
    cat.items.map((item) => ({
      ...item,
      categoryName: cat.name,
      rating: ratingSummaries.get(item.id) ?? null,
    }))
  );

  const featuredItems: FeaturedMenuItem[] = [...allItems]
    .sort((a, b) => compareByPopularity(a, b, ratingSummaries))
    .slice(0, 6)
    .map((item) => {
      const uploadedSrc = toUploadSrc(item.imagePath);
      const fallbackPhoto = getCategoryPhoto(item.categoryName, item.name);
      return {
        id: item.id,
        name: item.name,
        description: item.description,
        categoryName: item.categoryName,
        basePrice: item.basePrice,
        imagePath: item.imagePath,
        resolvedImageSrc: uploadedSrc ?? fallbackPhoto.src,
        resolvedImageAlt: uploadedSrc ? item.name : fallbackPhoto.alt,
        isAvailable: item.isAvailable,
        variants: item.variants,
        averageStars: item.rating?.averageStars ?? null,
        ratingCount: item.rating?.ratingCount ?? 0,
      };
    });

  const viewerRole: "GUEST" | "CUSTOMER" | "ADMIN" =
    session?.role === "ADMIN" ? "ADMIN" : session ? "CUSTOMER" : "GUEST";

  const primaryHref =
    viewerRole === "ADMIN"
      ? "/admin/dashboard"
      : viewerRole === "CUSTOMER"
        ? "/menu"
        : "/register";
  const primaryLabel = viewerRole === "ADMIN" ? "Open dashboard" : "Order now";

  const pickupWindow = `${formatTime12h(settings.pickupHoursStart)} – ${formatTime12h(
    settings.pickupHoursEnd
  )}`;

  const categoryCountFor = (keyword: string) => {
    const found = categories.find((c) => c.name.toLowerCase().includes(keyword));
    return found ? found.items.length : null;
  };

  const showcaseCollections = [
    {
      title: "Specialty Espresso & Brews",
      tag: "Drinks",
      count: categoryCountFor("drink"),
      subtitle:
        "Velvety double-shot lattes and crisp iced americanos crafted for busy campus mornings.",
      image: "/images/signature-latte.jpg",
      alt: "Barista serving a rosetta espresso latte in ceramic stoneware",
      priceHint: "From RM 3.00",
    },
    {
      title: "Warm Artisan Bakery",
      tag: "Snacks",
      count: categoryCountFor("snack"),
      subtitle:
        "Laminated golden butter croissants and wild blueberry muffins baked fresh daily.",
      image: "/images/artisan-bakery.jpg",
      alt: "Golden butter croissants and wild blueberry muffin on linen",
      priceHint: "From RM 2.50",
    },
    {
      title: "Fresh Campus Meals",
      tag: "Meals",
      count: categoryCountFor("meal"),
      subtitle:
        "Herb-grilled sourdough chicken sandwiches and roasted vegetable wraps made to order.",
      image: "/images/gourmet-meals.jpg",
      alt: "Toasted sourdough grilled chicken sandwich and garden veggie wrap",
      priceHint: "From RM 5.75",
    },
  ];

  return (
    <div className="w-full">
      {/* 1. Reference-Matched Immersive Hero with aspect-locked stage */}
      <section
        aria-label="ALAM Cafe hero"
        className="hero-section-scaled relative w-full overflow-hidden bg-[#2b1a10] min-h-[640px] sm:min-h-[680px]"
      >
        {/* Stage wrapper (aspect-locked 1600/830, centered horizontally, anchored to bottom).
            Enable HAS_CLEAN_LAYERED_ASSETS once a steam-free/leaf-free base photo and 2x transparent
            back/front leaf cut-outs are placed in /public/images/ so steam & leaves are never doubled. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="hero-stage-scene">
            {/* Layer 1: Clean hero background photo */}
            <div
              className="absolute inset-0 z-[1]"
              style={{
                backgroundImage: "url('/images/hero-reference-bg.jpg')",
                backgroundSize: "cover",
                backgroundPosition: "center bottom",
                backgroundRepeat: "no-repeat",
              }}
            />

            {/* Layer 3: WebGL flow-map steam advecting the photo's own steam plume */}
            <HeroSteamFlow />
          </div>
        </div>

        {/* Layer 4: Frosted-glass content card aligned with navbar max-w-[1400px] container */}
        <div className="hero-card-container relative z-10 mx-auto h-full w-full max-w-[1400px] px-4 pb-10 pt-8 sm:px-6 sm:pb-14 sm:pt-12">
          <div className="hero-glass-panel w-full max-w-[698px] rounded-[28px] px-5 py-6 sm:rounded-[34px] sm:px-9 sm:py-9">
            {/* 1. Status pill */}
            <div className="hero-enter hero-stagger-0">
              <span className="hero-status-pill inline-flex h-auto min-h-[34px] max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-full bg-white/70 px-3.5 py-1.5 text-[12px] leading-none sm:px-4 sm:text-[15px]">
                <span
                  className={`hero-status-dot-green h-[10px] w-[10px] shrink-0 rounded-full ${
                    settings.cafeOpen ? "bg-[#2FA84F]" : "bg-red-500"
                  }`}
                />
                <span className="font-medium text-[#2B1A10]">
                  {settings.cafeOpen ? "Open for Campus Pickup" : "Currently Closed"}
                </span>
                <span
                  aria-hidden="true"
                  className="hero-status-dot-orange hidden h-[5px] w-[5px] shrink-0 rounded-full bg-[#D2600F] sm:inline-block"
                />
                <span className="font-normal text-[#6E5B4D]">{pickupWindow}</span>
              </span>
            </div>

            {/* 2. Editorial serif headline — strictly 2 lines on desktop */}
            <h1 className="hero-enter hero-stagger-1 hero-headline font-editorial mt-5 text-[2.35rem] font-bold leading-[0.98] tracking-[-0.02em] text-[#2A1409] sm:text-[3.75rem]">
              <span className="hero-headline-line1 block">
                Good coffee.
              </span>
              <span className="hero-headline-line2 block text-[#D2600F]">
                Better moments.
              </span>
            </h1>

            {/* 3. Supporting description */}
            <p className="hero-enter hero-stagger-2 hero-subtext mt-4 text-[17px] leading-[1.4] text-white sm:text-[20px]">
              Freshly brewed coffee, delicious meals,
              <br className="hidden sm:inline" /> and a cozy vibe | all in one place.
            </p>

            {/* 4. Primary & Secondary pill CTA buttons */}
            <div className="hero-enter hero-stagger-3 hero-cta-row mt-6 flex flex-wrap items-center gap-3 sm:gap-[18px]">
              <Link
                href={primaryHref}
                className="hero-btn-order group inline-flex h-[48px] items-center justify-center gap-[10px] rounded-full bg-[#D2600F] px-6 text-[17px] font-medium text-white shadow-[0_8px_20px_rgba(210,96,15,0.3)] transition-colors duration-200 hover:bg-[#b8520b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D2600F]/40 sm:h-[54px] sm:w-[196px] sm:px-0 sm:text-[20px] sm:leading-none"
              >
                <span>{primaryLabel}</span>
                <ArrowRight className="hero-btn-order-icon h-[20px] w-[20px] transition-transform duration-200 group-hover:translate-x-1" />
              </Link>
              <a
                href="#featured-menu"
                className="hero-btn-explore inline-flex h-[48px] items-center justify-center rounded-full bg-[#FBEEDD] px-6 text-[17px] font-medium text-[#2B1A10] transition-colors duration-200 hover:bg-[#f6e4cd] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D2600F]/30 sm:h-[54px] sm:w-[166px] sm:px-0 sm:text-[20px] sm:leading-none"
              >
                Explore menu
              </a>
            </div>

            {/* 5. Horizontal divider */}
            <div
              aria-hidden="true"
              className="hero-enter hero-stagger-4 hero-hdivider mt-6 h-px w-full bg-[rgba(150,110,80,0.25)]"
            />

            {/* 6. Content-sized flex feature row with 1px vertical dividers */}
            <div className="hero-enter hero-stagger-4 hero-feature-row mt-5 flex flex-wrap items-center gap-y-4">
              <div className="hero-feature-item-1 flex shrink-0 items-center gap-[10px] pr-5 sm:pr-6">
                <Clock className="hero-feature-icon h-[24px] w-[24px] shrink-0 text-[#D2600F]" strokeWidth={1.6} />
                <div className="whitespace-nowrap">
                  <p className="hero-feature-title text-[15px] font-semibold leading-[1.2] text-[#2B1A10]">
                    Scheduled
                  </p>
                  <p className="hero-feature-sub mt-0.5 text-[12px] font-normal leading-[1.2] text-[#6E5B4D]">
                    Zero line waiting
                  </p>
                </div>
              </div>

              <span
                aria-hidden="true"
                className="hero-feature-divider hidden h-[40px] w-px shrink-0 bg-[rgba(150,110,80,0.25)] sm:block"
              />

              <div className="hero-feature-item-2 flex shrink-0 items-center gap-[10px] pr-5 sm:px-6">
                <QrCode className="hero-feature-icon h-[24px] w-[24px] shrink-0 text-[#D2600F]" strokeWidth={1.6} />
                <div className="whitespace-nowrap">
                  <p className="hero-feature-title text-[15px] font-semibold leading-[1.2] text-[#2B1A10]">
                    QR Verify
                  </p>
                  <p className="hero-feature-sub mt-0.5 text-[12px] font-normal leading-[1.2] text-[#6E5B4D]">
                    Seamless receipt check
                  </p>
                </div>
              </div>

              <span
                aria-hidden="true"
                className="hero-feature-divider hidden h-[40px] w-px shrink-0 bg-[rgba(150,110,80,0.25)] sm:block"
              />

              <div className="hero-feature-item-3 flex shrink-0 items-center gap-[10px] sm:pl-6">
                <BellRing className="hero-feature-icon h-[24px] w-[24px] shrink-0 text-[#D2600F]" strokeWidth={1.6} />
                <div className="whitespace-nowrap">
                  <p className="hero-feature-title text-[15px] font-semibold leading-[1.2] text-[#2B1A10]">
                    Live Chime
                  </p>
                  <p className="hero-feature-sub mt-0.5 text-[12px] font-normal leading-[1.2] text-[#6E5B4D]">
                    Ready pickup alerts
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
        {/* Layer 5: Front leaf locked 1:1 to hero stage, in front of glass card (z-10) and behind navbar (z-50) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
          <div className="hero-stage-scene">
            <HeroFrontLeaf />
          </div>
        </div>
      </section>

      {/* Below-the-fold sections on warm blush-cream canvas with subtle top-right coffee-bean accent */}
      <div
        className="relative w-full overflow-x-clip bg-[#FDF3EC]"
        style={{
          backgroundImage:
            "radial-gradient(ellipse 65% 50% at 85% 15%, rgba(247, 212, 198, 0.46), transparent 68%), radial-gradient(ellipse 55% 50% at 12% 85%, rgba(246, 214, 202, 0.36), transparent 65%)",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/cream-beans-accent.webp"
          alt=""
          aria-hidden="true"
          width={324}
          height={300}
          loading="lazy"
          decoding="async"
          className="pointer-events-none absolute right-0 top-0 z-0 h-auto w-[220px] select-none opacity-90 sm:w-[310px]"
        />
        <div className="relative z-10 mx-auto max-w-7xl space-y-12 px-4 py-12 sm:space-y-16 sm:px-6 sm:py-16 lg:space-y-20">
        {/* 2. Featured Categories */}
        <ScrollReveal>
          <section aria-labelledby="collections-heading" className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-700">
                  Featured Categories
                </p>
                <h2
                  id="collections-heading"
                  className="mt-1 text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl"
                >
                  From morning espresso to afternoon lunch
                </h2>
              </div>
              <Link
                href={viewerRole === "GUEST" ? "/register" : "/menu"}
                className="group inline-flex items-center gap-1.5 text-sm font-semibold text-amber-700 transition-colors hover:text-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700/30"
              >
                <span>{viewerRole === "GUEST" ? "Create account to order" : "View full menu"}</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
              </Link>
            </div>

            <div className="grid gap-6 md:grid-cols-3">
              {showcaseCollections.map((collection) => (
                <Link
                  key={collection.title}
                  href={viewerRole === "GUEST" ? "/register" : "/menu"}
                  className="group overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs transition-all duration-300 hover:-translate-y-0.5 hover:border-amber-300/80 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700/30"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-stone-100">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={collection.image}
                      alt={collection.alt}
                      width={800}
                      height={600}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                    />
                    <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-stone-900 shadow-xs">
                      {collection.tag}
                    </span>
                    <span className="absolute bottom-3 right-3 rounded-full bg-stone-950/80 px-3 py-1 text-xs font-semibold text-amber-200">
                      {collection.priceHint}
                    </span>
                  </div>
                  <div className="p-5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-lg font-bold text-stone-900 transition-colors group-hover:text-amber-800">
                        {collection.title}
                      </h3>
                      {collection.count !== null ? (
                        <span className="shrink-0 text-xs font-medium text-stone-500">
                          {collection.count} {collection.count === 1 ? "item" : "items"}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-stone-600">
                      {collection.subtitle}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        </ScrollReveal>

        {/* 3. Featured Products (with real variant selection & Add to Cart) */}
        {featuredItems.length > 0 ? (
          <ScrollReveal delayMs={60}>
            <section id="featured-menu" aria-labelledby="featured-heading" className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-700">
                    Live Menu Highlights
                  </p>
                  <h2
                    id="featured-heading"
                    className="mt-1 text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl"
                  >
                    Campus favorites available today
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-700">
                  <UtensilsCrossed className="h-3.5 w-3.5 text-amber-700" />
                  <span>{allItems.length} items ready to order</span>
                </span>
              </div>

              <HomeFeaturedMenu
                items={featuredItems}
                viewerRole={viewerRole}
                isBlacklisted={Boolean(session?.isBlacklisted)}
              />
            </section>
          </ScrollReveal>
        ) : null}

        {/* 4. Editorial Counter Pickup Experience */}
        <ScrollReveal delayMs={60}>
          <section
            aria-labelledby="pickup-flow-heading"
            className="overflow-hidden rounded-3xl bg-stone-900 text-white shadow-sm"
          >
            <div className="grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-12 lg:p-12">
              <div className="space-y-4 lg:col-span-5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="overflow-hidden rounded-2xl border border-white/10">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/artisan-bakery.jpg"
                      alt="Morning croissants and blueberry muffins"
                      width={600}
                      height={600}
                      loading="lazy"
                      decoding="async"
                      className="aspect-square w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                    />
                  </div>
                  <div className="overflow-hidden rounded-2xl border border-white/10">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/gourmet-meals.jpg"
                      alt="Freshly grilled sourdough chicken sandwich and wrap"
                      width={600}
                      height={600}
                      loading="lazy"
                      decoding="async"
                      className="aspect-square w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-white/15 bg-white/5 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                      <BellRing className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                        Ready for Pickup
                      </p>
                      <p className="text-xs text-stone-300">
                        Instant sound &amp; browser notification when plated
                      </p>
                    </div>
                  </div>
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                </div>
              </div>

              <div className="space-y-6 lg:col-span-7">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-400">
                    Campus Pickup Flow
                  </p>
                  <h2
                    id="pickup-flow-heading"
                    className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl"
                  >
                    Three effortless steps from craving to counter pickup
                  </h2>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-4 transition-colors hover:border-white/20">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-amber-700 text-xs font-bold text-white">
                      01
                    </span>
                    <h3 className="mt-3 text-sm font-bold text-white">Select &amp; Schedule</h3>
                    <p className="mt-1 text-xs leading-relaxed text-stone-300">
                      Choose drink sizes, add notes, and pick a slot within cafe hours.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-4 transition-colors hover:border-white/20">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-amber-700 text-xs font-bold text-white">
                      02
                    </span>
                    <h3 className="mt-3 text-sm font-bold text-white">QR Pay &amp; Verify</h3>
                    <p className="mt-1 text-xs leading-relaxed text-stone-300">
                      Scan the counter QR, upload your receipt screenshot, and confirm ALAM ID.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-4 transition-colors hover:border-white/20">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-amber-700 text-xs font-bold text-white">
                      03
                    </span>
                    <h3 className="mt-3 text-sm font-bold text-white">Collect Fresh</h3>
                    <p className="mt-1 text-xs leading-relaxed text-stone-300">
                      Follow live timeline updates and grab your order hot without waiting.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </ScrollReveal>

        {/* 5. Footer CTA Banner */}
        <ScrollReveal delayMs={60}>
          <section className="rounded-3xl border border-amber-200 bg-amber-50/50 p-6 shadow-xs sm:p-10">
            <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-amber-800">
                  <Coffee className="h-4 w-4" />
                  <span>{settings.cafeName}</span>
                </div>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">
                  Ready for your next coffee break?
                </h2>
                <p className="mt-2 text-sm text-stone-600 sm:text-base">
                  Daily pickup hours:{" "}
                  <span className="font-semibold text-stone-900">{pickupWindow}</span>
                  {settings.cafeContact ? (
                    <>
                      {" "}
                      · Contact:{" "}
                      <span className="font-semibold text-stone-900">{settings.cafeContact}</span>
                    </>
                  ) : null}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={primaryHref}
                  className="group inline-flex items-center gap-2 rounded-xl bg-amber-700 px-5 py-3 text-sm font-semibold text-white shadow-xs transition-colors duration-200 hover:bg-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700/40"
                >
                  <span>{primaryLabel}</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                </Link>
                {viewerRole === "GUEST" ? (
                  <Link
                    href="/login"
                    className="inline-flex items-center rounded-xl border border-stone-300 bg-white px-5 py-3 text-sm font-semibold text-stone-800 transition-colors duration-200 hover:bg-stone-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700/30"
                  >
                    Sign In
                  </Link>
                ) : null}
              </div>
            </div>
          </section>
        </ScrollReveal>
        </div>
      </div>
    </div>
  );
}
