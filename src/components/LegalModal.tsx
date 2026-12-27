import { useEffect, useState } from 'react'
import { FileText, HeartHandshake, Lock, ShieldCheck, X } from 'lucide-react'

export type LegalTab = 'pledge' | 'privacy' | 'terms'

interface LegalModalProps {
  isOpen: boolean
  initialTab?: LegalTab
  onClose: () => void
}

const LEGAL_TABS: Array<{ id: LegalTab; label: string; icon: typeof HeartHandshake }> = [
  { id: 'pledge', label: 'Fair Play Pledge', icon: HeartHandshake },
  { id: 'privacy', label: 'Privacy Policy', icon: Lock },
  { id: 'terms', label: 'Terms & Refunds', icon: FileText },
]

export function LegalModal({ isOpen, initialTab = 'pledge', onClose }: LegalModalProps) {
  const [activeTab, setActiveTab] = useState<LegalTab>(initialTab)

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab)
    }
  }, [isOpen, initialTab])

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-5">
      {/* Backdrop */}
      <div
        aria-hidden="true"
        data-testid="legal-modal-backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
      />

      {/* Dialog */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-modal-title"
        data-testid="legal-modal"
        className="relative z-10 w-full max-w-2xl rounded-2xl rc-card border border-[#4a4742] shadow-2xl flex flex-col max-h-[85dvh] overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-[#3d3b38] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 text-[#a3d160] shrink-0" />
            <div className="min-w-0">
              <h2
                id="legal-modal-title"
                className="text-sm sm:text-base font-black text-white truncate"
              >
                Re:Chess — Fair Play, Privacy &amp; Terms
              </h2>
              <p className="text-[11px] text-stone-400 truncate">
                Player-first indie chess studio · Last updated December 2026
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close legal modal"
            onClick={onClose}
            className="p-2 min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-stone-300 hover:text-white hover:bg-[#302e2b] transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Legal and Fair Play sections"
          className="flex gap-1.5 px-4 sm:px-5 py-2.5 border-b border-[#302e2b] bg-[#1b1a18]/60 overflow-x-auto shrink-0"
        >
          {LEGAL_TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`legal-tab-${id}`}
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-[#81b64c]/20 text-[#a3d160] border border-[#81b64c]/50'
                    : 'text-stone-300 hover:text-white hover:bg-[#2a2825] border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            )
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4 space-y-4 text-xs sm:text-sm text-stone-300 leading-relaxed">
          {activeTab === 'pledge' && (
            <div className="space-y-4" data-testid="legal-panel-pledge">
              <div className="rounded-xl bg-[#81b64c]/12 border border-[#81b64c]/40 p-4 space-y-1.5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#a3d160]">
                  Our Permanent Promise to Players
                </div>
                <p className="text-sm font-bold text-white">
                  100% Free to Play · Zero Ads Forever · Zero Subscriptions · Zero Pay-to-Win ·
                  Every Optional Upgrade Strictly ≤ $4.99 One-Time.
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-extrabold text-white">Always Free for Everyone</h3>
                <ul className="list-disc pl-5 space-y-1.5 text-stone-300">
                  <li>
                    <strong className="text-stone-100">All 14 Game Modes:</strong> Full 240-stage
                    Story Campaign (White &amp; Black), Daily Blueprints, Quick Play Studio,
                    Zero-to-Chess Academy, Sensei Coach, Crime Scene Detective, 1v1 Sabotage, 1v1
                    Race, 2P Co-op, 32-Player Royale Cup, Creator Studio, and Leaderboards.
                  </li>
                  <li>
                    <strong className="text-stone-100">Zero Ads &amp; Zero Energy Timers:</strong>{' '}
                    No interstitial videos, no banner clutter, no lives system, and no dark-pattern
                    nagging.
                  </li>
                  <li>
                    <strong className="text-stone-100">12 Free Ambient Soundscapes &amp; 2D/3D:</strong>{' '}
                    Every audio atmosphere, UI palette, and 2D/3D board mode is included free.
                  </li>
                  <li>
                    <strong className="text-stone-100">Earnable Cosmetics:</strong> Blueprint Coins
                    are earned naturally just by playing and solving boards.
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-extrabold text-white">
                  Honest, One-Time Supporter Upgrades (All ≤ $4.99)
                </h3>
                <p>
                  Optional upgrades like the <strong className="text-amber-200">Re:Chess Club
                  Lifetime Pass ($4.99)</strong>, the{' '}
                  <strong className="text-amber-200">Complete Cosmetics Vault ($4.99, or $2.99 for
                  Club members)</strong>, and curated Style Packs ($1.99–$2.49) are strictly
                  one-time purchases with zero recurring billing and zero competitive advantage in
                  gameplay or Elo ratings.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'privacy' && (
            <div className="space-y-4" data-testid="legal-panel-privacy">
              <p>
                Re:Chess is designed to respect your privacy by default. We do not run ad networks,
                we do not track you across websites, and we never sell or rent player data.
              </p>

              <div className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-white">1. Local Device Storage</h3>
                <p>
                  By default, your display name, Story stars, Daily streaks, Blueprint Coins,
                  cosmetic unlocks, and audio/visual preferences are stored locally in your
                  browser&apos;s <code className="text-[#a3d160]">localStorage</code>. You can clear
                  this data at any time through your browser settings.
                </p>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-white">
                  2. Optional Chess.com &amp; Lichess Verification
                </h3>
                <p>
                  If you choose to link a Chess.com or Lichess account in Profile &amp; Cloud,
                  Re:Chess queries only publicly available profile/rating endpoints (or standard
                  Lichess PKCE OAuth with read-only identity scope) to verify your handle and
                  display your public rating. Re:Chess never sees your chess passwords.
                </p>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-white">
                  3. Optional Firebase Cloud Sync &amp; Multiplayer
                </h3>
                <p>
                  Cloud Sync and live multiplayer rooms are completely optional. If you sign in with
                  Firebase Cloud Sync, your profile document and leaderboard entries are stored in
                  Firestore solely to sync your progress across devices and power shared rooms.
                </p>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-white">4. Payments &amp; Billing</h3>
                <p>
                  When live checkout is enabled, one-time purchases are processed securely by our
                  Merchant of Record (Paddle or Lemon Squeezy). Re:Chess never collects, processes,
                  or stores your credit card or banking details—we only receive confirmation of
                  which entitlement SKU to unlock for your account ID.
                </p>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-white">
                  5. Zero Ad-Tracking &amp; Zero Data Selling
                </h3>
                <p>
                  Re:Chess includes zero third-party ad SDKs, zero behavioral ad pixels, and zero
                  data brokers. For privacy or cloud-data deletion requests, contact the Re:Chess
                  studio maintainer via the repository or your payment receipt email.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'terms' && (
            <div className="space-y-4" data-testid="legal-panel-terms">
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 p-4 space-y-1">
                <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  14-Day No-Questions-Asked Refund Policy
                </div>
                <p className="text-xs sm:text-sm text-stone-200">
                  Changed your mind on a Re:Chess Club Pass, Cosmetics Vault, or Style Pack? Request
                  a full refund within <strong>14 days of purchase</strong> directly through your
                  Paddle or Lemon Squeezy receipt email—no hoops, no arguments.
                </p>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-white">1. One-Time Digital Goods</h3>
                <p>
                  All paid items in Re:Chess are one-time digital unlocks priced at or below $4.99
                  USD (plus applicable local taxes calculated at checkout by Paddle or Lemon
                  Squeezy). There are no recurring subscriptions or auto-renewals.
                </p>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-white">2. License &amp; Access</h3>
                <p>
                  Purchasing a Club Pass, Cosmetics Vault, or Style Pack grants you a personal,
                  non-transferable lifetime license to use those cosmetic and convenience perks
                  within Re:Chess. Entitlements tied to a Cloud Sync account follow you across
                  devices.
                </p>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-white">3. Fair Play &amp; Conduct</h3>
                <p>
                  Please play fairly in Daily Leaderboards, 1v1 Arenas, Co-op, and Royale Cup.
                  Attempting to tamper with leaderboard scores, spoof verified chess accounts, or
                  harass other players may result in leaderboard removal.
                </p>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-white">4. Service Availability</h3>
                <p>
                  Re:Chess is provided &ldquo;as is&rdquo; with care and ongoing updates. Core solo
                  gameplay runs directly in your browser so you can continue playing even without an
                  active cloud connection.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-[#302e2b] bg-[#1b1a18]/60 shrink-0">
          <span className="text-[11px] text-stone-400">
            Zero ads · Zero subscriptions · Always ≤ $4.99
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 min-h-[36px] rounded-lg bg-[#302e2b] hover:bg-[#3d3b38] border border-[#4a4742] text-xs font-bold text-white transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

export default LegalModal
