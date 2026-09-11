import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('LedgerSpring workspace', () => {
  it('opens a domain-specific operational surface', async () => {
    const user = userEvent.setup()
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'Available liquidity' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'payments' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Payment approvals' })).toBeVisible()
  })

  it('connects bank matching evidence to the cash forecast', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'reconciliation' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Reconciliation workbench' })).toBeVisible()
    expect(screen.getByText('matching engine')).toBeVisible()
    expect(screen.getAllByText('AP-771')).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: 'forecast' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Cash forecast' })).toBeVisible()
    expect(screen.getByText('OPEN')).toBeVisible()
  })
})
