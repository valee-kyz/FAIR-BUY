import { cloneElement, isValidElement, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  Check,
  Heart,
  Home,
  FileText,
  Hash,
  MapPin,
  Landmark,
  LockKeyhole,
  Mail,
  Phone,
  ShieldCheck,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react'
import { api } from '../lib/api'
import type { User } from '../lib/types'
import { InstallAppButton } from '../components/InstallAppButton'
import PasswordInput from '../components/PasswordInput'
import { supabase } from '../lib/supabaseAuth'

type AuthMode = 'login' | 'register' | 'admin'

const iconInputStyle: CSSProperties = { paddingLeft: '2.85rem', paddingRight: '1rem' }

// Shown when the terms service is unreachable or not yet configured, so that
// registration never blocks on a failed terms request.
const DEFAULT_TERMS = [
  'Agreement to Sell & Customer Declaration',
  '',
  '1. Gastine Supa Trade Limited (GST) agrees to reserve your selected item while you complete the agreed installment plan.',
  '2. The 5% service charge and your full payment schedule are shown before you confirm a plan.',
  '3. Confirmed remittances are recorded in your dashboard against your plan balance.',
  '4. Goods are released for inspection and collection within 14 days after your final payment.',
  '5. Your registration details are used to administer your Fair Buy account and orders.',
].join('\n')

interface RegistrationValues {
  fullName: string
  gender: string
  dateOfBirth: string
  phoneNumber: string
  email: string
  residentialAddress: string
  stateOfOrigin: string
  maritalStatus: string
  nextOfKinName: string
  nextOfKinPhone: string
  nextOfKinRelationship: string
  bankAccountName: string
  bankName: string
  bankAccountNumber: string
  username: string
  password: string
  confirmPassword: string
  agentMarketerCode: string
  accountType: 'CUSTOMER' | 'AGENT'
}

type PendingAuth =
  | { mode: 'login'; identifier: string; password: string }
  | { mode: 'admin'; email: string; password: string }
  | { mode: 'register'; values: RegistrationValues }

interface AuthPageProps {
  startAdmin?: boolean
  onAuthenticated: (token: string, user: User) => void
}

interface PasswordRecoveryPageProps {
  accessToken: string
  onDone: () => void
}

interface AuthResponse {
  token: string
  user: User
}

interface TermsResponse {
  content: string
}

const emptyRegistration: RegistrationValues = {
  fullName: '',
  gender: '',
  dateOfBirth: '',
  phoneNumber: '',
  email: '',
  residentialAddress: '',
  stateOfOrigin: '',
  maritalStatus: '',
  nextOfKinName: '',
  nextOfKinPhone: '',
  nextOfKinRelationship: '',
  bankAccountName: '',
  bankName: '',
  bankAccountNumber: '',
  username: '',
  password: '',
  confirmPassword: '',
  agentMarketerCode: '0000',
  accountType: 'CUSTOMER',
}

export default function AuthPage({
  startAdmin = false,
  onAuthenticated,
}: AuthPageProps) {
  const [mode, setMode] = useState<AuthMode>(startAdmin ? 'admin' : 'login')
  const [registration, setRegistration] = useState(emptyRegistration)
  const [identifier, setIdentifier] = useState('')
  const [adminEmail, setAdminEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [terms, setTerms] = useState('')
  const [pendingAuth, setPendingAuth] = useState<PendingAuth | null>(null)
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [forgotOpen, setForgotOpen] = useState(false)
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotBusy, setForgotBusy] = useState(false)
  const [forgotMessage, setForgotMessage] = useState('')
  const [forgotError, setForgotError] = useState('')

  const isRegister = mode === 'register'
  const title =
    mode === 'register'
      ? 'Create your customer account'
      : mode === 'admin'
        ? 'Administrator sign in'
        : 'Welcome back'

  function updateRegistration<K extends keyof RegistrationValues>(
    key: K,
    value: RegistrationValues[K],
  ) {
    setRegistration((current) => ({ ...current, [key]: value }))
  }

  function termsKey(identifier: string) {
    return `fairbuy:terms-accepted:${identifier.trim().toLowerCase()}`
  }

  function hasAcceptedTerms(identifier: string) {
    try {
      return localStorage.getItem(termsKey(identifier)) === '1'
    } catch {
      return false
    }
  }

  function markTermsAccepted(identifier: string) {
    try {
      localStorage.setItem(termsKey(identifier), '1')
    } catch {
      /* storage unavailable; the agreement simply shows again next time */
    }
  }

  function identifierFor(pending: PendingAuth) {
    return pending.mode === 'register'
      ? pending.values.email
      : pending.mode === 'admin'
        ? pending.email
        : pending.identifier
  }

  async function authenticate(pending: PendingAuth) {
    const endpoint =
      pending.mode === 'register'
        ? '/auth/register'
        : pending.mode === 'admin'
          ? '/admin/login'
          : '/auth/login'
    const body =
      pending.mode === 'register'
        ? pending.values
        : pending.mode === 'admin'
          ? { email: pending.email, password: pending.password }
          : { identifier: pending.identifier, password: pending.password }
    try {
      const result = await api<AuthResponse>(endpoint, undefined, {
        method: 'POST',
        body: JSON.stringify(body),
      })
      markTermsAccepted(identifierFor(pending))
      onAuthenticated(result.token, result.user)
    } catch (issue) {
      setPendingAuth(null)
      setTermsAccepted(false)
      setError(issue instanceof Error ? issue.message : 'Sign in could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  async function beginAuthentication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (
      isRegister &&
      registration.password !== registration.confirmPassword
    ) {
      setError('The passwords do not match.')
      return
    }
    if (
      isRegister &&
      !/^\d{4,5}$/.test(registration.agentMarketerCode)
    ) {
      setError('Agent/Marketer Code must be four or five digits.')
      return
    }

    const pending: PendingAuth =
      mode === 'register'
        ? { mode, values: registration }
        : mode === 'admin'
          ? { mode, email: adminEmail, password: loginPassword }
          : { mode, identifier, password: loginPassword }

    setBusy(true)
    // Returning users who already accepted the agreement sign straight in.
    if (pending.mode !== 'register' && hasAcceptedTerms(identifierFor(pending))) {
      await authenticate(pending)
      return
    }
    try {
      const response = await api<TermsResponse>('/settings/terms')
      setTerms(response.content)
      setPendingAuth(pending)
      setTermsAccepted(false)
    } catch (issue) {
      setTerms(DEFAULT_TERMS)
      setPendingAuth(pending)
      setTermsAccepted(false)
    } finally {
      setBusy(false)
    }
  }

  async function acceptAgreement() {
    if (!pendingAuth || !termsAccepted) return
    setBusy(true)
    setError('')
    await authenticate(pendingAuth)
  }

  function closeAgreement() {
    setPendingAuth(null)
    setTermsAccepted(false)
  }

  function changeMode(next: AuthMode) {
    setMode(next)
    setError('')
    setLoginPassword('')
    closeAgreement()
    window.history.replaceState({}, '', next === 'admin' ? '/admin' : '/')
  }

  async function requestPasswordReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setForgotBusy(true)
    setForgotError('')
    setForgotMessage('')
    const email = forgotEmail.trim()
    try {
      await api('/auth/ensure-password-recovery-user', undefined, {
        method: 'POST',
        body: JSON.stringify({ email }),
      })
      await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/?mode=reset-password`,
      })
      setForgotMessage('Check your email inbox and spam folder for the password reset link.')
    } catch (issue) {
      setForgotError(issue instanceof Error ? issue.message : 'The password reset email could not be sent.')
    } finally {
      setForgotBusy(false)
    }
  }

  return (
    <main className="relative isolate min-h-screen overflow-hidden bg-[#F8FAFC] px-4 py-8 text-slate-900 sm:px-7 sm:py-12">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -top-32 -left-24 h-[26rem] w-[26rem] rounded-full bg-[radial-gradient(circle,rgba(11,37,69,.16),transparent_70%)]" />
        <div className="absolute -top-16 right-[-8rem] h-[24rem] w-[24rem] rounded-full bg-[radial-gradient(circle,rgba(201,162,39,.18),transparent_70%)]" />
        <div className="absolute bottom-[-12rem] left-1/2 h-[30rem] w-[52rem] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(11,37,69,.12),transparent_72%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(11,37,69,.045)_1px,transparent_1px),linear-gradient(90deg,rgba(11,37,69,.045)_1px,transparent_1px)] bg-[size:44px_44px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_78%)]" />
      </div>
      <div className="mx-auto max-w-5xl">
        <header className="mb-8 flex items-center justify-between">
          <a href="/" className="flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#0B2545] p-2">
              <img src="/use_this_2026-11-22_at_6.44.36_AM%20copy.jpeg" alt="Gastine Supa Trade logo" className="h-full w-full object-contain" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-extrabold tracking-[.19em] text-slate-900">FAIR-BUY</span>
              <span className="mt-0.5 block text-[10px] font-medium uppercase tracking-wide text-slate-400">Gastine Supa Trade Limited</span>
            </span>
          </a>
          <div className="flex items-center gap-2">
            <InstallAppButton />
            <span className="hidden items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-500 sm:inline-flex">
              <BadgeCheck size={14} className="text-[#A67C00]" />
              Secure customer portal
            </span>
          </div>
        </header>

        <section className="z-10 mb-6 rounded-[1.4rem] border border-[#1d3a5f] bg-[#0B2545] p-4 shadow-[0_18px_44px_-30px_rgba(11,37,69,.9)] backdrop-blur-md sm:sticky sm:top-2 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-[.15em] text-[#E3C05C]">A clearer way to buy</h2>
            <span className="text-[10px] font-semibold text-[#9fb3cd]">How Fair Buy works</span>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ['01', 'Register & activate', 'Create your account and submit the ₦2,000 activation receipt.'],
              ['02', 'Lock your price', 'See the 5% charge and total plan balance before requesting a plan.'],
              ['03', 'Remit over time', 'Choose weekly or monthly installments and track every remittance.'],
              ['04', 'Inspect & collect', 'Inspect your goods and arrange collection within 14 days.'],
            ].map(([number, heading, detail], index) => (
              <article
                key={number}
                className={`rounded-2xl border border-white/10 bg-white/[.06] p-3 transition hover:-translate-y-1 hover:bg-white/[.12] hover:shadow-lg sm:p-4 ${
                  index % 2 === 0 ? 'rotate-[-1deg]' : 'rotate-[1deg]'
                }`}
              >
                <span className="text-[10px] font-black tracking-widest text-[#E3C05C]">{number}</span>
                <h3 className="mt-1 text-xs font-bold text-white">{heading}</h3>
                <p className="mt-1 hidden text-[10px] leading-4 text-[#c8d4e6] sm:block">{detail}</p>
              </article>
            ))}
          </div>
        </section>

        <section
          className={`mx-auto overflow-hidden rounded-[1.65rem] border border-slate-200/80 bg-white shadow-[0_24px_70px_-48px_rgba(15,23,42,.35)] ${
            isRegister ? 'max-w-5xl' : 'max-w-xl'
          }`}
        >
          <div className="border-b border-slate-100 px-5 py-7 sm:px-9 sm:py-8">
            {mode === 'admin' && (
              <button
                type="button"
                onClick={() => changeMode('login')}
                className="mb-5 inline-flex items-center gap-2 text-xs font-semibold text-slate-500 transition hover:text-slate-900"
              >
                <ArrowLeft size={15} /> Back to customer sign in
              </button>
            )}
            <div className="flex items-start gap-3">
              <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00]">
                {isRegister ? <UserRound size={19} /> : mode === 'admin' ? <ShieldCheck size={19} /> : <LockKeyhole size={19} />}
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#A67C00]">
                  {mode === 'admin' ? 'Administrator portal' : isRegister ? 'Customer registration' : 'Customer portal'}
                </p>
                <h1 className="mt-1 text-2xl font-semibold tracking-[-.035em] text-slate-950 sm:text-[28px]">
                  {title}
                </h1>
                <p className="mt-1.5 text-sm leading-6 text-slate-500">
                  {isRegister
                    ? 'Complete each section to create your Fair Buy account.'
                    : mode === 'admin'
                      ? 'Sign in with your administrator email and password.'
                      : 'Sign in with your email address or username.'}
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={beginAuthentication} className="px-5 py-6 sm:px-9 sm:py-8">
            {error && (
              <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {error}
              </div>
            )}

            {isRegister ? (
              <div className="space-y-5">
                <FormSection
                  number="01"
                  title="Personal Details"
                  description="A few details to set up your customer profile."
                  icon={<UserRound size={17} />}
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Full Name">
                      <IconInput icon={UserRound}><input autoComplete="name" required minLength={2} maxLength={100} value={registration.fullName} onChange={(event) => updateRegistration('fullName', event.target.value)} className="form-control" /></IconInput>
                    </Field>
                    <Field label="Gender">
                      <select required value={registration.gender} onChange={(event) => updateRegistration('gender', event.target.value)} className="form-control">
                        <option value="" disabled>Select gender</option>
                        <option value="FEMALE">Female</option>
                        <option value="MALE">Male</option>
                        <option value="OTHER">Other</option>
                        <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
                      </select>
                    </Field>
                    <Field label="Date of Birth">
                      <IconInput icon={CalendarDays}><input type="date" required value={registration.dateOfBirth} onChange={(event) => updateRegistration('dateOfBirth', event.target.value)} className="form-control" /></IconInput>
                    </Field>
                    <Field label="Phone Number">
                      <IconInput icon={Phone}><input type="tel" autoComplete="tel" required maxLength={20} value={registration.phoneNumber} onChange={(event) => updateRegistration('phoneNumber', event.target.value)} className="form-control" /></IconInput>
                    </Field>
                    <Field label="Email Address">
                      <IconInput icon={Mail}><input type="email" autoComplete="email" required maxLength={254} value={registration.email} onChange={(event) => updateRegistration('email', event.target.value)} className="form-control" /></IconInput>
                    </Field>
                    <Field label="State of Origin">
                      <IconInput icon={MapPin}><input required maxLength={60} value={registration.stateOfOrigin} onChange={(event) => updateRegistration('stateOfOrigin', event.target.value)} className="form-control" /></IconInput>
                    </Field>
                    <Field label="Residential Address" className="sm:col-span-2">
                      <IconInput icon={Home}><textarea autoComplete="street-address" required minLength={5} maxLength={300} rows={2} value={registration.residentialAddress} onChange={(event) => updateRegistration('residentialAddress', event.target.value)} className="form-control resize-y" /></IconInput>
                    </Field>
                    <Field label="Marital Status">
                      <select required value={registration.maritalStatus} onChange={(event) => updateRegistration('maritalStatus', event.target.value)} className="form-control">
                        <option value="" disabled>Select marital status</option>
                        <option value="SINGLE">Single</option>
                        <option value="MARRIED">Married</option>
                        <option value="DIVORCED">Divorced</option>
                        <option value="WIDOWED">Widowed</option>
                        <option value="SEPARATED">Separated</option>
                      </select>
                    </Field>
                  </div>
                </FormSection>

                <FormSection
                  number="02"
                  title="Next of Kin Details"
                  description="A trusted person we may contact in an emergency."
                  icon={<UsersRound size={17} />}
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Full Name">
                      <IconInput icon={UserRound}><input required minLength={2} maxLength={100} value={registration.nextOfKinName} onChange={(event) => updateRegistration('nextOfKinName', event.target.value)} className="form-control" /></IconInput>
                    </Field>
                    <Field label="Phone Number">
                      <IconInput icon={Phone}><input type="tel" required maxLength={20} value={registration.nextOfKinPhone} onChange={(event) => updateRegistration('nextOfKinPhone', event.target.value)} className="form-control" /></IconInput>
                    </Field>
                    <Field label="Relationship">
                      <IconInput icon={Heart}><input required maxLength={60} value={registration.nextOfKinRelationship} onChange={(event) => updateRegistration('nextOfKinRelationship', event.target.value)} className="form-control" /></IconInput>
                    </Field>
                  </div>
                </FormSection>

                <FormSection
                  number="03"
                  title="Bank Information"
                  description="Provide the account details associated with your payments."
                  icon={<Landmark size={17} />}
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Bank Account Name">
                      <IconInput icon={UserRound}><input autoComplete="name" required maxLength={100} value={registration.bankAccountName} onChange={(event) => updateRegistration('bankAccountName', event.target.value)} className="form-control" /></IconInput>
                    </Field>
                    <Field label="Bank Name">
                      <IconInput icon={Landmark}><input required maxLength={100} value={registration.bankName} onChange={(event) => updateRegistration('bankName', event.target.value)} className="form-control" /></IconInput>
                    </Field>
                    <Field label="Bank Account Number">
                      <IconInput icon={Hash}><input inputMode="numeric" autoComplete="off" required maxLength={10} pattern="[0-9]{10}" value={registration.bankAccountNumber} onChange={(event) => updateRegistration('bankAccountNumber', event.target.value.replace(/\D/g, '').slice(0, 10))} className="form-control" /></IconInput>
                    </Field>
                  </div>
                </FormSection>

                <FormSection
                  number="04"
                  title="Security Information"
                  description="Create your sign-in details and add your referral code."
                  icon={<ShieldCheck size={17} />}
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Username">
                      <IconInput icon={UserRound}><input autoComplete="username" required minLength={3} maxLength={32} pattern="(?:[A-Za-z0-9._]|-)+" value={registration.username} onChange={(event) => updateRegistration('username', event.target.value)} className="form-control" /></IconInput>
                    </Field>
                    <Field label="Agent/Marketer Code">
                      <IconInput icon={BadgeCheck}><input inputMode="numeric" autoComplete="off" required maxLength={5} pattern="[0-9]{4,5}" value={registration.agentMarketerCode} onChange={(event) => updateRegistration('agentMarketerCode', event.target.value.replace(/\D/g, '').slice(0, 5))} className="form-control" /></IconInput>
                    </Field>
                    <Field label="Account type">
                      <select value={registration.accountType} onChange={(event) => {
                        const accountType = event.target.value as RegistrationValues['accountType']
                        setRegistration((current) => ({
                          ...current,
                          accountType,
                        }))
                      }} className="form-control">
                        <option value="CUSTOMER">Customer</option>
                        <option value="AGENT">Agent / Marketer</option>
                      </select>
                    </Field>
                    {registration.accountType === 'AGENT' && (
                      <p className="sm:col-span-2 rounded-xl bg-[#F5EBCC] px-4 py-3 text-[11px] leading-5 text-[#8a6d00]">
                        Your unique 5-digit referral code is created automatically when your account opens — no activation fee is required for agents.
                      </p>
                    )}
                    <Field label="Password">
                      <PasswordInput value={registration.password} onChange={(value) => updateRegistration('password', value)} autoComplete="new-password" required minLength={8} maxLength={128} />
                    </Field>
                    <Field label="Confirm Password">
                      <PasswordInput value={registration.confirmPassword} onChange={(value) => updateRegistration('confirmPassword', value)} autoComplete="new-password" required minLength={8} maxLength={128} />
                    </Field>
                  </div>
                </FormSection>
              </div>
            ) : (
              <div className="space-y-5">
                <Field label={mode === 'admin' ? 'Admin Email Address' : 'Email Address or Username'}>
                  <div className="relative">
                    <Mail size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type={mode === 'admin' ? 'email' : 'text'}
                      autoComplete="username"
                      required
                      value={mode === 'admin' ? adminEmail : identifier}
                      onChange={(event) => mode === 'admin' ? setAdminEmail(event.target.value) : setIdentifier(event.target.value)}
                      className="form-control" style={iconInputStyle}
                    />
                  </div>
                </Field>
                <Field label="Password">
                  <PasswordInput value={loginPassword} onChange={setLoginPassword} autoComplete="current-password" required />
                </Field>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setForgotOpen(true)
                      setForgotMessage('')
                      setForgotError('')
                    }}
                    className="text-xs font-bold text-[#A67C00]"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              onMouseMove={(event) => {
                const rect = event.currentTarget.getBoundingClientRect()
                event.currentTarget.style.setProperty('--spot-x', `${event.clientX - rect.left}px`)
                event.currentTarget.style.setProperty('--spot-y', `${event.clientY - rect.top}px`)
              }}
              className="dot-grid-button primary-button mt-6 w-full py-3.5 transition-transform active:scale-[0.99]"
            >
              <span className="dot-grid-overlay" aria-hidden="true" />
              <span className="dot-grid-spotlight" aria-hidden="true" />
              <span className="relative z-10 inline-flex items-center gap-2">
                {busy
                  ? 'Loading agreement…'
                  : isRegister
                    ? 'Create'
                    : mode === 'admin'
                      ? 'Continue to admin'
                      : 'Continue'}
                {!busy && <ArrowRight size={16} />}
              </span>
            </button>

            {mode !== 'admin' && (
              <p className="mt-6 text-center text-sm text-slate-500">
                {isRegister ? 'Already have an account?' : 'New to Fair Buy?'}{' '}
                <button
                  type="button"
                  onClick={() => changeMode(isRegister ? 'login' : 'register')}
                  className="font-bold text-[#A67C00] hover:text-[#A67C00]"
                >
                  {isRegister ? 'Sign in' : 'Create an account'}
                </button>
              </p>
            )}
            {mode === 'login' && (
              <button
                type="button"
                onClick={() => changeMode('admin')}
                className="mx-auto mt-5 flex items-center gap-2 text-xs font-medium text-slate-400 transition hover:text-slate-600"
              >
                <ShieldCheck size={14} /> Administrator sign in
              </button>
            )}
          </form>
        </section>

        <p className="mx-auto mt-6 max-w-3xl text-center text-[11px] leading-5 text-slate-400">
          Gastine Supa Trade Limited · Customer account information is used to
          administer your Fair Buy account and orders.
        </p>
      </div>

      {pendingAuth && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="agreement-title"
            className="relative flex max-h-[min(820px,94vh)] w-full max-w-3xl flex-col overflow-hidden rounded-[1.35rem] bg-white shadow-2xl"
          >
            <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-5 sm:px-8">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00]">
                  <FileText size={19} />
                </span>
                <div>
                  <h2 id="agreement-title" className="text-lg font-semibold tracking-tight text-slate-950 sm:text-xl">
                    Agreement to Sell &amp; Customer Declaration
                  </h2>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    Gastine Supa Trade Limited (GST) · Please review before continuing.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close agreement without continuing"
                onClick={closeAgreement}
                className="shrink-0 rounded-full p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={20} />
              </button>
            </header>

            <div className="overflow-y-auto px-5 py-5 sm:px-8 sm:py-6">
              <div className="whitespace-pre-wrap text-[13px] leading-6 text-slate-600">
                {terms}
              </div>
              <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-700">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(event) => setTermsAccepted(event.target.checked)}
                  className="mt-1 h-4 w-4 shrink-0 accent-[#C9A227]"
                />
                <span>
                  I have read and understood the Agreement to Sell and Customer
                  Declaration above, and confirm the information I provide to
                  GST is accurate.
                </span>
              </label>
            </div>

            <footer className="flex flex-col-reverse gap-3 border-t border-slate-100 bg-slate-50/80 px-5 py-4 sm:flex-row sm:justify-end sm:px-8">
              <button
                type="button"
                onClick={closeAgreement}
                className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!termsAccepted || busy}
                onClick={() => void acceptAgreement()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0B2545] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#12335c] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Check size={17} />
                {busy
                  ? 'Please wait…'
                  : pendingAuth.mode === 'register'
                    ? 'Accept & Create Account'
                    : 'Accept & Continue'}
              </button>
            </footer>
          </section>
        </div>
      )}

      {forgotOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="forgot-password-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="forgot-password-title" className="text-lg font-semibold text-slate-950">Reset your password</h2>
                <p className="mt-2 text-sm leading-5 text-slate-500">Enter the email address registered to your Fair Buy account.</p>
              </div>
              <button type="button" aria-label="Close password reset" onClick={() => setForgotOpen(false)} className="rounded-full p-2 text-slate-400 hover:bg-slate-100">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={requestPasswordReset} className="mt-5 space-y-4">
              <Field label="Email Address">
                <input type="email" required value={forgotEmail} onChange={(event) => setForgotEmail(event.target.value)} className="form-control" />
              </Field>
              {forgotError && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{forgotError}</p>}
              {forgotMessage && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{forgotMessage}</p>}
              <button disabled={forgotBusy} className="primary-button w-full">
                {forgotBusy ? 'Sending…' : 'Send reset link'} <ArrowRight size={16} />
              </button>
            </form>
          </section>
        </div>
      )}
    </main>
  )
}

export function PasswordRecoveryPage({ accessToken, onDone }: PasswordRecoveryPageProps) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [complete, setComplete] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (password !== confirmPassword) {
      setError('The passwords do not match.')
      return
    }
    if (password.length < 8) {
      setError('Your new password must be at least 8 characters.')
      return
    }
    setBusy(true)
    try {
      supabase.auth.setSession(accessToken)
      await supabase.auth.updateUser({ password })
      await api('/auth/reset-password', accessToken, {
        method: 'POST',
        body: JSON.stringify({ newPassword: password }),
      })
      setComplete(true)
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Your password could not be changed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#F8FAFC] px-4 py-8">
      <section className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl sm:p-8">
        {complete ? (
          <>
            <h1 className="text-2xl font-semibold text-slate-950">Password updated</h1>
            <p className="mt-3 text-sm leading-6 text-slate-600">Your new password is ready. Sign in with it now.</p>
            <button type="button" onClick={onDone} className="primary-button mt-6 w-full">Back to sign in</button>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-semibold text-slate-950">Set New Password</h1>
            <p className="mt-2 text-sm leading-6 text-slate-500">Choose a new password for your Fair Buy account.</p>
            <form onSubmit={submit} className="mt-6 space-y-5">
              <Field label="New Password">
                <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" required minLength={8} />
              </Field>
              <Field label="Confirm Password">
                <PasswordInput value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" required minLength={8} />
              </Field>
              {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
              <button disabled={busy} className="primary-button w-full">
                {busy ? 'Updating…' : 'Update password'} <ArrowRight size={16} />
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  )
}

function FormSection({
  number,
  title,
  description,
  icon,
  children,
}: {
  number: string
  title: string
  description: string
  icon: ReactNode
  children: ReactNode
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-[#FBFCFD] p-4 sm:p-5">
      <div className="mb-4 flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-[#A67C00] shadow-sm ring-1 ring-slate-100">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold tracking-[.13em] text-[#A67C00]">{number}</span>
            <h2 className="text-sm font-bold text-slate-900">{title}</h2>
          </div>
          <p className="mt-1 text-xs leading-5 text-slate-500">{description}</p>
        </div>
      </div>
      {children}
    </section>
  )
}

function Field({
  label,
  className = '',
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <label className={`block space-y-2 text-xs font-semibold text-slate-700 ${className}`}>
      <span>{label}</span>
      {children}
    </label>
  )
}

function IconInput({
  icon: Icon,
  children,
}: {
  icon: typeof UserRound
  children: ReactNode
}) {
  return (
    <div className="relative">
      <Icon size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
      {isValidElement<{ style?: CSSProperties }>(children)
        ? cloneElement(children, { style: { ...children.props.style, ...iconInputStyle } })
        : children}
    </div>
  )
}
