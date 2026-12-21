import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import PlanDetails from '../components/PlanDetails.tsx'
import { locations } from '../data/locations.ts'
import { plans } from '../data/plans.ts'

type Field = 'plan' | 'name' | 'email' | 'club'
type Errors = Partial<Record<Field, string>>

// The HTML spec's valid-email grammar (what a native type="email" input accepts: limited
// local-part characters, 1-63 character labels that don't start or end with a hyphen),
// narrowed to require a dotted domain ending in an alphabetic or punycode (xn--) TLD.
const emailPattern =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{0,58}[a-z0-9])$/i

export default function Join() {
  const [searchParams, setSearchParams] = useSearchParams()
  const plan = plans.find((p) => p.id === searchParams.get('plan'))
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [clubId, setClubId] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [submitted, setSubmitted] = useState<{ planName: string; firstName: string; clubName: string } | null>(null)
  const [failedAttempts, setFailedAttempts] = useState(0)
  const formRef = useRef<HTMLFormElement>(null)
  const isConfirmed = submitted !== null

  // Client-side navigation keeps the previous page's scroll position (e.g. from far down
  // the stacked plan cards on mobile), so start at the top on entry and on confirmation.
  // A layout effect resets it before the first paint of the new page.
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [isConfirmed])

  useEffect(() => {
    if (failedAttempts > 0) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [failedAttempts])

  function choosePlan(id: string) {
    setSearchParams(id ? { plan: id } : {}, { replace: true })
    setErrors((current) => ({ ...current, plan: undefined }))
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next: Errors = {}
    if (!plan) next.plan = 'Choose a plan.'
    if (!name.trim()) next.name = 'Enter your name.'
    if (!email.trim()) next.email = 'Enter your email.'
    else if (!emailPattern.test(email.trim())) next.email = 'Enter a valid email address.'
    const club = locations.find((l) => l.id === clubId)
    if (!club) next.club = 'Choose a home club.'
    setErrors(next)
    if (!plan || !club || Object.keys(next).length > 0) {
      setFailedAttempts((n) => n + 1)
      return
    }
    setSubmitted({ planName: plan.name, firstName: name.trim().split(/\s+/)[0], clubName: club.name })
  }

  if (submitted) {
    return (
      <section className="section container" aria-labelledby="join-heading">
        <div className="card join__confirmation" role="status">
          <h1 id="join-heading">
            You&apos;re in, <em>{submitted.firstName}</em>
          </h1>
          <p className="lead">
            Welcome to the {submitted.planName} membership at {submitted.clubName}. Stop by the front desk to pick up your key tag.
          </p>
          <p className="muted">Demo site: nothing was stored or sent.</p>
          <Link to="/" className="btn btn--primary">Back to home</Link>
        </div>
      </section>
    )
  }

  const fieldProps = (field: Field) => ({
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby': errors[field] ? `join-${field}-error` : undefined,
  })
  const errorText = (field: Field) =>
    errors[field] && (
      <span id={`join-${field}-error`} className="field__error">
        {errors[field]}
      </span>
    )

  return (
    <section className="section container" aria-labelledby="join-heading">
      <h1 id="join-heading">
        Join <em>Pulse Fitness</em>
      </h1>
      <p className="lead muted">Pick your plan and home club. It takes less than a minute.</p>
      <div className="join">
        <aside className="plan join__summary" aria-label="Selected plan">
          {plan ? (
            <>
              <h2>{plan.name}</h2>
              <PlanDetails plan={plan} />
            </>
          ) : (
            <>
              <h2>No plan selected</h2>
              <p className="muted">
                Choose a plan to get started, or <Link to="/memberships" className="text-link">compare memberships</Link>.
              </p>
            </>
          )}
        </aside>
        <form ref={formRef} className="card join__form" onSubmit={handleSubmit} noValidate aria-label="Join form">
          <label className="field">
            <span className="field__label">Plan</span>
            <select value={plan?.id ?? ''} onChange={(e) => choosePlan(e.target.value)} {...fieldProps('plan')}>
              <option value="">Choose a plan</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (${p.monthlyPrice.toFixed(2)}/mo)
                </option>
              ))}
            </select>
            {errorText('plan')}
          </label>
          <label className="field">
            <span className="field__label">Full name</span>
            <input type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} {...fieldProps('name')} />
            {errorText('name')}
          </label>
          <label className="field">
            <span className="field__label">Email</span>
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} {...fieldProps('email')} />
            {errorText('email')}
          </label>
          <label className="field">
            <span className="field__label">Home club</span>
            <select value={clubId} onChange={(e) => setClubId(e.target.value)} {...fieldProps('club')}>
              <option value="">Choose a club</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.city}, {l.state})
                </option>
              ))}
            </select>
            {errorText('club')}
          </label>
          <button type="submit" className="btn btn--primary btn--block">
            {plan ? `Join ${plan.name}` : 'Join'}
          </button>
        </form>
      </div>
    </section>
  )
}
