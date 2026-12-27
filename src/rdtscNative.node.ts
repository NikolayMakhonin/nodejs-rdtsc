import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from './-test/calcMinifiedSize'

describe('rdtscNative', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./rdtscNative.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(227)
  })
})
