import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Camera,
  ImagePlus,
  Loader2,
  Mail,
  Mic,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { TubeTVMark } from './TubeTVLogo';

export type AskTubeActionTarget =
  | 'home'
  | 'movies'
  | 'creators'
  | 'creator_portal'
  | 'apply_creator'
  | 'buy_pass'
  | 'restore_pass'
  | 'contact'
  | 'settings';

export interface AskTubeAction {
  label: string;
  target: AskTubeActionTarget;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  imagePreview?: string;
  audioLabel?: string;
  actions?: AskTubeAction[];
}

interface AskTubeWidgetProps {
  onNavigateAction: (target: AskTubeActionTarget, contextSummary?: string) => void;
}

const QUICK_PROMPTS = [
  'How do I get Creator Access & publish?',
  'Help with M-Pesa or Credit Card pass',
  'How do I restore my active pass?',
  'How do I install the TubeTV app?',
];

async function compressImageToBase64(file: Blob): Promise<{ mimeType: string; data: string; previewUrl: string }> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read image'));
      el.src = bitmapUrl;
    });
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(img, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const base64 = dataUrl.split(',')[1] || '';
    return { mimeType: 'image/jpeg', data: base64, previewUrl: dataUrl };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      resolve(res.split(',')[1] || '');
    };
    reader.onerror = () => reject(new Error('Could not encode audio'));
    reader.readAsDataURL(blob);
  });
}

function renderFormattedText(text: string) {
  return text.split('\n').map((line, idx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <p key={idx} className={idx > 0 ? 'mt-1.5' : ''}>
        {parts.map((part, i) =>
          part.startsWith('**') && part.endsWith('**') ? (
            <strong key={i} className="font-bold text-white">
              {part.slice(2, -2)}
            </strong>
          ) : (
            <React.Fragment key={i}>{part}</React.Fragment>
          ),
        )}
      </p>
    );
  });
}

export default function AskTubeWidget({ onNavigateAction }: AskTubeWidgetProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text:
        "Karibu! I'm **Ask Tube** — your TubeTV guide. Type a question, record a **voice note** (English, Kiswahili, or Sheng), or attach a **screenshot/snapshot** and I'll help you sort it out fast.",
      actions: [
        { label: 'Creator Portal', target: 'creator_portal' },
        { label: 'Restore My Pass', target: 'restore_pass' },
        { label: 'Contact Support', target: 'contact' },
      ],
    },
  ]);
  const [input, setInput] = useState('');
  const [pendingImage, setPendingImage] = useState<{ mimeType: string; data: string; previewUrl: string } | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open, sending]);

  useEffect(() => {
    const onOpenAskTube = () => setOpen(true);
    window.addEventListener('tubetv:open-ask-tube', onOpenAskTube);
    return () => {
      window.removeEventListener('tubetv:open-ask-tube', onOpenAskTube);
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const buildConversationSummary = () => {
    const recent = messages
      .slice(-4)
      .map((m) => `${m.role === 'user' ? 'Me' : 'Ask Tube'}: ${m.text}`)
      .join('\n\n');
    return `--- Ask Tube Chat Summary ---\n${recent}`;
  };

  const sendMessage = async (opts?: {
    overrideText?: string;
    audioPayload?: { mimeType: string; data: string; durationSec: number };
  }) => {
    const text = (opts?.overrideText ?? input).trim();
    const imgPayload = pendingImage;
    const audioPayload = opts?.audioPayload;

    if (!text && !imgPayload && !audioPayload) return;
    if (sending) return;

    setNotice('');
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: text || (audioPayload ? `Voice message (${audioPayload.durationSec}s)` : 'Attached a screenshot'),
      imagePreview: imgPayload?.previewUrl,
      audioLabel: audioPayload ? `Voice note · ${audioPayload.durationSec}s` : undefined,
    };

    const historyForApi = messages.slice(-6).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setPendingImage(null);
    setSending(true);

    try {
      const response = await fetch('/api/ask-tube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          currentPath: typeof window !== 'undefined' ? window.location.pathname : '/',
          history: historyForApi,
          image: imgPayload ? { mimeType: imgPayload.mimeType, data: imgPayload.data } : undefined,
          audio: audioPayload ? { mimeType: audioPayload.mimeType, data: audioPayload.data } : undefined,
        }),
      });
      const res = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        reply?: string;
        actions?: AskTubeAction[];
        error?: string;
      };

      if (res.ok && res.reply) {
        setMessages((prev) => [
          ...prev,
          {
            id: `m-${Date.now()}`,
            role: 'model',
            text: String(res.reply),
            actions: Array.isArray(res.actions) ? (res.actions as AskTubeAction[]) : undefined,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `m-${Date.now()}`,
            role: 'model',
            text:
              res.error ||
              "I couldn't reach Ask Tube right now. You can message our support team directly at **pkariuki@onfonmedia.com** and we'll help right away.",
            actions: [{ label: 'Contact Support', target: 'contact' }],
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'model',
          text:
            "Connection hiccup — please try again or message our support team directly at **pkariuki@onfonmedia.com**.",
          actions: [{ label: 'Contact Support', target: 'contact' }],
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setNotice('Please select a PNG, JPG, or WebP screenshot/photo.');
      return;
    }
    try {
      setNotice('');
      const compressed = await compressImageToBase64(file);
      setPendingImage(compressed);
    } catch {
      setNotice('Could not read that image. Try another screenshot.');
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      if (items[i].type.startsWith('image/')) {
        const blob = items[i].getAsFile();
        if (blob) {
          e.preventDefault();
          try {
            const compressed = await compressImageToBase64(blob);
            setPendingImage(compressed);
            setNotice('');
          } catch {
            setNotice('Could not paste that screenshot.');
          }
          return;
        }
      }
    }
  };

  const handleCaptureSnapshot = async () => {
    setNotice('');
    const mediaDevices = navigator.mediaDevices as MediaDevices & {
      getDisplayMedia?: (constraints?: DisplayMediaStreamOptions) => Promise<MediaStream>;
    };
    if (!mediaDevices?.getDisplayMedia) {
      // Mobile browsers don't support getDisplayMedia — open gallery/camera picker cleanly
      fileInputRef.current?.click();
      return;
    }
    try {
      const stream = await mediaDevices.getDisplayMedia({
        video: { frameRate: 1 },
        audio: false,
      });
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      await new Promise((r) => window.setTimeout(r, 150));
      const canvas = document.createElement('canvas');
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(video.videoWidth || 1, video.videoHeight || 1));
      canvas.width = Math.max(1, Math.round((video.videoWidth || 1280) * scale));
      canvas.height = Math.max(1, Math.round((video.videoHeight || 720) * scale));
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
      stream.getTracks().forEach((t) => t.stop());
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      setPendingImage({
        mimeType: 'image/jpeg',
        data: dataUrl.split(',')[1] || '',
        previewUrl: dataUrl,
      });
    } catch {
      // User cancelled screen picker or browser blocked it
      setNotice('Snapshot cancelled — you can also attach a screenshot using the image button.');
    }
  };

  const startRecording = async () => {
    setNotice('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setNotice('Voice recording is not supported in this browser. Please type your question.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      const startedAt = Date.now();
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        setRecording(false);
        const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        setRecordSeconds(0);
        const mime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mime });
        if (blob.size < 400) return;
        try {
          const base64 = await blobToBase64(blob);
          await sendMessage({
            audioPayload: { mimeType: mime.split(';')[0], data: base64, durationSec },
          });
        } catch {
          setNotice('Could not send voice note. Please try again.');
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => {
          if (s >= 29) {
            recorder.stop();
            return 30;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      setNotice('Microphone permission denied. Allow mic access or type your question.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  return (
    <>
      {/* Floating Ask Tube launcher pill (desktop only — mobile opens cleanly from Menu to prevent bottom-bar collisions) */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Ask Tube assistant"
          className="hidden md:inline-flex fixed bottom-6 right-6 z-[115] items-center gap-2 rounded-full border border-red-500/40 bg-zinc-950/95 hover:bg-zinc-900 px-4 py-2.5 text-sm font-black text-white shadow-2xl shadow-black/60 backdrop-blur-md transition-transform hover:scale-[1.03] active:scale-[0.98] cursor-pointer"
        >
          <span className="relative flex items-center justify-center">
            <TubeTVMark size={22} />
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-zinc-950" />
          </span>
          <span>Ask Tube</span>
          <Sparkles size={14} className="text-amber-400" />
        </button>
      )}

      {/* Ask Tube Chat Drawer / Panel */}
      {open && (
        <div
          role="dialog"
          aria-label="Ask Tube Support Assistant"
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-6 right-3 md:right-6 z-[140] flex h-[min(78vh,600px)] w-[min(calc(100vw-24px),400px)] flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 text-white shadow-2xl shadow-black/80"
          onPaste={handlePaste}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-zinc-800 bg-gradient-to-r from-[#19080b] via-zinc-950 to-zinc-950 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <TubeTVMark size={26} />
              <div>
                <div className="flex items-center gap-1.5 text-sm font-black text-white leading-none">
                  <span>Ask Tube</span>
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                    24/7 Guide
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-zinc-400">
                  Text, Voice &amp; Screenshots · Viewer &amp; Creator Help
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onNavigateAction('contact', buildConversationSummary());
                }}
                title="Message human support (pkariuki@onfonmedia.com)"
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
              >
                <Mail size={16} />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Ask Tube"
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
              >
                <X size={17} />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-red-600 text-white rounded-br-sm'
                      : 'bg-zinc-900 border border-zinc-800 text-zinc-200 rounded-bl-sm'
                  }`}
                >
                  {msg.imagePreview && (
                    <img
                      src={msg.imagePreview}
                      alt="Uploaded screenshot"
                      className="mb-2 max-h-40 w-full rounded-lg object-cover border border-white/15"
                    />
                  )}
                  {msg.audioLabel && (
                    <div className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-black/25 px-2.5 py-0.5 text-[10px] font-bold">
                      <Mic size={11} />
                      <span>{msg.audioLabel}</span>
                    </div>
                  )}
                  <div>{renderFormattedText(msg.text)}</div>
                </div>

                {msg.actions && msg.actions.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5 max-w-[92%]">
                    {msg.actions.map((act) => (
                      <button
                        key={`${msg.id}-${act.target}`}
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onNavigateAction(
                            act.target,
                            act.target === 'contact' ? buildConversationSummary() : undefined,
                          );
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-900/90 hover:border-red-500 hover:text-white px-2.5 py-1 text-[11px] font-bold text-zinc-200 transition-colors cursor-pointer"
                      >
                        <span>{act.label}</span>
                        <ArrowUpRight size={11} className="text-red-400" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-zinc-400 px-1">
                <Loader2 size={14} className="animate-spin text-red-500" />
                <span>Ask Tube is checking...</span>
              </div>
            )}

            {/* Quick prompts only on initial welcome state */}
            {messages.length === 1 && !sending && (
              <div className="pt-1 flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendMessage({ overrideText: q })}
                    className="rounded-xl border border-zinc-800 bg-zinc-900/70 hover:border-red-500/60 hover:bg-zinc-900 px-2.5 py-1.5 text-[11px] text-zinc-300 text-left transition-colors cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Pending Image Preview */}
          {pendingImage && (
            <div className="flex items-center justify-between gap-2 border-t border-zinc-800 bg-zinc-900/80 px-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={pendingImage.previewUrl}
                  alt="Attached preview"
                  className="h-10 w-10 rounded-lg object-cover border border-zinc-700"
                />
                <span className="truncate text-[11px] text-zinc-300">Screenshot attached — add a note or tap send</span>
              </div>
              <button
                type="button"
                onClick={() => setPendingImage(null)}
                aria-label="Remove attached image"
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white cursor-pointer"
              >
                <Trash2 size={14} />
              </button>
            </div>
          )}

          {notice && (
            <div className="border-t border-amber-500/30 bg-amber-950/40 px-3 py-1.5 text-[11px] text-amber-200">
              {notice}
            </div>
          )}

          {/* Input Bar */}
          <div className="border-t border-zinc-800 bg-zinc-950 p-2.5">
            {recording ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-red-500/50 bg-red-950/40 px-3 py-2">
                <div className="flex items-center gap-2 text-xs font-bold text-red-200">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse" />
                  <span>Recording voice note… 0:{String(recordSeconds).padStart(2, '0')}</span>
                </div>
                <button
                  type="button"
                  onClick={stopRecording}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-600 hover:bg-red-500 px-3 py-1.5 text-xs font-black text-white cursor-pointer"
                >
                  <Square size={11} className="fill-current" />
                  <span>Send Audio</span>
                </button>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage();
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach screenshot or image"
                  aria-label="Attach screenshot or image"
                  className="rounded-xl p-2 text-zinc-400 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
                >
                  <ImagePlus size={17} />
                </button>
                <button
                  type="button"
                  onClick={handleCaptureSnapshot}
                  title="Capture screen snapshot"
                  aria-label="Capture screen snapshot"
                  className="rounded-xl p-2 text-zinc-400 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
                >
                  <Camera size={17} />
                </button>
                <button
                  type="button"
                  onClick={startRecording}
                  title="Record voice note"
                  aria-label="Record voice note"
                  className="rounded-xl p-2 text-zinc-400 hover:bg-zinc-900 hover:text-red-400 transition-colors cursor-pointer"
                >
                  <Mic size={17} />
                </button>
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask anything about TubeTV..."
                  className="min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-red-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sending || (!input.trim() && !pendingImage)}
                  aria-label="Send message"
                  className="rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 p-2 text-white transition-colors cursor-pointer"
                >
                  <Send size={16} />
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
