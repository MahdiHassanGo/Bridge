import type { Metadata } from "next";
import { LandingPage } from "@/features/landing/components/LandingPage";

export const metadata: Metadata = {
  title: "Bridge CRM | Request a demo",
  description:
    "Bridge keeps every lead, conversation and result in one place, so your sales team always knows who to call next.",
  icons: { icon: "/landing/icon.svg" },
};

export default function HomePage() {
  return <LandingPage />;
}
