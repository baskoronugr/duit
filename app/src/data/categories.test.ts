import { describe, it, expect } from 'vitest'
import { CATEGORIES, canonicalCategory, categoryByName } from './categories'

describe('canonicalCategory', () => {
  it('maps the legacy singular "Subscription" to canonical "Subscriptions"', () => {
    expect(canonicalCategory('Subscription')).toBe('Subscriptions')
  })

  it('leaves already-canonical names unchanged', () => {
    for (const c of CATEGORIES) {
      expect(canonicalCategory(c.name)).toBe(c.name)
    }
  })

  it('passes through unknown names unchanged', () => {
    expect(canonicalCategory('Some Unknown Category')).toBe('Some Unknown Category')
  })
})

describe('categoryByName', () => {
  it('resolves a legacy alias to its canonical Category entry', () => {
    expect(categoryByName('Subscription')).toEqual({ name: 'Subscriptions', icon: 'repeat', color: '#FB923C' })
  })

  it('resolves a canonical name directly', () => {
    expect(categoryByName('Groceries')?.name).toBe('Groceries')
  })

  it('returns undefined for a name with no matching category', () => {
    expect(categoryByName('Nonexistent')).toBeUndefined()
  })
})
