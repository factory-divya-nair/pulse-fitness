import type { Plan } from '../data/plans.ts'

export default function PlanDetails({ plan }: { plan: Plan }) {
  return (
    <>
      <p className="plan__price">
        ${plan.monthlyPrice.toFixed(2)}
        <span>/mo</span>
      </p>
      <p className="muted">{plan.tagline}</p>
      <ul className="plan__features">
        {plan.features.map((feature) => (
          <li key={feature}>{feature}</li>
        ))}
      </ul>
      <p className="plan__fee muted">${plan.enrollmentFee} enrollment fee · ${plan.annualFee} annual fee</p>
    </>
  )
}
