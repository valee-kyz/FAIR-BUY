import { useCallback, useEffect, useState } from 'react'

const SEEN_KEY = 'fairbuy_splash_intro_v2_seen'
const LOGO_SRC = '/gst-logo.jpeg'
const ANIMATED_DURATION_MS = 2600
const REDUCED_DURATION_MS = 1500

function hasPlayedThisSession(): boolean {
  try {
    return window.sessionStorage.getItem(SEEN_KEY) === '1'
  } catch {
    return false
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export default function SplashIntro() {
  const [reduced] = useState(prefersReducedMotion)
  const [visible, setVisible] = useState(() => !hasPlayedThisSession())

  const dismiss = useCallback(() => {
    try {
      window.sessionStorage.setItem(SEEN_KEY, '1')
    } catch {
      /* storage unavailable; the overlay simply stops for this mount */
    }
    setVisible(false)
  }, [])

  useEffect(() => {
    if (!visible) return
    const timer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem(SEEN_KEY, '1')
      } catch {
        /* storage unavailable; the overlay simply stops for this mount */
      }
      setVisible(false)
    }, reduced ? REDUCED_DURATION_MS : ANIMATED_DURATION_MS)
    return () => window.clearTimeout(timer)
  }, [visible, reduced])

  if (!visible) return null

  return (
    <div
      className="fb-splash pointer-events-none fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_50%_32%,#12335c_0%,#0B2545_56%,#081a33_100%)] px-6 text-center"
      aria-label="FAIR-BUY intro"
    >
      <style>{`
        @keyframes fb-splash-left {
          0% { opacity: 0; transform: translateX(0) scale(.9); }
          12% { opacity: 1; transform: translateX(0) scale(1); }
          42% { transform: translateX(-62%) scale(.92) rotate(-4deg); }
          70% { transform: translateX(0) scale(1) rotate(0deg); }
          78% { transform: translateX(2%) scale(1.02); }
          100% { transform: translateX(0) scale(1); }
        }
        @keyframes fb-splash-right {
          0% { opacity: 0; transform: translateX(0) scale(.9); }
          12% { opacity: 1; transform: translateX(0) scale(1); }
          42% { transform: translateX(62%) scale(.92) rotate(4deg); }
          70% { transform: translateX(0) scale(1) rotate(0deg); }
          78% { transform: translateX(-2%) scale(1.02); }
          100% { transform: translateX(0) scale(1); }
        }
        @keyframes fb-splash-text {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes fb-splash-exit {
          from { opacity: 1; }
          to { opacity: 0; }
        }
        .fb-splash {
          animation: fb-splash-exit 500ms ease 2050ms both;
        }
        .fb-splash-left {
          animation: fb-splash-left 1750ms cubic-bezier(.22,.9,.28,1) both;
        }
        .fb-splash-right {
          animation: fb-splash-right 1750ms cubic-bezier(.22,.9,.28,1) both;
        }
        .fb-splash-text {
          animation: fb-splash-text 700ms cubic-bezier(.22,.9,.28,1) 1150ms both;
        }
        @keyframes fb-splash-left-soft {
          0% { opacity: 0; transform: translateX(0); }
          15% { opacity: 1; }
          45% { transform: translateX(-16%); }
          75%, 100% { transform: translateX(0); }
        }
        @keyframes fb-splash-right-soft {
          0% { opacity: 0; transform: translateX(0); }
          15% { opacity: 1; }
          45% { transform: translateX(16%); }
          75%, 100% { transform: translateX(0); }
        }
        @media (prefers-reduced-motion: reduce) {
          .fb-splash {
            animation: fb-splash-exit 300ms ease 1150ms both;
          }
          .fb-splash-left {
            animation: fb-splash-left-soft 1100ms cubic-bezier(.22,.9,.28,1) both;
          }
          .fb-splash-right {
            animation: fb-splash-right-soft 1100ms cubic-bezier(.22,.9,.28,1) both;
          }
          .fb-splash-text {
            animation: fb-splash-text 500ms cubic-bezier(.22,.9,.28,1) 650ms both;
          }
        }
      `}</style>

      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -top-40 left-1/2 h-[30rem] w-[30rem] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(201,162,39,.22),transparent_68%)]" />
        <div className="absolute bottom-[-14rem] left-1/2 h-[28rem] w-[46rem] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(227,192,92,.12),transparent_72%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,.045)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.045)_1px,transparent_1px)] bg-[size:44px_44px] [mask-image:radial-gradient(ellipse_at_center,black_25%,transparent_76%)]" />
      </div>

      <button
        type="button"
        onClick={dismiss}
        className="pointer-events-auto absolute top-4 right-4 z-10 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white backdrop-blur transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E3C05C] sm:top-6 sm:right-6"
      >
        Skip
      </button>

      <div className="relative mb-7 grid h-36 w-36 place-items-center sm:h-44 sm:w-44">
        <span aria-hidden="true" className="absolute -inset-5 rounded-full border border-[#E3C05C]/10" />
        <span aria-hidden="true" className="absolute inset-0 rounded-full border border-[#E3C05C]/25" />
        <div className="relative h-full w-full drop-shadow-[0_18px_35px_rgba(0,0,0,.35)]">
          <img
            src={LOGO_SRC}
            alt="GST compass and globe logo"
            className="fb-splash-left absolute inset-0 h-full w-full object-contain"
            style={{ clipPath: 'inset(0 50% 0 0)' }}
          />
          <img
            src={LOGO_SRC}
            alt=""
            aria-hidden="true"
            className="fb-splash-right absolute inset-0 h-full w-full object-contain"
            style={{ clipPath: 'inset(0 0 0 50%)' }}
          />
        </div>
      </div>

      <div className="fb-splash-text relative">
        <p className="text-2xl font-extrabold tracking-[.28em] text-white sm:text-4xl">FAIR-BUY</p>
        <div aria-hidden="true" className="mx-auto mt-4 h-px w-20 bg-gradient-to-r from-transparent via-[#E3C05C] to-transparent" />
        <p className="mt-3 text-sm font-medium tracking-[.08em] text-[#E3C05C] sm:text-base">
          Shop Smart. Pay Your Way.
        </p>
      </div>
    </div>
  )
}
