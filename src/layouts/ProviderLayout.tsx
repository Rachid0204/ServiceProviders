import React, { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { MobileBottomNav } from '../components/MobileBottomNav';
import { useMarketplace } from '../app/providers/MarketplaceContext';

export const ProviderLayout: React.FC = () => {
  const { pathname } = useLocation();
  const { firebaseUser, isVerified } = useMarketplace();
  const showMobileNavPadding = Boolean(firebaseUser && isVerified);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);

  return (
    <div
      data-layout="provider"
      className={`min-h-screen flex flex-col bg-slate-50 text-slate-900 overflow-x-clip ${
        showMobileNavPadding ? 'pb-14 md:pb-0' : ''
      }`}
    >
      <Navbar />
      <main id="top" className="flex-1">
        <Outlet />
      </main>
      <Footer />
      <MobileBottomNav />
    </div>
  );
};
