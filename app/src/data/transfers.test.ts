import { describe, it, expect } from 'vitest'
import { transferToOptions, canTransfer } from './transfers'
import type { Account } from './mockData'

function account(overrides: Partial<Account>): Account {
  return {
    id: 'acc',
    name: 'Account',
    institution: 'Bank',
    masked: '',
    type: 'bank',
    currency: 'IDR',
    balance: 0,
    openingBalance: 0,
    owner: 'Bas',
    color: '#000000',
    ...overrides,
  }
}

describe('transferToOptions', () => {
  it('excludes the from account itself even when same currency', () => {
    const from = account({ id: 'bca', currency: 'IDR' })
    const other = account({ id: 'gopay', currency: 'IDR' })
    const opts = transferToOptions([from, other], from)
    expect(opts.map((a) => a.id)).toEqual(['gopay'])
  })

  it('excludes accounts of a different currency — the cross-currency pairing cannot be constructed', () => {
    const from = account({ id: 'bca-utama', currency: 'IDR' })
    const usd = account({ id: 'usd-savings', currency: 'USD' })
    const idrPocket = account({ id: 'bca-emergency', currency: 'IDR' })
    const opts = transferToOptions([from, usd, idrPocket], from)
    expect(opts.map((a) => a.id)).toEqual(['bca-emergency'])
    expect(opts.some((a) => a.currency === 'USD')).toBe(false)
  })

  it('returns an empty list when there is no other account sharing the currency', () => {
    const from = account({ id: 'usd-savings', currency: 'USD' })
    const idr = account({ id: 'bca-utama', currency: 'IDR' })
    expect(transferToOptions([from, idr], from)).toEqual([])
  })

  it('returns an empty list when fromAccount is undefined', () => {
    expect(transferToOptions([account({ id: 'a' })], undefined)).toEqual([])
  })
})

describe('canTransfer', () => {
  it('allows a same-currency, distinct pair', () => {
    const a = account({ id: 'a', currency: 'USD' })
    const b = account({ id: 'b', currency: 'USD' })
    expect(canTransfer(a, b)).toBe(true)
  })

  it('rejects a cross-currency pair', () => {
    const idr = account({ id: 'a', currency: 'IDR' })
    const usd = account({ id: 'b', currency: 'USD' })
    expect(canTransfer(idr, usd)).toBe(false)
  })

  it('rejects the same account transferring to itself', () => {
    const a = account({ id: 'a', currency: 'IDR' })
    expect(canTransfer(a, a)).toBe(false)
  })

  it('rejects when either side is undefined', () => {
    const a = account({ id: 'a', currency: 'IDR' })
    expect(canTransfer(a, undefined)).toBe(false)
    expect(canTransfer(undefined, a)).toBe(false)
  })
})
