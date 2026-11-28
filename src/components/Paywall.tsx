import { useEffect, useState, type FormEvent } from 'react'
import { useAction } from 'convex/react'
import { ConvexError } from 'convex/values'
import { AtSign, CheckCircle2, ChevronDown, Loader2, Lock, Smartphone, Zap } from 'lucide-react'
import type { CountryCode } from 'libphonenumber-js'
import { Button } from '@/components/ui/button'
import {
  COUNTRY_OPTIONS,
  DEFAULT_COUNTRY,
  PAYMENT_COUNTRIES,
  countryLabel,
  parseMobileNumber,
} from '@/lib/phone'
import { cn } from '@/lib/utils'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'

// The two mobile money networks a reader can pay with. (iotec works out the network from
// the number, so this choice is only for the reader's reassurance.)
type Network = 'mtn' | 'airtel'

// The two tabs at the top of the card.
type Mode = 'new' | 'restore'

// idle -> form showing; waiting -> prompt sent, polling iotec; success -> unlocking.
type Phase = 'idle' | 'submitting' | 'waiting' | 'success'

const NETWORKS: { id: Network; label: string; dot: string }[] = [
  { id: 'mtn', label: 'MTN MoMo', dot: 'bg-amber-400' },
  { id: 'airtel', label: 'Airtel Money', dot: 'bg-red-500' },
]

// A small check. It catches typos, not every possible bad email.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
// iotec's staging numbers (only valid when payments run in ITX, the test currency).
const ITX_TEST_NUMBER = /^0111777(77|99|78|79)\d$/

// How often, and for how long, we ask iotec whether the reader has approved the prompt.
const POLL_FIRST_MS = 3000
const POLL_EVERY_MS = 4000
const POLL_GIVE_UP_MS = 2 * 60 * 1000

interface PaywallProps {
  blogId: Id<'blogs'>
  price: number
  currency: string // shown next to the price, e.g. 'UGX'
  // The currency payments are actually taken in: 'ITX' on staging, 'UGX' live,
  // null when payments aren't configured on the server yet.
  paymentCurrency: 'ITX' | 'UGX' | null
  // Called with the access key once the reader has paid (or restored a payment).
  onUnlock: (accessKey: string) => void
}

function errorText(error: unknown, fallback: string) {
  return error instanceof ConvexError && typeof error.data === 'string' ? error.data : fallback
}

export function Paywall({ blogId, price, currency, paymentCurrency, onUnlock }: PaywallProps) {
  const [mode, setMode] = useState<Mode>('new')
  const [network, setNetwork] = useState<Network>('mtn')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [country, setCountry] = useState<CountryCode>(DEFAULT_COUNTRY)
  const [error, setError] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  // The payment we're waiting on while the reader approves the prompt on their phone.
  const [pendingId, setPendingId] = useState<Id<'transactions'> | null>(null)

  const initiateCollection = useAction(api.iotecPay.iotecPayActions.initiateCollection)
  const checkCollectionStatus = useAction(api.iotecPay.iotecPayActions.checkCollectionStatus)
  const restoreAccess = useAction(api.iotecPay.iotecPayActions.restoreAccess)

  const isTest = paymentCurrency === 'ITX'
  const formattedPrice = `${currency} ${price.toLocaleString('en-US')}`
  const busy = phase !== 'idle'

  // While a payment is waiting, ask iotec every few seconds whether it went through.
  useEffect(() => {
    if (pendingId === null) return
    let cancelled = false
    let timer: number
    const startedAt = Date.now()

    const poll = async () => {
      try {
        const result = await checkCollectionStatus({ transactionId: pendingId })
        if (cancelled) return
        if (result.status === 'completed') {
          setPendingId(null)
          setPhase('success')
          onUnlock(pendingId)
          return
        }
        if (result.status === 'failed') {
          setPendingId(null)
          setPhase('idle')
          setError(result.message ?? 'The Mobile Money payment was declined. Please try again.')
          return
        }
      } catch {
        // iotec can be briefly unavailable while a payment settles; keep trying.
      }
      if (cancelled) return
      if (Date.now() - startedAt >= POLL_GIVE_UP_MS) {
        setPendingId(null)
        setPhase('idle')
        setError(
          'We haven’t received confirmation yet. If you approved the prompt, use “Returning Reader” with your email to check again.',
        )
        return
      }
      timer = window.setTimeout(poll, POLL_EVERY_MS)
    }

    timer = window.setTimeout(poll, POLL_FIRST_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [pendingId, checkCollectionStatus, onUnlock])

  function switchMode(next: Mode) {
    if (busy) return
    setMode(next)
    setError(null)
  }

  // The number in the local form the server expects ('0772123456' or a test number), or null.
  function localPhoneNumber(): string | null {
    if (isTest) {
      const digits = phone.replace(/\D/g, '')
      return ITX_TEST_NUMBER.test(digits) ? digits : null
    }
    // libphonenumber-js knows each country's real numbering rules (see src/lib/phone.ts).
    const fullNumber = parseMobileNumber(phone, country) // e.g. '+256772123456'
    if (fullNumber === null) return null
    return `0${fullNumber.replace(/^\+256/, '')}`
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    // Stop the browser from reloading the page.
    event.preventDefault()
    if (busy) return

    const trimmedEmail = email.trim()
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError('Please enter a valid email address.')
      return
    }

    if (mode === 'restore') {
      setError(null)
      setPhase('submitting')
      try {
        const key = await restoreAccess({ blogId, email: trimmedEmail })
        if (key) {
          setPhase('success')
          onUnlock(key)
        } else {
          setPhase('idle')
          setError('We couldn’t find a completed payment for this email and post.')
        }
      } catch (err) {
        setPhase('idle')
        setError(errorText(err, 'We couldn’t check your payment. Please try again.'))
      }
      return
    }

    if (!paymentCurrency) {
      setError('Payments aren’t available yet. Please try again later.')
      return
    }
    if (!isTest && !PAYMENT_COUNTRIES.includes(country)) {
      // The number may be real, but our payment provider can't charge it yet.
      setError('Mobile Money payments currently support Ugandan (+256) numbers only.')
      return
    }
    const phoneNumber = localPhoneNumber()
    if (phoneNumber === null) {
      setError(
        isTest
          ? 'Use an iotecPay test number, e.g. 0111777770.'
          : 'Please enter a valid mobile number, e.g. 0772 123 456.',
      )
      return
    }

    setError(null)
    setPhase('submitting')
    try {
      const result = await initiateCollection({ blogId, email: trimmedEmail, phoneNumber })
      if (result.status === 'completed') {
        // This email had already paid for this post.
        setPhase('success')
        onUnlock(result.transactionId)
      } else if (result.status === 'failed') {
        setPhase('idle')
        setError('This payment was declined. Please try again.')
      } else {
        setPhase('waiting')
        setPendingId(result.transactionId)
      }
    } catch (err) {
      setPhase('idle')
      setError(errorText(err, 'The payment couldn’t be started. Please try again.'))
    }
  }

  const fieldClass =
    'flex h-10 items-center gap-2 rounded-lg border border-input bg-card px-3 text-sm transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/20'

  return (
    // On phones the card is one narrow column. From tablet size up (sm:) it gets
    // wider and puts things side by side, so the whole card fits on one screen.
    <section
      aria-labelledby="paywall-title"
      className="mx-auto w-full max-w-md rounded-2xl border border-border bg-background p-5 shadow-xl shadow-stone-900/5 sm:max-w-2xl sm:p-6"
    >
      {/* Header: lock + title on one line, price underneath */}
      <div className="flex flex-col items-center text-center">
        <div className="flex flex-col items-center gap-2 sm:flex-row sm:gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600">
            <Lock aria-hidden="true" className="size-4" />
          </span>
          <h2
            id="paywall-title"
            className="font-serif text-xl leading-tight font-normal tracking-tight text-foreground"
          >
            Support Independent Writing &amp; Unlock Full Blog
          </h2>
        </div>
        <p className="mt-3 inline-flex items-center gap-2.5 rounded-full border border-amber-200 bg-amber-50 px-3.5 py-1">
          <span className="text-[0.6rem] font-medium tracking-widest text-stone-600 uppercase">
            One-time reader contribution
          </span>
          <span className="font-serif text-base font-semibold text-amber-700">{formattedPrice}</span>
        </p>
        {isTest && (
          <p className="mt-2 text-[0.7rem] text-muted-foreground">
            Test mode: payments use iotec’s ITX test currency. No real money is taken.
          </p>
        )}
      </div>

      {/* Tabs */}
      <div role="tablist" className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-border bg-secondary p-1">
        <TabButton active={mode === 'new'} disabled={busy} onClick={() => switchMode('new')}>
          New Access (Mobile Money)
        </TabButton>
        <TabButton active={mode === 'restore'} disabled={busy} onClick={() => switchMode('restore')}>
          Returning Reader (Restore)
        </TabButton>
      </div>

      {phase === 'waiting' ? (
        <WaitingMessage price={formattedPrice} />
      ) : phase === 'success' ? (
        <SuccessMessage />
      ) : (
        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          {mode === 'new' && !paymentCurrency && (
            <p role="alert" className="rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
              New payments aren’t available yet. If you’ve paid before, you can still restore access.
            </p>
          )}

          {mode === 'new' && !isTest && (
            <fieldset>
              <legend className="text-[0.65rem] font-medium tracking-widest text-muted-foreground uppercase">
                Select mobile money network
              </legend>
              <div className="mt-2 grid grid-cols-2 gap-2.5">
                {NETWORKS.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    aria-pressed={network === n.id}
                    onClick={() => setNetwork(n.id)}
                    className={cn(
                      'flex h-9 items-center justify-center gap-2 rounded-lg border px-3 text-xs transition-colors outline-none focus-visible:ring-3 focus-visible:ring-blue-500/30',
                      network === n.id
                        ? 'border-blue-600 bg-blue-50 font-semibold text-foreground'
                        : 'border-border bg-card text-muted-foreground hover:bg-secondary',
                    )}
                  >
                    <span aria-hidden="true" className={cn('size-2 rounded-full', n.dot)} />
                    {n.label}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          {/* Email and phone sit side by side from tablet size up. */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className={cn(mode === 'restore' && 'sm:col-span-2')}>
              <label htmlFor="paywall-email" className="text-xs font-medium text-foreground">
                Your Email Address
              </label>
              <div className={cn(fieldClass, 'mt-1.5')}>
                <AtSign aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <input
                  id="paywall-email"
                  type="email"
                  autoComplete="email"
                  placeholder="johndoe@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-full w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                />
              </div>
              <p className="mt-1 text-[0.7rem] text-muted-foreground">
                {mode === 'new'
                  ? 'Used to restore your reading pass later.'
                  : 'Enter the email you used when you first paid for this blog.'}
              </p>
            </div>

            {mode === 'new' && (
              <div>
                <label htmlFor="paywall-phone" className="text-xs font-medium text-foreground">
                  {isTest ? 'iotecPay Test Number' : 'Mobile Money Phone Number'}
                </label>
                <div className={cn(fieldClass, 'mt-1.5', !isTest && 'px-0')}>
                  {!isTest && (
                    // The visible part is the short '+256 (UG)' label. The real <select> sits
                    // invisibly on top of it, so clicking opens the full list of countries
                    // ('Uganda (+256)', 'Kenya (+254)', ...) without making the field wide.
                    <div className="relative flex h-full shrink-0 items-center gap-1 border-r border-input pr-2 pl-3 text-xs font-medium whitespace-nowrap text-foreground focus-within:bg-secondary">
                      {countryLabel(country)}
                      <ChevronDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
                      <select
                        aria-label="Country code"
                        value={country}
                        onChange={(e) => {
                          setCountry(e.target.value as CountryCode)
                          setError(null)
                        }}
                        className="absolute inset-0 cursor-pointer opacity-0"
                      >
                        {COUNTRY_OPTIONS.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.name} ({c.dialCode})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <Smartphone aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  <input
                    id="paywall-phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder={isTest ? '0111777770' : '772 123 456'}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="h-full w-full min-w-0 bg-transparent pr-3 text-sm outline-none placeholder:text-muted-foreground"
                  />
                </div>
                <p className="mt-1 text-[0.7rem] text-muted-foreground">
                  {isTest
                    ? '011177777X succeeds, 011177799X fails.'
                    : 'Standard network tariffs apply.'}
                </p>
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-1.5 text-xs text-red-700">
              {error}
            </p>
          )}

          <Button
            type="submit"
            disabled={busy || (mode === 'new' && !paymentCurrency)}
            className="h-10 w-full gap-2 rounded-lg bg-blue-700 text-sm font-semibold text-white shadow-md shadow-blue-700/20 hover:bg-blue-800"
          >
            {phase === 'submitting' ? (
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Lock aria-hidden="true" className="size-4" />
            )}
            {phase === 'submitting'
              ? mode === 'new'
                ? 'Sending payment request…'
                : 'Checking your payment…'
              : mode === 'new'
                ? 'Pay via Mobile Money & Read Now'
                : 'Restore My Access'}
          </Button>

          {mode === 'new' && (
            <div className="flex items-start gap-2 rounded-lg border border-border bg-card px-3 py-2 text-[0.7rem] leading-relaxed text-muted-foreground">
              <Zap aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
              <p>
                <strong className="font-semibold text-foreground">Instant Handset Prompt:</strong>{' '}
                a secure USSD pop-up will appear on your phone. Enter your Mobile Money PIN to
                approve.
              </p>
            </div>
          )}
        </form>
      )}
    </section>
  )
}

function TabButton({
  active,
  disabled,
  onClick,
  children,
}: {
  active: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'rounded-lg px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-blue-500/30 disabled:cursor-not-allowed',
        active
          ? 'bg-background text-blue-700 shadow-sm'
          : 'text-muted-foreground hover:text-foreground',
      )}
    >
      {children}
    </button>
  )
}

function WaitingMessage({ price }: { price: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-4 flex flex-col items-center rounded-xl border border-blue-200 bg-blue-50 px-5 py-6 text-center"
    >
      <Smartphone aria-hidden="true" className="size-8 animate-pulse text-blue-700" />
      <p className="mt-3 font-semibold text-blue-950">Check your phone</p>
      <p className="mt-1 max-w-sm text-sm text-blue-900">
        Approve the {price} Mobile Money prompt with your PIN. The full blog unlocks as soon as the
        payment is confirmed.
      </p>
      <p className="mt-4 flex items-center gap-2 text-xs font-medium text-blue-800">
        <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
        Waiting for confirmation… keep this page open.
      </p>
    </div>
  )
}

function SuccessMessage() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-4 flex flex-col items-center rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-6 text-center"
    >
      <CheckCircle2 aria-hidden="true" className="size-8 text-emerald-600" />
      <p className="mt-3 font-semibold text-emerald-900">Payment confirmed</p>
      <p className="mt-1 text-sm text-emerald-800">Thank you for your support. Unlocking the full blog…</p>
    </div>
  )
}
