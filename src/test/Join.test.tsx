import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import App from '../App.tsx'
import { locations } from '../data/locations.ts'
import { plans } from '../data/plans.ts'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

const plus = plans.find((p) => p.id === 'plus')!
const summary = () => screen.getByRole('complementary', { name: /selected plan/i })

async function fillForm(user: ReturnType<typeof userEvent.setup>, { name = 'Sam Rivera', email = 'sam@example.com', club = locations[0].id } = {}) {
  if (name) await user.type(screen.getByRole('textbox', { name: /full name/i }), name)
  if (email) await user.type(screen.getByRole('textbox', { name: /email/i }), email)
  if (club) await user.selectOptions(screen.getByRole('combobox', { name: /home club/i }), club)
}

describe('Join flow', () => {
  it('links each "Choose <plan>" button to the join page with that plan', () => {
    renderAt('/memberships')
    for (const plan of plans) {
      const card = screen.getByRole('article', { name: plan.name })
      expect(within(card).getByRole('link', { name: `Choose ${plan.name}` })).toHaveAttribute('href', `/join?plan=${plan.id}`)
    }
  })

  it('opens the join page with the chosen plan preselected', async () => {
    const user = userEvent.setup()
    renderAt('/memberships')
    await user.click(screen.getByRole('link', { name: `Choose ${plus.name}` }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/join pulse fitness/i)
    expect(within(summary()).getByRole('heading', { name: plus.name })).toBeInTheDocument()
    expect(within(summary()).getByText(`$${plus.monthlyPrice.toFixed(2)}`)).toBeInTheDocument()
    for (const feature of plus.features) expect(within(summary()).getByText(feature)).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: /plan/i })).toHaveValue(plus.id)
  })

  it('lets the visitor switch plans', async () => {
    const user = userEvent.setup()
    renderAt('/join?plan=basic')
    await user.selectOptions(screen.getByRole('combobox', { name: /plan/i }), 'studio')
    expect(within(summary()).getByRole('heading', { name: 'Studio' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Join Studio' })).toBeInTheDocument()
  })

  it('offers every club as a home club option', () => {
    renderAt('/join?plan=basic')
    const club = screen.getByRole('combobox', { name: /home club/i })
    // One placeholder option plus one per club.
    expect(within(club).getAllByRole('option')).toHaveLength(locations.length + 1)
  })

  it.each(['/join', '/join?plan=platinum'])('prompts to choose a plan when the plan is missing or unknown (%s)', async (path) => {
    const user = userEvent.setup()
    renderAt(path)
    expect(within(summary()).getByRole('heading', { name: /no plan selected/i })).toBeInTheDocument()
    expect(within(summary()).getByRole('link', { name: /compare memberships/i })).toHaveAttribute('href', '/memberships')
    expect(screen.getByRole('combobox', { name: /plan/i })).toHaveValue('')
    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Join' }))
    expect(screen.getByText('Choose a plan.')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('requires name, email, and home club', async () => {
    const user = userEvent.setup()
    renderAt('/join?plan=plus')
    await user.click(screen.getByRole('button', { name: 'Join Plus' }))
    expect(screen.getByRole('textbox', { name: /full name/i })).toHaveAccessibleDescription('Enter your name.')
    expect(screen.getByRole('textbox', { name: /email/i })).toHaveAccessibleDescription('Enter your email.')
    expect(screen.getByRole('combobox', { name: /home club/i })).toHaveAccessibleDescription('Choose a home club.')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it.each([
    'sam@example',
    'sam@example..com',
    'sam@-example.com',
    'sam@example-.com',
    'sam example@example.com',
    'sam,x@example.com',
    'sam<x>@example.com',
    '"sam"@example.com',
    `sam@${'a'.repeat(64)}.com`,
    `sam@example.xn--${'a'.repeat(59)}b`,
  ])('rejects the invalid email address %s', async (email) => {
    const user = userEvent.setup()
    renderAt('/join?plan=plus')
    await fillForm(user, { email })
    await user.click(screen.getByRole('button', { name: 'Join Plus' }))
    expect(screen.getByRole('textbox', { name: /email/i })).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('moves focus to the first invalid field after a failed submit', async () => {
    const user = userEvent.setup()
    renderAt('/join?plan=plus')
    await user.click(screen.getByRole('button', { name: 'Join Plus' }))
    expect(screen.getByRole('textbox', { name: /full name/i })).toHaveFocus()
    await fillForm(user, { email: 'sam@example..com', club: '' })
    await user.click(screen.getByRole('button', { name: 'Join Plus' }))
    expect(screen.getByRole('textbox', { name: /email/i })).toHaveFocus()
  })

  it('scrolls to the top when the join page opens but not when the plan changes', async () => {
    const user = userEvent.setup()
    const scrollTo = vi.spyOn(window, 'scrollTo')
    renderAt('/memberships')
    scrollTo.mockClear()
    await user.click(screen.getByRole('link', { name: 'Choose Studio' }))
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
    scrollTo.mockClear()
    await user.selectOptions(screen.getByRole('combobox', { name: /plan/i }), 'basic')
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it.each(['sam@example.com', 'sam.rivera+gym@mail.example.co', 'sam@example.xn--p1ai', 'sam@example.XN--P1AI', 'Sam@Example.COM', "o'brien_j@sub.example.org", `sam@example.xn--${'a'.repeat(58)}b`])('accepts the valid email address %s', async (email) => {
    const user = userEvent.setup()
    renderAt('/join?plan=plus')
    await fillForm(user, { email })
    await user.click(screen.getByRole('button', { name: 'Join Plus' }))
    expect(screen.getByRole('status')).toHaveTextContent(`Welcome to the ${plus.name} membership`)
  })

  it('scrolls to the top when the confirmation replaces the form', async () => {
    const user = userEvent.setup()
    const scrollTo = vi.spyOn(window, 'scrollTo')
    renderAt('/join?plan=plus')
    await fillForm(user)
    scrollTo.mockClear()
    await user.click(screen.getByRole('button', { name: 'Join Plus' }))
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('shows a confirmation naming the plan after a valid submit', async () => {
    const user = userEvent.setup()
    renderAt('/join?plan=plus')
    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Join Plus' }))
    const confirmation = screen.getByRole('status')
    expect(within(confirmation).getByRole('heading', { level: 1 })).toHaveTextContent(/you're in, sam/i)
    expect(confirmation).toHaveTextContent(`Welcome to the ${plus.name} membership at ${locations[0].name}`)
    expect(screen.queryByRole('form', { name: /join form/i })).not.toBeInTheDocument()
  })
})
