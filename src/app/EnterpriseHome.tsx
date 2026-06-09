"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Nav } from "@/components/enterprise/Nav";
import { Hero } from "@/components/enterprise/Hero";
import { ProductShowcase } from "@/components/enterprise/ProductShowcase";
import { SolutionsGrid } from "@/components/enterprise/SolutionsGrid";
import { CapabilitiesGrid } from "@/components/enterprise/CapabilitiesGrid";
import { TrustSection } from "@/components/enterprise/TrustSection";
import { FinalCTA } from "@/components/enterprise/FinalCTA";
import { Footer } from "@/components/enterprise/Footer";
import { WeChatModal } from "@/components/enterprise/shared/WeChatModal";

export default function EnterpriseHome() {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const openModal = () => setModalOpen(true);
  const closeModal = () => setModalOpen(false);
  const goToLogin = () => router.push("/login");

  return (
    <>
      <Nav onCTAClick={goToLogin} />
      <main>
        <Hero onPrimaryCTA={goToLogin} />
        <ProductShowcase onCTAClick={openModal} />
        <SolutionsGrid />
        <CapabilitiesGrid />
        <TrustSection />
        <FinalCTA onCTAClick={openModal} />
      </main>
      <Footer />
      <WeChatModal open={modalOpen} onClose={closeModal} />
    </>
  );
}
