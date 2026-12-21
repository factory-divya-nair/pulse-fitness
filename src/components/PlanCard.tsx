import { Link } from 'react-router-dom'
import type { Plan } from '../data/plans.ts'
import PlanDetails from './PlanDetails.tsx'

export default function PlanCard({ plan }: { plan: Plan }) {
  return (
    <article className={plan.featured ? 'plan plan--featured' : 'plan'} aria-labelledby={`plan-${plan.id}`}>
      {plan.featured && <span className="plan__badge">Most popular</span>}
      <h3 id={`plan-${plan.id}`}>{plan.name}</h3>
      <PlanDetails plan={plan} />
      <Link to={`/join?plan=${plan.id}`} className="btn btn--primary btn--block">
        Choose {plan.name}
      </Link>
    </article>
  )
}
