import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUp, Plus } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { Toaster } from "@/components/ui/Toaster";
import {
  FooterAccountLink,
  HeaderAccount,
} from "@/features/landing/components/AccountLinks";
import {
  AssistantSection,
  ChatToLeadSection,
} from "@/features/landing/components/AiSections";
import { DemoRequestForm } from "@/features/landing/components/DemoRequestForm";
import { FeatureGrid } from "@/features/landing/components/FeatureGrid";
import { HeroScene } from "@/features/landing/components/HeroScene";
import { LeadJourney } from "@/features/landing/components/LeadJourney";
import {
  Enter,
  JoiningLines,
  LiftLink,
  MotionRoot,
  Reveal,
  RevealItem,
  ScrollProgress,
} from "@/features/landing/components/Motion";
import { PipelineSection } from "@/features/landing/components/PipelineSection";
import { SectionNav } from "@/features/landing/components/SectionNav";
import {
  CONTAINER,
  Eyebrow,
  FOCUS,
  FOCUS_DARK,
  HEADING,
  SUBHEADING,
} from "@/features/landing/components/ui";
import { LANDING_IMAGES } from "@/features/landing/images";

const FOOTER_LINK = `inline-flex min-h-11 items-center rounded text-slate-300 underline-offset-4 hover:text-white hover:underline lg:min-h-9 ${FOCUS_DARK}`;

// Each link names a section in <main>. A section points back at its link with `data-nav`.
const NAV_LINKS = [
  { href: "#features", label: "Features" },
  { href: "#ai", label: "AI" },
  { href: "#product", label: "Product" },
  { href: "#how-it-works", label: "How it works" },
];

interface FooterLink {
  href: string;
  label: string;
  /** A signed-in visitor gets a link to the CRM here instead. */
  account?: boolean;
}

const FOOTER_GROUPS: { title: string; links: FooterLink[] }[] = [
  {
    title: "Explore",
    links: [
      { href: "#features", label: "Features" },
      { href: "#ai", label: "AI" },
      { href: "#product", label: "Product" },
      { href: "#pipeline", label: "Pipeline" },
      { href: "#how-it-works", label: "How it works" },
      { href: "#questions", label: "FAQ" },
    ],
  },
  {
    title: "Get started",
    // The demo button sits right above these links, so it is not listed again.
    links: [{ href: "/login", label: "Sign in", account: true }],
  },
];

const PROBLEMS = [
  {
    title: "The number is in someone's phone",
    text: "A customer messages one rep. When that rep is away, nobody else knows the customer exists.",
  },
  {
    title: "The same customer gets two calls",
    text: "Two reps write the number two different ways, and both start from the beginning.",
  },
  {
    title: "The month ends with guesswork",
    text: "You know how many leads became customers, but not which source or which rep brought them in.",
  },
];

// The example number comes from the project proposal.
const PHONE_FORMS = ["01712-345678", "+880 1712 345678", "০১৭১২৩৪৫৬৭৮"];

// `visible` only fills the small picture of dots. It is not a real count.
const ROLE_DOTS = 18;
const ROLES = [
  { role: "Sales rep", sees: "The leads they own", visible: 4 },
  { role: "Team head", sees: "Every lead in the teams they run", visible: 9 },
  { role: "Admin", sees: "Everything, across all teams", visible: 18 },
];

const QUESTIONS = [
  {
    question: "Who is Bridge for?",
    answer:
      "Teams that handle customer inquiries every day: small and medium businesses, retail and e-commerce, real estate, agencies, corporate sales and service companies.",
  },
  {
    question: "What can I use today?",
    answer:
      "Leads and contacts, Chat-to-Lead, the sales pipeline, communication history, notifications, lost deal analysis, sales analytics, the CRM Assistant, Story So Far and access by role. Everything shown on this page is in the product now.",
  },
  {
    question: "Which AI does Bridge use?",
    answer:
      "Google Gemini, when it is switched on, with OpenRouter as an optional backup. If neither is switched on, or they cannot answer, built-in rules on the Bridge server do the reading instead.",
  },
  {
    question: "Is a pasted chat sent outside Bridge?",
    answer:
      "Only when an AI service is switched on. Chat-to-Lead says on the screen, before you press Read chat, when the text goes to Google Gemini. With the built-in rules alone, the chat is not sent to any outside service.",
  },
  {
    question: "Does it work with Bangladeshi phone numbers?",
    answer:
      "Yes. You can type a mobile number with or without the country code, with dashes or spaces, or in Bangla digits. Bridge saves them all in one format.",
  },
  {
    question: "Can a rep see another rep's leads?",
    answer:
      "No. A sales rep sees only the leads they own. A team head sees the teams they run, and an admin sees everything.",
  },
  {
    question: "Does it work on a phone?",
    answer:
      "Yes. Bridge runs in the browser, and the leads list changes its layout to fit a small screen.",
  },
];

function DemoLink({ className = "" }: { className?: string }) {
  return (
    <LiftLink
      href="#demo"
      className={`items-center justify-center whitespace-nowrap rounded-lg font-medium ${FOCUS_DARK} ${className}`}
    >
      Request a demo
    </LiftLink>
  );
}

export function LandingPage() {
  return (
    <MotionRoot>
      <div className="bg-white text-ink">
        <Toaster />
        <a
          href="#main"
          className="sr-only z-50 rounded-lg bg-white px-4 py-2 font-medium text-blue-700 focus:not-sr-only focus:fixed focus:left-4 focus:top-3"
        >
          Skip to content
        </a>
        <Header />
        <main id="main" tabIndex={-1} className="scroll-mt-14 outline-none">
          {/* Eleven sections. The header links and the tests follow this list. */}
          <Hero />
          <Features />
          <Problem />
          <ChatToLeadSection />
          <AssistantSection />
          <Product />
          <PipelineSection />
          <Access />
          <HowItWorks />
          <Demo />
          <Questions />
        </main>
        <Footer />
      </div>
    </MotionRoot>
  );
}

/** 56 px high, so that a toast, which starts 64 px from the top, sits just below it. */
function Header() {
  return (
    <header className="sticky top-0 z-40 bg-inverse text-white">
      <div
        className={`${CONTAINER} flex h-14 items-center justify-between gap-4`}
      >
        <Logo surface="dark" />
        <SectionNav
          links={NAV_LINKS}
          linkClassName={`rounded text-sm font-medium text-slate-200 hover:text-white ${FOCUS_DARK}`}
        />
        <div className="flex items-center gap-5">
          <HeaderAccount
            linkClassName={`whitespace-nowrap rounded py-2 text-sm font-medium text-slate-200 hover:text-white ${FOCUS_DARK}`}
          />
          <DemoLink className="hidden h-9 border border-white/50 px-3 text-sm text-white hover:bg-white/10 sm:inline-flex lg:px-4" />
        </div>
      </div>
      <ScrollProgress className="absolute inset-x-0 bottom-0 h-0.5 bg-brand-accent" />
    </header>
  );
}

function Hero() {
  return (
    <section id="top" className="relative overflow-hidden bg-inverse text-white">
      <div
        className={`${CONTAINER} lg:flex lg:min-h-[clamp(40rem,100svh,56rem)] lg:items-center lg:pb-24`}
      >
        <div className="relative z-10 pt-12 sm:pt-16 lg:max-w-[25rem] lg:pt-0 xl:max-w-[31rem]">
          <Enter>
            <a
              href="#ai"
              className={`mb-7 inline-flex min-h-11 items-center gap-3 rounded-full border border-white/25 bg-white/5 py-1.5 pl-1.5 pr-4 text-sm font-medium text-slate-200 hover:bg-white/10 hover:text-white ${FOCUS_DARK}`}
            >
              <span className="rounded-full bg-brand-accent px-2.5 py-1 font-mono text-xs font-semibold text-ink">
                AI
              </span>{" "}
              reads Bangla, Banglish and English
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </a>
            {/* Two lines on small screens. Three beside the scene, where the column is narrow. */}
            <h1 className="text-[clamp(2.375rem,12.2vw,3rem)] font-semibold leading-none tracking-[-0.045em] sm:text-7xl lg:text-[5rem] xl:text-[6.25rem] xl:leading-[0.96]">
              Give <span className="lg:block">every lead </span>
              <span className="block lg:inline">an owner.</span>
            </h1>
          </Enter>
          <Enter delay={0.08}>
            <p className="mt-6 max-w-[29rem] text-pretty text-lg leading-relaxed text-slate-200 sm:text-xl sm:leading-relaxed lg:mt-8">
              Record WhatsApp, Facebook, phone and walk-in inquiries in one
              list. See who is handling each customer and what was said last.
            </p>
          </Enter>
          <Enter delay={0.16}>
            <div className="mt-8 flex flex-wrap gap-3 sm:gap-4 lg:mt-10">
              <DemoLink className="inline-flex h-14 bg-brand-accent px-6 text-base text-ink hover:bg-amber-500 sm:px-8" />
              <LiftLink
                href="#product"
                className={`inline-flex h-14 items-center justify-center whitespace-nowrap rounded-lg px-5 font-medium text-white inset-ring inset-ring-white/50 hover:bg-white/10 sm:px-7 ${FOCUS_DARK}`}
              >
                See the product
              </LiftLink>
            </div>
            <p className="mt-5 text-sm text-slate-300">
              Just your name and a phone number or email.
            </p>
          </Enter>
        </div>
      </div>
      <div className="mx-auto mt-6 max-w-xl lg:absolute lg:inset-y-0 lg:right-0 lg:mt-0 lg:w-[60%] lg:max-w-none">
        <HeroScene />
      </div>
    </section>
  );
}

/** Its rounded top overlaps the hero. */
function Features() {
  return (
    <section
      id="features"
      data-nav="#features"
      className="relative z-10 -mt-10 scroll-mt-14 rounded-t-[2.5rem] bg-white lg:-mt-16 lg:rounded-t-[4rem]"
    >
      <div className={`${CONTAINER} pb-12 pt-20 lg:pb-16 lg:pt-28`}>
        <Reveal>
          <Eyebrow>Features</Eyebrow>
          <h2 className={`${HEADING} max-w-2xl`}>
            One place to capture, manage and close leads
          </h2>
        </Reveal>
        <FeatureGrid />
      </div>
    </section>
  );
}

function Problem() {
  const { problem } = LANDING_IMAGES;
  return (
    <section id="problem" className="scroll-mt-14">
      <div className={`${CONTAINER} pb-20 pt-12 lg:pb-32 lg:pt-16`}>
        <Reveal>
          <Eyebrow>The problem</Eyebrow>
          <h2 className={HEADING}>
            Good leads rarely say no.{" "}
            <span className="block text-blue-700">They get forgotten.</span>
          </h2>
        </Reveal>
        <div className="mt-12 grid items-center gap-12 lg:mt-16 lg:grid-cols-12 lg:gap-20">
          <Reveal className="lg:col-span-7">
            <Image
              {...problem}
              alt={problem.alt}
              sizes="(min-width: 1024px) 55vw, 100vw"
              className="aspect-[3/2] w-full rounded-3xl object-cover"
            />
          </Reveal>
          <ul className="divide-y divide-slate-200 lg:col-span-5">
            {PROBLEMS.map((item, index) => (
              <RevealItem
                key={item.title}
                delay={index * 0.08}
                className="py-8 first:pt-0 last:pb-0"
              >
                <h3 className="text-2xl font-semibold tracking-tight">
                  {item.title}
                </h3>
                <p className="mt-2.5 max-w-md text-lg leading-relaxed text-slate-700">
                  {item.text}
                </p>
              </RevealItem>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Product() {
  const { leads, leadsMobile, sources } = LANDING_IMAGES;
  return (
    <section
      id="product"
      data-nav="#product"
      className="scroll-mt-14 overflow-hidden bg-inverse py-20 text-white lg:py-32"
    >
      <div className={CONTAINER}>
        <Reveal className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-20">
          <div>
            <Eyebrow surface="dark">Product</Eyebrow>
            <h2 className={HEADING}>One list the whole team can trust</h2>
          </div>
          <p className="max-w-xl text-lg leading-relaxed text-slate-300">
            Search by name, phone, email or company. Filter by status, source or
            owner. Open a lead to see what the customer wants and what was said
            last.
          </p>
        </Reveal>

        <figure className="mt-14 lg:mt-20">
          <Reveal from="tilt">
            <Image
              {...leads}
              alt={leads.alt}
              sizes="(min-width: 1280px) 1216px, 100vw"
              className="hidden w-full rounded-2xl ring-8 ring-white/10 sm:block"
            />
            <Image
              {...leadsMobile}
              alt={leadsMobile.alt}
              sizes="100vw"
              className="w-full rounded-2xl ring-4 ring-white/10 sm:hidden"
            />
          </Reveal>
          <figcaption className="mt-6 text-sm text-slate-300">
            Product screens and examples on this page show invented demo data.
          </figcaption>
        </figure>

        <div className="mt-24 grid gap-x-20 gap-y-20 lg:mt-32 lg:grid-cols-2">
          <Reveal>
            <h3 className={SUBHEADING}>
              However you type it, it is the same customer
            </h3>
            <p className="mt-4 max-w-lg text-lg leading-relaxed text-slate-300">
              Bridge saves every phone number in one format. If the number or
              email is already in the CRM, your rep sees a warning before saving
              a second copy.
            </p>
            <PhoneMatch />
          </Reveal>
          <Reveal delay={0.08}>
            <h3 className={SUBHEADING}>
              Know which source brings real buyers
            </h3>
            <p className="mt-4 max-w-lg text-lg leading-relaxed text-slate-300">
              Analytics compares leads, conversion and budget by source, team
              and rep, so you can see where results come from.
            </p>
            <Image
              {...sources}
              alt={sources.alt}
              sizes="(min-width: 1024px) 45vw, 100vw"
              className="mt-10 w-full rounded-2xl"
            />
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/** Three ways to type one number, joined into the single saved form. */
function PhoneMatch() {
  return (
    <div className="mt-10 max-w-lg font-mono text-sm sm:text-base">
      <ul className="grid gap-3">
        {PHONE_FORMS.map((form) => (
          <li
            key={form}
            className="rounded-xl border border-white/15 bg-white/5 px-5 py-4 text-slate-200"
          >
            {form}
          </li>
        ))}
      </ul>
      <JoiningLines className="block w-full text-blue-400" />
      <p className="rounded-xl bg-blue-700 px-5 py-5 text-center text-white">
        <span className="mb-1 block font-sans text-sm text-blue-100">
          Saved as
        </span>
        <span className="text-lg sm:text-2xl">+8801712345678</span>
      </p>
    </div>
  );
}

function Access() {
  const { team } = LANDING_IMAGES;
  return (
    <section
      id="access"
      data-nav="#product"
      className={`${CONTAINER} scroll-mt-14 py-20 lg:py-32`}
    >
      <div className="grid items-center gap-x-20 gap-y-20 lg:grid-cols-2">
        <Reveal>
          <Eyebrow>Access by role</Eyebrow>
          <h2 className={HEADING}>People see what they should</h2>
          <dl className="mt-10 divide-y divide-slate-200 border-y border-slate-200">
            {ROLES.map((item) => (
              <div
                key={item.role}
                className="grid items-center gap-x-6 gap-y-3 py-6 sm:grid-cols-[1fr_auto]"
              >
                <div>
                  <dt className="text-xl font-semibold tracking-tight">
                    {item.role}
                  </dt>
                  <dd className="mt-1 text-slate-700">{item.sees}</dd>
                </div>
                <dd
                  aria-hidden="true"
                  className="grid w-fit grid-cols-9 gap-1.5"
                >
                  {Array.from({ length: ROLE_DOTS }, (_, index) => (
                    <span
                      key={index}
                      className={`h-3 w-3 rounded-full ${index < item.visible ? "bg-blue-700" : "bg-slate-200"}`}
                    />
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </Reveal>
        <Reveal delay={0.08}>
          <Image
            {...team}
            alt={team.alt}
            sizes="(min-width: 1024px) 45vw, 100vw"
            className="aspect-[4/3] w-full rounded-3xl object-cover"
          />
        </Reveal>
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section
      id="how-it-works"
      data-nav="#how-it-works"
      className="scroll-mt-14 bg-blue-50"
    >
      <div className={`${CONTAINER} py-20 lg:py-28`}>
        <Reveal>
          <Eyebrow>How it works</Eyebrow>
          <h2 className={`${HEADING} max-w-2xl`}>
            From first message to a clear result
          </h2>
        </Reveal>
        <LeadJourney />
      </div>
    </section>
  );
}

function Demo() {
  const { demo } = LANDING_IMAGES;
  return (
    <section id="demo" className="scroll-mt-14 bg-brand text-ink">
      <div
        className={`${CONTAINER} grid gap-12 py-20 lg:grid-cols-2 lg:gap-20 lg:py-28`}
      >
        <div className="flex flex-col">
          <Eyebrow surface="brand">Demo</Eyebrow>
          <h2 className={HEADING}>See Bridge with your own sales in mind</h2>
          <p className="mt-6 max-w-lg text-lg leading-relaxed">
            Tell us how your team handles leads now. A demo can follow one of
            your leads from the first message to the final report.
          </p>
          <div className="relative mt-10 hidden overflow-hidden rounded-3xl sm:block sm:max-lg:aspect-[2/1] lg:flex-1">
            <Image
              src={demo.src}
              alt={demo.alt}
              fill
              sizes="(min-width: 1024px) 45vw, 100vw"
              className="object-cover"
            />
          </div>
        </div>
        <div className="rounded-3xl bg-white p-6 text-slate-900 shadow-2xl shadow-blue-950/30 sm:p-10">
          <DemoRequestForm />
        </div>
      </div>
    </section>
  );
}

function Questions() {
  return (
    <section
      id="questions"
      className={`${CONTAINER} grid scroll-mt-14 gap-10 py-20 lg:grid-cols-12 lg:gap-14 lg:py-28`}
    >
      <div className="lg:col-span-4">
        <Eyebrow>FAQ</Eyebrow>
        <h2 className={HEADING}>Common questions</h2>
      </div>
      <div className="divide-y divide-slate-200 border-y border-slate-200 lg:col-span-8">
        {QUESTIONS.map((item) => (
          <details key={item.question} className="group">
            <summary
              className={`flex cursor-pointer list-none items-center justify-between gap-6 rounded py-5 text-lg font-medium hover:text-blue-700 [&::-webkit-details-marker]:hidden ${FOCUS}`}
            >
              {item.question}
              <Plus
                className="h-5 w-5 shrink-0 text-blue-700 group-open:rotate-45 motion-safe:transition-transform"
                aria-hidden="true"
              />
            </summary>
            <p className="max-w-2xl pb-6 leading-relaxed text-slate-700">
              {item.answer}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="overflow-hidden rounded-t-[2.5rem] bg-inverse text-white lg:rounded-t-[4rem]">
      <div
        className={`${CONTAINER} grid gap-10 pb-16 pt-20 lg:grid-cols-12 lg:items-end lg:gap-14 lg:pb-24 lg:pt-0`}
      >
        <div className="lg:col-span-8 lg:pt-28">
          <h2 className="max-w-3xl text-balance text-[2.5rem] font-semibold leading-[1.04] tracking-[-0.035em] sm:text-6xl lg:text-7xl">
            Who is handling your newest lead?
          </h2>
          <p className="mt-6 max-w-lg text-pretty text-lg leading-relaxed text-slate-300">
            If you have to ask around to find out, let us show you Bridge.
          </p>
        </div>
        <div className="flex flex-col lg:col-span-4 lg:h-full">
          {/* The lines hang from the top edge of the footer and end in the button. */}
          <JoiningLines
            height={260}
            className="hidden min-h-0 w-full flex-1 text-blue-400 lg:block"
          />
          <DemoLink className="flex h-16 w-full bg-brand-accent px-8 text-lg text-ink hover:bg-amber-500 sm:w-72 lg:w-full" />
        </div>
      </div>

      <div className={CONTAINER}>
        <div className="grid gap-12 border-t border-white/15 py-12 lg:grid-cols-12 lg:gap-14 lg:py-16">
          <div className="lg:col-span-6">
            <Logo surface="dark" />
            <p className="mt-4 max-w-xs leading-relaxed text-slate-300">
              Lead and contact management for teams that sell every day.
            </p>
          </div>
          <nav
            aria-label="Footer"
            className="grid grid-cols-2 gap-8 lg:col-span-6"
          >
            {FOOTER_GROUPS.map((group) => (
              <div key={group.title}>
                <h3 className="font-semibold">{group.title}</h3>
                <ul className="mt-2">
                  {group.links.map((link) => (
                    <li key={link.href}>
                      {link.account ? (
                        <FooterAccountLink className={FOOTER_LINK} />
                      ) : (
                        <Link href={link.href} className={FOOTER_LINK}>
                          {link.label}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-white/15 py-5 text-sm text-slate-300">
          <p className="py-2">© 2026 Bridge. Built by Team Lobsters.</p>
          <LiftLink
            href="#main"
            aria-label="Back to top"
            title="Back to top"
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white inset-ring inset-ring-white/50 hover:bg-white/10 ${FOCUS_DARK}`}
          >
            <ArrowUp className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </LiftLink>
        </div>
      </div>
    </footer>
  );
}
