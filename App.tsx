import React, { Suspense, lazy, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import CinemaNavigation from './components/CinemaNavigation';
import TubeTVLogo from './components/TubeTVLogo';
import LandingHero from './components/LandingHero';
import LandingCrossCta from './components/LandingCrossCta';
import LandingFooter from './components/LandingFooter';
import {
  CreatorOriginalsSpotlight,
  TopTenCarousel,
} from './components/LandingShowcase';
import MicroDramaComingSoon from './components/MicroDramaComingSoon';
import ContinueBingeBar from './components/ContinueBingeBar';
import ViewerWelcome from './components/ViewerWelcome';
import CatalogueArtwork from './components/CatalogueArtwork';
import BrowseIntro from './components/BrowseIntro';
import KidsSection from './components/KidsSection';
import CatalogueEmptyState from './components/CatalogueEmptyState';
import ShortsShelf from './components/ShortsShelf';
import PWAInstallBanner from './components/PWAInstallBanner';
import PushNotificationPrompt from './components/PushNotificationPrompt';
import { ViewState, Video, NavItem, ViewStateOrString } from './types';
import { CONTENT_RATING_ENFORCED, MOCK_VIDEOS, MOCK_SHORTS } from './constants';
import {
  X,
  Loader2,
  Check,
  Share2,
  Play,
  GraduationCap,
  Sprout,
  Heart,
  Globe,
  PlayCircle,
  Home,
  Flame,
  Bookmark,
  Ticket,
  Clapperboard,
  Smartphone,
  Clock,
  UploadCloud,
  BarChart2,
  Star,
  Music,
  Gamepad2,
  Utensils,
  Cpu,
  BookOpen,
  Coffee,
  Briefcase,
  Anchor,
  Zap,
  Film,
  Lock,
  Shield,
  type LucideIcon,
} from 'lucide-react';
import { fetchBunnyVideos, fetchBunnyVideoById, bunnyVideoToVideo } from './services/bunnyService';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { useLanguage } from './contexts/LanguageContext';
import { isAdminUser } from './lib/authorization';
import { featuredMicroDramas, featuredMovies, featuredLongFormat } from './lib/featured';
import { clearLocalAuthSession } from './lib/localAuth';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import { verifiedActiveAdminUser } from './lib/adminSession';
import { PlaybackProvider } from './contexts/PlaybackContext';
import {
  DEFAULT_PLAYBACK_PREFERENCES,
  loadPreferences,
  loadProgress,
  loadWatchList,
  savePreferences,
  saveProgress,
  setWatchLater as persistWatchLater,
  type PlaybackPreferences,
  type WatchProgress,
} from './lib/viewerState';
import { setCategoryMetadata, setLandingMetadata, setVideoMetadata, videoPath } from './lib/seo';
import { categoryRouteFromPath, categoryRouteFromView } from './lib/categoryRoutes';
import LegalPage from './components/LegalPage';
import { trackEvent } from './lib/analytics';
import { buildComingSoonSchedule, compareEpisodes, isMicroDrama, isNewEpisode, nextEpisode, seriesKey, seriesSlug } from './lib/series';
import SponsorBanner from './components/SponsorBanner';
import {
  CatalogSortMode,
  filterDiscoveryVideos,
  filterVideosByRating,
  getLatestWithMoviesFirst,
  getTrendingVideos,
  isKidsVideo,
  organizeCatalogByDateAndGenre,
} from './lib/discovery';
import { recommendVideos, getRelatedVideos } from './lib/recommendations';
import { normalizeContentRating, PUBLIC_CONTENT_RATINGS } from './lib/contentRating';
import { shouldSaveData } from './lib/network';
import { getFreeEpisodeCount, isLongFormatVideo, isVideoLocked } from './lib/monetization';
import { getRewardUnlockedVideoIds } from './lib/unlockRewards';
import { prebufferHlsStream } from './lib/hlsPrebuffer';
import { captureSessionAttribution } from './lib/attribution';
import { installGlobalMediaGuard, pauseAllPageMedia, setOverlayMediaBlocked } from './lib/mediaGuard';
import {
  clearStoredPass,
  detectDefaultRegion,
  fetchActiveSubscription,
  getRecentlyExpiredDailyPass,
  getRegionalPassCopy,
  getRememberedPhone,
  getStoredPass,
  resolveAuthorizedPlaybackUrl,
  restorePassByPhone,
  restorePaystackPass,
  type RegionCode,
  type SubscriptionPlanCode,
} from './lib/subscriptions';
import type { SettingsTabId } from './components/SettingsSection';
import type { ContactTopic } from './components/ContactModal';
import type { AskTubeActionTarget } from './components/AskTubeWidget';
import { TranslationKey } from './translations';
import { SectionErrorBoundary } from './components/ErrorBoundary';
import { MicroDramaPlayerLayout } from './components/MicroDramaPlayerLayout';
import { TrailerModal } from './components/TrailerModal';
import { isDynamicChunkLoadError, triggerChunkRecoveryReload } from './lib/chunkRecovery';

function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await importer();
    } catch (err: unknown) {
      if (isDynamicChunkLoadError(err) && triggerChunkRecoveryReload()) {
        return new Promise(() => { });
      }
      throw err;
    }
  });
}

const VideoCard = lazyWithRetry(() => import('./components/VideoCard'));
const VideoCarousel = lazyWithRetry(() => import('./components/VideoCarousel'));
const SeriesCarousel = lazyWithRetry(() => import('./components/SeriesCarousel'));
const ShortsPlayer = lazyWithRetry(() => import('./components/ShortsPlayer'));
const ForYouFeed = lazyWithRetry(() => import('./components/ForYouFeed'));
const AnalyticsDashboard = lazyWithRetry(() => import('./components/AnalyticsDashboard'));
const AdminDashboard = lazyWithRetry(() => import('./components/AdminDashboard'));
const UploadSection = lazyWithRetry(() => import('./components/UploadSection'));
const WatchLaterSection = lazyWithRetry(() => import('./components/WatchLaterSection'));
const AuthModal = lazyWithRetry(() => import('./components/AuthModal'));
const PaywallModal = lazyWithRetry(() => import('./components/PaywallModal'));
const SettingsSection = lazyWithRetry(() => import('./components/SettingsSection'));
const LiveSection = lazyWithRetry(() => import('./components/LiveSection'));
const FilmmakerSubmissionModal = lazyWithRetry(() => import('./components/FilmmakerSubmissionModal'));
const CreatorsLandingPage = lazyWithRetry(() => import('./components/CreatorsLandingPage'));
const ContactModal = lazyWithRetry(() => import('./components/ContactModal'));
const AskTubeWidget = lazyWithRetry(() => import('./components/AskTubeWidget'));

const DEMO_VIDEO_URL = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';
const DEMO_VIDEOS = MOCK_VIDEOS.map((video) => ({
  ...video,
  url: video.url || DEMO_VIDEO_URL,
  contentRating: (['Kids', 'Education', 'Farmers', 'Faith'].includes(video.category) ? 'GE' : 'PG') as Video['contentRating'],
}));

const ICON_MAP: Record<string, LucideIcon> = {
  Home,
  Flame,
  Bookmark,
  Ticket,
  Clapperboard,
  Smartphone,
  GraduationCap,
  Sprout,
  Heart,
  Baby: PlayCircle,
  Globe,
  Radio: PlayCircle,
  Clock,
  UploadCloud,
  BarChart2,
  Star,
  Music,
  Game: Gamepad2,
  Food: Utensils,
  Tech: Cpu,
  News: BookOpen,
  Lifestyle: Coffee,
  Business: Briefcase,
  Travel: Anchor,
  Trending: Zap,
  Movie: Film,
};

const INITIAL_NAV_ITEMS: NavItem[] = [
  { id: ViewState.HOME, label: 'Home', labelKey: 'nav.home', iconName: 'Home', icon: Home },
  { id: ViewState.MICRO_DRAMAS, label: 'Micro Dramas', labelKey: 'nav.microDramas', iconName: 'Smartphone', icon: Smartphone },
  { id: ViewState.ORIGINALS, label: 'Originals', labelKey: 'nav.originals', iconName: 'Clapperboard', icon: Clapperboard },
  { id: ViewState.GENRES, label: 'Genres', labelKey: 'nav.genres', iconName: 'Movie', icon: Film },
  { id: ViewState.SHORTS, label: 'Shorts', labelKey: 'nav.shorts', iconName: 'Smartphone', icon: Smartphone },
  { id: ViewState.SCHOOL_FLIX, label: 'School Flix', labelKey: 'nav.schoolflix', iconName: 'GraduationCap', icon: GraduationCap },
  { id: ViewState.EDUCATION, label: 'Education', labelKey: 'nav.education', iconName: 'GraduationCap', icon: GraduationCap },
  { id: ViewState.FARMERS, label: 'Farmers', labelKey: 'nav.farmers', iconName: 'Sprout', icon: Sprout },
  { id: ViewState.FAITH, label: 'Faith', labelKey: 'nav.faith', iconName: 'Heart', icon: Heart },
  { id: ViewState.KIDS, label: 'Kids', labelKey: 'nav.kids', iconName: 'Baby', icon: PlayCircle },
  { id: ViewState.DIASPORA, label: 'Diaspora', labelKey: 'nav.diaspora', iconName: 'Globe', icon: Globe },
  { id: ViewState.LIVE, label: 'Live', labelKey: 'nav.live', iconName: 'Radio', icon: PlayCircle },
  { id: ViewState.WATCH_LATER, label: 'Watch List', labelKey: 'nav.watchlist', iconName: 'Clock', icon: Clock },
];

const BASE_GENRES = ['Drama', 'Comedy', 'Action', 'Romance', 'Animation', 'Swahili', 'Education', 'Kids', 'Documentary'];

const LoadingPanel = ({ label = 'Loading...' }: { label?: string }) => (
  <div className="min-h-[320px] w-full flex flex-col items-center justify-center text-zinc-500">
    <Loader2 className="w-8 h-8 text-red-600 animate-spin mb-3" />
    <p className="text-sm font-medium">{label}</p>
  </div>
);

const App: React.FC = () => {
  const { t, language } = useLanguage();
  const [currentView, setCurrentView] = useState<ViewStateOrString>(() => {
    if (typeof window === 'undefined') return ViewState.HOME;
    if (window.location.pathname === '/admin') {
      return ViewState.ADMIN;
    }
    const catRoute = categoryRouteFromPath(window.location.pathname);
    if (catRoute) {
      return catRoute.view;
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get('creator_code')) {
      return ViewState.SETTINGS;
    }
    const requestedView = params.get('view');
    if (requestedView && Object.values(ViewState).includes(requestedView as ViewState)) {
      return requestedView as ViewState;
    }
    return ViewState.HOME;
  });
  const [landingMode, setLandingMode] = useState<'micro-dramas' | 'cinema'>(() => {
    if (typeof window === 'undefined') return 'micro-dramas';
    const path = window.location.pathname.toLowerCase();
    if (path === '/movies' || path === '/cinema' || path === '/long-format') {
      return 'cinema';
    }
    return 'micro-dramas';
  });
  const [initialCreatorCode, setInitialCreatorCode] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('creator_code') || '';
  });
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTabId>(() =>
    initialCreatorCode ? 'creator' : 'general'
  );
  const [contactModal, setContactModal] = useState<{
    open: boolean;
    topic?: ContactTopic;
    subject?: string;
    message?: string;
    source?: string;
  }>({ open: false });

  const openContactModal = (opts?: {
    topic?: ContactTopic;
    subject?: string;
    message?: string;
    source?: string;
  }) => {
    setContactModal({
      open: true,
      topic: opts?.topic ?? 'general',
      subject: opts?.subject ?? '',
      message: opts?.message ?? '',
      source: opts?.source ?? 'contact_form',
    });
  };
  const [selectedShortId, setSelectedShortId] = useState<string | undefined>(() => {
    if (typeof window === 'undefined') return undefined;
    return new URLSearchParams(window.location.search).get('short') || undefined;
  });
  const [isVideoFinished, setIsVideoFinished] = useState(false);
  const [replayNonce, setReplayNonce] = useState(0);
  const [modalAutoPlay, setModalAutoPlay] = useState<boolean>(true);
  const [showFilmmakerForm, setShowFilmmakerForm] = useState(false);

  const [watchLater, setWatchLater] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('tube_watch_later');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [searchQuery, setSearchQuery] = useState('');

  const [currentUser, setCurrentUser] = useState<SupabaseUser | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const playerDialogRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  useEffect(() => {
    clearLocalAuthSession();
    if (!isSupabaseConfigured) {
      setIsAuthLoading(false);
      return;
    }
    let active = true;
    void verifiedActiveAdminUser()
      .then((user) => {
        if (!active) return;
        setCurrentUser(user);
        setIsAuthenticated(Boolean(user));
        setIsAuthLoading(false);
        if (window.location.pathname === '/admin') {
          if (user && isAdminUser(user)) {
            setCurrentView(ViewState.ADMIN);
          } else {
            setShowLogin(true);
          }
        }
      })
      .catch(() => {
        if (active) {
          setIsAuthLoading(false);
          if (window.location.pathname === '/admin') {
            setShowLogin(true);
          }
        }
      });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (!session) {
        setCurrentUser(null);
        setIsAuthenticated(false);
        return;
      }
      setTimeout(() => {
        if (!active) return;
        void verifiedActiveAdminUser().then((user) => {
          if (!active) return;
          setCurrentUser(user);
          setIsAuthenticated(Boolean(user));
        });
      }, 0);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const [preferences, setPreferences] = useState<PlaybackPreferences>(DEFAULT_PLAYBACK_PREFERENCES);
  const [watchProgress, setWatchProgress] = useState<Record<string, WatchProgress>>({});
  const [hasActivePass, setHasActivePass] = useState<boolean>(() => Boolean(getStoredPass()));
  const [regionCode, setRegionCode] = useState<RegionCode>(() => detectDefaultRegion());
  const [rewardUnlockedIds, setRewardUnlockedIds] = useState<string[]>(() => getRewardUnlockedVideoIds());
  const regionalPassCopy = getRegionalPassCopy(regionCode, language);

  useEffect(() => {
    captureSessionAttribution();
    const uninstallMediaGuard = installGlobalMediaGuard();
    const syncUnlocks = () => setRewardUnlockedIds(getRewardUnlockedVideoIds());
    const syncRegion = () => setRegionCode(detectDefaultRegion());
    window.addEventListener('tubetv:unlocks-updated', syncUnlocks);
    window.addEventListener('tubetv:region-updated', syncRegion);
    return () => {
      uninstallMediaGuard();
      window.removeEventListener('tubetv:unlocks-updated', syncUnlocks);
      window.removeEventListener('tubetv:region-updated', syncRegion);
    };
  }, []);

  const [paywallVideo, setPaywallVideo] = useState<Video | null>(null);
  const [paywallInitialPlan, setPaywallInitialPlan] = useState<SubscriptionPlanCode | undefined>(undefined);
  const [pendingResumeVideoId, setPendingResumeVideoId] = useState<string | null>(null);
  const [episodeRangeStart, setEpisodeRangeStart] = useState<number>(0);
  const [showBuyPassModal, setShowBuyPassModal] = useState<boolean>(false);

  useEffect(() => {
    setOverlayMediaBlocked(Boolean(paywallVideo || showBuyPassModal || showLogin));
  }, [paywallVideo, showBuyPassModal, showLogin]);

  const openPaywallForVideo = useCallback((video: Video) => {
    setOverlayMediaBlocked(true);
    pauseAllPageMedia();
    try {
      sessionStorage.setItem('tubetv_paywall_target_video_id', video.id);
      localStorage.setItem('tubetv_last_watched_video_id', video.id);
    } catch { }
    setPaywallVideo(video);
  }, []);
  const [deviceSwitchedNotice, setDeviceSwitchedNotice] = useState<{ phone?: string; tier?: string } | null>(null);
  const [reclaimingPass, setReclaimingPass] = useState(false);
  const [expiringSoonMinutes, setExpiringSoonMinutes] = useState<number | null>(null);
  const [dismissedExpiryNotice, setDismissedExpiryNotice] = useState<boolean>(false);

  useEffect(() => {
    const checkPassExpiryWindow = () => {
      const stored = getStoredPass();
      if (!stored) {
        setExpiringSoonMinutes(null);
        return;
      }
      const remainingMs = new Date(stored.expiresAt).getTime() - Date.now();
      if (remainingMs > 0 && remainingMs <= 2 * 60 * 60 * 1000) {
        setExpiringSoonMinutes(Math.max(1, Math.ceil(remainingMs / 60000)));
      } else {
        setExpiringSoonMinutes(null);
      }
    };
    checkPassExpiryWindow();
    const timer = window.setInterval(checkPassExpiryWindow, 30000);
    window.addEventListener('tubetv:pass-updated', checkPassExpiryWindow);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('tubetv:pass-updated', checkPassExpiryWindow);
    };
  }, []);

  const refreshAccessState = useCallback(async () => {
    try {
      const sub = await fetchActiveSubscription(currentUser?.id);
      if (sub?.is_active) {
        setHasActivePass(true);
        return;
      }
      const localPass = getStoredPass();
      if (localPass) {
        setHasActivePass(true);
        return;
      }
      // If no stored signed pass on this browser instance, check if remembered phone has an active pass in ledger
      const rememberedPhone =
        getRememberedPhone() ||
        (typeof window !== 'undefined' ? localStorage.getItem('tubetv_user_phone') : null);
      if (rememberedPhone && rememberedPhone.trim()) {
        const restoreRes = await restorePassByPhone({ phone: rememberedPhone.trim(), forceSwitch: false }).catch(
          () => null,
        );
        if (restoreRes?.success && restoreRes.pass) {
          setHasActivePass(true);
          return;
        }
      }
      setHasActivePass(Boolean(getStoredPass()));
    } catch {
      setHasActivePass(Boolean(getStoredPass()));
    }
  }, [currentUser?.id]);

  useEffect(() => {
    void refreshAccessState();
    const handlePassUpdate = () => {
      const stored = getStoredPass();
      setHasActivePass(Boolean(stored));
      if (stored) setDeviceSwitchedNotice(null);
      void refreshAccessState();
    };
    const handleDeviceSwitched = (event: Event) => {
      const detail = (event as CustomEvent<{ phone?: string; tier?: string }>).detail || {};
      setHasActivePass(false);
      setDeviceSwitchedNotice({
        phone: detail.phone || getRememberedPhone() || undefined,
        tier: detail.tier,
      });
    };
    window.addEventListener('tubetv:pass-updated', handlePassUpdate);
    window.addEventListener('tubetv:device-switched', handleDeviceSwitched);

    // Auto-restore pass if returning from a Paystack redirect callback
    const searchParams = new URLSearchParams(window.location.search);
    const paystackRef =
      searchParams.get('paystack_ref') ||
      searchParams.get('reference') ||
      searchParams.get('trxref');
    if (paystackRef && /^TUBE_[A-Z0-9_-]+$/i.test(paystackRef)) {
      restorePaystackPass(paystackRef)
        .then(() => {
          searchParams.delete('paystack_ref');
          searchParams.delete('reference');
          searchParams.delete('trxref');
          const cleanSearch = searchParams.toString() ? `?${searchParams.toString()}` : '';
          setHasActivePass(true);
          void refreshAccessState();

          // Restore where the viewer left off
          let returnVideoId: string | null = null;
          try {
            returnVideoId =
              sessionStorage.getItem('tubetv_paywall_target_video_id') ||
              localStorage.getItem('tubetv_last_watched_video_id');
          } catch { }
          if (returnVideoId) {
            setPendingResumeVideoId(returnVideoId);
            window.history.replaceState({}, '', `${videoPath(returnVideoId)}${cleanSearch}`);
            return;
          }
          window.history.replaceState({}, '', `${window.location.pathname}${cleanSearch}`);
        })
        .catch(() => { });
    }

    return () => {
      window.removeEventListener('tubetv:pass-updated', handlePassUpdate);
      window.removeEventListener('tubetv:device-switched', handleDeviceSwitched);
    };
  }, [refreshAccessState]);

  const handleReclaimPassOnThisDevice = async () => {
    const targetPhone = deviceSwitchedNotice?.phone || getRememberedPhone();
    if (!targetPhone) {
      setDeviceSwitchedNotice(null);
      handleNavigate(ViewState.SETTINGS, 'pass');
      return;
    }
    try {
      setReclaimingPass(true);
      const res = await restorePassByPhone({ phone: targetPhone, forceSwitch: true });
      if (res.success && res.pass) {
        setHasActivePass(true);
        setDeviceSwitchedNotice(null);
        trackEvent('pass_restored', { tier: res.pass.tier, source: 'device_switched_banner', switched: true });
      } else {
        handleNavigate(ViewState.SETTINGS, 'pass');
      }
    } finally {
      setReclaimingPass(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const userId = currentUser?.id;
    const reloadLocalViewerState = () => {
      Promise.all([loadPreferences(userId), loadWatchList(userId), loadProgress(userId)]).then(
        ([nextPreferences, nextWatchLater, nextProgress]) => {
          if (cancelled) return;
          setPreferences(nextPreferences);
          setWatchLater(nextWatchLater);
          setWatchProgress(nextProgress);
        },
      );
    };
    reloadLocalViewerState();
    window.addEventListener('tubetv:viewer-state-synced', reloadLocalViewerState);
    return () => {
      cancelled = true;
      window.removeEventListener('tubetv:viewer-state-synced', reloadLocalViewerState);
    };
  }, [currentUser?.id]);

  const handlePreferencesChange = (nextPreferences: PlaybackPreferences) => {
    setPreferences(nextPreferences);
    void savePreferences(currentUser?.id, nextPreferences);
  };

  const handleWatchProgress = (videoId: string, progress: WatchProgress) => {
    const stamped: WatchProgress = { ...progress, updatedAt: progress.updatedAt ?? Date.now() };
    setWatchProgress((current) => ({ ...current, [videoId]: stamped }));
    void saveProgress(currentUser?.id, videoId, stamped);
  };

  const isAdmin = isAdminUser(currentUser);

  const CATALOGUE_CACHE_KEY = 'tube_catalogue_cache_v1';
  const CATALOGUE_CACHE_TTL_MS = 10 * 60 * 1000;

  const preloadThumbnails = (list: Video[]) => {
    if (typeof Image === 'undefined') return;
    const seen = new Set<string>();
    for (const item of list) {
      for (const url of [item.seriesPosterUrl, item.thumbnail]) {
        if (!url || seen.has(url)) continue;
        seen.add(url);
        const img = new Image();
        img.decoding = 'async';
        img.src = url;
        if (seen.size >= 16) return;
      }
    }
  };

  const [videos, setVideos] = useState<Video[]>(() => {
    try {
      const raw = sessionStorage.getItem(CATALOGUE_CACHE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as { ts: number; items: Video[] };
      if (Date.now() - parsed.ts < CATALOGUE_CACHE_TTL_MS && Array.isArray(parsed.items)) {
        return parsed.items;
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });
  const [isLoadingVideos, setIsLoadingVideos] = useState(() => videos.length === 0);
  const [isRealContent, setIsRealContent] = useState(() => videos.length > 0);
  const [catalogueError, setCatalogueError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const loadVideos = async (fresh = false) => {
      if (!isSupabaseConfigured && import.meta.env.DEV) {
        setVideos(DEMO_VIDEOS);
        setIsRealContent(false);
        setIsLoadingVideos(false);
        return;
      }
      if (fresh || videos.length === 0) {
        setIsLoadingVideos(true);
      }
      setCatalogueError('');
      try {
        const bunnyItems = await fetchBunnyVideos(false, fresh);
        if (cancelled) return;
        if (bunnyItems.length > 0) {
          const mapped = bunnyItems.map(bunnyVideoToVideo) as Video[];
          const publicItems = mapped.filter((video) => !video.muted).filter(
            (video) => Boolean(video.category && video.category.trim() && video.category.trim().toLowerCase() !== 'uncategorized'),
          );
          const visible = CONTENT_RATING_ENFORCED
            ? publicItems.filter((video) => PUBLIC_CONTENT_RATINGS.includes(normalizeContentRating(video.contentRating)))
            : publicItems.filter((video) => normalizeContentRating(video.contentRating) !== '18');
          const finalItems = visible.length > 0 ? visible : [];
          setVideos(finalItems);
          setIsRealContent(true);
          preloadThumbnails(finalItems);
          try {
            sessionStorage.setItem(CATALOGUE_CACHE_KEY, JSON.stringify({ ts: Date.now(), items: finalItems }));
          } catch {
            // Ignore quota errors
          }
        } else {
          setVideos([]);
          setIsRealContent(true);
        }
      } catch (err) {
        console.error('Catalogue load failed:', err);
        if (!cancelled && videos.length === 0) {
          setVideos([]);
          setIsRealContent(false);
          setCatalogueError('The catalogue could not be loaded. Please try again.');
        }
      } finally {
        if (!cancelled) setIsLoadingVideos(false);
      }
    };

    void loadVideos(false);

    const onVisibilityChange = (event: Event) => {
      const { videoId, hidden } = (event as CustomEvent<{ videoId: string; hidden: boolean }>).detail;
      if (hidden) {
        setVideos((current) => current.filter((video) => video.id !== videoId));
      } else {
        void loadVideos(true);
      }
    };
    const onCatalogueChange = () => {
      void loadVideos(true);
    };

    window.addEventListener('tube-visibility-change', onVisibilityChange);
    window.addEventListener('tube-catalogue-change', onCatalogueChange);
    return () => {
      cancelled = true;
      window.removeEventListener('tube-visibility-change', onVisibilityChange);
      window.removeEventListener('tube-catalogue-change', onCatalogueChange);
    };
  }, []);

  // Enforce viewer maximumRating across discovery shelves, hero, recommendations, and Shorts
  const ratingFilteredVideos = useMemo(
    () => filterVideosByRating(videos, preferences.maximumRating, CONTENT_RATING_ENFORCED),
    [videos, preferences.maximumRating],
  );

  const realShorts = useMemo(() => {
    const fromVideos = ratingFilteredVideos
      .filter((v) => v.category === 'Shorts')
      .map((v) => ({
        id: v.id,
        thumbnail: v.thumbnail,
        author: v.author,
        description: v.description || v.title,
        likes: 0,
        comments: 0,
        videoUrl: v.url || '',
      }));

    if (isLoadingVideos) return [];
    return fromVideos.length > 0 ? fromVideos : isRealContent ? [] : MOCK_SHORTS;
  }, [ratingFilteredVideos, isLoadingVideos, isRealContent]);

  useEffect(() => {
    if (isLoadingVideos) return;
    trackEvent('catalogue_view', { videoCount: ratingFilteredVideos.length, source: isRealContent ? 'bunny' : 'demo' });
  }, [isLoadingVideos, isRealContent, ratingFilteredVideos.length]);

  const [navItems, setNavItems] = useState<NavItem[]>(() => {
    try {
      const saved = localStorage.getItem('tube_nav_items');
      if (saved) {
        const parsed = JSON.parse(saved) as NavItem[];
        const gamingCount = parsed.filter((item) => item.labelKey === 'nav.gaming').length;
        if (gamingCount > 1) {
          localStorage.removeItem('tube_nav_items');
          return INITIAL_NAV_ITEMS;
        }

        if (!parsed.some((item) => item.id === ViewState.MICRO_DRAMAS)) {
          parsed.splice(1, 0, INITIAL_NAV_ITEMS[1]);
        } else {
          const micro = parsed.find((item) => item.id === ViewState.MICRO_DRAMAS);
          if (micro && !micro.labelKey) micro.labelKey = 'nav.microDramas';
        }

        if (!parsed.some((item) => item.id === ViewState.GENRES)) {
          const originalsIdx = parsed.findIndex((item) => item.id === ViewState.ORIGINALS);
          parsed.splice(originalsIdx >= 0 ? originalsIdx + 1 : 3, 0, INITIAL_NAV_ITEMS[3]);
        }

        if (!parsed.some((item) => item.id === ViewState.SCHOOL_FLIX)) {
          const shortsIdx = parsed.findIndex((item) => item.id === ViewState.SHORTS);
          const schoolFlixItem = INITIAL_NAV_ITEMS.find((item) => item.id === ViewState.SCHOOL_FLIX);
          if (schoolFlixItem) {
            parsed.splice(shortsIdx >= 0 ? shortsIdx + 1 : 5, 0, schoolFlixItem);
          }
        }

        return parsed.map((item) => ({
          ...item,
          icon: ICON_MAP[item.iconName || 'PlayCircle'] || PlayCircle,
        }));
      }
    } catch {
      // Ignore storage error
    }
    return INITIAL_NAV_ITEMS;
  });

  useEffect(() => {
    const serializable = navItems.map(({ icon, ...rest }) => rest);
    try {
      localStorage.setItem('tube_nav_items', JSON.stringify(serializable));
    } catch {
      // Ignore storage error
    }
  }, [navItems]);

  const [heroIndex, setHeroIndex] = useState(0);
  const heroDramas = useMemo(() => featuredMicroDramas(ratingFilteredVideos), [ratingFilteredVideos]);
  const microDramaVideos = useMemo(
    () => ratingFilteredVideos.filter(isMicroDrama),
    [ratingFilteredVideos],
  );
  const longFormatVideos = useMemo(
    () => ratingFilteredVideos.filter((v) => !isMicroDrama(v) && !v.isShort && v.category !== 'Shorts'),
    [ratingFilteredVideos],
  );
  const longFormatHeroVideos = useMemo(() => {
    const moviesAndSeries = longFormatVideos.filter(
      (v) => v.category === 'Movies' || v.category === 'Series' || v.category === 'Originals',
    );
    const pool = moviesAndSeries.length > 0 ? moviesAndSeries : longFormatVideos;
    return featuredLongFormat(pool, 6);
  }, [longFormatVideos]);

  // Pre-compute 3 balanced, distinct Micro Drama series orderings so each row feels fresh
  // and adding 100s of new episodes only grows horizontal scroll (never pushes categories down).
  const microDramaThreeRows = useMemo(() => {
    const grouped = new Map<string, Video[]>();
    for (const v of microDramaVideos) {
      const k = seriesKey(v) || `micro-single:${v.id}`;
      grouped.set(k, [...(grouped.get(k) || []), v]);
    }
    const entries = [...grouped.entries()].map(([key, eps]) => {
      const totalViews = eps.reduce((s, e) => s + (e.views || 0), 0);
      const latestTs = eps.reduce((max, e) => {
        const ts = Date.parse(e.uploadDate || e.editorialUpdatedAt || '');
        return Number.isFinite(ts) && ts > max ? ts : max;
      }, 0);
      return { key, eps, totalViews, latestTs, count: eps.length };
    });

    const byTrending = [...entries].sort((a, b) => b.totalViews - a.totalViews || b.count - a.count);
    const topTrendingLead = new Set(byTrending.slice(0, Math.min(4, Math.floor(entries.length / 2))).map((e) => e.key));

    const byNewest = [...entries].sort((a, b) => {
      const aLead = topTrendingLead.has(a.key) ? 1 : 0;
      const bLead = topTrendingLead.has(b.key) ? 1 : 0;
      if (entries.length >= 4 && aLead !== bLead) return aLead - bLead;
      return b.latestTs - a.latestTs || b.totalViews - a.totalViews;
    });
    const topNewestLead = new Set(byNewest.slice(0, Math.min(4, Math.floor(entries.length / 2))).map((e) => e.key));

    const byBinge = [...entries].sort((a, b) => {
      const aSeen = topTrendingLead.has(a.key) || topNewestLead.has(a.key) ? 1 : 0;
      const bSeen = topTrendingLead.has(b.key) || topNewestLead.has(b.key) ? 1 : 0;
      if (entries.length >= 7 && aSeen !== bSeen) return aSeen - bSeen;
      return b.count - a.count || b.totalViews - a.totalViews;
    });

    return {
      seriesCount: entries.length,
      trending: byTrending.flatMap((e) => e.eps),
      newest: byNewest.flatMap((e) => e.eps),
      binge: byBinge.flatMap((e) => e.eps),
    };
  }, [microDramaVideos]);

  const movieVideos = useMemo(
    () =>
      longFormatVideos.filter(
        (v) => v.category === 'Movies' || (v.category === 'Originals' && !seriesKey(v)),
      ),
    [longFormatVideos],
  );
  const latestMovieVideos = useMemo(
    () =>
      [...movieVideos]
        .sort((a, b) => (Date.parse(b.uploadDate || '') || 0) - (Date.parse(a.uploadDate || '') || 0))
        .slice(0, 20),
    [movieVideos],
  );
  const longSeriesVideos = useMemo(
    () =>
      longFormatVideos.filter(
        (v) => v.category === 'Series' || (v.category === 'Originals' && Boolean(seriesKey(v))),
      ),
    [longFormatVideos],
  );
  const [activeHeroVideo, setActiveHeroVideo] = useState<Video | null>(null);

  useEffect(() => {
    if (!activeHeroVideo) return;
    const previous = document.activeElement as HTMLElement | null;
    const close = playerDialogRef.current?.querySelector<HTMLButtonElement>('[aria-label="Close player"]');
    close?.focus();
    const trap = (event: KeyboardEvent) => {
      if (paywallVideo || event.key !== 'Tab') return;
      const controls = playerDialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), [tabindex="0"]',
      );
      if (!controls?.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', trap);
    return () => {
      document.removeEventListener('keydown', trap);
      previous?.focus();
    };
  }, [activeHeroVideo?.id, paywallVideo]);

  const seriesEpisodeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of ratingFilteredVideos) {
      const key = seriesKey(v);
      if (key) {
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    return counts;
  }, [ratingFilteredVideos]);

  const getSeriesEpisodeCount = useCallback(
    (video: Video): number | undefined => {
      const key = seriesKey(video);
      return key ? seriesEpisodeCounts.get(key) : undefined;
    },
    [seriesEpisodeCounts],
  );

  const isItemLocked = useCallback(
    (video: Video): boolean =>
      isVideoLocked(video, hasActivePass, rewardUnlockedIds, getSeriesEpisodeCount(video)),
    [hasActivePass, rewardUnlockedIds, getSeriesEpisodeCount],
  );

  const openVideo = useCallback(
    (video: Video, options?: { autoPlay?: boolean; strictEpisode?: boolean }) => {
      let targetVideo = video;
      const wantsDetailsFirst = options?.autoPlay === false;
      if (isItemLocked(targetVideo)) {
        if (!options?.strictEpisode && isMicroDrama(targetVideo)) {
          const key = seriesKey(targetVideo);
          const freeOpener = key
            ? ratingFilteredVideos
              .filter((v) => seriesKey(v) === key)
              .sort(compareEpisodes)
              .find((v) => !isItemLocked(v))
            : undefined;
          if (freeOpener && freeOpener.id !== targetVideo.id) {
            targetVideo = freeOpener;
          } else if (!wantsDetailsFirst) {
            try {
              sessionStorage.setItem('tubetv_paywall_target_video_id', targetVideo.id);
              localStorage.setItem('tubetv_last_watched_video_id', targetVideo.id);
            } catch { }
            openPaywallForVideo(targetVideo);
            return;
          }
        } else if (!wantsDetailsFirst) {
          try {
            sessionStorage.setItem('tubetv_paywall_target_video_id', targetVideo.id);
            localStorage.setItem('tubetv_last_watched_video_id', targetVideo.id);
          } catch { }
          openPaywallForVideo(targetVideo);
          return;
        }
      }
      try {
        sessionStorage.setItem('tubetv_paywall_target_video_id', targetVideo.id);
        localStorage.setItem('tubetv_last_watched_video_id', targetVideo.id);
      } catch { }
      setIsVideoFinished(false);
      setModalAutoPlay(options?.autoPlay ?? true);
      setEpisodeRangeStart(0);
      window.history.pushState({}, '', videoPath(targetVideo.id));
      setActiveHeroVideo(targetVideo);
    },
    [isItemLocked, openPaywallForVideo, ratingFilteredVideos],
  );

  const closeVideo = useCallback(() => {
    setIsVideoFinished(false);
    if (window.location.pathname.startsWith('/watch/')) {
      window.history.pushState({}, '', landingMode === 'cinema' ? '/movies' : '/');
    }
    setActiveHeroVideo(null);
  }, [landingMode]);

  useEffect(() => {
    if (!pendingResumeVideoId || videos.length === 0) return;
    const target = videos.find((v) => v.id === pendingResumeVideoId);
    if (target) {
      setPendingResumeVideoId(null);
      setPaywallVideo(null);
      setIsVideoFinished(false);
      setModalAutoPlay(true);
      window.history.replaceState({}, '', videoPath(target.id));
      setActiveHeroVideo(target);
      try {
        sessionStorage.removeItem('tubetv_paywall_target_video_id');
      } catch { }
    }
  }, [pendingResumeVideoId, videos]);

  const [playerShareCopied, setPlayerShareCopied] = useState(false);

  const handleShareCurrentVideo = async (video: Video) => {
    const freeCount = getFreeEpisodeCount(video, getSeriesEpisodeCount(video));
    const shareUrl = `${window.location.origin}/watch/${encodeURIComponent(video.id)}?utm_source=share&autoplay=1`;
    const shareTitle = video.seriesTitle || video.title;
    const shareText = `Watch "${shareTitle}" on TubeTV (Ep 1–${freeCount} free): ${shareUrl}`;

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: shareTitle,
          text: `Watch ${video.title} on TubeTV`,
          url: shareUrl,
        });
        trackEvent('video_shared', { videoId: video.id, method: 'native_share' });
        return;
      } catch {
        // Fallback to clipboard
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        setPlayerShareCopied(true);
        setTimeout(() => setPlayerShareCopied(false), 2500);
        trackEvent('video_shared', { videoId: video.id, method: 'clipboard' });
      } catch {
        const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
        window.open(waUrl, '_blank', 'noopener');
      }
    } else {
      const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
      window.open(waUrl, '_blank', 'noopener');
    }
  };

  const handleWhatsAppShareCurrentVideo = (video: Video) => {
    const freeCount = getFreeEpisodeCount(video, getSeriesEpisodeCount(video));
    const shareUrl = `${window.location.origin}/watch/${encodeURIComponent(video.id)}?utm_source=whatsapp&autoplay=1`;
    const shareTitle = video.seriesTitle || video.title;
    const shareText = `🔥 Watch "${shareTitle}" on TubeTV (Ep 1–${freeCount} FREE, no signup): ${shareUrl}`;
    trackEvent('video_shared', { videoId: video.id, method: 'whatsapp' });
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank', 'noopener');
  };

  const handleVideoEnded = (videoId: string) => {
    // Only auto-advance modal playback, never hijack screen when an inline browse card ends
    if (!activeHeroVideo || activeHeroVideo.id !== videoId) return;
    setIsVideoFinished(true);
    if (!preferences.autoplay) return;
    const nextVideo = nextEpisode(ratingFilteredVideos, videoId);
    if (nextVideo) {
      if (isItemLocked(nextVideo)) {
        openPaywallForVideo(nextVideo);
      } else {
        trackEvent('episode_next', { fromVideoId: videoId, toVideoId: nextVideo.id, automatic: true });
        openVideo(nextVideo, { autoPlay: true, strictEpisode: true });
      }
    }
  };

  // Preload the next unlocked episode's artwork, signed URL, and first HLS segment for <300ms binge transitions.
  useEffect(() => {
    if (!activeHeroVideo || shouldSaveData(preferences.dataSaver)) return;
    const upcoming = nextEpisode(ratingFilteredVideos, activeHeroVideo.id);
    if (!upcoming || isItemLocked(upcoming)) return;
    if (upcoming.thumbnail && typeof Image !== 'undefined') {
      const img = new Image();
      img.decoding = 'async';
      img.src = upcoming.thumbnail;
    }
    const controller = new AbortController();
    void resolveAuthorizedPlaybackUrl(upcoming.id, upcoming.url, false)
      .then((resolved) => {
        if (controller.signal.aborted) return;
        const nextStream = resolved.url || upcoming.url;
        if (nextStream) {
          void prebufferHlsStream(nextStream, controller.signal);
        }
      })
      .catch(() => { });
    return () => {
      controller.abort();
    };
  }, [activeHeroVideo, ratingFilteredVideos, isItemLocked, preferences.dataSaver]);

  const playerRecommendations = useMemo(() => {
    if (!activeHeroVideo) return [];
    return getRelatedVideos(activeHeroVideo, ratingFilteredVideos, 8);
  }, [activeHeroVideo, ratingFilteredVideos]);

  const microEndedRecommendations = useMemo(() => {
    if (!activeHeroVideo) return [];
    const activeSeriesKey = seriesKey(activeHeroVideo);
    const seenSeries = new Set<string>(activeSeriesKey ? [activeSeriesKey] : []);
    const candidates = [
      ...ratingFilteredVideos.filter((v) => isMicroDrama(v)),
      ...getRelatedVideos(activeHeroVideo, ratingFilteredVideos, 20),
      ...ratingFilteredVideos,
    ];
    const picked: Video[] = [];
    const seenIds = new Set<string>([activeHeroVideo.id]);
    for (const item of candidates) {
      if (picked.length >= 6) break;
      if (seenIds.has(item.id)) continue;
      const sKey = seriesKey(item);
      if (sKey && seenSeries.has(sKey)) continue;
      seenIds.add(item.id);
      if (sKey) seenSeries.add(sKey);
      picked.push(item);
    }
    return picked;
  }, [activeHeroVideo, ratingFilteredVideos]);

  useEffect(() => {
    let active = true;
    const syncRoute = async () => {
      const params = new URLSearchParams(window.location.search);
      const viewParam = params.get('view');
      const shortParam = params.get('short');
      if (viewParam === ViewState.SHORTS) {
        setCurrentView(ViewState.SHORTS);
        setSelectedShortId(shortParam || undefined);
      } else if (viewParam === ViewState.FOR_YOU) {
        setCurrentView(ViewState.FOR_YOU);
      }

      if (window.location.pathname === '/admin') {
        setCurrentView(ViewState.ADMIN);
        if (!isAdmin && !isAuthLoading) {
          setShowLogin(true);
        }
        return;
      }

      const lowerPath = window.location.pathname.toLowerCase();
      const matchedCategoryRoute = categoryRouteFromPath(lowerPath);
      if (matchedCategoryRoute) {
        setCurrentView(matchedCategoryRoute.view);
      } else if (lowerPath === '/movies' || lowerPath === '/cinema' || lowerPath === '/long-format') {
        setLandingMode('cinema');
        setCurrentView(ViewState.HOME);
      } else if (lowerPath === '/micro-dramas' || lowerPath === '/') {
        setLandingMode('micro-dramas');
        setCurrentView(ViewState.HOME);
      }

      const match = window.location.pathname.match(/^\/watch\/([^/]+)$/);
      const seriesPathMatch = window.location.pathname.match(/^\/series\/([^/]+)$/);
      const queryVideoId = params.get('v') || params.get('watch');
      const seriesParam = params.get('series') || params.get('drama');

      let id = match ? decodeURIComponent(match[1]) : queryVideoId ? decodeURIComponent(queryVideoId) : '';

      if (!id && seriesPathMatch) {
        const slugNeedle = decodeURIComponent(seriesPathMatch[1]).toLowerCase();
        const matched = videos
          .filter((v) => seriesSlug(v) === slugNeedle)
          .sort(compareEpisodes);
        if (matched[0]) {
          id = matched[0].id;
        }
      }

      if (!id && seriesParam) {
        const needle = decodeURIComponent(seriesParam).toLowerCase();
        const matched = videos
          .filter((v) =>
            (v.seriesTitle && v.seriesTitle.toLowerCase().includes(needle)) ||
            (v.title && v.title.toLowerCase().includes(needle))
          )
          .sort(compareEpisodes);
        if (matched[0]) {
          id = matched[0].id;
        }
      }

      if (!id) {
        setActiveHeroVideo(null);
        return;
      }
      const video = videos.find((item) => item.id === id);
      if (video) {
        if (isItemLocked(video)) {
          openPaywallForVideo(video);
        } else {
          setActiveHeroVideo(video);
        }
        return;
      }

      try {
        const item = await fetchBunnyVideoById(id);
        if (active && item) {
          const directVideo = bunnyVideoToVideo(item) as Video;
          const isUncategorized = !directVideo.category || directVideo.category.trim().toLowerCase() === 'uncategorized';
          if (directVideo.muted || isUncategorized || normalizeContentRating(directVideo.contentRating) === '18') return;
          if (isItemLocked(directVideo)) {
            openPaywallForVideo(directVideo);
          } else {
            setActiveHeroVideo(directVideo);
          }
        }
      } catch {
        // Leave activeHeroVideo unchanged on error
      }
    };
    void syncRoute();
    window.addEventListener('popstate', syncRoute);
    return () => {
      active = false;
      window.removeEventListener('popstate', syncRoute);
    };
  }, [videos, hasActivePass, isItemLocked, isAdmin, isAuthLoading]);

  useEffect(() => {
    const pathname = window.location.pathname;
    if (pathname === '/privacy' || pathname === '/terms') return;
    if (activeHeroVideo) {
      setVideoMetadata(activeHeroVideo);
      return;
    }
    const catRoute = categoryRouteFromView(currentView);
    if (catRoute) {
      setCategoryMetadata(catRoute);
    } else {
      setLandingMetadata(landingMode);
    }
  }, [activeHeroVideo, landingMode, currentView]);

  useEffect(() => {
    if (!activeHeroVideo) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (paywallVideo) return;
      if (event.key === 'Escape') closeVideo();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [activeHeroVideo, paywallVideo, closeVideo]);

  const recommendations = useMemo(
    () => recommendVideos(ratingFilteredVideos, watchProgress, watchLater),
    [ratingFilteredVideos, watchProgress, watchLater],
  );

  const availableGenres = useMemo(() => {
    const seen = new Set(BASE_GENRES.map((g) => g.toLowerCase()));
    const dynamic: string[] = [...BASE_GENRES];
    for (const v of ratingFilteredVideos) {
      const raw = v.genre?.trim();
      if (!raw) continue;
      for (const part of raw.split(/[,/&]/).map((s) => s.trim()).filter(Boolean)) {
        const lower = part.toLowerCase();
        if (!seen.has(lower)) {
          seen.add(lower);
          dynamic.push(part.charAt(0).toUpperCase() + part.slice(1));
        }
      }
    }
    return dynamic;
  }, [ratingFilteredVideos]);

  const translatedNavItems = navItems.map((item) => ({
    ...item,
    label: item.labelKey ? t(item.labelKey as TranslationKey) : item.label,
  }));

  const [activeSubCategory, setActiveSubCategory] = useState('Trending');

  const getSubCategories = (view: ViewStateOrString) => {
    switch (view) {
      case ViewState.SCHOOL_FLIX:
        return ['All', 'High School', 'University', 'Drama', 'Music', 'Comedy'];
      case ViewState.EDUCATION:
        return ['All', 'CBC', 'High School', 'Revision', 'AI Learning', 'Teachers'];
      case ViewState.FARMERS:
        return ['All', 'Crops', 'Livestock', 'Climate', 'Agribusiness', 'Dairy'];
      case ViewState.FAITH:
        return ['All', 'Sermons', 'Kids Bible', 'Worship', 'Devotion'];
      case ViewState.DIASPORA:
        return ['All', 'East Africa', 'West Africa', 'Southern Africa', 'Diaspora Stories', 'Investments', 'Events', 'News', 'Culture'];
      case ViewState.KIDS:
        return ['All', 'Cartoons', 'Learning', 'Songs', 'Stories'];
      case ViewState.ORIGINALS:
        return ['All', 'Series', 'Movies', 'Micro Dramas', 'Drama', 'Comedy', 'Action', 'Romance', 'Animation', 'Swahili'];
      case ViewState.GENRES:
        return ['All', ...availableGenres];
      case ViewState.FOR_YOU:
        return ['All'];
      case ViewState.LIVE:
        return ['All', 'Sports', 'News', 'Events'];
      case ViewState.HOME:
        return ['Trending', 'New Releases', 'Most Watched'];
      case ViewState.MICRO_DRAMAS:
        return ['All'];
      default:
        return ['All'];
    }
  };

  const currentSubCategories = getSubCategories(currentView);

  const handleUploadComplete = (newVideo: Video) => {
    setVideos((prev) => [newVideo, ...prev.filter((video) => video.id !== newVideo.id)]);
    const mainTitle = (newVideo.seriesTitle || newVideo.title || '').trim();
    if (mainTitle && isSupabaseConfigured) {
      void supabase.functions
        .invoke('send-push', {
          body: {
            action: 'queue_title',
            videoId: newVideo.id,
            mainTitle,
            isSeries: Boolean(newVideo.seriesTitle),
          },
        })
        .catch(() => { });
    }
  };

  const handleAddCategory = (name: string, iconName: string) => {
    const newId = `CAT_${name.toUpperCase().replace(/\s+/g, '_')}`;
    const newItem: NavItem = {
      id: newId,
      label: name,
      iconName,
      icon: ICON_MAP[iconName] || Star,
      isCustom: true,
    };

    setNavItems((prev) => {
      const watchListIndex = prev.findIndex((i) => i.id === ViewState.WATCH_LATER);
      const newItems = [...prev];
      if (watchListIndex !== -1) {
        newItems.splice(watchListIndex, 0, newItem);
      } else {
        newItems.push(newItem);
      }
      return newItems;
    });
  };

  const handleRemoveCategory = (id: string) => {
    setNavItems((prev) => prev.filter((item) => item.id !== id));
    if (currentView === id) {
      setCurrentView(ViewState.HOME);
    }
  };

  const [sectionSort, setSectionSort] = useState<CatalogSortMode>('latest');
  const [sectionGenre, setSectionGenre] = useState<string>('All');
  const [activeTrailer, setActiveTrailer] = useState<{ url: string; title: string; video?: Video } | null>(null);
  const latestVideos = useMemo(
    () => getLatestWithMoviesFirst(ratingFilteredVideos, 24),
    [ratingFilteredVideos],
  );
  const customCategory = navItems.find((item) => item.id === currentView && item.isCustom)?.label;
  const filteredVideos = useMemo(() => {
    const basePool =
      currentView === ViewState.HOME && !searchQuery
        ? landingMode === 'micro-dramas'
          ? microDramaVideos
          : longFormatVideos
        : ratingFilteredVideos;
    return filterDiscoveryVideos(basePool, currentView, activeSubCategory, searchQuery, customCategory);
  }, [ratingFilteredVideos, microDramaVideos, longFormatVideos, landingMode, currentView, activeSubCategory, searchQuery, customCategory]);

  useEffect(() => {
    setSectionSort('latest');
    setSectionGenre('All');
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [currentView, activeSubCategory]);

  const toggleWatchLater = (id: string) => {
    const shouldSave = !watchLater.includes(id);
    setWatchLater((current) => (shouldSave ? [...current, id] : current.filter((videoId) => videoId !== id)));
    void persistWatchLater(currentUser?.id, id, shouldSave);
  };

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value);
    if (e.target.value && mainRef.current) mainRef.current.scrollTop = 0;
    if (e.target.value && currentView !== ViewState.HOME) {
      setCurrentView(ViewState.HOME);
    }
  };

  const clearSearch = () => {
    setSearchQuery('');
  };

  const switchLandingMode = useCallback((mode: 'micro-dramas' | 'cinema') => {
    setLandingMode(mode);
    setCurrentView(ViewState.HOME);
    setActiveSubCategory('Trending');
    setSearchQuery('');
    setHeroIndex(0);
    const nextPath = mode === 'cinema' ? '/movies' : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    if (mainRef.current) {
      mainRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleNavigate = (view: ViewStateOrString, category?: string) => {
    // Route top-nav Movies to the dedicated /movies Cinema landing page;
    // keep Micro Dramas (ViewState.MICRO_DRAMAS) and Series (ViewState.ORIGINALS / 'Series') as their own distinct pages.
    if (view === ViewState.ORIGINALS && category === 'Movies') {
      switchLandingMode('cinema');
      return;
    }
    if (view === ViewState.SETTINGS) {
      const validTabs: SettingsTabId[] = ['general', 'pass', 'creator', 'account', 'privacy'];
      setSettingsInitialTab(validTabs.includes(category as SettingsTabId) ? (category as SettingsTabId) : 'general');
    }
    if (view === ViewState.ADMIN) {
      if (!isAuthenticated) {
        setShowLogin(true);
        return;
      }
      if (!isAdmin) {
        return;
      }
      if (window.location.pathname !== '/admin') {
        window.history.pushState({}, '', '/admin');
      }
    } else if (window.location.pathname === '/admin') {
      window.history.pushState({}, '', '/');
    }
    if (view !== ViewState.SHORTS) {
      setSelectedShortId(undefined);
    }
    const item = navItems.find((i) => i.id === view);
    if (item?.restricted && !isAuthenticated) {
      setShowLogin(true);
    } else {
      if (view !== ViewState.SETTINGS) {
        setActiveSubCategory(category || getSubCategories(view)[0]);
      }
      setSearchQuery('');
      setCurrentView(view);
      const nextCategoryRoute = categoryRouteFromView(view);
      if (nextCategoryRoute) {
        if (window.location.pathname !== nextCategoryRoute.path) {
          window.history.pushState({}, '', nextCategoryRoute.path);
        }
      } else if (view === ViewState.HOME) {
        const homePath = landingMode === 'cinema' ? '/movies' : '/';
        if (window.location.pathname !== homePath) {
          window.history.pushState({}, '', homePath);
        }
      } else if (window.location.search) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    }
  };

  const handleLogout = async () => {
    clearLocalAuthSession();
    clearStoredPass();
    if (isSupabaseConfigured) await supabase.auth.signOut();
    setIsAuthenticated(false);
    setCurrentUser(null);
    setHasActivePass(false);
    setCurrentView(ViewState.HOME);
    if (window.location.pathname === '/admin') {
      window.history.pushState({}, '', '/');
    }
  };

  const userPhone = currentUser?.phone || null;

  // Render statutory legal pages, /creators partner page, & /contact immediately without blocking on catalogue load
  const [standaloneRoute, setStandaloneRoute] = useState<'privacy' | 'terms' | 'creators' | 'contact' | null>(() => {
    if (typeof window === 'undefined') return null;
    const p = window.location.pathname.toLowerCase().replace(/\/+$/, '');
    if (p === '/privacy') return 'privacy';
    if (p === '/terms') return 'terms';
    if (p === '/creators') return 'creators';
    if (p === '/contact') return 'contact';
    return null;
  });
  useEffect(() => {
    const syncStandalone = () => {
      const p = window.location.pathname.toLowerCase().replace(/\/+$/, '');
      if (p === '/privacy') setStandaloneRoute('privacy');
      else if (p === '/terms') setStandaloneRoute('terms');
      else if (p === '/creators') setStandaloneRoute('creators');
      else if (p === '/contact') setStandaloneRoute('contact');
      else setStandaloneRoute(null);
    };
    window.addEventListener('popstate', syncStandalone);
    return () => window.removeEventListener('popstate', syncStandalone);
  }, []);

  const openCreatorsPage = () => {
    window.history.pushState({}, '', '/creators');
    setStandaloneRoute('creators');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAskTubeAction = (target: AskTubeActionTarget, contextSummary?: string) => {
    if (target === 'home') {
      handleNavigate(ViewState.HOME);
    } else if (target === 'movies') {
      handleNavigate(ViewState.ORIGINALS);
    } else if (target === 'creators') {
      openCreatorsPage();
    } else if (target === 'creator_portal') {
      handleNavigate(ViewState.SETTINGS, 'creator');
    } else if (target === 'apply_creator') {
      setShowFilmmakerForm(true);
    } else if (target === 'buy_pass' || target === 'restore_pass') {
      setShowBuyPassModal(true);
    } else if (target === 'settings') {
      handleNavigate(ViewState.SETTINGS, 'general');
    } else if (target === 'contact') {
      openContactModal({
        topic: contextSummary ? 'ask_tube_escalation' : 'general',
        subject: contextSummary ? 'Ask Tube Support Follow-Up' : '',
        message: contextSummary || '',
        source: contextSummary ? 'ask_tube' : 'contact_form',
      });
    }
  };

  if (standaloneRoute === 'privacy' || standaloneRoute === 'terms') {
    return <LegalPage kind={standaloneRoute} />;
  }
  if (standaloneRoute === 'contact') {
    return (
      <Suspense fallback={<LoadingPanel label={t('common.loading')} />}>
        <ContactModal
          standalone
          onClose={() => {
            window.history.pushState({}, '', '/');
            setStandaloneRoute(null);
            setCurrentView(ViewState.HOME);
          }}
        />
      </Suspense>
    );
  }
  if (standaloneRoute === 'creators') {
    return (
      <Suspense fallback={<LoadingPanel label={t('common.loading')} />}>
        <CreatorsLandingPage
          onBackHome={() => {
            window.history.pushState({}, '', '/');
            setStandaloneRoute(null);
            setCurrentView(ViewState.HOME);
          }}
          onOpenPortal={(code) => {
            if (code) setInitialCreatorCode(code);
            window.history.pushState({}, '', '/');
            setStandaloneRoute(null);
            handleNavigate(ViewState.SETTINGS, 'creator');
          }}
          onOpenContact={() => {
            window.history.pushState({}, '', '/');
            setStandaloneRoute(null);
            openContactModal({
              topic: 'creator_access',
              subject: 'Creator Access & Onboarding',
              source: 'creators_page',
            });
          }}
        />
      </Suspense>
    );
  }

  if (isAuthLoading) {
    return (
      <div className="bg-zinc-950 h-screen w-full flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-red-600 animate-spin" />
      </div>
    );
  }

  const hasMicroDramas = ratingFilteredVideos.some(isMicroDrama);

  const renderOrganizedSection = (
    sectionVideos: Video[],
    sectionLabel: string,
    useSeriesCarousel: boolean,
  ) => {
    const { genres, filtered, genreShelves } = organizeCatalogByDateAndGenre(
      sectionVideos,
      sectionSort,
      sectionGenre,
    );
    const sortOptions: { id: CatalogSortMode; label: string }[] = [
      { id: 'latest', label: language === 'sw' ? 'Mpya Zaidi' : 'Latest Date' },
      { id: 'views', label: language === 'sw' ? 'Zilizotazamwa Zaidi' : 'Most Viewed' },
      { id: 'title', label: 'A–Z' },
    ];
    const ShelfComponent = useSeriesCarousel ? SeriesCarousel : VideoCarousel;
    const shelfTitlePrefix =
      sectionSort === 'latest'
        ? language === 'sw'
          ? 'Mpya Zaidi · '
          : 'Latest '
        : sectionSort === 'views'
          ? language === 'sw'
            ? 'Maarufu · '
            : 'Top '
          : '';

    return (
      <div className="space-y-3 animate-in fade-in duration-500">
        {sectionVideos.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-zinc-800/80">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {['All', ...genres].map((genre) => {
                const active = sectionGenre === genre;
                return (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => setSectionGenre(genre)}
                    className={`shrink-0 px-3 py-1 rounded-full text-xs font-semibold transition-colors ${active
                        ? 'bg-red-600 text-white'
                        : 'bg-zinc-900 text-zinc-300 border border-zinc-800 hover:border-zinc-600 hover:text-white'
                      }`}
                  >
                    {genre === 'All' ? (language === 'sw' ? 'Aina Zote' : 'All Genres') : genre}
                  </button>
                );
              })}
            </div>
            <div className="inline-flex self-start sm:self-auto items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-0.5 shrink-0">
              {sortOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSectionSort(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${sectionSort === opt.id ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                    }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {filtered.length > 0 && (
          <ShelfComponent
            title={
              sectionGenre === 'All'
                ? `${shelfTitlePrefix}${sectionLabel}`
                : `${sectionGenre} ${sectionLabel}`
            }
            videos={filtered}
            watchLaterIds={watchLater}
            onToggleWatchLater={toggleWatchLater}
            isAuthenticated={isAuthenticated}
            onPlay={openVideo}
          />
        )}

        {sectionGenre === 'All' &&
          genreShelves.map(({ genre, videos: shelfVideos }) => (
            <ShelfComponent
              key={genre}
              title={`${genre} · ${sectionLabel}`}
              videos={shelfVideos}
              watchLaterIds={watchLater}
              onToggleWatchLater={toggleWatchLater}
              isAuthenticated={isAuthenticated}
              onPlay={openVideo}
            />
          ))}
      </div>
    );
  };

  const renderContent = () => {
    if (catalogueError) {
      return (
        <div role="alert" className="mx-auto max-w-lg p-12 text-center">
          <h1 className="font-serif text-3xl">Catalogue unavailable</h1>
          <p className="mt-4 text-zinc-400">{catalogueError}</p>
          <button
            type="button"
            className="cinema-primary mt-6"
            onClick={() => window.dispatchEvent(new Event('tube-catalogue-change'))}
          >
            {t('common.tryAgain')}
          </button>
        </div>
      );
    }

    switch (currentView) {
      case ViewState.SHORTS:
        if (isLoadingVideos) {
          return (
            <div className="h-screen w-full flex flex-col items-center justify-center bg-black">
              <Loader2 className="w-12 h-12 text-red-600 animate-spin mb-4" />
              <p className="text-zinc-400 font-medium">{t('common.loading')}</p>
            </div>
          );
        }
        return (
          <ShortsPlayer
            shorts={realShorts}
            initialShortId={selectedShortId}
            hasActivePass={hasActivePass}
            onRequestPass={() => setShowBuyPassModal(true)}
            onExit={() => {
              setSelectedShortId(undefined);
              handleNavigate(ViewState.HOME);
            }}
          />
        );
      case ViewState.FOR_YOU:
        return (
          <ForYouFeed
            videos={ratingFilteredVideos}
            watchLaterIds={watchLater}
            hasActivePass={hasActivePass}
            onWatchSeries={(video) => openVideo(video, { autoPlay: true })}
            onToggleWatchLater={toggleWatchLater}
            onShare={handleWhatsAppShareCurrentVideo}
            onOpenDiscover={() => handleNavigate(ViewState.HOME)}
          />
        );
      case ViewState.LIVE:
        return <LiveSection videos={isRealContent ? ratingFilteredVideos : []} />;
      case ViewState.SETTINGS:
        return (
          <SettingsSection
            initialTab={settingsInitialTab}
            initialCreatorCode={initialCreatorCode}
            videos={videos}
            currentUser={currentUser}
            userPhone={userPhone}
            onLogout={handleLogout}
            onLocalDataCleared={() => {
              setWatchLater([]);
              setWatchProgress({});
              setHasActivePass(false);
            }}
            preferences={preferences}
            onPreferencesChange={handlePreferencesChange}
            onOpenBuyPass={() => setShowBuyPassModal(true)}
          />
        );
      case ViewState.UPLOAD:
        if (!isAuthenticated) {
          return (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center">
              <UploadCloud className="w-12 h-12 text-zinc-600 mb-4" />
              <h2 className="text-2xl font-bold text-white mb-2">Sign in to access creator tools</h2>
              <button
                type="button"
                onClick={() => setShowLogin(true)}
                className="mt-4 bg-red-600 hover:bg-red-700 text-white font-bold px-5 py-2.5 rounded-lg transition-colors"
              >
                {t('nav.login')}
              </button>
            </div>
          );
        }
        if (!isAdmin) {
          return (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center">
              <UploadCloud className="w-12 h-12 text-red-500 mb-4" />
              <h2 className="text-2xl font-bold text-white mb-2">TubeTV Creatives Access</h2>
              <p className="text-zinc-400 max-w-md text-sm leading-relaxed">
                Ready to publish your Kenyan film, series, or vertical micro drama? Submit your screener for fast 48-hour approval, or unlock your Creator Portal with your <span className="font-mono text-zinc-200">TUBE-XXXX</span> access code.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => handleNavigate(ViewState.SETTINGS, 'creator')}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm px-5 py-2.5 transition-colors cursor-pointer"
                >
                  Open Creator Portal (Enter Code)
                </button>
                <button
                  type="button"
                  onClick={() => setShowFilmmakerForm(true)}
                  className="rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm px-5 py-2.5 transition-colors cursor-pointer"
                >
                  Apply to Publish
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openContactModal({
                      topic: 'creator_access',
                      subject: 'Creator Access & Onboarding',
                      source: 'creator_upload_gate',
                    })
                  }
                  className="rounded-xl border border-zinc-700 hover:border-red-500 text-zinc-200 font-semibold text-sm px-4 py-2.5 transition-colors cursor-pointer"
                >
                  Contact Creator Desk
                </button>
              </div>
            </div>
          );
        }
        return (
          <UploadSection
            onUploadComplete={handleUploadComplete}
            onManageExisting={() => handleNavigate(ViewState.ADMIN)}
            creatorName={userPhone || 'Admin'}
          />
        );
      case ViewState.ANALYTICS:
        if (!isAuthenticated) {
          return (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center">
              <BarChart2 className="w-12 h-12 text-zinc-600 mb-4" />
              <h2 className="text-2xl font-bold text-white mb-2">Sign in to access Studio</h2>
              <button
                type="button"
                onClick={() => setShowLogin(true)}
                className="mt-4 bg-red-600 hover:bg-red-700 text-white font-bold px-5 py-2.5 rounded-lg transition-colors"
              >
                {t('nav.login')}
              </button>
            </div>
          );
        }
        if (!isAdmin) {
          return (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center">
              <BarChart2 className="w-12 h-12 text-amber-400 mb-4" />
              <h2 className="text-2xl font-bold text-white mb-2">Creator Royalty &amp; Views Portal</h2>
              <p className="text-zinc-400 max-w-md text-sm leading-relaxed">
                Track qualified views, M-Pesa royalty statements, and your tracked TikTok/WhatsApp promo links inside the Creator Portal using your <span className="font-mono text-zinc-200">TUBE-XXXX</span> code.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => handleNavigate(ViewState.SETTINGS, 'creator')}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm px-5 py-2.5 transition-colors cursor-pointer"
                >
                  Open Creator Portal
                </button>
                <button
                  type="button"
                  onClick={openCreatorsPage}
                  className="rounded-xl border border-zinc-700 hover:border-red-500 text-zinc-200 font-semibold text-sm px-4 py-2.5 transition-colors cursor-pointer"
                >
                  How Creator Royalties Work
                </button>
              </div>
            </div>
          );
        }
        return (
          <AnalyticsDashboard
            currentNavItems={navItems}
            onAddCategory={handleAddCategory}
            onRemoveCategory={handleRemoveCategory}
          />
        );
      case ViewState.ADMIN:
        if (!isAuthenticated) {
          return (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center min-h-[50vh]">
              <Shield className="w-12 h-12 text-zinc-600 mb-4" />
              <h2 className="text-2xl font-bold text-white mb-2">Admin sign-in required</h2>
              <p className="text-zinc-400 max-w-md mb-6">
                Please sign in with your TubeTV administrator account to access the admin dashboard.
              </p>
              <button
                type="button"
                onClick={() => setShowLogin(true)}
                className="bg-red-600 hover:bg-red-700 text-white font-bold px-6 py-2.5 rounded-lg transition-colors"
              >
                Sign in
              </button>
            </div>
          );
        }
        if (!isAdmin) {
          return (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center min-h-[50vh]">
              <Shield className="w-12 h-12 text-red-500 mb-4" />
              <h2 className="text-2xl font-bold text-white mb-2">Admin access restricted</h2>
              <p className="text-zinc-400 max-w-md">
                This account ({currentUser?.email || 'signed in'}) does not have administrator privileges.
              </p>
            </div>
          );
        }
        return (
          <AdminDashboard
            onUploadComplete={handleUploadComplete}
            creatorName={userPhone || 'Admin'}
            currentNavItems={navItems}
            onAddCategory={handleAddCategory}
            onRemoveCategory={handleRemoveCategory}
          />
        );
      case ViewState.WATCH_LATER:
        return (
          <WatchLaterSection
            videos={ratingFilteredVideos}
            watchLaterIds={watchLater}
            onToggleWatchLater={toggleWatchLater}
          />
        );

      default: {
        const genreCarousels =
          currentView === ViewState.GENRES && activeSubCategory === 'All'
            ? availableGenres
              .map((genre) => {
                const genreVideos =
                  genre === 'Kids'
                    ? ratingFilteredVideos.filter(isKidsVideo)
                    : ratingFilteredVideos.filter(
                      (v) =>
                        (v.genre || '').toLowerCase().includes(genre.toLowerCase()) ||
                        (v.tags || []).some((tag) => tag.toLowerCase().includes(genre.toLowerCase())),
                    );
                return { genre, videos: genreVideos };
              })
              .filter((g) => g.videos.length > 0)
            : [];

        return (
          <div
            className={
              currentView === ViewState.HOME && !searchQuery
                ? 'catalogue-page landing-page p-4 md:p-8 pb-24'
                : 'catalogue-page p-4 md:p-8 pb-24'
            }
          >
            {currentView === ViewState.HOME &&
              !searchQuery &&
              (() => {
                const modeFeatured =
                  landingMode === 'cinema'
                    ? (longFormatHeroVideos.length ? longFormatHeroVideos : ratingFilteredVideos.slice(0, 5))
                    : (heroDramas.length ? heroDramas : !isRealContent ? ratingFilteredVideos.slice(0, 5) : []);
                const featuredVideos = modeFeatured;
                const hero = featuredVideos.length ? featuredVideos[heroIndex % featuredVideos.length] : null;
                if (!hero) return null;
                return (
                  <>
                    <LandingHero
                      video={hero}
                      featuredVideos={featuredVideos}
                      seriesEpisodeCount={getSeriesEpisodeCount(hero)}
                      real={isRealContent}
                      saved={watchLater.includes(hero.id)}
                      hasActivePass={hasActivePass}
                      dataSaver={shouldSaveData(preferences.dataSaver)}
                      onPlay={() => openVideo(hero, { autoPlay: true })}
                      onMoreInfo={() => openVideo(hero, { autoPlay: false })}
                      onWatchTrailer={(url, v) =>
                        setActiveTrailer({ url, title: v.seriesTitle || v.title, video: v })
                      }
                      onSave={() => toggleWatchLater(hero.id)}
                      onRequireUnlock={(v) => openPaywallForVideo(v)}
                      count={featuredVideos.length}
                      index={heroIndex % featuredVideos.length}
                      onSelect={setHeroIndex}
                    />
                  </>
                );
              })()}

            {(currentView !== ViewState.HOME && currentView !== ViewState.KIDS || searchQuery) && (
              <BrowseIntro
                view={currentView}
                subcategory={activeSubCategory}
                customLabel={customCategory}
                search={searchQuery}
                resultCount={filteredVideos.length}
                loading={isLoadingVideos}
                onClearSearch={clearSearch}
              />
            )}

            {!searchQuery && currentView !== ViewState.KIDS && (currentSubCategories.length > 1 || currentView === ViewState.HOME) && (
              <div className="tubetv-sticky-subbar flex items-center gap-2.5 overflow-x-auto pb-3 mb-5 no-scrollbar md:sticky md:top-0 z-10 bg-zinc-950/95 backdrop-blur py-2 -mx-4 px-4 md:-mx-8 md:px-8">
                {currentView === ViewState.HOME && (
                  <div
                    role="tablist"
                    aria-label="Choose TubeTV experience"
                    className="inline-flex items-center rounded-full bg-zinc-900 border border-zinc-800 p-1 shrink-0 mr-1"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={landingMode === 'micro-dramas'}
                      onClick={() => switchLandingMode('micro-dramas')}
                      className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap transition-all cursor-pointer ${landingMode === 'micro-dramas'
                          ? 'bg-gradient-to-r from-rose-600 to-red-600 text-white shadow'
                          : 'text-zinc-400 hover:text-white'
                        }`}
                    >
                      📱 {language === 'sw' ? 'Micro Dramas' : 'Micro Dramas'}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={landingMode === 'cinema'}
                      onClick={() => switchLandingMode('cinema')}
                      className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap transition-all cursor-pointer ${landingMode === 'cinema'
                          ? 'bg-gradient-to-r from-amber-500 to-red-600 text-white shadow'
                          : 'text-zinc-400 hover:text-white'
                        }`}
                    >
                      🎬 {language === 'sw' ? 'Filamu & Tamthilia' : 'Movies & Series'}
                    </button>
                  </div>
                )}
                {currentSubCategories.map((cat) => {
                  const pillEmoji =
                    cat === 'Trending'
                      ? '🔥 '
                      : cat === 'Movies'
                        ? '🎬 '
                        : cat === 'Series'
                          ? '📺 '
                          : cat === 'Micro Dramas'
                            ? '📱 '
                            : cat === 'Diaspora'
                              ? '🌍 '
                              : cat === 'Farmers'
                                ? '🌾 '
                                : cat === 'Kids'
                                  ? '🧒 '
                                  : cat === 'Education'
                                    ? '🎓 '
                                    : cat === 'Faith'
                                      ? '✨ '
                                      : '';
                  return (
                    <button
                      type="button"
                      key={cat}
                      onClick={() => setActiveSubCategory(cat)}
                      className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-colors border ${activeSubCategory === cat
                          ? 'bg-white text-black border-white shadow-sm'
                          : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-600 hover:text-white'
                        }`}
                    >
                      {pillEmoji}
                      {cat}
                    </button>
                  );
                })}
                {currentView === ViewState.HOME && (
                  <button
                    type="button"
                    onClick={() => handleNavigate(ViewState.KIDS)}
                    className="px-4 py-2 rounded-full text-sm font-bold whitespace-nowrap transition-colors border bg-sky-500/15 text-sky-300 border-sky-400/40 hover:bg-sky-400 hover:text-zinc-950"
                  >
                    🧒 {t('nav.kids')}
                  </button>
                )}
              </div>
            )}

            {currentView === ViewState.HOME && !searchQuery && !isLoadingVideos && (() => {
              const modeContinue =
                landingMode === 'micro-dramas'
                  ? recommendations.continueWatching
                  : recommendations.continueWatching.filter((v) => !isMicroDrama(v));
              const resumeItem = modeContinue[0];
              if (!resumeItem) return null;
              const prog = watchProgress[resumeItem.id];
              const fraction =
                prog && prog.durationSeconds > 0 ? Math.min(1, Math.max(0, prog.positionSeconds / prog.durationSeconds)) : 0;
              const upcoming = nextEpisode(ratingFilteredVideos, resumeItem.id);
              const nextLocked = upcoming ? isItemLocked(upcoming) : isItemLocked(resumeItem);
              const recentlyExpiredDaily = !hasActivePass && Boolean(getRecentlyExpiredDailyPass());
              const showWeeklyNudge = !hasActivePass && (nextLocked || recentlyExpiredDaily);
              return (
                <ContinueBingeBar
                  video={resumeItem}
                  nextVideo={upcoming}
                  progressFraction={fraction}
                  isNextLocked={upcoming ? isItemLocked(upcoming) : false}
                  upgradeWeeklyLabel={showWeeklyNudge ? regionalPassCopy.weeklyUpgradeCta : undefined}
                  onUpgradeWeekly={
                    showWeeklyNudge
                      ? () => {
                        setPaywallInitialPlan('weekly');
                        openPaywallForVideo(upcoming || resumeItem);
                      }
                      : undefined
                  }
                  language={language}
                  onResume={(target) => openVideo(target, { autoPlay: true, strictEpisode: true })}
                />
              );
            })()}

            {(searchQuery ||
              (currentView === ViewState.HOME && activeSubCategory !== 'Trending') ||
              (currentView === ViewState.ORIGINALS && activeSubCategory === 'All') ||
              (!Object.values(ViewState).includes(currentView as ViewState) && !searchQuery) ||
              ([ViewState.SCHOOL_FLIX, ViewState.EDUCATION, ViewState.FARMERS, ViewState.FAITH, ViewState.DIASPORA].includes(
                currentView as ViewState,
              ) &&
                !searchQuery)) && (
                <div className="catalogue-section-heading">
                  <h2>
                    {searchQuery
                      ? language === 'sw'
                        ? 'Matokeo yanayolingana'
                        : 'Matching titles'
                      : currentView === ViewState.ORIGINALS
                        ? language === 'sw'
                          ? 'Mkusanyiko kamili'
                          : 'The complete collection'
                        : activeSubCategory === 'All'
                          ? language === 'sw'
                            ? 'Video zote'
                            : 'All titles'
                          : activeSubCategory}
                  </h2>
                  {!isRealContent && !isLoadingVideos && <span className="catalogue-demo-label">DEMO</span>}
                </div>
              )}

            {isLoadingVideos || (!isRealContent && ratingFilteredVideos.length === 0) ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="bg-zinc-900 rounded-lg overflow-hidden animate-pulse">
                    <div className="aspect-video bg-zinc-800" />
                    <div className="p-3 space-y-2">
                      <div className="h-4 bg-zinc-800 rounded w-3/4" />
                      <div className="h-3 bg-zinc-800 rounded w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : currentView === ViewState.HOME && !searchQuery && activeSubCategory === 'Trending' ? (
              landingMode === 'micro-dramas' ? (
                <div className="space-y-2 animate-in fade-in duration-500">
                  {/* First 3 Dedicated Micro Drama Rows (fixed-height horizontal carousels so new uploads never push below sections down) */}
                  {!hasMicroDramas ? (
                    <MicroDramaComingSoon compact onExplore={() => handleNavigate(ViewState.MICRO_DRAMAS)} />
                  ) : (
                    <>
                      <SeriesCarousel
                        key="MicroRow1-Trending"
                        title={language === 'sw' ? 'Micro Dramas Zinazovuma' : 'Trending Micro Dramas'}
                        videos={microDramaThreeRows.trending}
                        maxSeries={20}
                        watchLaterIds={watchLater}
                        onToggleWatchLater={toggleWatchLater}
                        isAuthenticated={isAuthenticated}
                        onPlay={openVideo}
                      />
                      {microDramaThreeRows.seriesCount >= 4 && (
                        <SeriesCarousel
                          key="MicroRow2-New"
                          title={language === 'sw' ? 'Micro Dramas Mpya' : 'New Micro Drama Releases'}
                          videos={microDramaThreeRows.newest}
                          maxSeries={20}
                          watchLaterIds={watchLater}
                          onToggleWatchLater={toggleWatchLater}
                          isAuthenticated={isAuthenticated}
                          onPlay={openVideo}
                        />
                      )}
                      {microDramaThreeRows.seriesCount >= 7 && (
                        <SeriesCarousel
                          key="MicroRow3-Binge"
                          title={language === 'sw' ? 'Misimu Kamili ya Micro Dramas' : 'Binge-Worthy Micro Dramas'}
                          videos={microDramaThreeRows.binge}
                          maxSeries={20}
                          watchLaterIds={watchLater}
                          onToggleWatchLater={toggleWatchLater}
                          isAuthenticated={isAuthenticated}
                          onPlay={openVideo}
                        />
                      )}
                    </>
                  )}

                  {/* Dedicated Movies & Series CTA */}
                  <LandingCrossCta
                    target="cinema"
                    previewVideos={longFormatHeroVideos}
                    totalCount={longFormatVideos.length}
                    onSwitch={() => switchLandingMode('cinema')}
                  />

                  {/* Followed by Movies Carousels */}
                  {movieVideos.length > 0 && (
                    <VideoCarousel
                      key="HomeMoviesTrending"
                      title={t('shelf.kenyanMovies')}
                      videos={getTrendingVideos(movieVideos, 20)}
                      watchLaterIds={watchLater}
                      onToggleWatchLater={toggleWatchLater}
                      isAuthenticated={isAuthenticated}
                    />
                  )}
                  {latestMovieVideos.length > 4 && (
                    <VideoCarousel
                      key="HomeMoviesLatest"
                      title={language === 'sw' ? 'Filamu Mpya Zaidi' : 'Latest Movie Releases'}
                      videos={latestMovieVideos}
                      watchLaterIds={watchLater}
                      onToggleWatchLater={toggleWatchLater}
                      isAuthenticated={isAuthenticated}
                    />
                  )}

                  {/* Followed by Series Carousel */}
                  {longSeriesVideos.length > 0 && (
                    <SeriesCarousel
                      key="HomeLongSeries"
                      title={t('nav.series')}
                      onPlay={openVideo}
                      videos={longSeriesVideos}
                      maxSeries={20}
                      watchLaterIds={watchLater}
                      onToggleWatchLater={toggleWatchLater}
                      isAuthenticated={isAuthenticated}
                    />
                  )}

                  {/* Personalized & Supporting Bounded Shelves */}
                  {recommendations.continueWatching.length > 0 && (
                    <VideoCarousel
                      title={t('shelf.continueWatching')}
                      videos={recommendations.continueWatching}
                      watchLaterIds={watchLater}
                      onToggleWatchLater={toggleWatchLater}
                      isAuthenticated={isAuthenticated}
                    />
                  )}

                  {realShorts.length > 0 && (
                    <ShortsShelf
                      shorts={realShorts}
                      onShortClick={(shortId) => {
                        setSelectedShortId(shortId);
                        setCurrentView(ViewState.SHORTS);
                      }}
                    />
                  )}

                  <SponsorBanner hasActivePass={hasActivePass} />

                  <CreatorOriginalsSpotlight
                    videos={ratingFilteredVideos}
                    onSelectVideo={openVideo}
                    onApplyToPublish={() => setShowFilmmakerForm(true)}
                  />

                  {['School Flix', 'Kids', 'Farmers', 'Education', 'Faith', 'Diaspora'].map((cat) => {
                    const catVideos =
                      cat === 'Kids'
                        ? longFormatVideos.filter(isKidsVideo)
                        : longFormatVideos.filter((v) => v.category === cat);
                    const label =
                      cat === 'School Flix'
                        ? 'School Flix'
                        : cat === 'Kids'
                          ? t('shelf.watotoKids')
                          : cat === 'Farmers'
                            ? t('nav.farmers')
                            : cat === 'Education'
                              ? t('nav.education')
                              : cat === 'Faith'
                                ? t('nav.faith')
                                : t('nav.diaspora');
                    if (catVideos.length === 0) return null;
                    return (
                      <VideoCarousel
                        key={cat}
                        title={label}
                        videos={catVideos.slice(0, 20)}
                        watchLaterIds={watchLater}
                        onToggleWatchLater={toggleWatchLater}
                        isAuthenticated={isAuthenticated}
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2 animate-in fade-in duration-500">
                  {/* Primary Movies & Series Carousels */}
                  <TopTenCarousel
                    videos={longFormatVideos}
                    watchLaterIds={watchLater}
                    onToggleWatchLater={toggleWatchLater}
                  />

                  {movieVideos.length > 0 && (
                    <VideoCarousel
                      key="CinemaMoviesTrending"
                      title={t('shelf.kenyanMovies')}
                      videos={getTrendingVideos(movieVideos, 20)}
                      watchLaterIds={watchLater}
                      onToggleWatchLater={toggleWatchLater}
                      isAuthenticated={isAuthenticated}
                    />
                  )}

                  {latestVideos.filter((v) => !isMicroDrama(v)).length > 0 && (
                    <VideoCarousel
                      key="CinemaLatest"
                      title={language === 'sw' ? 'Filamu & Tamthilia Mpya' : 'Latest Movies & Series'}
                      videos={latestVideos.filter((v) => !isMicroDrama(v))}
                      watchLaterIds={watchLater}
                      onToggleWatchLater={toggleWatchLater}
                      isAuthenticated={isAuthenticated}
                    />
                  )}

                  {longSeriesVideos.length > 0 && (
                    <SeriesCarousel
                      key="CinemaLongSeries"
                      title={t('nav.series')}
                      onPlay={openVideo}
                      videos={longSeriesVideos}
                      maxSeries={20}
                      watchLaterIds={watchLater}
                      onToggleWatchLater={toggleWatchLater}
                      isAuthenticated={isAuthenticated}
                    />
                  )}

                  {/* Dedicated Micro Dramas CTA */}
                  <LandingCrossCta
                    target="micro-dramas"
                    previewVideos={heroDramas.length > 0 ? heroDramas : microDramaVideos}
                    totalCount={microDramaVideos.length}
                    onSwitch={() => switchLandingMode('micro-dramas')}
                  />

                  {/* 3 Dedicated Micro Drama Carousels Below the Movies/Series Carousels */}
                  {hasMicroDramas && (
                    <>
                      <SeriesCarousel
                        key="CinemaMicroRow1-Trending"
                        title={language === 'sw' ? 'Micro Dramas Zinazovuma' : 'Trending Micro Dramas'}
                        videos={microDramaThreeRows.trending}
                        maxSeries={20}
                        watchLaterIds={watchLater}
                        onToggleWatchLater={toggleWatchLater}
                        isAuthenticated={isAuthenticated}
                        onPlay={openVideo}
                      />
                      {microDramaThreeRows.seriesCount >= 4 && (
                        <SeriesCarousel
                          key="CinemaMicroRow2-New"
                          title={language === 'sw' ? 'Micro Dramas Mpya' : 'New Micro Drama Releases'}
                          videos={microDramaThreeRows.newest}
                          maxSeries={20}
                          watchLaterIds={watchLater}
                          onToggleWatchLater={toggleWatchLater}
                          isAuthenticated={isAuthenticated}
                          onPlay={openVideo}
                        />
                      )}
                      {microDramaThreeRows.seriesCount >= 7 && (
                        <SeriesCarousel
                          key="CinemaMicroRow3-Binge"
                          title={language === 'sw' ? 'Misimu Kamili ya Micro Dramas' : 'Binge-Worthy Micro Dramas'}
                          videos={microDramaThreeRows.binge}
                          maxSeries={20}
                          watchLaterIds={watchLater}
                          onToggleWatchLater={toggleWatchLater}
                          isAuthenticated={isAuthenticated}
                          onPlay={openVideo}
                        />
                      )}
                    </>
                  )}

                  {recommendations.continueWatching.filter((v) => !isMicroDrama(v)).length > 0 && (
                    <VideoCarousel
                      title={t('shelf.continueWatching')}
                      videos={recommendations.continueWatching.filter((v) => !isMicroDrama(v))}
                      watchLaterIds={watchLater}
                      onToggleWatchLater={toggleWatchLater}
                      isAuthenticated={isAuthenticated}
                    />
                  )}

                  <SponsorBanner hasActivePass={hasActivePass} />

                  <CreatorOriginalsSpotlight
                    videos={longFormatVideos}
                    onSelectVideo={openVideo}
                    onApplyToPublish={() => setShowFilmmakerForm(true)}
                  />

                  {['School Flix', 'Kids', 'Farmers', 'Education', 'Faith', 'Diaspora'].map((cat) => {
                    const catVideos =
                      cat === 'Kids'
                        ? longFormatVideos.filter(isKidsVideo)
                        : longFormatVideos.filter((v) => v.category === cat);
                    const label =
                      cat === 'School Flix'
                        ? 'School Flix'
                        : cat === 'Kids'
                          ? t('shelf.watotoKids')
                          : cat === 'Farmers'
                            ? t('nav.farmers')
                            : cat === 'Education'
                              ? t('nav.education')
                              : cat === 'Faith'
                                ? t('nav.faith')
                                : t('nav.diaspora');
                    if (catVideos.length === 0) return null;
                    return (
                      <VideoCarousel
                        key={cat}
                        title={label}
                        videos={catVideos.slice(0, 20)}
                        watchLaterIds={watchLater}
                        onToggleWatchLater={toggleWatchLater}
                        isAuthenticated={isAuthenticated}
                      />
                    );
                  })}
                </div>
              )
            ) : currentView === ViewState.KIDS && !searchQuery ? (
              <KidsSection
                videos={filteredVideos}
                activeSubCategory={activeSubCategory}
                subCategories={currentSubCategories}
                onSelectSubCategory={setActiveSubCategory}
                watchLaterIds={watchLater}
                onToggleWatchLater={toggleWatchLater}
                isAuthenticated={isAuthenticated}
                onPlay={openVideo}
                onBackHome={() => handleNavigate(ViewState.HOME)}
              />
            ) : currentView === ViewState.MICRO_DRAMAS && !searchQuery ? (
              hasMicroDramas ? (
                renderOrganizedSection(ratingFilteredVideos.filter(isMicroDrama), t('nav.microDramas'), true)
              ) : (
                <MicroDramaComingSoon
                  onMovies={() => handleNavigate(ViewState.ORIGINALS, 'Movies')}
                  onSeries={() => handleNavigate(ViewState.ORIGINALS, 'Series')}
                />
              )
            ) : currentView === ViewState.ORIGINALS && !searchQuery ? (
              <div className="space-y-2 animate-in fade-in duration-500">
                {activeSubCategory === 'All' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                    {filteredVideos.map((video) => (
                      <div key={video.id}>
                        <VideoCard
                          video={video}
                          isWatchLater={watchLater.includes(video.id)}
                          onToggleWatchLater={toggleWatchLater}
                          uniformAspect="video"
                        />
                      </div>
                    ))}
                  </div>
                ) : activeSubCategory === 'Micro Dramas' ? (
                  hasMicroDramas ? (
                    renderOrganizedSection(ratingFilteredVideos.filter(isMicroDrama), t('nav.microDramas'), true)
                  ) : (
                    <MicroDramaComingSoon
                      onMovies={() => handleNavigate(ViewState.ORIGINALS, 'Movies')}
                      onSeries={() => handleNavigate(ViewState.ORIGINALS, 'Series')}
                    />
                  )
                ) : activeSubCategory === 'Series' ? (
                  renderOrganizedSection(filteredVideos, t('nav.series'), true)
                ) : activeSubCategory === 'Movies' ? (
                  renderOrganizedSection(filteredVideos, t('nav.movies'), false)
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                    {filteredVideos.map((video) => (
                      <div key={video.id}>
                        <VideoCard
                          video={video}
                          isWatchLater={watchLater.includes(video.id)}
                          onToggleWatchLater={toggleWatchLater}
                          uniformAspect="video"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : currentView === ViewState.GENRES && !searchQuery ? (
              <div className="space-y-4 animate-in fade-in duration-500">
                {activeSubCategory === 'All' ? (
                  genreCarousels.length > 0 ? (
                    genreCarousels.map(({ genre, videos: genreVideos }) => (
                      <VideoCarousel
                        key={genre}
                        title={`${genre} Stories`}
                        videos={genreVideos}
                        watchLaterIds={watchLater}
                        onToggleWatchLater={toggleWatchLater}
                        isAuthenticated={isAuthenticated}
                      />
                    ))
                  ) : null
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                    {filteredVideos.map((video) => (
                      <div id={`video-${video.id}`} key={video.id}>
                        <VideoCard
                          video={video}
                          isWatchLater={watchLater.includes(video.id)}
                          onToggleWatchLater={toggleWatchLater}
                          uniformAspect="video"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 animate-in slide-in-from-bottom-4 duration-500">
                {filteredVideos.map((video) => (
                  <div id={`video-${video.id}`} key={video.id}>
                    <VideoCard
                      video={video}
                      isWatchLater={watchLater.includes(video.id)}
                      onToggleWatchLater={toggleWatchLater}
                      uniformAspect="video"
                    />
                  </div>
                ))}
              </div>
            )}

            {!isLoadingVideos &&
              !(currentView === ViewState.MICRO_DRAMAS && !searchQuery) &&
              !(currentView === ViewState.ORIGINALS && activeSubCategory === 'Micro Dramas' && !searchQuery) &&
              (currentView === ViewState.HOME && !searchQuery && activeSubCategory === 'Trending'
                ? ratingFilteredVideos.length === 0
                : currentView === ViewState.GENRES && !searchQuery && activeSubCategory === 'All'
                  ? genreCarousels.length === 0
                  : filteredVideos.length === 0) && (
                <CatalogueEmptyState
                  search={searchQuery}
                  subcategory={activeSubCategory}
                  onClearSearch={clearSearch}
                  onShowAll={() => setActiveSubCategory('All')}
                  onBrowse={() => handleNavigate(ViewState.HOME)}
                />
              )}

            {currentView === ViewState.HOME && !searchQuery && (
              <ViewerWelcome navigate={handleNavigate} hasMicroDramas={hasMicroDramas} />
            )}
          </div>
        );
      }
    }
  };

  return (
    <PlaybackProvider
      value={{
        preferences,
        getProgress: (videoId) => watchProgress[videoId],
        onEnded: handleVideoEnded,
        onProgress: handleWatchProgress,
        hasActivePass,
        isLocked: (video) => isItemLocked(video),
        onRequireUnlock: (video) => openPaywallForVideo(video),
        onSelectVideo: openVideo,
        onOpenSettings: () => {
          closeVideo();
          handleNavigate(ViewState.SETTINGS, 'general');
        },
      }}
    >
      <div className="flex h-screen bg-zinc-950 text-white font-sans selection:bg-red-500 selection:text-white">
        {showLogin && !isAuthenticated && (
          <SectionErrorBoundary label="sign-in dialog" onReset={() => setShowLogin(false)}>
            <Suspense fallback={<LoadingPanel label={t('common.loading')} />}>
              <AuthModal
                onSuccess={(user) => {
                  setCurrentUser(user);
                  setIsAuthenticated(true);
                  setShowLogin(false);
                  if (isAdminUser(user)) {
                    setCurrentView(ViewState.ADMIN);
                    if (window.location.pathname !== '/admin') {
                      window.history.pushState({}, '', '/admin');
                    }
                  } else {
                    setCurrentView(ViewState.HOME);
                  }
                }}
                onCancel={() => {
                  setShowLogin(false);
                  if (window.location.pathname === '/admin' && !isAdmin) {
                    setCurrentView(ViewState.HOME);
                    window.history.pushState({}, '', '/');
                  }
                }}
              />
            </Suspense>
          </SectionErrorBoundary>
        )}

        {showFilmmakerForm && (
          <SectionErrorBoundary label="filmmaker submission" onReset={() => setShowFilmmakerForm(false)}>
            <Suspense fallback={<LoadingPanel label={t('common.loading')} />}>
              <FilmmakerSubmissionModal onClose={() => setShowFilmmakerForm(false)} />
            </Suspense>
          </SectionErrorBoundary>
        )}

        {contactModal.open && (
          <SectionErrorBoundary label="contact form" onReset={() => setContactModal({ open: false })}>
            <Suspense fallback={<LoadingPanel label={t('common.loading')} />}>
              <ContactModal
                onClose={() => setContactModal({ open: false })}
                initialTopic={contactModal.topic}
                initialSubject={contactModal.subject}
                initialMessage={contactModal.message}
                source={contactModal.source}
              />
            </Suspense>
          </SectionErrorBoundary>
        )}

        {(paywallVideo || showBuyPassModal) && (
          <SectionErrorBoundary
            label="checkout"
            onReset={() => {
              setPaywallVideo(null);
              setShowBuyPassModal(false);
            }}
          >
            <Suspense fallback={<LoadingPanel label={t('common.loading')} />}>
              <PaywallModal
                video={paywallVideo}
                seriesEpisodeCount={paywallVideo ? getSeriesEpisodeCount(paywallVideo) : undefined}
                initialPlan={paywallInitialPlan}
                onSuccess={() => {
                  let storedTargetId: string | null = null;
                  try {
                    storedTargetId =
                      sessionStorage.getItem('tubetv_paywall_target_video_id') ||
                      localStorage.getItem('tubetv_last_watched_video_id');
                  } catch { }
                  const returnId = paywallVideo?.id || storedTargetId;
                  const target = paywallVideo || (returnId ? videos.find((v) => v.id === returnId) : null);
                  setPaywallVideo(null);
                  setPaywallInitialPlan(undefined);
                  setShowBuyPassModal(false);
                  const latestUnlockedIds = getRewardUnlockedVideoIds();
                  setRewardUnlockedIds(latestUnlockedIds);
                  const hasPassNow = Boolean(getStoredPass());
                  if (hasPassNow) {
                    setHasActivePass(true);
                  }
                  if (target) {
                    setIsVideoFinished(false);
                    setModalAutoPlay(true);
                    window.history.pushState({}, '', videoPath(target.id));
                    setActiveHeroVideo(target);
                    try {
                      sessionStorage.removeItem('tubetv_paywall_target_video_id');
                    } catch { }
                  } else if (returnId) {
                    setPendingResumeVideoId(returnId);
                  }
                  void refreshAccessState().then(() => {
                    setRewardUnlockedIds(getRewardUnlockedVideoIds());
                    if (getStoredPass()) {
                      setHasActivePass(true);
                    }
                    if (target) {
                      setIsVideoFinished(false);
                      setModalAutoPlay(true);
                      setActiveHeroVideo(target);
                    }
                  });
                }}
                onClose={() => {
                  setPaywallVideo(null);
                  setPaywallInitialPlan(undefined);
                  setShowBuyPassModal(false);
                }}
              />
            </Suspense>
          </SectionErrorBoundary>
        )}

        {activeHeroVideo && (() => {
          const microMode = isMicroDrama(activeHeroVideo);
          const microEpisodes = microMode
            ? (() => {
              const key = seriesKey(activeHeroVideo);
              const list = key
                ? ratingFilteredVideos.filter((video) => seriesKey(video) === key).sort(compareEpisodes)
                : [activeHeroVideo];
              return list.length > 0 ? list : [activeHeroVideo];
            })()
            : [];
          const playerNode = (
            <VideoCard
              key={`modal-player:${replayNonce}`}
              video={activeHeroVideo}
              autoPlay={modalAutoPlay}
              playerOnly
              onPlay={() => setModalAutoPlay(true)}
              onEnded={handleVideoEnded}
              isLocked={(v) => isItemLocked(v)}
              nextEpisode={nextEpisode(ratingFilteredVideos, activeHeroVideo.id)}
              onNextEpisode={() => {
                const next = nextEpisode(ratingFilteredVideos, activeHeroVideo.id);
                if (next) {
                  if (isItemLocked(next)) {
                    openPaywallForVideo(next);
                  } else {
                    trackEvent('episode_next', {
                      fromVideoId: activeHeroVideo.id,
                      toVideoId: next.id,
                      automatic: false,
                    });
                    openVideo(next, { autoPlay: true, strictEpisode: true });
                  }
                }
              }}
            />
          );

          return (
            <div
              ref={playerDialogRef}
              role="dialog"
              aria-modal="true"
              aria-label={`Playing ${activeHeroVideo.title}`}
              className={`fixed inset-0 z-[100] flex items-center justify-center bg-black/95 ${microMode ? 'p-0 lg:p-8' : 'p-2 sm:p-4 md:p-8'
                }`}
              onClick={closeVideo}
            >
              {microMode ? (
                <MicroDramaPlayerLayout
                  activeVideo={activeHeroVideo}
                  episodes={microEpisodes}
                  hasActivePass={hasActivePass}
                  isWatchLater={watchLater.includes(activeHeroVideo.id)}
                  modalAutoPlay={modalAutoPlay}
                  language={language}
                  isLocked={(v) => isItemLocked(v)}
                  onSelectEpisode={(ep) => {
                    if (isItemLocked(ep)) {
                      openPaywallForVideo(ep);
                    } else {
                      openVideo(ep, { autoPlay: true, strictEpisode: true });
                    }
                  }}
                  onStartPlayback={() => setModalAutoPlay(true)}
                  onToggleWatchLater={toggleWatchLater}
                  onShare={handleWhatsAppShareCurrentVideo}
                  onOpenTrailer={(url) =>
                    setActiveTrailer({ url, title: activeHeroVideo.seriesTitle || activeHeroVideo.title })
                  }
                  onClose={closeVideo}
                  showEndedRecommendations={isVideoFinished && !paywallVideo && !showLogin && !activeTrailer}
                  recommendedVideos={microEndedRecommendations}
                  onSelectRecommended={(rec) => openVideo(rec)}
                  onReplay={() => {
                    setIsVideoFinished(false);
                    setModalAutoPlay(true);
                    setReplayNonce((n) => n + 1);
                  }}
                  playerSlot={<Suspense fallback={<LoadingPanel label={t('common.loading')} />}>{playerNode}</Suspense>}
                />
              ) : (
                <div
                  className="cinema-player relative w-full max-h-[94dvh] overflow-y-auto max-w-5xl"
                  onClick={(event) => event.stopPropagation()}
                >
                  <div className="cinema-player-header">
                    <button type="button" aria-label={t('player.backToBrowsing')} onClick={closeVideo}>
                      ←
                    </button>
                    <span className="cinema-logo">
                      <TubeTVLogo iconSize={24} />
                    </span>
                    <div className="flex items-center gap-1.5 sm:gap-2 mr-9">
                      <button
                        type="button"
                        onClick={() => handleWhatsAppShareCurrentVideo(activeHeroVideo)}
                        title={language === 'sw' ? 'Shiriki kwenye WhatsApp' : 'Share on WhatsApp'}
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-950/60 px-2.5 py-1 text-[11px] sm:px-3 sm:text-xs font-bold text-emerald-300 hover:border-emerald-400 hover:text-emerald-200 transition-all active:scale-95 cursor-pointer"
                      >
                        <Share2 size={12} />
                        <span>WhatsApp</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleShareCurrentVideo(activeHeroVideo)}
                        title={language === 'sw' ? 'Shiriki kipindi hiki' : 'Share this video'}
                        className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-900/90 px-2.5 py-1 text-[11px] sm:px-3 sm:text-xs font-bold text-zinc-200 hover:border-zinc-500 hover:text-white transition-all active:scale-95 cursor-pointer"
                      >
                        {playerShareCopied ? <Check size={12} className="text-emerald-400" /> : <Share2 size={12} />}
                        <span>{playerShareCopied ? (language === 'sw' ? 'Imenakiliwa!' : 'Copied!') : (language === 'sw' ? 'Shiriki' : 'Share')}</span>
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Close player"
                    onClick={closeVideo}
                    className="absolute top-3 right-3 z-50 rounded-full p-2 text-white hover:bg-zinc-700"
                  >
                    <X className="h-5 w-5" />
                  </button>
                  <Suspense fallback={<LoadingPanel label={t('common.loading')} />}>
                    {playerNode}
                    {isVideoFinished && !nextEpisode(ratingFilteredVideos, activeHeroVideo.id) && (
                      <div className="bg-gradient-to-r from-red-950/80 via-zinc-900 to-zinc-950 border-b border-red-500/40 p-4 flex flex-col sm:flex-row items-center justify-between gap-3 animate-in fade-in duration-300">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-red-400 bg-red-950/80 border border-red-500/30 px-2 py-0.5 rounded">
                            {t('player.storyFinished')}
                          </span>
                          <p className="mt-1 text-sm font-semibold text-white">
                            {t('player.finishedWatching', { title: activeHeroVideo.seriesTitle || activeHeroVideo.title })}
                          </p>
                          <p className="text-xs text-zinc-400">{t('player.finishedHint')}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              handleWatchProgress(activeHeroVideo.id, {
                                positionSeconds: 0,
                                durationSeconds: watchProgress[activeHeroVideo.id]?.durationSeconds || 0,
                                completed: false,
                              });
                              setIsVideoFinished(false);
                              setReplayNonce((n) => n + 1);
                            }}
                            className="cinema-secondary text-xs py-1.5 px-3"
                          >
                            ↺ {t('player.replay')}
                          </button>
                          {playerRecommendations[0] && (
                            <button
                              type="button"
                              onClick={() => openVideo(playerRecommendations[0])}
                              className="cinema-primary text-xs py-1.5 px-3.5 whitespace-nowrap"
                            >
                              ▶ {t('player.watchNext')}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    <div className="cinema-player-info bg-zinc-950 p-5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                        <span className="rounded border border-zinc-700 px-2 py-1">
                          {activeHeroVideo.contentRating || 'UNRATED'}
                        </span>
                        <span>{activeHeroVideo.category}</span>
                        <span>{activeHeroVideo.author}</span>
                      </div>
                      <h1 className="mt-3 text-xl font-bold">{activeHeroVideo.seriesTitle || activeHeroVideo.title}</h1>
                      {seriesKey(activeHeroVideo) && (
                        <p className="mt-1 text-sm text-zinc-300">
                          Season {activeHeroVideo.season || 1} · Episode {activeHeroVideo.episode || 1}
                        </p>
                      )}
                      {(activeHeroVideo.episodeSynopsis || activeHeroVideo.description) && (
                        <p className="mt-2 text-sm leading-6 text-zinc-300">
                          {activeHeroVideo.episodeSynopsis || activeHeroVideo.description}
                        </p>
                      )}
                      <div className="mt-4 flex flex-wrap items-center gap-2.5">
                        {(!modalAutoPlay || isItemLocked(activeHeroVideo)) && (
                          <button
                            type="button"
                            className="cinema-primary w-full sm:w-auto px-6 py-2.5 font-bold flex items-center justify-center gap-2 cursor-pointer"
                            onClick={() => {
                              if (isItemLocked(activeHeroVideo)) {
                                openPaywallForVideo(activeHeroVideo);
                              } else {
                                setModalAutoPlay(true);
                              }
                            }}
                          >
                            {isItemLocked(activeHeroVideo) ? (
                              <Lock size={16} />
                            ) : (
                              <Play size={16} fill="currentColor" />
                            )}
                            <span>
                              {isItemLocked(activeHeroVideo)
                                ? regionalPassCopy.unlockCta
                                : seriesKey(activeHeroVideo)
                                  ? t('home.watchEpisode')
                                  : t('home.watchMovie')}
                            </span>
                          </button>
                        )}
                        {(activeHeroVideo.seriesTrailerUrl || activeHeroVideo.trailerUrl) && (
                          <button
                            type="button"
                            className="cinema-secondary w-full sm:w-auto px-5 py-2.5 font-bold flex items-center justify-center gap-2 cursor-pointer"
                            onClick={() =>
                              setActiveTrailer({
                                url: (activeHeroVideo.seriesTrailerUrl || activeHeroVideo.trailerUrl)!,
                                title: activeHeroVideo.seriesTitle || activeHeroVideo.title,
                              })
                            }
                          >
                            <Play size={15} />
                            <span>{language === 'sw' ? 'Tazama Trela' : 'Watch Trailer'}</span>
                          </button>
                        )}
                      </div>
                      {nextEpisode(ratingFilteredVideos, activeHeroVideo.id) && (
                        <button
                          type="button"
                          className="cinema-primary mt-4 w-full"
                          onClick={() => {
                            const next = nextEpisode(ratingFilteredVideos, activeHeroVideo.id);
                            if (next) {
                              if (isItemLocked(next)) {
                                openPaywallForVideo(next);
                              } else {
                                trackEvent('episode_next', {
                                  fromVideoId: activeHeroVideo.id,
                                  toVideoId: next.id,
                                  automatic: false,
                                });
                                openVideo(next);
                              }
                            }
                          }}
                        >
                          ▶ {t('player.nextEpisode')}{' '}
                          {isItemLocked(nextEpisode(ratingFilteredVideos, activeHeroVideo.id)!) ? '🔒' : ''}
                        </button>
                      )}
                      <div className="mt-4">
                        <PushNotificationPrompt inline seriesTitle={activeHeroVideo.seriesTitle} />
                      </div>
                      {activeHeroVideo.transcript && (
                        <details className="mt-4 border-t border-zinc-800 pt-4">
                          <summary className="cursor-pointer font-medium">{t('player.transcript')}</summary>
                          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-zinc-300">
                            {activeHeroVideo.transcript}
                          </p>
                        </details>
                      )}
                    </div>
                    {seriesKey(activeHeroVideo) && (() => {
                      const allSeriesEpisodes = ratingFilteredVideos
                        .filter((video) => seriesKey(video) === seriesKey(activeHeroVideo))
                        .sort(compareEpisodes);
                      const firstEp = allSeriesEpisodes[0];
                      const PAGE_SIZE = 20;
                      const pageCount = Math.ceil(allSeriesEpisodes.length / PAGE_SIZE);
                      const safeStart = episodeRangeStart < allSeriesEpisodes.length ? episodeRangeStart : 0;
                      const visibleEpisodes =
                        allSeriesEpisodes.length > PAGE_SIZE
                          ? allSeriesEpisodes.slice(safeStart, safeStart + PAGE_SIZE)
                          : allSeriesEpisodes;
                      const upcomingSlots = buildComingSoonSchedule(allSeriesEpisodes, 60);

                      return (
                        <div className="bg-zinc-950 border-t border-zinc-800/80 p-5 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h3 className="text-sm font-black text-white">
                                {t('player.episodes')} ({allSeriesEpisodes.length})
                              </h3>
                              {activeHeroVideo.seriesSynopsis && (
                                <p className="text-xs text-zinc-400 mt-0.5 line-clamp-2">{activeHeroVideo.seriesSynopsis}</p>
                              )}
                            </div>
                            {firstEp && firstEp.id !== activeHeroVideo.id && (
                              <button
                                type="button"
                                onClick={() => openVideo(firstEp)}
                                className="rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-3 py-1.5 text-xs font-bold text-white transition-colors"
                              >
                                All / From Ep {firstEp.episode || 1}
                              </button>
                            )}
                          </div>

                          {pageCount > 1 && (
                            <div className="flex flex-wrap gap-1.5">
                              {Array.from({ length: pageCount }).map((_, idx) => {
                                const start = idx * PAGE_SIZE;
                                const end = Math.min(start + PAGE_SIZE, allSeriesEpisodes.length);
                                const activeRange = safeStart === start;
                                return (
                                  <button
                                    key={start}
                                    type="button"
                                    onClick={() => setEpisodeRangeStart(start)}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${activeRange
                                        ? 'bg-red-600 text-white border-red-500'
                                        : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                                      }`}
                                  >
                                    Ep {start + 1}–{end}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
                            {visibleEpisodes.map((video) => {
                              const locked = isItemLocked(video);
                              const isCurrent = video.id === activeHeroVideo.id;
                              const isNew = isNewEpisode(video);
                              return (
                                <button
                                  type="button"
                                  key={video.id}
                                  aria-current={isCurrent ? 'true' : undefined}
                                  onClick={() => openVideo(video)}
                                  className={`shrink-0 flex flex-col items-start rounded-xl border px-3 py-2 text-left transition-all min-w-[118px] max-w-[150px] ${isCurrent
                                      ? 'bg-red-600/20 border-red-500 text-white'
                                      : 'bg-zinc-900/80 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                                    }`}
                                >
                                  <div className="flex items-center justify-between w-full gap-1">
                                    <span className="text-xs font-black">
                                      Ep {video.episode || 1}
                                    </span>
                                    <span className="flex items-center gap-1">
                                      {isNew && (
                                        <span className="rounded bg-emerald-500/20 border border-emerald-500/40 px-1 py-0.2 text-[9px] font-extrabold text-emerald-300">
                                          NEW
                                        </span>
                                      )}
                                      {locked && <span className="text-[10px] text-amber-400">🔒</span>}
                                    </span>
                                  </div>
                                  <span className="mt-1 text-[11px] text-zinc-400 line-clamp-1 w-full">
                                    {video.title}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          {upcomingSlots.length > 0 && (
                            <details className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-3">
                              <summary className="cursor-pointer text-xs font-bold text-zinc-300 flex items-center justify-between">
                                <span>Coming Soon · Next {upcomingSlots.length} Episodes Schedule</span>
                                <span className="text-[11px] text-amber-300 font-semibold">View dates</span>
                              </summary>
                              <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2 max-h-52 overflow-y-auto pr-1">
                                {upcomingSlots.map((slot) => (
                                  <div
                                    key={`${slot.season}-${slot.episode}`}
                                    className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 py-2 text-left"
                                  >
                                    <div className="text-[11px] font-bold text-white">Ep {slot.episode}</div>
                                    <div className="text-[10px] text-zinc-400 mt-0.5">{slot.releaseDate}</div>
                                  </div>
                                ))}
                              </div>
                            </details>
                          )}
                        </div>
                      );
                    })()}

                    {playerRecommendations.length > 0 && (
                      <div className="cinema-player-recommended bg-zinc-950 p-5 border-t border-zinc-800/80">
                        <div className="flex items-center justify-between mb-3">
                          <h3 className="text-sm font-bold text-white flex items-center gap-2">
                            <span className="text-red-500">★</span> {t('player.recommended')}
                          </h3>
                          <span className="text-xs text-zinc-500">{t('player.moreLikeThis')}</span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                          {playerRecommendations.slice(0, 4).map((rec) => {
                            const recLocked = isItemLocked(rec);
                            return (
                              <button
                                type="button"
                                key={rec.id}
                                onClick={() => openVideo(rec, { autoPlay: false })}
                                onDoubleClick={() => openVideo(rec, { autoPlay: true })}
                                className="group flex flex-col text-left overflow-hidden rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-700 transition"
                              >
                                <div className="aspect-video w-full relative overflow-hidden bg-zinc-800">
                                  <CatalogueArtwork
                                    src={rec.thumbnail}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                  />
                                  <span className="absolute bottom-1 right-1 bg-black/80 px-1.5 py-0.5 rounded text-[10px] text-zinc-300 font-mono">
                                    {rec.duration}
                                  </span>
                                </div>
                                <div className="p-2 flex flex-col gap-0.5">
                                  <span className="text-xs font-semibold text-white line-clamp-1 group-hover:text-red-400 transition-colors">
                                    {rec.seriesTitle || rec.title}
                                  </span>
                                  <div className="flex items-center gap-1 text-[10px] text-zinc-400">
                                    <span>{rec.genre || rec.category}</span>
                                    <span>·</span>
                                    <span className="truncate">{rec.author}</span>
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </Suspense>
                </div>
              )}
            </div>
          );
        })()}

        {activeTrailer && (
          <TrailerModal
            url={activeTrailer.url}
            title={activeTrailer.title}
            onClose={() => setActiveTrailer(null)}
            onWatchFull={
              activeTrailer.video
                ? () => {
                  const target = activeTrailer.video!;
                  setActiveTrailer(null);
                  openVideo(target, { autoPlay: true });
                }
                : undefined
            }
          />
        )}

        <div
          className={`cinema-shell flex-1 flex flex-col h-screen overflow-hidden relative ${currentView === ViewState.SHORTS ? 'shorts-shell' : ''
            }`}
        >
          <CinemaNavigation
            view={currentView}
            subcategory={activeSubCategory}
            landingMode={landingMode}
            items={translatedNavItems}
            authenticated={isAuthenticated}
            admin={isAdmin}
            search={searchQuery}
            onSearch={handleSearch}
            navigate={handleNavigate}
            onSwitchLandingMode={switchLandingMode}
            login={() => setShowLogin(true)}
            logout={handleLogout}
            onOpenBuyPass={() => setShowBuyPassModal(true)}
            onOpenCreators={openCreatorsPage}
            onOpenContact={() => openContactModal({ topic: 'general', source: 'nav_drawer' })}
          />

          {deviceSwitchedNotice && (
            <div
              role="status"
              className="bg-amber-950/90 border-b border-amber-500/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100 z-40"
            >
              <div className="flex items-center gap-2">
                <Smartphone size={15} className="text-amber-400 shrink-0" />
                <span>
                  Your TubeTV pass was switched to another device (1 active screen at a time).
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={reclaimingPass}
                  onClick={() => void handleReclaimPassOnThisDevice()}
                  className="rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 px-3 py-1 font-bold text-black transition-colors"
                >
                  {reclaimingPass ? 'Switching...' : 'Switch back to this device'}
                </button>
                <button
                  type="button"
                  aria-label="Dismiss device notice"
                  onClick={() => setDeviceSwitchedNotice(null)}
                  className="text-amber-300 hover:text-white p-1"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}

          {expiringSoonMinutes !== null && !dismissedExpiryNotice && (
            <div
              role="status"
              className="bg-emerald-950/90 border-b border-emerald-500/40 px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-100 z-40"
            >
              <div className="flex items-center gap-2">
                <Clock size={14} className="text-emerald-400 shrink-0" />
                <span>
                  Your TubeTV Pass expires in <strong>{expiringSoonMinutes}m</strong>. Top up anytime so your episode isn&apos;t interrupted.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = activeHeroVideo || ratingFilteredVideos[0];
                    if (target) openPaywallForVideo(target);
                  }}
                  className="rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1 font-bold text-black transition-colors"
                >
                  Top Up Pass
                </button>
                <button
                  type="button"
                  aria-label="Dismiss pass expiry notice"
                  onClick={() => setDismissedExpiryNotice(true)}
                  className="text-emerald-300 hover:text-white p-1"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}

          <main
            ref={mainRef}
            className={`flex-1 relative bg-zinc-950 no-scrollbar ${currentView === ViewState.FOR_YOU
                ? 'overflow-hidden pb-[58px] md:pb-0'
                : 'overflow-y-auto overflow-x-hidden'
              } ${currentView === ViewState.HOME && !searchQuery ? 'landing-main' : ''
              } ${currentView === ViewState.SHORTS
                ? 'shorts-main'
                : currentView === ViewState.FOR_YOU
                  ? ''
                  : 'pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-8'
              }`}
          >
            <SectionErrorBoundary label="this view" onReset={() => handleNavigate(ViewState.HOME)}>
              <Suspense fallback={<LoadingPanel label={t('common.loading')} />}>
                {renderContent()}
                {(currentView === ViewState.HOME ||
                  currentView === ViewState.ORIGINALS ||
                  currentView === ViewState.MICRO_DRAMAS ||
                  currentView === ViewState.GENRES ||
                  [
                    ViewState.SCHOOL_FLIX,
                    ViewState.EDUCATION,
                    ViewState.FARMERS,
                    ViewState.FAITH,
                    ViewState.KIDS,
                    ViewState.DIASPORA,
                    ViewState.LIVE,
                    ViewState.WATCH_LATER,
                  ].includes(currentView as ViewState) ||
                  navItems.some((item) => item.id === currentView && item.isCustom)) && (
                    <LandingFooter
                      navigate={handleNavigate}
                      onOpenCreators={openCreatorsPage}
                      onOpenContact={() => openContactModal({ topic: 'general', source: 'footer' })}
                    />
                  )}
              </Suspense>
            </SectionErrorBoundary>
          </main>

          {/* DramaBox-Style Mobile Bottom Tab Bar: For You | Discover | My List | Pass */}
          <nav
            aria-label="Mobile navigation"
            className={`tubetv-mobile-tabbar md:hidden fixed bottom-0 left-0 right-0 bg-zinc-950/95 backdrop-blur-md border-t border-zinc-800/90 flex justify-around items-center px-2 py-2 z-50 pb-[max(0.5rem,env(safe-area-inset-bottom))] ${currentView === ViewState.SHORTS ? 'shorts-hidden-mobile' : ''
              }`}
          >
            <button
              type="button"
              onClick={() => handleNavigate(ViewState.FOR_YOU)}
              aria-current={currentView === ViewState.FOR_YOU ? 'page' : undefined}
              className={`flex flex-col items-center gap-0.5 px-2 py-0.5 rounded-lg transition-colors ${currentView === ViewState.FOR_YOU ? 'text-red-500' : 'text-zinc-400 hover:text-zinc-200'
                }`}
            >
              <Flame size={20} fill={currentView === ViewState.FOR_YOU ? 'currentColor' : 'none'} />
              <span className="text-[10px] font-bold">{language === 'sw' ? 'Kwako' : 'For You'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleNavigate(ViewState.HOME)}
              aria-current={currentView === ViewState.HOME || currentView === ViewState.MICRO_DRAMAS ? 'page' : undefined}
              className={`flex flex-col items-center gap-0.5 px-2 py-0.5 rounded-lg transition-colors ${currentView === ViewState.HOME || currentView === ViewState.MICRO_DRAMAS
                  ? 'text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
                }`}
            >
              <Home size={20} />
              <span className="text-[10px] font-bold">{t('nav.discover')}</span>
            </button>
            <button
              type="button"
              onClick={() => handleNavigate(ViewState.WATCH_LATER)}
              aria-current={currentView === ViewState.WATCH_LATER ? 'page' : undefined}
              className={`flex flex-col items-center gap-0.5 px-2 py-0.5 rounded-lg transition-colors ${currentView === ViewState.WATCH_LATER ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
            >
              <Bookmark size={20} fill={currentView === ViewState.WATCH_LATER ? 'currentColor' : 'none'} />
              <span className="text-[10px] font-bold">{t('nav.myList')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!hasActivePass) {
                  setShowBuyPassModal(true);
                } else {
                  handleNavigate(ViewState.SETTINGS, 'pass');
                }
              }}
              aria-current={currentView === ViewState.SETTINGS ? 'page' : undefined}
              className={`relative flex flex-col items-center gap-0.5 px-2 py-0.5 rounded-lg transition-colors ${hasActivePass ? 'text-emerald-400' : 'text-amber-400'
                }`}
            >
              <Ticket size={20} />
              <span className="text-[10px] font-extrabold">
                {hasActivePass ? (language === 'sw' ? 'Pasi ✓' : 'Pass ✓') : regionalPassCopy.entryPrice}
              </span>
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => handleNavigate(ViewState.ANALYTICS)}
                className={`flex flex-col items-center gap-0.5 px-2 py-0.5 rounded-lg transition-colors ${currentView === ViewState.ANALYTICS ? 'text-white' : 'text-zinc-400'
                  }`}
              >
                <BarChart2 size={20} />
                <span className="text-[10px] font-bold">{t('nav.studioShort')}</span>
              </button>
            )}
          </nav>

          {/* Smart PWA Install Banner */}
          <PWAInstallBanner />

          {/* Ask Tube — 24/7 Multimodal Viewer & Creator Assistant (hidden on Admin, For You & Shorts to keep full-screen action rails unobstructed) */}
          {currentView !== ViewState.ADMIN &&
            currentView !== ViewState.FOR_YOU &&
            currentView !== ViewState.SHORTS && (
              <Suspense fallback={null}>
                <AskTubeWidget onNavigateAction={handleAskTubeAction} />
              </Suspense>
            )}
        </div>
      </div>
    </PlaybackProvider>
  );
};

export default App;
