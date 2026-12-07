import { describe, expect, it } from 'vitest'
import css from '../index.css?raw'

function block(selector: string) {
  const start = css.indexOf(`${selector} {`)
  if (start === -1) throw new Error(`missing ${selector}`)
  return css.slice(start, css.indexOf('}', start))
}

function token(scope: string, name: string) {
  const value = block(scope).match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, 'i'))?.[1]
  if (!value) throw new Error(`missing ${name} in ${scope}`)
  return value
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const topLevelCss = css.replace(/@media[^{]*\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, '')

describe('theme toggle styles', () => {
  it('draws the focus ring with the theme-aware accent text color', () => {
    expect(block('.theme-toggle:focus-visible')).toContain('outline: 2px solid var(--accent-text)')
  })

  it('keeps the light-mode focus ring at 3:1 or better against the header', () => {
    const light = "[data-theme='light']"
    expect(contrast(token(`:root${light}`, '--accent-text'), token(`:root${light}`, '--bg'))).toBeGreaterThanOrEqual(3)
  })

  it('keeps the dark-mode focus ring at 3:1 or better against the header', () => {
    expect(contrast(token(':root', '--accent'), token(':root', '--bg'))).toBeGreaterThanOrEqual(3)
  })

  it('never wraps Join Now, at any width', () => {
    expect(topLevelCss).toMatch(/\.header__actions \.btn \{[^}]*white-space: nowrap/)
  })

  it('tightens the header spacing just above the mobile breakpoint, where the nav is still shown', () => {
    const tablet = css.match(/@media \(max-width: 900px\) \{([\s\S]*?)\n\}/)?.[1] ?? ''
    expect(tablet).toMatch(/\.nav \{ gap: 1rem; \}/)
    expect(tablet).toMatch(/\.header__inner \{ gap: 0\.75rem; \}/)
    expect(tablet).toMatch(/\.logo \{ font-size: 1\.2rem; \}/)
  })

  it('shrinks the logo and Join Now on the narrowest phones so the header fits at 320px', () => {
    const phone = css.match(/@media \(max-width: 360px\) \{([\s\S]*?)\n\}/)?.[1] ?? ''
    expect(phone).toMatch(/\.logo \{ font-size: 0\.9rem; \}/)
    expect(phone).toMatch(/\.header__actions \.btn \{[^}]*font-size: 0\.75rem/)
  })
})
