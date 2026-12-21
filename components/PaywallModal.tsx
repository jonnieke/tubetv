import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Smartphone,
  CheckCircle2,
  Loader2,
  Sparkles,
  ShieldCheck,
  Lock,
  KeyRound,
  CreditCard,
  ExternalLink,
  Laptop,
  LogOut,
  ChevronDown,
  ChevronUp,
  Globe,
  Clock,
  PlayCircle,
  Share2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type Hls from 'hls.js';
import { Video } from '../types';
import { isMicroDrama, seriesKey } from '../lib/series';
import { loadHls } from '../lib/hlsLoader';
import {
  AD_UNLOCK_DURATION_SECONDS,
  attachRewardUnlockToken,
  getSeriesUnlockStatus,
  grantAdUnlock,
  grantShareUnlock,
} from '../lib/unlockRewards';
import {
  claimServerRewardUnlock,
  completeSponsorAdSession,
  fetchActiveSponsorAds,
  startSponsorAdSession,
  type SponsorAd,
} from '../lib/sponsorAds';
import {
  canCheckInToday,
  claimDailyCheckIn,
  getBingeStreakState,
  spendBonusCreditToUnlock,
} from '../lib/bingeStreak';
import { getActiveSponsor } from '../lib/sponsors';
import {
  SUBSCRIPTION_PLANS,
  SubscriptionPlanCode,
  REGIONAL_PRICING,
  RegionCode,
  detectDefaultRegion,
  savePreferredRegion,
  saveRememberedPhone,
  startMpesaPayment,
  fetchPaymentStatus,
  restoreMpesaPass,
  startPaystackPayment,
  fetchPaystackStatus,
  restorePaystackPass,
  restorePassByPhone,
  getOrCreateDeviceId,
  getStoredPass,
  getRememberedPhone,
  type StoredPass,
} from '../lib/subscriptions';
import { trackEvent } from '../lib/analytics';
import { useLanguage } from '../contexts/LanguageContext';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

interface PaywallModalProps {
  video?: Video | null;
  seriesEpisodeCount?: number;
  initialPlan?: SubscriptionPlanCode;
  onSuccess: () => void;
  onClose: () => void;
}

declare global {
  interface Window {
    PaystackPop?: {
      setup: (options: {
        key: string;
        email?: string;
        amount?: number;
        currency?: string;
        ref?: string;
        reference?: string;
        access_code: string;
        channels?: string[];
        callback?: (response: { reference: string }) => void;
        onClose?: () => void;
      }) => { openIframe: () => void };
    };
  }
}

function loadPaystackInline(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.PaystackPop && typeof window.PaystackPop.setup === 'function') {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const existing = document.getElementById('paystack-inline-js');
    if (existing) {
      existing.addEventListener('load', () => resolve(true), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.id = 'paystack-inline-js';
    script.src = 'https://js.paystack.co/v1/inline.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

const TIER_RANKS: Record<string, number> = {
  daily: 1,
  weekly: 2,
  monthly: 3,
};

function formatMpesaFailureMessage(raw?: string): string {
  const msg = (raw || '').trim();
  const lower = msg.toLowerCase();
  if (lower.includes('no response from user') || lower.includes('ds timeout') || lower.includes('cannot be reached')) {
    return 'The M-Pesa prompt timed out before PIN entry. Unlock your phone, keep it on screen, and tap Pay again.';
  }
  if (lower.includes('cancelled by user') || lower.includes('canceled by user')) {
    return 'M-Pesa prompt was cancelled. Tap Pay again whenever you are ready.';
  }
  if (lower.includes('insufficient')) {
    return 'Insufficient M-Pesa balance for this pass. Top up M-Pesa or switch to Card / Apple Pay.';
  }
  return msg || 'M-Pesa payment was cancelled or declined. You were not charged.';
}

export const PaywallModal: React.FC<PaywallModalProps> = ({
  video,
  seriesEpisodeCount,
  initialPlan,
  onSuccess,
  onClose,
}) => {
  const { language, t } = useLanguage();
  const [activePass, setActivePass] = useState<StoredPass | null>(() => getStoredPass());
  const [isAutoCheckingPhone, setIsAutoCheckingPhone] = useState(false);
  const [mode, setMode] = useState<'buy' | 'restore'>('buy');
  const [regionCode, setRegionCode] = useState<RegionCode>(() => detectDefaultRegion());
  const [paymentMethod, setPaymentMethod] = useState<'paystack' | 'mpesa'>(() =>
    REGIONAL_PRICING[detectDefaultRegion()]?.supportsMpesaStk ? 'mpesa' : 'paystack'
  );
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlanCode>(() => initialPlan || 'weekly');
  const [phone, setPhone] = useState(() => {
    try {
      return localStorage.getItem('tubetv_user_phone') || localStorage.getItem('tubetv_saved_phone') || '';
    } catch {
      return '';
    }
  });
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem('tubetv_user_email') || '';
    } catch {
      return '';
    }
  });
  const [receipt, setReceipt] = useState('');
  const [giftMode, setGiftMode] = useState(false);
  const [giftPhone, setGiftPhone] = useState('');
  const [giftDeliveredPhone, setGiftDeliveredPhone] = useState('');
  const [autoRenewWithMpesa, setAutoRenewWithMpesa] = useState(false);
  const [status, setStatus] = useState<'idle' | 'sending' | 'prompt_sent' | 'restoring' | 'completed' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [paystackAuthUrl, setPaystackAuthUrl] = useState('');
  const [paystackRef, setPaystackRef] = useState('');
  const [verifyingCardNow, setVerifyingCardNow] = useState(false);
  const [cardVerifyHint, setCardVerifyHint] = useState('');
  const paystackSessionRef = useRef<{ reference: string; checkoutToken: string; id: string } | null>(null);
  const verifyInFlightRef = useRef(false);
  const [deviceConflict, setDeviceConflict] = useState(false);
  const [restoreExpiredInfo, setRestoreExpiredInfo] = useState<{ tier?: string; phone?: string } | null>(null);
  const [showAdvancedRef, setShowAdvancedRef] = useState(false);
  const currentSeriesId = video ? seriesKey(video) || video.id : undefined;
  const [unlockStatus, setUnlockStatus] = useState(() =>
    getSeriesUnlockStatus(currentSeriesId, seriesEpisodeCount),
  );
  const [adCountdown, setAdCountdown] = useState<number | null>(null);
  const [adStepIndex, setAdStepIndex] = useState<number>(1);
  const [adStepsTotal, setAdStepsTotal] = useState<number>(1);
  const [activeSponsorAd, setActiveSponsorAd] = useState<SponsorAd | null>(null);
  const [adPool, setAdPool] = useState<SponsorAd[]>([]);
  const [adPoolLoaded, setAdPoolLoaded] = useState<boolean>(false);
  const [adMuted, setAdMuted] = useState<boolean>(false);
  const [adPausedHidden, setAdPausedHidden] = useState<boolean>(false);
  const [streakState, setStreakState] = useState(() => getBingeStreakState());
  const [streakCheckInAvailable, setStreakCheckInAvailable] = useState(() => canCheckInToday());
  const adTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const adVideoRef = useRef<HTMLVideoElement | null>(null);
  const adHlsRef = useRef<Hls | null>(null);
  const adSessionIdRef = useRef<string | null>(null);

  const remainingAdUnlocks = unlockStatus.remainingAdUnlocks;
  const remainingShareUnlocks = unlockStatus.remainingShares;
  const nextAdCost = unlockStatus.nextAdCost;

  useEffect(() => {
    setUnlockStatus(getSeriesUnlockStatus(currentSeriesId, seriesEpisodeCount));
  }, [currentSeriesId, seriesEpisodeCount, video?.id]);

  useEffect(() => {
    let mounted = true;
    setAdPoolLoaded(false);
    void fetchActiveSponsorAds(currentSeriesId).then((ads) => {
      if (mounted) {
        setAdPool(ads);
        setAdPoolLoaded(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, [currentSeriesId]);

  const dialogRef = useRef<HTMLDivElement>(null);
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const completeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isMicro = Boolean(
    video && (isMicroDrama(video) || video.category === 'Micro Dramas' || video.seriesFormat === 'micro-drama')
  );
  const showTitle = video ? (video.seriesTitle || video.title) : 'TubeTV Unlimited Pass';
  const episodeNumber = video?.episode || 1;
  const isEpisodicCliffhanger =
    isMicro || Boolean(video?.episode && video.episode > (video.freeEpisodes ?? 2));

  const currentTier = (activePass?.tier || '').toLowerCase();
  const currentTierRank = TIER_RANKS[currentTier] || 0;
  const isAlreadyMaxTier = currentTierRank >= 3;

  useEffect(() => {
    if (currentTierRank === 1 && selectedPlan === 'daily') {
      setSelectedPlan('weekly');
    } else if (currentTierRank === 2 && (selectedPlan === 'daily' || selectedPlan === 'weekly')) {
      setSelectedPlan('monthly');
    }
  }, [currentTierRank]);

  useEffect(() => {
    let isMounted = true;
    const local = getStoredPass();
    if (local) {
      setActivePass(local);
      return;
    }

    const cleanPhone = (phone || (typeof window !== 'undefined' ? localStorage.getItem('tubetv_user_phone') : '') || '').trim();
    if (cleanPhone) {
      setIsAutoCheckingPhone(true);
      restorePassByPhone({ phone: cleanPhone, forceSwitch: false })
        .then((res) => {
          if (!isMounted) return;
          if (res.success && res.pass) {
            setActivePass(res.pass);
            if (video?.id) {
              setStatus('completed');
              completeTimerRef.current = setTimeout(() => {
                onSuccess();
              }, 700);
            }
          }
        })
        .catch(() => {})
        .finally(() => {
          if (isMounted) setIsAutoCheckingPhone(false);
        });
    }

    return () => {
      isMounted = false;
    };
  }, []);

  const handlePhoneChange = (val: string) => {
    setPhone(val);
    saveRememberedPhone(val);
    try {
      localStorage.setItem('tubetv_user_phone', val);
    } catch {}

    const clean = validateKenyanPhone(val);
    if (clean && clean.length >= 9) {
      restorePassByPhone({ phone: clean, forceSwitch: false })
        .then((res) => {
          if (res.success && res.pass) {
            setActivePass(res.pass);
            setErrorMessage('');
            if (video?.id) {
              setStatus('completed');
              completeTimerRef.current = setTimeout(() => {
                onSuccess();
              }, 700);
            }
          }
        })
        .catch(() => {});
    }
  };

  const handleRegionChange = (nextRegion: RegionCode) => {
    setRegionCode(nextRegion);
    savePreferredRegion(nextRegion);
    if (!REGIONAL_PRICING[nextRegion].supportsMpesaStk) {
      setPaymentMethod('paystack');
    }
    setErrorMessage('');
  };

  const handleEmailChange = (val: string) => {
    setEmail(val);
    try {
      localStorage.setItem('tubetv_user_email', val);
    } catch {}
  };

  useEffect(() => {
    if (isSupabaseConfigured) {
      supabase.auth.getUser().then(({ data }) => {
        const userEmail = data?.user?.email;
        if (userEmail && !email) {
          setEmail(userEmail);
          try {
            localStorage.setItem('tubetv_user_email', userEmail);
          } catch {}
        }
      }).catch(() => {});
    }
  }, []);

  const clearTimers = () => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
    if (completeTimerRef.current) {
      clearTimeout(completeTimerRef.current);
      completeTimerRef.current = null;
    }
    if (adTimerRef.current) {
      clearInterval(adTimerRef.current);
      adTimerRef.current = null;
    }
    if (adHlsRef.current) {
      adHlsRef.current.destroy();
      adHlsRef.current = null;
    }
  };

  // Attach Bunny HLS / MP4 sponsor video whenever an activeSponsorAd is playing
  useEffect(() => {
    if (!activeSponsorAd?.videoUrl || adCountdown === null) return;
    let cancelled = false;
    const el = adVideoRef.current;
    if (!el) return;

    const streamUrl = activeSponsorAd.videoUrl;
    el.muted = adMuted;

    const attach = async () => {
      if (adHlsRef.current) {
        adHlsRef.current.destroy();
        adHlsRef.current = null;
      }
      if (streamUrl.includes('.m3u8')) {
        if (el.canPlayType('application/vnd.apple.mpegurl')) {
          el.src = streamUrl;
          el.play().catch(() => {
            el.muted = true;
            setAdMuted(true);
            el.play().catch(() => {});
          });
        } else {
          const HlsClass = await loadHls();
          if (cancelled || !adVideoRef.current) return;
          if (HlsClass && HlsClass.isSupported()) {
            const hls = new HlsClass({ enableWorker: true, maxBufferLength: 15 });
            adHlsRef.current = hls;
            hls.loadSource(streamUrl);
            hls.attachMedia(el);
            hls.on(HlsClass.Events.MANIFEST_PARSED, () => {
              if (!cancelled) {
                el.play().catch(() => {
                  el.muted = true;
                  setAdMuted(true);
                  el.play().catch(() => {});
                });
              }
            });
          }
        }
      } else {
        el.src = streamUrl;
        el.play().catch(() => {
          el.muted = true;
          setAdMuted(true);
          el.play().catch(() => {});
        });
      }
    };

    void attach();
    return () => {
      cancelled = true;
      if (adHlsRef.current) {
        adHlsRef.current.destroy();
        adHlsRef.current = null;
      }
      if (el) {
        el.pause();
        el.removeAttribute('src');
      }
    };
  }, [activeSponsorAd?.id, activeSponsorAd?.videoUrl, adStepIndex]);

  useEffect(() => {
    if (adVideoRef.current) {
      adVideoRef.current.muted = adMuted;
    }
  }, [adMuted]);

  const pickAdForStep = (stepNumber: number): SponsorAd | null => {
    if (adPool.length === 0) return null;
    const idx = (Math.floor(Date.now() / 1000) + stepNumber - 1) % adPool.length;
    return adPool[idx] || adPool[0];
  };

  const runAdStep = (stepNumber: number, totalSteps: number) => {
    if (!video?.id) return;
    if (adTimerRef.current) {
      clearInterval(adTimerRef.current);
      adTimerRef.current = null;
    }

    const chosenAd = pickAdForStep(stepNumber);
    const stepDuration = chosenAd?.durationSeconds || AD_UNLOCK_DURATION_SECONDS;
    const deviceId = getOrCreateDeviceId();
    setActiveSponsorAd(chosenAd);
    setAdStepIndex(stepNumber);
    setAdStepsTotal(totalSteps);
    setAdCountdown(stepDuration);
    setAdPausedHidden(false);
    adSessionIdRef.current = null;

    void startSponsorAdSession({
      videoId: video.id,
      deviceId,
      adId: chosenAd?.id,
      hostCreator: video.author,
    }).then((session) => {
      if (session?.sessionId) {
        adSessionIdRef.current = session.sessionId;
      }
    });

    adTimerRef.current = setInterval(() => {
      // Non-skippable enforcement: pause countdown while user is tabbed away
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        setAdPausedHidden(true);
        return;
      }
      setAdPausedHidden(false);

      setAdCountdown((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          if (adTimerRef.current) {
            clearInterval(adTimerRef.current);
            adTimerRef.current = null;
          }
          const completedSessionId = adSessionIdRef.current;
          adSessionIdRef.current = null;
          const isFinalStep = stepNumber >= totalSteps;

          if (completedSessionId) {
            void completeSponsorAdSession({
              sessionId: completedSessionId,
              videoId: video.id,
              deviceId,
              grantUnlock: isFinalStep,
            }).then((res) => {
              if (res.ok && res.rewardToken) {
                attachRewardUnlockToken(video.id, res.rewardToken, res.expiresAt);
              }
            });
          }

          // If this extra episode requires 2 non-skippable ads, launch Ad 2 of 2 next!
          if (!isFinalStep) {
            setTimeout(() => runAdStep(stepNumber + 1, totalSteps), 250);
            return stepDuration;
          }

          setActiveSponsorAd(null);
          const result = grantAdUnlock(video.id, currentSeriesId, seriesEpisodeCount);
          setUnlockStatus(getSeriesUnlockStatus(currentSeriesId, seriesEpisodeCount));
          if (result.unlocked) {
            trackEvent('ad_unlock_completed', {
              videoId: video.id,
              episode: episodeNumber,
              adsWatched: totalSteps,
              remainingToday: result.remainingToday,
            });
            setStatus('completed');
          }
          return null;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const handleStartAdUnlock = () => {
    if (!video?.id || adCountdown !== null || remainingAdUnlocks <= 0 || nextAdCost === 0) return;
    if (adPool.length === 0) {
      setSelectedPlan('daily');
      setErrorMessage(
        language === 'sw'
          ? 'Samahani hakuna matangazo leo, fungua vipindi vyote kwa shilingi 10 tu kwa siku.'
          : 'Sorry, no ads today, unlock unlimited shows for only 10 bob daily.',
      );
      return;
    }
    clearTimers();
    setErrorMessage('');
    const totalAdsNeeded = nextAdCost;
    trackEvent('ad_unlock_started', {
      videoId: video.id,
      episode: episodeNumber,
      adsRequired: totalAdsNeeded,
      isMicroDrama: isMicro,
    });
    runAdStep(1, totalAdsNeeded);
  };

  const handleStreakUnlock = async () => {
    if (!video?.id) return;
    setErrorMessage('');
    let currentCredits = streakState.bonusUnlockCredits;
    if (streakCheckInAvailable) {
      const checkIn = claimDailyCheckIn();
      setStreakState(checkIn.state);
      setStreakCheckInAvailable(false);
      currentCredits = checkIn.state.bonusUnlockCredits;
    }
    if (currentCredits <= 0) return;
    const spent = spendBonusCreditToUnlock(video.id);
    setStreakState(spent.state);
    if (spent.unlocked) {
      setStatus('completed');
      const res = await claimServerRewardUnlock({
        videoId: video.id,
        deviceId: getOrCreateDeviceId(),
        source: 'streak',
      });
      if (res.ok && res.rewardToken) {
        attachRewardUnlockToken(video.id, res.rewardToken, res.expiresAt);
      }
      completeTimerRef.current = setTimeout(() => {
        onSuccess();
      }, 350);
    }
  };

  const handleShareToUnlock = async () => {
    if (!video?.id || remainingShareUnlocks <= 0) return;
    setErrorMessage('');

    // 1. Persist the unlock & decrement daily counter IMMEDIATELY before OS switches to WhatsApp
    const result = grantShareUnlock(video.id, currentSeriesId, seriesEpisodeCount);
    setUnlockStatus(getSeriesUnlockStatus(currentSeriesId, seriesEpisodeCount));
    if (!result.unlocked) return;

    void claimServerRewardUnlock({
      videoId: video.id,
      deviceId: getOrCreateDeviceId(),
      source: 'share',
    }).then((res) => {
      if (res.ok && res.rewardToken) {
        attachRewardUnlockToken(video.id, res.rewardToken, res.expiresAt);
      }
    });

    trackEvent('share_unlock_completed', {
      videoId: video.id,
      episode: episodeNumber,
      channel: 'whatsapp',
      remainingToday: result.remainingToday,
    });

    const siteOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://www.tube.co.ke';
    const shareUrl = `${siteOrigin}/watch/${encodeURIComponent(video.id)}?src=wa_unlock&autoplay=1`;
    const shareText =
      language === 'sw'
        ? `🔥 Usikose Kipindi ${episodeNumber} cha "${showTitle}" kwenye TubeTV! Tazama sasa: ${shareUrl}`
        : `🔥 This cliffhanger on "${showTitle}" (Ep ${episodeNumber}) is wild! Watch on TubeTV: ${shareUrl}`;

    // Show the "Unlocked — Tap to Continue Watching" state right away so returning from WhatsApp lands on a clear Resume CTA
    setStatus('completed');

    // 2. Prefer Native OS Share Sheet on mobile so viewer stays in TubeTV when done
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${showTitle} · Ep ${episodeNumber}`,
          text: shareText,
          url: shareUrl,
        });
        onSuccess();
        return;
      } catch {
        // User cancelled or native share unsupported; fall back to WhatsApp deep-link below
      }
    }

    try {
      const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    } catch {
      // Ignore popup blockers; user still sees the Resume Watching button
    }
  };

  useEffect(() => {
    trackEvent('paywall_view', {
      videoId: video?.id || 'pass_direct',
      category: video?.category || 'Pass',
      isMicroDrama: isMicro,
    });
    return () => {
      clearTimers();
    };
  }, [video?.id, video?.category, isMicro]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const firstInput = dialog?.querySelector<HTMLElement>('input, button:not([aria-label="Close paywall"])');
    firstInput?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key === 'Tab' && dialog) {
        const focusable = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose, mode]);

  const validateKenyanPhone = (raw: string): string | null => {
    const cleanPhone = raw.replace(/[\s()-]/g, '');
    if (!/^(?:254|\+254|0)?([17]\d{8})$/.test(cleanPhone)) {
      return null;
    }
    return cleanPhone;
  };

  const validateGlobalPhone = (raw: string): string | null => {
    const ke = validateKenyanPhone(raw);
    if (ke) return ke;
    const digits = raw.replace(/\D/g, '');
    if (digits.length >= 9 && digits.length <= 15) {
      return `+${digits}`;
    }
    return null;
  };

  const activeRegion = REGIONAL_PRICING[regionCode] || REGIONAL_PRICING.KE;
  const activePlan = SUBSCRIPTION_PLANS[selectedPlan];

  const completePaystackSuccess = () => {
    clearTimers();
    try {
      sessionStorage.removeItem('tubetv_pending_paystack_ref');
    } catch {}
    paystackSessionRef.current = null;
    setVerifyingCardNow(false);
    setCardVerifyHint('');
    setErrorMessage('');
    setStatus('completed');
    trackEvent('paywall_completed', {
      videoId: video?.id || 'pass_direct',
      plan: selectedPlan,
      channel: 'paystack',
    });
    if (giftMode && giftPhone.trim()) {
      setGiftDeliveredPhone(giftPhone.trim());
      return;
    }
    completeTimerRef.current = setTimeout(() => {
      onSuccess();
    }, 550);
  };

  const verifyPaystackPaymentNow = async (opts?: { manual?: boolean; fromCallback?: boolean }) => {
    const session = paystackSessionRef.current;
    const ref = session?.reference || paystackRef;
    if (!ref || verifyInFlightRef.current) return;
    verifyInFlightRef.current = true;
    if (opts?.manual || opts?.fromCallback) {
      setVerifyingCardNow(true);
      setCardVerifyHint('');
      setErrorMessage('');
    }
    try {
      if (session) {
        const poll = await fetchPaystackStatus(session.reference, session.checkoutToken, session.id);
        const txStatus = poll.transaction.status;
        if (txStatus === 'succeeded' && poll.pass?.token) {
          completePaystackSuccess();
          return;
        }
        if (txStatus === 'failed') {
          clearTimers();
          setStatus('error');
          setErrorMessage(
            poll.transaction.result_description || 'Payment was declined or cancelled. You were not charged.',
          );
          trackEvent('paywall_failed', {
            videoId: video?.id || 'pass_direct',
            plan: selectedPlan,
            channel: 'paystack',
            reason: 'declined',
          });
          return;
        }
      }

      // On manual tap or Paystack callback, also run direct server-side Paystack verification via restorePaystackPass
      if (opts?.manual || opts?.fromCallback) {
        try {
          const restored = await restorePaystackPass(ref);
          if (restored?.token) {
            completePaystackSuccess();
            return;
          }
        } catch {
          // Still awaiting bank confirmation
        }
        if (opts?.manual) {
          setCardVerifyHint(
            language === 'sw'
              ? 'Benki yako bado inathibitisha muamala. Subiri sekunde 5–10 kisha gusa tena "Thibitisha na Fungua Sasa".'
              : 'Your bank is still finalizing approval. Wait 5–10 seconds and tap "Activate Now" again — we are also checking automatically.',
          );
        }
      }
    } catch {
      if (opts?.manual) {
        setCardVerifyHint(
          language === 'sw'
            ? 'Mtandao umesitasita. Gusa "Thibitisha na Fungua Sasa" tena baada ya sekunde chache.'
            : 'Temporary network delay. Tap "Activate Now" again in a few seconds.',
        );
      }
    } finally {
      verifyInFlightRef.current = false;
      setVerifyingCardNow(false);
    }
  };

  // Auto-verify immediately when the user returns from a bank 3D-Secure SMS / banking app
  useEffect(() => {
    if (paymentMethod !== 'paystack' || !paystackRef || status === 'completed') return;
    const onReturn = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void verifyPaystackPaymentNow();
    };
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [paymentMethod, paystackRef, status]);

  const handlePaystackCheckout = async (preferApplePay = false) => {
    clearTimers();
    setErrorMessage('');
    setCardVerifyHint('');

    const cleanEmail = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    if (!cleanEmail || !emailRegex.test(cleanEmail)) {
      setErrorMessage(t('paywall.emailRequiredError'));
      setStatus('idle');
      setTimeout(() => {
        const input = document.getElementById('paystack-email');
        input?.focus();
      }, 50);
      return;
    }

    setStatus('sending');
    setPaystackAuthUrl('');

    trackEvent('paywall_initiated', {
      videoId: video?.id || 'pass_direct',
      category: video?.category || 'Pass',
      isMicroDrama: isMicro,
      plan: selectedPlan,
      channel: preferApplePay ? 'apple_pay' : 'paystack',
    });

    if (giftMode) {
      const cleanedGift = giftPhone.replace(/[\s()-]/g, '').replace(/^\+/, '');
      if (!/^(?:254|0)?[17]\d{8}$/.test(cleanedGift)) {
        setStatus('error');
        setErrorMessage(
          language === 'sw'
            ? 'Weka nambari ya simu ya Kenya ya mpokeaji zawadi (mfano 0712 345 678).'
            : "Enter your family member's Kenyan phone number (e.g. 0712 345 678) to gift this pass.",
        );
        return;
      }
    }

    try {
      const cleanPhone = phone.trim() ? validateGlobalPhone(phone) : null;
      if (cleanPhone) {
        saveRememberedPhone(cleanPhone);
        try { localStorage.setItem('tubetv_user_phone', cleanPhone); } catch {}
      }
      try { localStorage.setItem('tubetv_user_email', cleanEmail); } catch {}
      try {
        if (video?.id) {
          localStorage.setItem('tubetv_last_watched_video_id', video.id);
          sessionStorage.setItem('tubetv_paywall_target_video_id', video.id);
        }
      } catch {}
      const result = await startPaystackPayment(selectedPlan, {
        email: cleanEmail,
        phone: giftMode ? giftPhone.trim() : cleanPhone || undefined,
        regionCode,
        currency: activeRegion.currency,
        channel: preferApplePay ? 'apple_pay' : undefined,
        returnPath: typeof window !== 'undefined' ? window.location.pathname : undefined,
        giftMode,
        recipientPhone: giftMode ? giftPhone.trim() : undefined,
      });

      if (!result?.reference || !result?.checkoutToken) {
        throw new Error('Unable to initialize Paystack checkout session.');
      }

      paystackSessionRef.current = {
        reference: result.reference,
        checkoutToken: result.checkoutToken,
        id: result.id,
      };
      setPaystackRef(result.reference);
      try {
        sessionStorage.setItem('tubetv_pending_paystack_ref', result.reference);
      } catch {}
      if (result.authorizationUrl) {
        setPaystackAuthUrl(result.authorizationUrl);
      }

      // Check if Paystack Inline popup can be launched (bypass inline iframe for Apple Pay hosted flow)
      let inlineOpened = false;
      const publicKey = (result.publicKey || (import.meta.env.VITE_PAYSTACK_PUBLIC_KEY as string) || '').trim();

      if (!preferApplePay && publicKey && typeof window !== 'undefined') {
        const loaded = await loadPaystackInline().catch(() => false);
        if (loaded && window.PaystackPop?.setup) {
          try {
            const amountInSubunits = Math.round((activePlan?.amountKes || 10) * 100);
            const handler = window.PaystackPop.setup({
              key: publicKey,
              email: cleanEmail,
              amount: amountInSubunits,
              currency: activeRegion.currency || 'KES',
              ref: result.reference,
              reference: result.reference,
              access_code: result.accessCode,
              channels: ['card', 'apple_pay', 'mobile_money'],
              callback: () => {
                // Immediately verify and activate pass as soon as Paystack confirms (even after long 3DS OTP!)
                void verifyPaystackPaymentNow({ fromCallback: true });
              },
              onClose: () => {
                // Check immediately in case payment succeeded right before the popup closed
                void verifyPaystackPaymentNow();
              },
            });
            handler.openIframe();
            inlineOpened = true;
          } catch (popupErr) {
            console.warn('Paystack inline iframe failed, redirecting to hosted checkout', popupErr);
          }
        }
      }

      // If inline iframe is not available (e.g. no public key configured) or failed to open:
      // Immediately navigate to the secure Paystack checkout page where the credit card form is hosted!
      if (!inlineOpened && result.authorizationUrl) {
        try {
          if (video?.id) {
            localStorage.setItem('tubetv_last_watched_video_id', video.id);
            sessionStorage.setItem('tubetv_paywall_target_video_id', video.id);
          }
        } catch {}
        window.location.href = result.authorizationUrl;
        return;
      }

      setStatus('prompt_sent');

      // Extended 5-minute polling window (100 attempts x 3s) to comfortably cover 3D-Secure bank OTP flows
      let attempts = 0;
      const maxAttempts = 100;
      pollIntervalRef.current = setInterval(async () => {
        attempts += 1;
        await verifyPaystackPaymentNow();

        if (attempts >= maxAttempts && paystackSessionRef.current) {
          clearTimers();
          setStatus('error');
          setErrorMessage(
            language === 'sw'
              ? 'Uthibitisho wa benki umechukua muda mrefu kuliko kawaida. Ikiwa tayari umelipa, gusa kitufe cha kijani hapa chini kufungua pasi yako papo hapo.'
              : 'Bank 3D-Secure verification took longer than usual. If your card was approved, tap the green button below to activate your pass immediately.',
          );
          trackEvent('paywall_failed', {
            videoId: video?.id || 'pass_direct',
            plan: selectedPlan,
            channel: 'paystack',
            reason: 'poll_timeout',
          });
        }
      }, 3000);
    } catch (err: unknown) {
      clearTimers();
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Could not reach Paystack right now. Check your connection and try again.';
      setStatus('error');
      setErrorMessage(message);
      trackEvent('paywall_failed', {
        videoId: video?.id || 'pass_direct',
        plan: selectedPlan,
        channel: 'paystack',
        reason: 'initiation_error',
      });
    }
  };

  const handleMpesaCheckout = async () => {
    const cleanPhone = validateKenyanPhone(phone);
    if (!cleanPhone) {
      setErrorMessage('Please enter a valid Kenyan Safaricom phone number (e.g. 0712 345 678 or 0112 345 678).');
      return;
    }

    try {
      localStorage.setItem('tubetv_user_phone', cleanPhone);
      if (video?.id) {
        localStorage.setItem('tubetv_last_watched_video_id', video.id);
        sessionStorage.setItem('tubetv_paywall_target_video_id', video.id);
      }
    } catch {}

    clearTimers();
    setErrorMessage('');
    setStatus('sending');

    const isAutoRenew = autoRenewWithMpesa && selectedPlan === 'monthly';
    trackEvent('paywall_initiated', {
      videoId: video?.id || 'pass_direct',
      category: video?.category || 'Pass',
      isMicroDrama: isMicro,
      plan: selectedPlan,
      channel: isAutoRenew ? 'mpesa_ratiba' : 'mpesa_stk',
    });

    try {
      const result = await startMpesaPayment(selectedPlan, cleanPhone, { autoRenew: isAutoRenew });
      if (!result?.id || !result?.checkoutToken) {
        throw new Error('Unable to initialize M-Pesa checkout session.');
      }

      setStatus('prompt_sent');
      if (result.authorizationUrl) {
        setPaystackAuthUrl(result.authorizationUrl);
      }
      if (result.reference) {
        setPaystackRef(result.reference);
      }

      let attempts = 0;
      const maxAttempts = 30; // 60 seconds total (2s intervals)
      pollIntervalRef.current = setInterval(async () => {
        attempts += 1;
        try {
          const poll = await fetchPaymentStatus(result.id, result.checkoutToken);
          const txStatus = poll.transaction.status;

          if (txStatus === 'succeeded' && poll.pass?.token) {
            clearTimers();
            setStatus('completed');
            trackEvent('paywall_completed', {
              videoId: video?.id || 'pass_direct',
              plan: selectedPlan,
              channel: 'mpesa_stk',
            });
            completeTimerRef.current = setTimeout(() => {
              onSuccess();
            }, 900);
            return;
          }

          if (txStatus === 'failed' || txStatus === 'cancelled') {
            clearTimers();
            setStatus('error');
            setErrorMessage(formatMpesaFailureMessage(poll.transaction.result_description ?? undefined));
            trackEvent('paywall_failed', {
              videoId: video?.id || 'pass_direct',
              plan: selectedPlan,
              channel: 'mpesa_stk',
              reason: txStatus,
            });
            return;
          }
        } catch {
          // Transient network error while polling; keep waiting until maxAttempts
        }

        if (attempts >= maxAttempts) {
          clearTimers();
          setStatus('error');
          setErrorMessage(
            'Still waiting for M-Pesa confirmation. If you entered your PIN and received an M-Pesa SMS receipt, use "Restore Pass" above to activate immediately.',
          );
          trackEvent('paywall_failed', {
            videoId: video?.id || 'pass_direct',
            plan: selectedPlan,
            channel: 'mpesa_stk',
            reason: 'poll_timeout',
          });
        }
      }, 2000);
    } catch (err: unknown) {
      clearTimers();
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Could not reach M-Pesa right now. Check your connection and try again.';
      setStatus('error');
      setErrorMessage(message);
      trackEvent('paywall_failed', {
        videoId: video?.id || 'pass_direct',
        plan: selectedPlan,
        channel: 'mpesa_stk',
        reason: 'initiation_error',
      });
    }
  };

  const handlePay = (e: React.FormEvent) => {
    e.preventDefault();
    const requestedRank = TIER_RANKS[selectedPlan] || 1;
    if (currentTierRank > 0 && requestedRank <= currentTierRank) {
      setErrorMessage(t('paywall.alreadySubscribedError'));
      return;
    }
    if (paymentMethod === 'paystack') {
      return handlePaystackCheckout();
    }
    return handleMpesaCheckout();
  };

  const handleRestore = async (e?: React.FormEvent, forceSwitch = false) => {
    if (e) e.preventDefault();
    const cleanPhone = phone.trim();
    const cleanRef = receipt.trim().toUpperCase();

    if (!cleanPhone && !cleanRef) {
      setErrorMessage('Please enter your phone number to restore your pass.');
      return;
    }

    setErrorMessage('');
    setDeviceConflict(false);
    setRestoreExpiredInfo(null);
    setStatus('restoring');

    try {
      const result = await restorePassByPhone({
        phone: cleanPhone,
        forceSwitch,
        mpesaReceipt: cleanRef,
        reference: cleanRef,
      });

      if (result.conflict) {
        setStatus('idle');
        setDeviceConflict(true);
        return;
      }

      if (result.expired) {
        setStatus('idle');
        setRestoreExpiredInfo({
          tier: result.tier,
          phone: result.phone || cleanPhone,
        });
        return;
      }

      if (!result.success || !result.pass) {
        setStatus('error');
        setErrorMessage(result.message || 'No active pass matched that phone number.');
        return;
      }

      setStatus('completed');
      trackEvent('pass_restored', {
        videoId: video?.id || 'pass_direct',
        tier: result.pass.tier,
      });
      completeTimerRef.current = setTimeout(() => {
        onSuccess();
      }, 800);
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Could not restore pass. Please check your phone number.';
      setStatus('error');
      setErrorMessage(message);
    }
  };

  const handleExtendWatching = (tier?: string) => {
    const targetPhone = restoreExpiredInfo?.phone || phone;
    if (targetPhone) {
      handlePhoneChange(targetPhone);
    }
    if (tier === 'daily' || tier === 'weekly' || tier === 'monthly') {
      setSelectedPlan(tier);
    }
    setPaymentMethod('mpesa');
    setRestoreExpiredInfo(null);
    setDeviceConflict(false);
    setErrorMessage('');
    setMode('buy');
  };

  const isBusy = status === 'sending' || status === 'prompt_sent' || status === 'restoring';

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-2.5 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-black/85 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tubetv-paywall-title"
        className="relative w-full max-w-md my-auto max-h-[92dvh] flex flex-col bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t('paywall.close')}
          className="absolute top-3.5 right-3.5 z-10 w-7 h-7 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition-colors cursor-pointer"
        >
          <X size={15} />
        </button>

        {/* Header Banner */}
        <div
          className={`px-4 sm:px-5 py-2.5 sm:py-3.5 text-center shrink-0 ${
            isMicro
              ? 'bg-gradient-to-b from-purple-950/60 to-zinc-950'
              : 'bg-gradient-to-b from-amber-950/60 to-zinc-950'
          } border-b border-zinc-900`}
        >
          <div className="inline-flex items-center justify-center w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-zinc-900 border border-zinc-800 shadow-inner mb-1.5">
            {status === 'completed' ? (
              <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400" />
            ) : isMicro ? (
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-purple-400" />
            ) : (
              <Lock className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400" />
            )}
          </div>

          <h2 id="tubetv-paywall-title" className="text-base sm:text-lg font-black text-white tracking-tight">
            {status === 'completed'
              ? t('paywall.passActivated')
              : isEpisodicCliffhanger
                ? t('paywall.cliffhangerLocked', { episode: episodeNumber })
                : t('paywall.premiumPass')}
          </h2>

          <p className="text-zinc-400 text-[11px] sm:text-xs mt-0.5 sm:mt-1 max-w-xs mx-auto leading-snug sm:leading-relaxed">
            {status === 'completed'
              ? t('paywall.confirmedResume')
              : isEpisodicCliffhanger
                ? t('paywall.microPitch', { title: showTitle, episode: episodeNumber })
                : video
                  ? t('paywall.moviePitch', { title: showTitle })
                  : language === 'sw'
                    ? 'Pata pasi ya TubeTV kwa utazamaji usio na kikomo wa filamu, tamthilia fupi, na vipindi vyote vya Kenya.'
                    : 'Get unlimited access to all premium Kenyan movies, series, and cliffhangers across TubeTV.'}
          </p>
        </div>

        {status === 'completed' && (
          <div className="p-5 text-center space-y-4">
            {giftDeliveredPhone ? (
              <>
                <p className="text-sm font-black text-emerald-300">
                  Gift Pass Delivered to {giftDeliveredPhone}!
                </p>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Let your family member know so they can open <strong>tube.co.ke</strong> → <strong>Pass</strong> → <strong>Restore Pass</strong> and enter their number to start watching right away.
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      `Surprise! I just gifted you a TubeTV Pass on your number (${giftDeliveredPhone})! Open https://www.tube.co.ke -> tap Pass -> Restore Pass and enter your number to watch Kenyan Movies & Micro Dramas!`,
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-5 py-3 text-sm font-black text-white shadow-lg shadow-emerald-950/50 transition-colors"
                  >
                    Notify on WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full sm:w-auto rounded-xl border border-zinc-700 hover:border-zinc-500 px-5 py-3 text-sm font-semibold text-zinc-200 hover:text-white cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  {language === 'sw'
                    ? `Kipindi ${episodeNumber} cha "${showTitle}" kimefunguliwa! Gusa kitufe hapa chini kuendelea kutazama.`
                    : `Episode ${episodeNumber} of "${showTitle}" is unlocked and ready! Tap below to continue watching.`}
                </p>
                <button
                  type="button"
                  onClick={onSuccess}
                  className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 transition-all cursor-pointer"
                >
                  <PlayCircle size={17} />
                  <span>
                    {language === 'sw'
                      ? `Endelea Kutazama Kipindi ${episodeNumber}`
                      : `Continue Watching Episode ${episodeNumber}`}
                  </span>
                </button>
              </>
            )}
          </div>
        )}

        {status !== 'completed' && (
          <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3 space-y-2.5 no-scrollbar">
            {/* Buy vs Restore Switcher */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'buy'}
                disabled={isBusy}
                onClick={() => {
                  setMode('buy');
                  setErrorMessage('');
                  if (status === 'error') setStatus('idle');
                }}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors ${
                  mode === 'buy' ? 'bg-zinc-800 text-white shadow-sm' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t('paywall.tabBuy')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'restore'}
                disabled={isBusy}
                onClick={() => {
                  setMode('restore');
                  setErrorMessage('');
                  if (status === 'error') setStatus('idle');
                }}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${
                  mode === 'restore' ? 'bg-zinc-800 text-white shadow-sm' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <KeyRound size={12} />
                {t('paywall.tabRestore')}
              </button>
            </div>

            {mode === 'buy' ? (
              paymentMethod === 'paystack' && paystackRef && (status === 'prompt_sent' || status === 'error') ? (
                <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-b from-blue-950/40 via-zinc-900/90 to-zinc-950 border border-blue-500/35 text-center space-y-4 animate-in fade-in">
                  <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-blue-500/15 border border-blue-400/35 text-blue-300 mx-auto">
                    {verifyingCardNow || status === 'prompt_sent' ? (
                      <Loader2 size={24} className="animate-spin text-blue-400" />
                    ) : (
                      <CreditCard size={24} className="text-amber-300" />
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="text-base font-black text-white">
                      {verifyingCardNow
                        ? language === 'sw'
                          ? 'Inathibitisha Malipo ya Kadi...'
                          : 'Confirming Your Card Payment...'
                        : status === 'error'
                          ? language === 'sw'
                            ? 'Bado Unasubiri Uthibitisho wa Benki?'
                            : 'Finished Bank Verification?'
                          : language === 'sw'
                            ? 'Kamilisha Uthibitisho wa Benki (3D-Secure)'
                            : 'Complete Your Bank Verification (3D-Secure)'}
                    </h3>
                    <p className="text-xs text-zinc-300 leading-relaxed max-w-xs mx-auto">
                      {errorMessage ||
                        (language === 'sw'
                          ? 'Benki yako inaweza kutuma nambari ya OTP (dakika 1–3). Ukishamaliza malipo, video yako itafunguka moja kwa moja.'
                          : 'Card banks often send a quick 3D-Secure / OTP check (1–3 mins). As soon as your bank approves, your video will unlock automatically.')}
                    </p>
                  </div>

                  {/* 3-Step Visual Progress */}
                  <div className="grid grid-cols-3 gap-1.5 text-[10px] font-bold">
                    <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 py-2 px-1.5 text-emerald-300">
                      ✓ 1. Card Form
                    </div>
                    <div className="rounded-xl border border-blue-400/50 bg-blue-950/50 py-2 px-1.5 text-blue-200 animate-pulse">
                      2. Bank OTP
                    </div>
                    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 py-2 px-1.5 text-zinc-400">
                      3. Auto-Play
                    </div>
                  </div>

                  {cardVerifyHint && (
                    <p className="text-[11px] text-amber-200 bg-amber-950/50 border border-amber-500/35 rounded-xl px-3 py-2 leading-snug">
                      {cardVerifyHint}
                    </p>
                  )}

                  {/* Primary 1-Tap Instant Activate Button (Zero Scrolling, No Phone/Receipt Needed!) */}
                  <div className="space-y-2 pt-1">
                    <button
                      type="button"
                      disabled={verifyingCardNow}
                      onClick={() => void verifyPaystackPaymentNow({ manual: true })}
                      className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 transition-all cursor-pointer"
                    >
                      {verifyingCardNow ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : (
                        <CheckCircle2 size={16} />
                      )}
                      <span>
                        {verifyingCardNow
                          ? language === 'sw'
                            ? 'Inakagua malipo...'
                            : 'Checking with bank...'
                          : language === 'sw'
                            ? 'Nimelipa Tayari — Fungua Pasi Sasa'
                            : "I've Paid — Activate Pass Now"}
                      </span>
                    </button>

                    {paystackAuthUrl && (
                      <a
                        href={paystackAuthUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2.5 rounded-xl border border-blue-500/40 bg-blue-950/40 hover:bg-blue-900/50 text-blue-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <ExternalLink size={13} />
                        <span>
                          {language === 'sw'
                            ? 'Fungua Tena Dirisha la Kadi'
                            : 'Re-open Card Payment Window'}
                        </span>
                      </a>
                    )}

                    <div className="flex items-center justify-between pt-1 text-[11px] text-zinc-400">
                      <span className="font-mono text-[10px] text-zinc-500 truncate max-w-[55%]">
                        Ref: {paystackRef}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          clearTimers();
                          paystackSessionRef.current = null;
                          setPaystackRef('');
                          setPaystackAuthUrl('');
                          setErrorMessage('');
                          setCardVerifyHint('');
                          setStatus('idle');
                        }}
                        className="text-zinc-300 hover:text-white underline cursor-pointer"
                      >
                        {language === 'sw' ? 'Badili njia ya malipo' : 'Change payment method'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : isAlreadyMaxTier ? (
                <div className="p-5 rounded-2xl bg-emerald-950/40 border border-emerald-500/40 text-center space-y-3 animate-in fade-in">
                  <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 mx-auto flex items-center justify-center">
                    <CheckCircle2 size={26} />
                  </div>
                  <h3 className="text-base font-bold text-white">
                    {language === 'sw' ? 'Tayari Una Pasi ya Mwezi' : 'You Already Have an Active Monthly Pass'}
                  </h3>
                  <p className="text-xs text-zinc-300 leading-relaxed max-w-xs mx-auto">
                    {language === 'sw'
                      ? `Nambari yako ${phone ? `(${phone})` : ''} tayari ina pasi ya mwezi inayotumika hadi ${new Date(activePass!.expiresAt).toLocaleDateString()}. Una utazamaji usio na kikomo kwa vipindi vyote.`
                      : `Your subscription ${phone ? `for ${phone}` : ''} is active until ${new Date(activePass!.expiresAt).toLocaleDateString()}. You already have the highest tier with unlimited access to all content.`}
                  </p>
                  <button
                    type="button"
                    onClick={onSuccess}
                    className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition shadow-lg shadow-emerald-950/50 cursor-pointer"
                  >
                    {language === 'sw' ? 'Endelea Kutazama Sasa' : 'Continue Watching Now'}
                  </button>
                </div>
              ) : (
                <form onSubmit={handlePay} className="space-y-3">
                  {currentTierRank > 0 && (
                    <div className="p-2.5 rounded-xl bg-blue-950/40 border border-blue-500/40 flex items-center justify-between text-xs text-blue-200 animate-in fade-in">
                      <div className="flex items-center gap-2">
                        <Sparkles size={14} className="text-blue-400 shrink-0" />
                        <span>
                          {t('paywall.upgradeNotice', { tier: currentTier.toUpperCase() })}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-zinc-400">
                        {new Date(activePass!.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        {currentTierRank > 0
                          ? (language === 'sw' ? 'Chagua Daraja la Kupandisha' : 'Choose Upgrade Pass')
                          : t('paywall.choosePass')}
                      </label>
                      <div className="inline-flex items-center gap-1.5 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-0.5">
                        <Globe size={11} className="text-emerald-400 shrink-0" />
                        <select
                          aria-label="Region and currency"
                          disabled={isBusy}
                          value={regionCode}
                          onChange={(e) => handleRegionChange(e.target.value as RegionCode)}
                          className="bg-transparent text-[11px] font-semibold text-zinc-200 focus:outline-none cursor-pointer"
                        >
                          {(Object.keys(REGIONAL_PRICING) as RegionCode[]).map((code) => (
                            <option key={code} value={code} className="bg-zinc-900 text-white">
                              {REGIONAL_PRICING[code].flag} {REGIONAL_PRICING[code].label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {/* Daily Plan Button */}
                      {(() => {
                        const isCurrent = currentTierRank === 1;
                        const isLower = currentTierRank > 1;
                        const isDisabled = isBusy || isCurrent || isLower;
                        return (
                          <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => setSelectedPlan('daily')}
                            className={`p-2 rounded-xl border text-left transition-all ${
                              isCurrent
                                ? 'bg-emerald-950/30 border-emerald-500/60 ring-1 ring-emerald-500/40 opacity-90 cursor-default'
                                : isLower
                                  ? 'bg-zinc-900/40 border-zinc-800/60 text-zinc-600 opacity-40 cursor-not-allowed'
                                  : selectedPlan === 'daily'
                                    ? 'bg-emerald-950/40 border-emerald-500 text-white shadow-sm ring-1 ring-emerald-500/50 cursor-pointer'
                                    : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:border-zinc-700 cursor-pointer'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 mb-0.5">
                              <span className="inline-block text-[9px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded font-bold">
                                24H
                              </span>
                              {isCurrent && (
                                <span className="text-[7.5px] uppercase tracking-wider font-extrabold text-emerald-400 bg-emerald-500/20 px-1 py-0.5 rounded">
                                  {t('paywall.currentPlanActive')}
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-bold text-white leading-tight">{t('paywall.planDaily')}</div>
                            <div className="text-sm font-black text-white mt-0.5">
                              {regionCode === 'KE' ? `KSh ${SUBSCRIPTION_PLANS.daily.amountKes}` : activeRegion.prices.daily}
                            </div>
                            <div className="text-[9px] text-zinc-400 mt-0.5 leading-tight">
                              {isCurrent ? `Active until ${new Date(activePass!.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : t('paywall.planDailySub')}
                            </div>
                          </button>
                        );
                      })()}

                      {/* Weekly Plan Button */}
                      {(() => {
                        const isCurrent = currentTierRank === 2;
                        const isLower = currentTierRank > 2;
                        const isUpgrade = currentTierRank === 1;
                        const isDisabled = isBusy || isCurrent || isLower;
                        return (
                          <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => setSelectedPlan('weekly')}
                            className={`p-2 rounded-xl border text-left transition-all ${
                              isCurrent
                                ? 'bg-emerald-950/30 border-emerald-500/60 ring-1 ring-emerald-500/40 opacity-90 cursor-default'
                                : isLower
                                  ? 'bg-zinc-900/40 border-zinc-800/60 text-zinc-600 opacity-40 cursor-not-allowed'
                                  : selectedPlan === 'weekly'
                                    ? 'bg-emerald-950/40 border-emerald-500 text-white shadow-sm ring-1 ring-emerald-500/50 cursor-pointer'
                                    : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:border-zinc-700 cursor-pointer'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 mb-0.5">
                              <span className="inline-block text-[9px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded font-bold">
                                {regionCode === 'KE' ? 'BEST VALUE • KSH 7/DAY' : 'POPULAR'}
                              </span>
                              {isCurrent ? (
                                <span className="text-[7.5px] uppercase tracking-wider font-extrabold text-emerald-400 bg-emerald-500/20 px-1 py-0.5 rounded">
                                  {t('paywall.currentPlanActive')}
                                </span>
                              ) : isUpgrade ? (
                                <span className="text-[7.5px] uppercase tracking-wider font-extrabold text-blue-400 bg-blue-500/20 px-1 py-0.5 rounded">
                                  {t('paywall.upgradeBadge')}
                                </span>
                              ) : null}
                            </div>
                            <div className="text-xs font-bold text-white leading-tight">{t('paywall.planWeekly')}</div>
                            <div className="text-sm font-black text-white mt-0.5">
                              {regionCode === 'KE' ? `KSh ${SUBSCRIPTION_PLANS.weekly.amountKes}` : activeRegion.prices.weekly}
                            </div>
                            <div className="text-[9px] text-zinc-400 mt-0.5 leading-tight">
                              {isCurrent ? `Active until ${new Date(activePass!.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : t('paywall.planWeeklySub')}
                            </div>
                          </button>
                        );
                      })()}

                      {/* Monthly Plan Button */}
                      {(() => {
                        const isCurrent = currentTierRank === 3;
                        const isUpgrade = currentTierRank > 0 && currentTierRank < 3;
                        const isDisabled = isBusy || isCurrent;
                        return (
                          <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => setSelectedPlan('monthly')}
                            className={`p-2 rounded-xl border text-left transition-all ${
                              isCurrent
                                ? 'bg-emerald-950/30 border-emerald-500/60 ring-1 ring-emerald-500/40 opacity-90 cursor-default'
                                : selectedPlan === 'monthly'
                                  ? 'bg-emerald-950/40 border-emerald-500 text-white shadow-sm ring-1 ring-emerald-500/50 cursor-pointer'
                                  : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:border-zinc-700 cursor-pointer'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 mb-0.5">
                              <span className="inline-block text-[9px] bg-zinc-800 text-zinc-300 px-1.5 py-0.5 rounded font-bold">
                                30 DAYS
                              </span>
                              {isCurrent ? (
                                <span className="text-[7.5px] uppercase tracking-wider font-extrabold text-emerald-400 bg-emerald-500/20 px-1 py-0.5 rounded">
                                  {t('paywall.currentPlanActive')}
                                </span>
                              ) : isUpgrade ? (
                                <span className="text-[7.5px] uppercase tracking-wider font-extrabold text-purple-400 bg-purple-500/20 px-1 py-0.5 rounded">
                                  {t('paywall.upgradeBadge')}
                                </span>
                              ) : null}
                            </div>
                            <div className="text-xs font-bold text-white leading-tight">{t('paywall.planMonthly')}</div>
                            <div className="text-sm font-black text-white mt-0.5">
                              {regionCode === 'KE' ? `KSh ${SUBSCRIPTION_PLANS.monthly.amountKes}` : activeRegion.prices.monthly}
                            </div>
                            <div className="text-[9px] text-zinc-400 mt-0.5 leading-tight">{t('paywall.planMonthlySub')}</div>
                          </button>
                        );
                      })()}
                    </div>
                  {regionCode !== 'KE' && (
                    <p className="mt-1 text-[10px] text-zinc-400">
                      {activeRegion.flag} {activeRegion.paymentMethodsLabel} · Secure international checkout via Paystack. No auto-renew traps.
                    </p>
                  )}
                </div>

                {/* Payment Channel Selector */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                    {t('paywall.paymentMethodLabel')}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setPaymentMethod('mpesa');
                        setErrorMessage('');
                        setTimeout(() => {
                          const input = document.getElementById('mpesa-buy-phone');
                          input?.focus();
                        }, 50);
                      }}
                      className={`p-2 rounded-xl border text-left flex items-start gap-2 transition-all cursor-pointer ${
                        paymentMethod === 'mpesa'
                          ? 'bg-emerald-950/40 border-emerald-500 text-white shadow-sm ring-1 ring-emerald-500/50'
                          : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                      }`}
                    >
                      <span className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0 mt-0.5">
                        <Smartphone className="w-4 h-4 text-emerald-400" />
                      </span>
                      <div>
                        <div className="text-xs font-bold text-white leading-tight flex items-center gap-1.5">
                          <span>{t('paywall.methodMpesa')}</span>
                          {paymentMethod === 'mpesa' && (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          )}
                        </div>
                        <div className="text-[10px] text-zinc-400 mt-0.5">Instant STK Push</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setPaymentMethod('paystack');
                        setErrorMessage('');
                        setTimeout(() => {
                          const input = document.getElementById('paystack-email');
                          input?.focus();
                        }, 50);
                      }}
                      className={`p-2 rounded-xl border text-left flex items-start gap-2 transition-all cursor-pointer ${
                        paymentMethod === 'paystack'
                          ? 'bg-blue-950/40 border-blue-500 text-white shadow-sm ring-1 ring-blue-500/50'
                          : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                      }`}
                    >
                      <span className="w-7 h-7 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center shrink-0 mt-0.5">
                        <CreditCard className="w-4 h-4 text-blue-300" />
                      </span>
                      <div>
                        <div className="text-xs font-bold text-white leading-tight flex items-center gap-1.5">
                          <span>{t('paywall.methodPaystack')}</span>
                          {paymentMethod === 'paystack' && (
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                          )}
                        </div>
                        <div className="text-[10px] text-zinc-400 mt-0.5">{activeRegion.paymentMethodsLabel}</div>
                      </div>
                    </button>
                  </div>
                </div>

                {paymentMethod === 'paystack' ? (
                  <div className="space-y-2">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label htmlFor="paystack-email" className="block text-xs font-semibold text-zinc-200">
                          {t('paywall.emailLabel')} <span className="text-amber-400">*</span>
                        </label>
                        <span className="text-[9px] font-bold text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded-full uppercase tracking-wider">
                          {t('paywall.emailRequiredForCard')}
                        </span>
                      </div>
                      <input
                        id="paystack-email"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        required
                        placeholder="yourname@gmail.com"
                        value={email}
                        onChange={(e) => {
                          handleEmailChange(e.target.value);
                          if (errorMessage) setErrorMessage('');
                        }}
                        disabled={isBusy}
                        className={`w-full bg-zinc-900 border rounded-xl px-3 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none transition-colors ${
                          errorMessage && (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()))
                            ? 'border-red-500 focus:border-red-400 ring-1 ring-red-500/30'
                            : 'border-zinc-700 focus:border-blue-500'
                        }`}
                      />
                      <p className="mt-1 text-[10px] text-zinc-400 leading-tight">
                        {t('paywall.emailCardHint')}
                      </p>
                    </div>

                    {/* Diaspora "Gift a Pass Home" toggle */}
                    <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-amber-200">
                          {language === 'sw' ? 'Tuma Zawadi ya Pasi Kenya?' : 'Gift a Pass to Family in Kenya?'}
                        </span>
                        <div className="inline-flex rounded-lg bg-zinc-900 border border-zinc-700 p-0.5 text-[10px] font-bold">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setGiftMode(false);
                              setErrorMessage('');
                            }}
                            className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                              !giftMode ? 'bg-zinc-700 text-white' : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            {language === 'sw' ? 'Kwangu' : 'For Me'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setGiftMode(true);
                              if (selectedPlan === 'daily') setSelectedPlan('monthly');
                              setErrorMessage('');
                            }}
                            className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                              giftMode ? 'bg-amber-500 text-zinc-950 font-black' : 'text-amber-300 hover:text-white'
                            }`}
                          >
                            {language === 'sw' ? 'Zawadi ($1.99/mwezi)' : 'Gift Home ($1.99/mo)'}
                          </button>
                        </div>
                      </div>

                      {giftMode && (
                        <div className="space-y-1.5 pt-0.5">
                          <label htmlFor="gift-ke-phone" className="block text-[11px] font-semibold text-zinc-200">
                            {language === 'sw' ? 'Nambari ya Kenya ya Mpokeaji (07XX / 01XX)' : "Recipient's Kenyan Phone Number (07XX / 01XX)"}
                          </label>
                          <input
                            id="gift-ke-phone"
                            type="tel"
                            inputMode="tel"
                            placeholder="0712 345 678"
                            value={giftPhone}
                            onChange={(e) => {
                              setGiftPhone(e.target.value);
                              if (errorMessage) setErrorMessage('');
                            }}
                            disabled={isBusy}
                            className="w-full bg-zinc-950 border border-amber-500/40 rounded-lg px-3 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
                          />
                          <p className="text-[10px] text-amber-200/80 leading-snug">
                            {selectedPlan === 'monthly'
                              ? '30-Day Gift Pass ($1.99) — activates instantly on their Kenyan phone number!'
                              : '7-Day Gift Pass ($0.99) — activates instantly on their Kenyan phone number!'}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border border-blue-500/25 bg-blue-950/20 p-2 space-y-1">
                      <p className="text-[11px] text-zinc-300 flex items-start gap-1.5 leading-snug">
                        <ShieldCheck size={14} className="text-blue-400 shrink-0 mt-0.5" />
                        <span>{t('paywall.paystackHint')}</span>
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[9px] font-bold text-zinc-400">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-zinc-800 px-1 py-0.5 text-zinc-200">VISA</span>
                          <span className="rounded bg-zinc-800 px-1 py-0.5 text-zinc-200">Mastercard</span>
                          <span className="rounded bg-zinc-800 px-1 py-0.5 text-zinc-200">Amex</span>
                          <span className="rounded bg-zinc-800 px-1 py-0.5 text-zinc-200">Apple Pay</span>
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handlePaystackCheckout(true)}
                          className="rounded-md bg-white text-black px-2 py-0.5 text-[10px] font-extrabold hover:bg-zinc-200 disabled:opacity-50"
                        >
                           Pay with Apple Pay
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label htmlFor="mpesa-buy-phone" className="block text-xs font-semibold text-zinc-300 mb-1">
                      {t('paywall.phoneLabel')}
                    </label>
                    <div className="relative">
                      <div className="absolute left-3.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-emerald-400">
                        <Smartphone size={16} />
                      </div>
                      <input
                        id="mpesa-buy-phone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        required
                        placeholder="0712 345 678"
                        value={phone}
                        onChange={(e) => handlePhoneChange(e.target.value)}
                        disabled={isBusy}
                        className="w-full bg-zinc-900 border border-zinc-700 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500 transition-colors"
                      />
                    </div>
                    <p className="text-[10px] text-zinc-500 mt-1 flex items-center gap-1">
                      <ShieldCheck size={12} className="text-emerald-400 shrink-0" />
                      <span>{t('paywall.promptHint')}</span>
                    </p>

                    {selectedPlan === 'monthly' && (
                      <div className="mt-2.5 p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/40 transition-all">
                        <label className="flex items-start gap-2.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={autoRenewWithMpesa}
                            onChange={(e) => setAutoRenewWithMpesa(e.target.checked)}
                            disabled={isBusy}
                            className="mt-0.5 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 bg-zinc-900 border-zinc-700 cursor-pointer"
                          />
                          <div className="flex-1">
                            <div className="text-xs font-bold text-white flex items-center gap-1.5">
                              <span>{t('paywall.autoRenewLabel')}</span>
                            </div>
                            <p className="text-[10px] text-zinc-400 mt-0.5 leading-snug">
                              {t('paywall.autoRenewHint')}
                            </p>
                          </div>
                        </label>
                      </div>
                    )}
                  </div>
                )}

                {errorMessage && (
                  <div role="alert" className="p-3.5 bg-red-950/60 border border-red-800/80 rounded-xl text-xs text-red-200 space-y-2">
                    <p>{errorMessage}</p>
                    {errorMessage.toLowerCase().includes('expired') && (
                      <button
                        type="button"
                        onClick={() => handleExtendWatching()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition shadow cursor-pointer"
                      >
                        <Sparkles size={13} />
                        <span>{t('paywall.extendWatching')}</span>
                      </button>
                    )}
                  </div>
                )}

                {status === 'prompt_sent' && (
                  <div className="p-4 bg-emerald-950/40 border border-emerald-500/40 rounded-xl text-center space-y-2">
                    <p className="text-sm font-bold text-emerald-300">
                      {paymentMethod === 'paystack'
                        ? t('paywall.openCheckout')
                        : paystackAuthUrl
                          ? 'Complete M-Pesa Payment'
                          : t('paywall.promptSentTitle')}
                    </p>
                    <p className="text-xs text-zinc-300">
                      {paymentMethod === 'paystack'
                        ? t('paywall.paystackHint')
                        : paystackAuthUrl
                          ? 'Tap the button below to authorize your M-Pesa prompt.'
                          : t('paywall.promptSentBody')}
                    </p>
                    {paystackAuthUrl && (
                      <div className="pt-2">
                        <a
                          href={paystackAuthUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl ${
                            paymentMethod === 'mpesa'
                              ? 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-950/40'
                              : 'bg-blue-600 hover:bg-blue-500 shadow-blue-950/40'
                          } text-white text-xs font-bold transition-all shadow-md`}
                        >
                          <ExternalLink size={13} />
                          <span>{paymentMethod === 'mpesa' ? 'Open M-Pesa Checkout' : t('paywall.openCheckout')}</span>
                        </a>
                      </div>
                    )}
                    <div className="flex items-center justify-center gap-2 pt-1">
                      <Loader2 size={16} className="animate-spin text-emerald-400" />
                      <span className="text-xs text-zinc-400">{t('paywall.waitingConfirm')}</span>
                    </div>
                    {paymentMethod === 'mpesa' && (
                      <div className="pt-1 flex items-center justify-center gap-3 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            setStatus('idle');
                            setErrorMessage('');
                          }}
                          className="text-emerald-300 hover:text-emerald-200 underline cursor-pointer"
                        >
                          {language === 'sw' ? 'Tuma tena' : 'Retry STK'}
                        </button>
                        <span className="text-zinc-600">•</span>
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentMethod('paystack');
                            setStatus('idle');
                            setErrorMessage('');
                          }}
                          className="text-blue-300 hover:text-blue-200 underline cursor-pointer"
                        >
                          {language === 'sw' ? 'Lipa kwa Kadi / Paystack' : 'Pay with Card / Paystack'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isBusy}
                  className={`w-full py-3 rounded-xl ${
                    paymentMethod === 'paystack'
                      ? 'bg-blue-600 hover:bg-blue-500 shadow-blue-950/50'
                      : 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-950/50'
                  } disabled:bg-zinc-800 text-white font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-lg cursor-pointer`}
                >
                  {status === 'sending' ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>{paymentMethod === 'paystack' ? 'Opening Card Payment Form...' : t('paywall.sendingPrompt')}</span>
                    </>
                  ) : status === 'prompt_sent' ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>{paymentMethod === 'paystack' ? 'Redirecting to Card Form...' : t('paywall.waitingConfirm')}</span>
                    </>
                  ) : paymentMethod === 'paystack' ? (
                    <>
                      <CreditCard size={16} />
                      <span>
                        {currentTierRank > 0
                          ? (language === 'sw'
                              ? `Pandisha hadi KSh ${activePlan.amountKes} kwa Kadi`
                              : `Upgrade with Card (KSh ${activePlan.amountKes})`)
                          : (language === 'sw'
                              ? `Lipa KSh ${activePlan.amountKes} kwa Kadi (Visa / Mastercard)`
                              : `Pay KSh ${activePlan.amountKes} with Card (Visa / Mastercard)`)}
                      </span>
                    </>
                  ) : currentTierRank > 0 ? (
                    <span>
                      {t('paywall.upgradeButton', {
                        plan: t(`paywall.plan${selectedPlan.charAt(0).toUpperCase() + selectedPlan.slice(1)}` as any),
                        amount: activePlan.amountKes,
                      })}
                    </span>
                  ) : autoRenewWithMpesa && selectedPlan === 'monthly' ? (
                    t('paywall.payButtonAutoRenew', { amount: activePlan.amountKes })
                  ) : (
                    t('paywall.payButton', { amount: activePlan.amountKes })
                  )}
                </button>

                {/* Hybrid Free-Tier Bridge for Micro Drama Cliffhangers: Daily Streak, Watch 15s Ad, or Share on WhatsApp */}
                {isEpisodicCliffhanger &&
                  video &&
                  !activePass &&
                  (streakCheckInAvailable ||
                    streakState.bonusUnlockCredits > 0 ||
                    remainingAdUnlocks > 0 ||
                    remainingShareUnlocks > 0 ||
                    adCountdown !== null) && (
                  <div className="pt-2.5 border-t border-zinc-800/80 space-y-2">
                    {adCountdown !== null ? (
                      <div className="rounded-xl border border-amber-500/40 bg-gradient-to-br from-amber-950/50 via-zinc-900 to-zinc-950 p-3 text-center space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                          <span>
                            {activeSponsorAd?.advertiserName || getActiveSponsor()?.name || 'TubeTV Sponsor Spot'}
                          </span>
                          <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-amber-200">
                            {adStepsTotal > 1 ? `Ad ${adStepIndex}/${adStepsTotal} · ` : ''}
                            Non-Skippable · {adCountdown}s
                          </span>
                        </div>

                        {activeSponsorAd?.videoUrl ? (
                          <div className="relative w-full aspect-video rounded-lg overflow-hidden bg-black border border-zinc-800">
                            <video
                              ref={adVideoRef}
                              data-ad-player="true"
                              playsInline
                              autoPlay
                              loop
                              controls={false}
                              disablePictureInPicture
                              controlsList="nodownload noplaybackrate nofullscreen"
                              onContextMenu={(e) => e.preventDefault()}
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => setAdMuted((m) => !m)}
                              aria-label={adMuted ? 'Unmute ad' : 'Mute ad'}
                              className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 border border-white/20 text-white"
                            >
                              {adMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                            </button>
                            {activeSponsorAd.clickUrl && (
                              <a
                                href={activeSponsorAd.clickUrl}
                                target="_blank"
                                rel="noopener noreferrer sponsored"
                                className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-amber-500/90 px-2.5 py-0.5 text-[10px] font-extrabold text-zinc-950"
                              >
                                Learn more <ExternalLink size={10} />
                              </a>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs font-semibold text-white py-2">
                            {getActiveSponsor()?.tagline ||
                              (language === 'sw'
                                ? `Inafungua Kipindi ${episodeNumber} bure...`
                                : `Unlocking Episode ${episodeNumber} free in ${adCountdown}s...`)}
                          </p>
                        )}

                        <div className="w-full h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                          <div
                            className="h-full bg-amber-400 transition-all duration-1000"
                            style={{
                              width: `${Math.min(
                                100,
                                (((activeSponsorAd?.durationSeconds || AD_UNLOCK_DURATION_SECONDS) - adCountdown) /
                                  (activeSponsorAd?.durationSeconds || AD_UNLOCK_DURATION_SECONDS)) *
                                  100,
                              )}%`,
                            }}
                          />
                        </div>
                        <p className="text-[11px] font-bold text-amber-300">
                          {adPausedHidden
                            ? 'Paused — stay on this screen to finish the ad'
                            : adStepsTotal > 1 && adStepIndex < adStepsTotal
                              ? `Ad ${adStepIndex} of ${adStepsTotal} · ${adCountdown}s left (then 1 more 30s ad)`
                              : language === 'sw'
                                ? `Subiri sekunde ${adCountdown}... (Usiruke)`
                                : `Keep watching · Unlocks in ${adCountdown}s`}
                        </p>
                      </div>
                    ) : (
                      <>
                        <p className="text-[11px] font-semibold text-zinc-400 text-center">
                          {language === 'sw'
                            ? `Au fungua Kipindi ${episodeNumber} pekee BURE:`
                            : `Or unlock just Episode ${episodeNumber} FREE:`}
                        </p>
                        {(streakCheckInAvailable || streakState.bonusUnlockCredits > 0) && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={handleStreakUnlock}
                            className="w-full flex items-center justify-between rounded-xl border border-rose-500/45 bg-gradient-to-r from-rose-600/20 via-amber-500/15 to-rose-600/20 hover:from-rose-600/30 hover:to-rose-600/30 px-3 py-2 text-xs font-bold text-white transition-all cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <span>🔥</span>
                              <span>
                                {streakCheckInAvailable
                                  ? language === 'sw'
                                    ? `Ingia Leo (Siku ${streakState.currentStreak + 1}) & Fungua Bure`
                                    : `Daily Check-In (Day ${streakState.currentStreak + 1}) · Unlock Free`
                                  : language === 'sw'
                                    ? `Tumia Bonasi ya Mfululizo (${streakState.bonusUnlockCredits})`
                                    : `Use Binge Streak Bonus (${streakState.bonusUnlockCredits} left)`}
                              </span>
                            </span>
                            <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-extrabold text-white">
                              FREE
                            </span>
                          </button>
                        )}
                        <div className="grid grid-cols-2 gap-2">
                          {adPoolLoaded && adPool.length === 0 ? (
                            <button
                              type="button"
                              onClick={() => setSelectedPlan('daily')}
                              className="flex flex-col items-center justify-center gap-0.5 rounded-xl border border-zinc-700/80 bg-zinc-900/80 hover:border-amber-500/50 px-2.5 py-2 text-center text-zinc-300 transition-colors cursor-pointer"
                            >
                              <span className="text-[11px] font-bold text-amber-200 leading-snug">
                                {language === 'sw'
                                  ? 'Samahani hakuna matangazo leo'
                                  : 'Sorry no ads today'}
                              </span>
                              <span className="text-[10px] text-zinc-400 leading-tight">
                                {language === 'sw'
                                  ? 'Fungua vipindi vyote kwa 10 bob daily'
                                  : 'Unlock unlimited shows for only 10 bob daily'}
                              </span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy || remainingAdUnlocks <= 0 || !adPoolLoaded}
                              onClick={handleStartAdUnlock}
                              className="flex flex-col items-center justify-center gap-0.5 rounded-xl border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 disabled:opacity-40 px-2.5 py-2 text-amber-200 transition-colors cursor-pointer"
                            >
                              <span className="inline-flex items-center gap-1 text-xs font-bold">
                                <PlayCircle size={14} className="text-amber-400" />
                                {!adPoolLoaded
                                  ? 'Checking ads...'
                                  : nextAdCost === 2
                                    ? language === 'sw'
                                      ? 'Matangazo 2 (60s)'
                                      : 'Watch 2 Ads (60s)'
                                    : language === 'sw'
                                      ? 'Tangazo (30s)'
                                      : 'Watch 30s Ad'}
                              </span>
                              <span className="text-[10px] text-amber-300/80">
                                {remainingAdUnlocks}{' '}
                                {nextAdCost === 2
                                  ? 'extra ep left'
                                  : language === 'sw'
                                    ? 'zimesalia leo'
                                    : 'left today'}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy || remainingShareUnlocks <= 0}
                            onClick={handleShareToUnlock}
                            className="flex flex-col items-center justify-center gap-0.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 disabled:opacity-40 px-2.5 py-2 text-emerald-200 transition-colors cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-1 text-xs font-bold">
                              <Share2 size={14} className="text-emerald-400" />
                              {language === 'sw' ? 'Shiriki WhatsApp' : 'Share WhatsApp'}
                            </span>
                            <span className="text-[10px] text-emerald-300/80">
                              {remainingShareUnlocks} {language === 'sw' ? 'zimesalia leo' : 'left today'}
                            </span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </form>
            )) : deviceConflict ? (
              <div className="bg-zinc-900 border border-amber-500/40 rounded-2xl p-5 text-center space-y-3 animate-in fade-in zoom-in-95">
                <div className="w-12 h-12 rounded-full bg-amber-500/20 text-amber-400 mx-auto flex items-center justify-center">
                  <Laptop className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">Pass Active on Another Screen</h4>
                  <p className="text-xs text-zinc-300 mt-1.5 leading-relaxed">
                    Your TubeTV pass for <strong className="text-white">{phone}</strong> is currently playing on another screen.
                    TubeTV enforces a <strong>1-device policy</strong>.
                  </p>
                </div>
                <div className="pt-2 flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleRestore(undefined, true)}
                    className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-lg shadow-amber-950/40"
                  >
                    {status === 'restoring' ? (
                      <>
                        <Loader2 size={15} className="animate-spin" />
                        <span>Logging out other screen...</span>
                      </>
                    ) : (
                      <>
                        <LogOut size={15} />
                        <span>Log out other device & watch here</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeviceConflict(false)}
                    className="w-full py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white text-xs font-semibold transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : restoreExpiredInfo ? (
              <div className="bg-zinc-900 border border-amber-500/40 rounded-2xl p-5 text-center space-y-3.5 animate-in fade-in zoom-in-95">
                <div className="w-12 h-12 rounded-full bg-amber-500/20 text-amber-400 mx-auto flex items-center justify-center">
                  <Clock className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">{t('paywall.passExpiredTitle')}</h4>
                  <p className="text-xs text-zinc-300 mt-1.5 leading-relaxed">
                    {t('paywall.passExpiredBody', { phone: restoreExpiredInfo.phone || phone })}
                  </p>
                </div>
                <div className="pt-2 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => handleExtendWatching(restoreExpiredInfo.tier)}
                    className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-950/40 cursor-pointer"
                  >
                    <Sparkles size={14} />
                    <span>{t('paywall.extendWatching')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestoreExpiredInfo(null)}
                    className="w-full py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Try another phone number
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => handleRestore(e, false)} className="space-y-4">
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Enter the phone number you used to subscribe. If active on another device, you can switch playback to this screen.
                </p>

                <div>
                  <label htmlFor="restore-phone" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Phone Number
                  </label>
                  <div className="relative">
                    <div className="absolute left-3.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-emerald-400">
                      <Smartphone size={16} />
                    </div>
                    <input
                      id="restore-phone"
                      type="tel"
                      required
                      placeholder="0712 345 678"
                      value={phone}
                      onChange={(e) => handlePhoneChange(e.target.value)}
                      disabled={isBusy}
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-xl pl-10 pr-4 py-3 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500 transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setShowAdvancedRef(!showAdvancedRef)}
                    className="text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1 transition-colors"
                  >
                    {showAdvancedRef ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    <span>Have an M-Pesa receipt code or Paystack ref? (Optional)</span>
                  </button>

                  {showAdvancedRef && (
                    <div className="mt-2 animate-in fade-in duration-200">
                      <input
                        id="restore-reference"
                        type="text"
                        maxLength={32}
                        placeholder="e.g. QKH89X2LMS or TUBE_..."
                        value={receipt}
                        onChange={(e) => setReceipt(e.target.value.toUpperCase())}
                        disabled={isBusy}
                        className="w-full bg-zinc-900/80 border border-zinc-700 rounded-xl px-4 py-2.5 text-xs font-mono uppercase text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  )}
                </div>

                {errorMessage && (
                  <div role="alert" className="p-3.5 bg-red-950/60 border border-red-800/80 rounded-xl text-xs text-red-200 space-y-2">
                    <p>{errorMessage}</p>
                    {errorMessage.toLowerCase().includes('expired') && (
                      <button
                        type="button"
                        onClick={() => handleExtendWatching()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition shadow cursor-pointer"
                      >
                        <Sparkles size={13} />
                        <span>{t('paywall.extendWatching')}</span>
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isBusy || !phone.trim()}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-950/50 cursor-pointer"
                >
                  {status === 'restoring' ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Checking active pass...</span>
                    </>
                  ) : (
                    <span>Restore Pass on This Device</span>
                  )}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default PaywallModal;
