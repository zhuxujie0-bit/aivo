"use client";

import { useState } from "react";
import { Nav } from "@/components/enterprise/Nav";
import { Hero } from "@/components/enterprise/Hero";
import { ServicesGrid } from "@/components/enterprise/ServicesGrid";
import { WhySection } from "@/components/enterprise/WhySection";
import { CaseStudies } from "@/components/enterprise/CaseStudies";
import { ProcessTimeline } from "@/components/enterprise/ProcessTimeline";
import { TrustSection } from "@/components/enterprise/TrustSection";
import { FinalCTA } from "@/components/enterprise/FinalCTA";
import { Footer } from "@/components/enterprise/Footer";
import { WeChatModal } from "@/components/enterprise/shared/WeChatModal";

export default function EnterprisePage() {
  const [modalOpen, setModalOpen] = useState(false);
  const openModal = () => setModalOpen(true);
  const closeModal = () => setModalOpen(false);

  const scrollToServices = () => {
    const el = document.getElementById("services");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <>
      <Nav onCTAClick={openModal} />
      <main>
        <Hero onPrimaryCTA={openModal} onSecondaryCTA={scrollToServices} />
        <ServicesGrid />
        <WhySection />
        <CaseStudies />
        <ProcessTimeline />
        <TrustSection />
        <FinalCTA onCTAClick={openModal} />
      </main>
      <Footer />
      <WeChatModal open={modalOpen} onClose={closeModal} />
    </>
  );
}
