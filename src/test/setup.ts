import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// jsdom doesn't implement scrolling; it logs an error instead.
window.scrollTo = () => {}

afterEach(() => {
  cleanup()
})
