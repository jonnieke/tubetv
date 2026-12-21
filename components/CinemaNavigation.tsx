import React, { useEffect, useState } from 'react';
import { Baby, CheckCircle2, ChevronDown, Flame, Globe, Moon, Search, Smartphone, Sun, Ticket, UserRound, X } from 'lucide-react';
import { NavItem, ViewState, ViewStateOrString } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { useTheme } from '../contexts/ThemeContext';
import {
  detectDefaultRegion,
  getRegionalPassCopy,
  getStoredPass,
  type RegionCode,
  type StoredPass,
} from '../lib/subscriptions';
import type { TranslationKey } from '../translations';
import { triggerPwaPrompt } from './PWAInstallBanner';
import TubeTVLogo from './TubeTVLogo';

interface Props {
  view: ViewStateOrString;
  subcategory: string;
  landingMode?: 'micro-dramas' | 'cinema';
  items: NavItem[];
  authenticated: boolean;
  admin: boolean;
  search: string;
  onSearch: (event: React.ChangeEvent<HTMLInputElement>) => void;
  navigate: (view: ViewStateOrString, category?: string) => void;
  onSwitchLandingMode?: (mode: 'micro-dramas' | 'cinema') => void;
  login: () => void;
  logout: () => void;
  onOpenBuyPass?: () => void;
  onOpenCreators?: () => void;
  onOpenContact?: () => void;
}

export default function CinemaNavigation(props: Props) {
  const { language, setLanguage, t } = useLanguage();
  const { resolvedTheme, toggleTheme } = useTheme();
  const [more, setMore] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activePass, setActivePass] = useState<StoredPass | null>(() => getStoredPass());
  const [regionCode, setRegionCode] = useState<RegionCode>(() => detectDefaultRegion());

  useEffect(() => {
    const syncPass = () => setActivePass(getStoredPass());
    const syncRegion = () => setRegionCode(detectDefaultRegion());
    window.addEventListener('tubetv:pass-updated', syncPass);
    window.addEventListener('tubetv:region-updated', syncRegion);
    const interval = setInterval(syncPass, 60_000);
    return () => {
      window.removeEventListener('tubetv:pass-updated', syncPass);
      window.removeEventListener('tubetv:region-updated', syncRegion);
      clearInterval(interval);
    };
  }, []);

  const passCopy = getRegionalPassCopy(regionCode, language);

  const formatRemainingPassTime = (expiresAt: number): string => {
    const diffMs = Math.max(0, expiresAt - Date.now());
    const totalHours = Math.ceil(diffMs / (1000 * 60 * 60));
    if (totalHours >= 48) {
      return `${Math.ceil(totalHours / 24)}d left`;
    }
    return `${Math.max(1, totalHours)}h left`;
  };

  const navigate = (view: ViewStateOrString, category?: string) => {
    props.navigate(view, category);
    setMore(false);
  };

  const toggleLanguage = () => setLanguage(language === 'en' ? 'sw' : 'en');

  return (
    <header
      className={`cinema-nav ${
        props.view === ViewState.SHORTS || props.view === ViewState.FOR_YOU ? 'hidden md:block shorts-hidden-mobile' : ''
      }`}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          setMore(false);
          setSearchOpen(false);
        }
      }}
    >
      <div className="cinema-nav-row">
        <button
          type="button"
          className="cinema-logo"
          aria-label="TubeTV home"
          onClick={() => {
            if (props.onSwitchLandingMode) {
              props.onSwitchLandingMode('micro-dramas');
              setMore(false);
            } else {
              navigate(ViewState.HOME);
            }
          }}
        >
          <TubeTVLogo iconSize={28} />
        </button>
        <nav className="cinema-nav-links" aria-label="Main navigation">
          <button
            type="button"
            aria-current={props.view === ViewState.HOME && props.landingMode !== 'cinema' ? 'page' : undefined}
            onClick={() => {
              if (props.onSwitchLandingMode) {
                props.onSwitchLandingMode('micro-dramas');
                setMore(false);
              } else {
                navigate(ViewState.HOME);
              }
            }}
          >
            {t('nav.discover')}
          </button>
          <button
            type="button"
            aria-current={props.view === ViewState.FOR_YOU ? 'page' : undefined}
            onClick={() => navigate(ViewState.FOR_YOU)}
            className="flex items-center gap-1 font-bold text-rose-400 hover:text-rose-300 transition-colors"
          >
            <Flame size={14} className="text-rose-500" />
            <span>{language === 'sw' ? 'Kwako' : 'For You'}</span>
          </button>
          <button
            type="button"
            aria-current={props.view === ViewState.MICRO_DRAMAS ? 'page' : undefined}
            onClick={() => navigate(ViewState.MICRO_DRAMAS)}
          >
            {t('nav.microDramas')}
          </button>
          <button
            type="button"
            aria-current={props.view === ViewState.ORIGINALS && props.subcategory === 'Series' ? 'page' : undefined}
            onClick={() => navigate(ViewState.ORIGINALS, 'Series')}
          >
            {t('nav.series')}
          </button>
          <button
            type="button"
            aria-current={
              (props.view === ViewState.ORIGINALS && props.subcategory === 'Movies') ||
              (props.view === ViewState.HOME && props.landingMode === 'cinema')
                ? 'page'
                : undefined
            }
            onClick={() => navigate(ViewState.ORIGINALS, 'Movies')}
          >
            {t('nav.movies')}
          </button>
          <button
            type="button"
            aria-current={props.view === ViewState.GENRES ? 'page' : undefined}
            onClick={() => navigate(ViewState.GENRES)}
          >
            {t('nav.genres')}
          </button>
          <button
            type="button"
            aria-current={props.view === ViewState.KIDS ? 'page' : undefined}
            onClick={() => navigate(ViewState.KIDS)}
            className="flex items-center gap-1.5 font-bold text-sky-300 hover:text-sky-200 transition-colors"
          >
            <Baby size={14} className="text-sky-300" />
            <span>{t('nav.kids')}</span>
          </button>
          <button
            type="button"
            aria-expanded={more}
            aria-controls="cinema-more"
            onClick={() => setMore(!more)}
          >
            {t('nav.more')} <ChevronDown size={14} />
          </button>
        </nav>

        <div className="cinema-nav-right">
          <label className="cinema-search">
            <Search size={17} />
            <input
              aria-label="Search videos"
              placeholder={language === 'sw' ? 'Tafuta' : 'Search'}
              value={props.search}
              onChange={props.onSearch}
            />
          </label>

          {activePass ? (
            <button
              type="button"
              onClick={() => {
                if (activePass.tier === 'daily' && props.onOpenBuyPass) {
                  props.onOpenBuyPass();
                } else {
                  navigate(ViewState.SETTINGS, 'pass');
                }
              }}
              title={
                activePass.tier === 'daily'
                  ? 'Active 24H Pass — Click to upgrade to Weekly or Monthly'
                  : `Active ${activePass.tier.toUpperCase()} Pass — Click to manage`
              }
              className="tubetv-pass-pill tubetv-pass-pill-active inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border border-emerald-400/60 bg-gradient-to-r from-emerald-950/90 to-teal-950/90 px-3 py-1.5 text-xs font-bold text-emerald-200 shadow-md shadow-emerald-950/50 hover:border-emerald-300 hover:text-white transition-all cursor-pointer"
            >
              <CheckCircle2 size={13} className="text-emerald-400" />
              <span>
                Pass · {formatRemainingPassTime(activePass.expiresAt)}
                {activePass.tier === 'daily' ? (language === 'sw' ? ' · Pandisha' : ' · Upgrade') : ''}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (props.onOpenBuyPass) {
                  props.onOpenBuyPass();
                } else {
                  navigate(ViewState.SETTINGS, 'pass');
                }
              }}
              title={passCopy.navPillTitle}
              className="tubetv-pass-pill relative inline-flex shrink-0 whitespace-nowrap items-center gap-1 sm:gap-1.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 font-bold text-xs px-2.5 sm:px-3.5 py-1.5 shadow-lg shadow-emerald-950/40 border border-emerald-500/50 hover:border-emerald-400 hover:scale-105 active:scale-95 transition-all cursor-pointer group"
            >
              <Ticket size={13} className="text-emerald-400 group-hover:rotate-12 transition-transform" />
              <span className="tracking-wide text-[10px] sm:text-[11px] font-extrabold">
                {passCopy.navPill}
              </span>
              <span className="relative hidden sm:flex h-2 w-2 ml-0.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="tubetv-nav-chip inline-flex shrink-0 items-center justify-center rounded-full border border-zinc-700/80 bg-zinc-900/70 p-1.5 sm:px-2.5 sm:py-1 text-xs font-bold text-zinc-200 hover:border-zinc-500 hover:text-white transition-colors"
          >
            {resolvedTheme === 'dark' ? <Sun size={14} className="text-amber-300" /> : <Moon size={14} className="text-indigo-500" />}
          </button>

          <button
            type="button"
            onClick={toggleLanguage}
            aria-label={language === 'en' ? 'Badili lugha kwenda Kiswahili' : 'Switch language to English'}
            title={language === 'en' ? 'Kiswahili' : 'English'}
            className="tubetv-nav-chip hidden sm:inline-flex shrink-0 items-center gap-1 rounded-full border border-zinc-700/80 bg-zinc-900/70 px-2.5 py-1 text-xs font-bold uppercase text-zinc-200 hover:border-zinc-500 hover:text-white transition-colors"
          >
            <Globe size={13} />
            {language === 'en' ? 'SW' : 'EN'}
          </button>

          <button
            type="button"
            className="cinema-mobile-search"
            aria-label="Toggle search"
            onClick={() => setSearchOpen(!searchOpen)}
          >
            {searchOpen ? <X size={20} /> : <Search size={20} />}
          </button>

          <button
            type="button"
            className="cinema-account shrink-0"
            aria-label={props.authenticated ? 'Account and navigation' : 'Admin sign in'}
            title={props.authenticated ? 'Account and navigation' : 'Admin sign in'}
            onClick={() => setMore(!more)}
          >
            <UserRound size={19} />
          </button>
        </div>
      </div>

      {searchOpen && (
        <label className="cinema-search cinema-search-expanded">
          <Search size={17} />
          <input
            autoFocus
            aria-label="Search catalogue"
            placeholder={language === 'sw' ? 'Tafuta' : 'Search'}
            value={props.search}
            onChange={props.onSearch}
          />
        </label>
      )}

      {more && (
        <div id="cinema-more" className="cinema-more">
          <button
            type="button"
            className="cinema-menu-close"
            aria-label="Close navigation"
            onClick={() => setMore(false)}
          >
            <X size={18} />
          </button>

          {/* Featured TubeTV Pass Hero Card */}
          <div
            onClick={() => {
              if (!activePass && props.onOpenBuyPass) {
                setMore(false);
                props.onOpenBuyPass();
              } else {
                navigate(ViewState.SETTINGS, 'pass');
              }
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (!activePass && props.onOpenBuyPass) {
                  setMore(false);
                  props.onOpenBuyPass();
                } else {
                  navigate(ViewState.SETTINGS, 'pass');
                }
              }
            }}
            className="group relative cursor-pointer overflow-hidden rounded-xl border border-red-500/50 bg-gradient-to-br from-red-950/80 via-zinc-900 to-amber-950/50 p-3.5 shadow-xl shadow-black/80 transition-all hover:border-amber-400/80 hover:shadow-red-950/60 hover:brightness-110 active:scale-[0.99] mb-1"
            style={{ gridColumn: '1 / -1' }}
          >
            {/* Ambient background glow */}
            <div className="pointer-events-none absolute -right-6 -top-6 h-28 w-28 rounded-full bg-gradient-to-br from-red-600/25 to-amber-500/25 blur-xl group-hover:from-red-600/40 group-hover:to-amber-500/40 transition-all" />

            <div className="relative flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-red-600 to-amber-600 text-white shadow-md shadow-red-950/60 group-hover:scale-105 transition-transform">
                  <Ticket size={20} className="text-amber-100" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-black text-sm text-white tracking-wide uppercase">
                      {language === 'sw' ? 'Pasi ya TubeTV' : 'TubeTV Pass'}
                    </span>
                    {activePass ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300 uppercase tracking-wider">
                        <CheckCircle2 size={10} className="text-emerald-400" />
                        {formatRemainingPassTime(activePass.expiresAt)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-extrabold text-amber-300 uppercase tracking-wider">
                        {passCopy.fromPrice}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-300 mt-0.5 leading-snug truncate">
                    {activePass
                      ? (language === 'sw' ? 'Pasi inatumika · Bonyeza kudhibiti' : 'Pass active on this device · Click to manage')
                      : passCopy.drawerSub}
                  </p>
                </div>
              </div>

              <div className="shrink-0">
                <span className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-red-600 to-amber-600 px-3 py-1.5 text-xs font-black text-white shadow-md group-hover:from-red-500 group-hover:to-amber-500 transition-all">
                  {activePass
                    ? (language === 'sw' ? 'Dhibiti' : 'Manage')
                    : (language === 'sw' ? 'Pata Pasi' : 'Get Pass')}
                </span>
              </div>
            </div>
          </div>

          <button type="button" onClick={() => navigate(ViewState.MICRO_DRAMAS)}>
            {t('nav.microDramas')}
          </button>
          <button type="button" onClick={() => navigate(ViewState.ORIGINALS, 'Series')}>
            {t('nav.series')}
          </button>
          <button type="button" onClick={() => navigate(ViewState.ORIGINALS, 'Movies')}>
            {t('nav.movies')}
          </button>

          {props.items
            .filter(
              (item) =>
                ![ViewState.HOME, ViewState.MICRO_DRAMAS, ViewState.ORIGINALS].includes(item.id as ViewState),
            )
            .map((item) => (
              <button type="button" key={item.id} onClick={() => navigate(item.id)}>
                {item.labelKey ? t(item.labelKey as TranslationKey) : item.label}
              </button>
            ))}

          <button type="button" onClick={() => navigate(ViewState.SETTINGS)}>
            {t('nav.settings')}
          </button>

          {props.onOpenCreators && (
            <button
              type="button"
              onClick={() => {
                setMore(false);
                props.onOpenCreators?.();
              }}
            >
              {language === 'sw' ? 'Kwa Watayarishaji (Creators)' : 'For Creators & Portal'}
            </button>
          )}

          {props.onOpenContact && (
            <button
              type="button"
              onClick={() => {
                setMore(false);
                props.onOpenContact?.();
              }}
            >
              {language === 'sw' ? 'Wasiliana Nasi (Support)' : 'Contact Support'}
            </button>
          )}

          <button
            type="button"
            onClick={async () => {
              const installed = await triggerPwaPrompt();
              if (installed) setMore(false);
            }}
            className="flex items-center gap-2 text-amber-300 hover:text-amber-200 font-medium"
          >
            <Smartphone size={14} className="text-amber-400" />
            <span>{language === 'sw' ? 'Sakinisha App (0 MB)' : 'Install App (0 MB)'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              toggleTheme();
              setMore(false);
            }}
            className="flex items-center gap-2"
          >
            {resolvedTheme === 'dark' ? <Sun size={14} className="text-amber-400" /> : <Moon size={14} className="text-indigo-500" />}
            <span>
              {resolvedTheme === 'dark'
                ? language === 'sw'
                  ? 'Mwonekano: Mwanga'
                  : 'Theme: Light Mode'
                : language === 'sw'
                  ? 'Mwonekano: Giza'
                  : 'Theme: Dark Mode'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              toggleLanguage();
              setMore(false);
            }}
          >
            {language === 'en' ? 'Lugha: Kiswahili' : 'Language: English'}
          </button>

          {props.admin && (
            <>
              <button type="button" onClick={() => navigate(ViewState.UPLOAD)}>
                Creator uploads
              </button>
              <button type="button" onClick={() => navigate(ViewState.ANALYTICS)}>
                Studio
              </button>
              <button type="button" onClick={() => navigate(ViewState.ADMIN)}>
                Admin dashboard
              </button>
            </>
          )}

          {!props.authenticated && (
            <button
              type="button"
              onClick={() => {
                setMore(false);
                props.login();
              }}
            >
              {t('nav.adminSignIn')}
            </button>
          )}

          {props.authenticated && (
            <button
              type="button"
              onClick={() => {
                props.logout();
                setMore(false);
              }}
            >
              {t('nav.signOut')}
            </button>
          )}
        </div>
      )}
    </header>
  );
}
