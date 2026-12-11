import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clapperboard,
  Coins,
  Film,
  Globe,
  KeyRound,
  Mail,
  Play,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { setPageMetadata } from '../lib/seo';
import TubeTVLogo from './TubeTVLogo';

const FilmmakerSubmissionModal = lazy(() => import('./FilmmakerSubmissionModal'));

interface CreatorsLandingPageProps {
  onBackHome: () => void;
  onOpenPortal: (creatorCode?: string) => void;
  onOpenContact?: () => void;
}

export default function CreatorsLandingPage({
  onBackHome,
  onOpenPortal,
  onOpenContact,
}: CreatorsLandingPageProps) {
  const { language } = useLanguage();
  const isSw = language === 'sw';
  const [showPitchModal, setShowPitchModal] = useState(false);
  const [quickCode, setQuickCode] = useState('');

  const handleQuickPortalUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickCode.trim().toUpperCase();
    onOpenPortal(cleaned || undefined);
  };

  useEffect(() => {
    setPageMetadata({
      title: 'TubeTV for Creators | Publish Kenyan Films & Micro Dramas, Earn via M-Pesa',
      description:
        'Partner with TubeTV to distribute your Kenyan movies, vertical micro dramas, series, and campus films across Kenya & the Diaspora with transparent monthly M-Pesa royalties.',
      path: '/creators',
    });
  }, []);

  const revenuePillars = [
    {
      icon: Coins,
      badge: isSw ? 'Mgawanyo wa Haki' : 'Share-of-Play Pool',
      title: isSw ? 'Mapato ya Kila Mtazamaji Halisi' : 'Earn From Every Qualified View',
      body: isSw
        ? 'Kila mtazamaji anayetazama kipindi chako kwa sekunde 30+ huongeza hisa yako kwenye mfuko wa mapato ya pasi za KSh 10, 50, 149 na Diaspora.'
        : 'Every 30-second qualified view on your films or episodes earns a verified share of TubeTV’s Kenya (KSh 10–149) and Diaspora ($2.99–$9.99) pass pool.',
    },
    {
      icon: Share2,
      badge: isSw ? 'Viungo vya Rufaa' : 'Promo Attribution',
      title: isSw ? 'Leta Watazamaji Wako, Ongeza Mapato' : 'Tracked TikTok & WhatsApp Links',
      body: isSw
        ? 'Pata viungo vyako maalum vya TikTok, Reels na WhatsApp vinavyofungua Kipindi cha 1 moja kwa moja na kuhesabu watazamaji unaowaleta.'
        : 'Get 1-click tracked deep-links (`?ref=YOURCODE`) for TikTok, Instagram Reels, and WhatsApp Status that drop fans straight into Episode 1.',
    },
    {
      icon: ShieldCheck,
      badge: isSw ? 'Malipo ya M-Pesa' : 'Monthly M-Pesa Payouts',
      title: isSw ? 'Uwazi Kamili & Salio Halipotei' : 'Transparent Ledger & Auto-Rollover',
      body: isSw
        ? 'Fuatilia taarifa zako za mapato kila mwezi. Salio chini ya KSh 100 huhamishiwa mwezi unaofuata moja kwa moja bila kupotea.'
        : 'Track real-time statements in your Creator Portal. Monthly payouts settle via M-Pesa, and any balance below KSh 100 rolls over automatically.',
    },
  ];

  const formats = [
    {
      icon: Smartphone,
      tag: isSw ? 'Inatafutwa Zaidi' : 'Highest Demand',
      title: isSw ? 'Micro Dramas (Wima 9:16)' : 'Vertical Micro Dramas (9:16)',
      specs: isSw
        ? 'Vipindi 20–60 · Dakika 1–2 kila kipindi · Kipindi cha 1 & 2 bure na msisimko mkali mwishoni.'
        : '20–60 episodes · 60–120s per episode · Fast hooks & cliffhangers built for mobile bingeing (Ep 1–2 free).',
    },
    {
      icon: Film,
      tag: 'TubeTV Cinema',
      title: isSw ? 'Filamu & Tamthilia (16:9 HD)' : 'Kenyan Movies & Series (16:9 HD)',
      specs: isSw
        ? 'Filamu kamili au tamthilia za misimu, ikiwa na trela fupi ya sekunde 15–30 na bango safi.'
        : 'Feature films, short films, and multi-episode series — complete with a 15–30s trailer and key artwork.',
    },
    {
      icon: Globe,
      tag: isSw ? 'Jamii & Elimu' : 'Community & Niche',
      title: 'School Flix, Kids, Comedy & Diaspora',
      specs: isSw
        ? 'Filamu za shule na vyuo, katuni za watoto (GE), vichekesho, kilimo, na hadithi za Wakenya ughaibuni.'
        : 'Campus & high-school talent, GE-rated kids animation, stand-up comedy, faith, agribusiness, and Diaspora stories.',
    },
  ];

  return (
    <div className="legal-page min-h-screen overflow-y-auto">
      <header className="legal-header">
        <button
          type="button"
          onClick={onBackHome}
          className="cinema-logo cursor-pointer"
          aria-label="TubeTV home"
        >
          <TubeTVLogo iconSize={26} />
        </button>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onOpenPortal()}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-zinc-700/80 px-3.5 py-1.5 text-xs font-bold hover:border-red-500 transition-colors cursor-pointer"
          >
            <TrendingUp size={13} className="text-red-500" />
            <span>{isSw ? 'Lango la Watayarishaji' : 'Creator Portal'}</span>
          </button>
          <button
            type="button"
            onClick={onBackHome}
            className="legal-back inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>{isSw ? 'Rudi TubeTV' : 'Back to TubeTV'}</span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-[min(100%-32px,1060px)] py-10 sm:py-16 space-y-14">
        {/* Hero Pitch */}
        <section className="rounded-3xl border border-red-500/30 bg-gradient-to-br from-[#1b0b0e] via-[#101518] to-[#090d0e] p-6 sm:p-10 md:p-12 text-white shadow-2xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-rose-500/40 bg-rose-500/15 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-rose-300">
            <Sparkles size={12} />
            <span>{isSw ? 'Wabunifu & Studio za Kenya' : 'TubeTV Creator & Studio Partners'}</span>
          </div>

          <h1 className="mt-4 text-3xl sm:text-5xl font-serif font-bold tracking-tight leading-tight text-white max-w-3xl">
            {isSw
              ? 'Chapisha Filamu na Micro Dramas Zako. Lipwa kwa M-Pesa Kila Mwezi.'
              : 'Publish Your Kenyan Films & Micro Dramas. Get Paid via M-Pesa Every Month.'}
          </h1>

          <p className="mt-4 max-w-2xl text-sm sm:text-base leading-relaxed text-zinc-300">
            {isSw
              ? 'TubeTV inakuunganisha na watazamaji nchini Kenya na ughaibuni (US, UK, Ulaya) bila kuhitaji wapakue app kubwa. Tunashughulikia malipo ya M-Pesa, Kadi, Apple Pay, na ulinzi wa video zako.'
              : 'Reach viewers across Kenya and the global Diaspora (US, UK, Europe) with instant 0 MB mobile streaming. We handle M-Pesa, Apple Pay, Cards, and encrypted CDN delivery — you focus on telling unforgettable stories.'}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setShowPitchModal(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 px-6 py-3.5 text-sm font-black text-white shadow-lg shadow-red-950/50 transition-all cursor-pointer"
            >
              <Clapperboard size={16} />
              <span>{isSw ? 'Omba Kuchapisha Kazi Yako' : 'Submit Your Film or Series'}</span>
              <ArrowRight size={16} />
            </button>
            <button
              type="button"
              onClick={() => onOpenPortal()}
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 hover:bg-white/10 px-5 py-3.5 text-sm font-bold text-white transition-colors cursor-pointer"
            >
              <Play size={15} />
              <span>{isSw ? 'Fungua Lango la Mapato' : 'Existing Partner? Open Royalty Portal'}</span>
            </button>
            {onOpenContact && (
              <button
                type="button"
                onClick={onOpenContact}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-black/30 hover:border-red-500/60 px-4 py-3.5 text-sm font-semibold text-zinc-200 transition-colors cursor-pointer"
              >
                <Mail size={15} className="text-red-400" />
                <span>{isSw ? 'Wasiliana na Timu' : 'Contact Creator Desk'}</span>
              </button>
            )}
          </div>

          {/* Quick Creator Access Code bar for returning approved creatives */}
          <form
            onSubmit={handleQuickPortalUnlock}
            className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 rounded-2xl border border-white/10 bg-black/40 p-3 max-w-xl"
          >
            <div className="flex items-center gap-2 text-xs text-zinc-300 px-1 shrink-0">
              <KeyRound size={15} className="text-amber-400" />
              <span className="font-semibold">{isSw ? 'Una msimbo wa ubunifu?' : 'Have a Creator Code?'}</span>
            </div>
            <input
              type="text"
              value={quickCode}
              onChange={(e) => setQuickCode(e.target.value.toUpperCase())}
              placeholder="e.g. TUBE-RM84"
              className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950/90 px-3 py-2 text-xs font-mono tracking-wider text-white placeholder:text-zinc-500 focus:border-red-500 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-black text-white transition-colors cursor-pointer shrink-0"
            >
              {isSw ? 'Fungua Dashibodi' : 'Unlock Portal'}
            </button>
          </form>

          <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-white/10 pt-6 text-xs">
            <div>
              <div className="text-lg sm:text-xl font-black text-white">KSh 10</div>
              <div className="text-zinc-400">{isSw ? 'Pasi rahisi ya M-Pesa' : 'Impulse M-Pesa entry pass'}</div>
            </div>
            <div>
              <div className="text-lg sm:text-xl font-black text-white">USD · GBP · EUR</div>
              <div className="text-zinc-400">{isSw ? 'Malipo ya Diaspora' : 'Diaspora Apple Pay & Cards'}</div>
            </div>
            <div>
              <div className="text-lg sm:text-xl font-black text-white">100%</div>
              <div className="text-zinc-400">{isSw ? 'Haki zako zinabaki kwako' : 'Non-exclusive options available'}</div>
            </div>
            <div>
              <div className="text-lg sm:text-xl font-black text-white">24–48 hrs</div>
              <div className="text-zinc-400">{isSw ? 'Uhakiki wa haraka' : 'Fast editorial review'}</div>
            </div>
          </div>
        </section>

        {/* How You Earn */}
        <section className="space-y-5">
          <div>
            <p className="cinema-eyebrow text-red-500">{isSw ? 'JINSI UNAVYOLIPWA' : 'HOW CREATORS EARN'}</p>
            <h2 className="mt-1 text-2xl sm:text-3xl font-serif font-bold">
              {isSw ? 'Mfumo wa Uwazi Uliojengwa kwa Wabunifu wa Afrika' : 'Built for African Filmmakers & Storytellers'}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {revenuePillars.map(({ icon: Icon, badge, title, body }) => (
              <article
                key={title}
                className="rounded-2xl border border-zinc-800/80 bg-zinc-900/60 p-6 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-red-600/15 border border-red-500/30 text-red-400">
                    <Icon size={18} />
                  </span>
                  <span className="rounded-full border border-zinc-700/80 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    {badge}
                  </span>
                </div>
                <h3 className="text-lg font-bold">{title}</h3>
                <p className="text-sm leading-relaxed opacity-80">{body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Content We Are Looking For */}
        <section className="space-y-5">
          <div>
            <p className="cinema-eyebrow text-red-500">{isSw ? 'AINA ZA MAUDHUI' : 'WHAT WE ARE LICENSING & COMMISSIONING'}</p>
            <h2 className="mt-1 text-2xl sm:text-3xl font-serif font-bold">
              {isSw ? 'Kuanzia Micro Dramas hadi Filamu Kamili' : 'From Vertical Micro Dramas to Full-Length Cinema'}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {formats.map(({ icon: Icon, tag, title, specs }) => (
              <article
                key={title}
                className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 p-6 space-y-3"
              >
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-400">
                  <Icon size={11} />
                  <span>{tag}</span>
                </div>
                <h3 className="text-lg font-bold">{title}</h3>
                <p className="text-sm leading-relaxed opacity-80">{specs}</p>
              </article>
            ))}
          </div>
        </section>

        {/* 3-Step Onboarding */}
        <section className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 p-6 sm:p-8 space-y-6">
          <h2 className="text-xl sm:text-2xl font-serif font-bold">
            {isSw ? 'Hatua 3 za Kuanza Kuchapisha' : '3 Simple Steps to Go Live on TubeTV'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 text-sm">
            {[
              {
                step: '01',
                title: isSw ? 'Tuma Maelezo & Trela' : 'Submit Your Screener',
                desc: isSw
                  ? 'Jaza fomu fupi ya watayarishaji ukiweka link ya trela au kipindi cha kwanza.'
                  : 'Fill out the 2-minute submission form with your title, genre, and a private screener or trailer link.',
              },
              {
                step: '02',
                title: isSw ? 'Uhakiki & Mkataba wa Haki' : 'Fast Review & Publishing',
                desc: isSw
                  ? 'Timu yetu hukagua ubora wa sauti/picha na uainishaji wa umri (GE/PG/16) ndani ya saa 48.'
                  : 'Our editorial team reviews audio/video quality, content rating (GE/PG/16), and approves your channel.',
              },
              {
                step: '03',
                title: isSw ? 'Shiriki & Pata Malipo' : 'Launch & Earn Monthly',
                desc: isSw
                  ? 'Shiriki viungo vyako kwenye TikTok/WhatsApp na ufuatilie mapato yako moja kwa moja.'
                  : 'Go live across Kenya & Diaspora, share your tracked promo links, and receive monthly M-Pesa payouts.',
              },
            ].map((item) => (
              <div key={item.step} className="space-y-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-black text-red-500">
                  <CheckCircle2 size={14} />
                  <span>STEP {item.step}</span>
                </div>
                <h3 className="font-bold text-base">{item.title}</h3>
                <p className="opacity-80 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-zinc-800/70">
            <p className="text-xs opacity-75">
              {isSw
                ? 'Maswali? Wasiliana nasi: pkariuki@onfonmedia.com · (+254) 703 012 000'
                : 'Questions or bulk studio catalogues? Email pkariuki@onfonmedia.com or message our Creator Desk.'}
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              {onOpenContact && (
                <button
                  type="button"
                  onClick={onOpenContact}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 hover:border-red-500 px-4 py-2.5 text-xs font-bold transition-colors cursor-pointer"
                >
                  <Mail size={13} />
                  <span>{isSw ? 'Tuma Ujumbe' : 'Message Creator Desk'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowPitchModal(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 hover:bg-red-500 px-5 py-2.5 text-xs font-black text-white transition-colors cursor-pointer"
              >
                <span>{isSw ? 'Anza Ombi Sasa' : 'Apply to Publish Now'}</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </section>
      </main>

      {showPitchModal && (
        <Suspense fallback={null}>
          <FilmmakerSubmissionModal onClose={() => setShowPitchModal(false)} />
        </Suspense>
      )}
    </div>
  );
}
