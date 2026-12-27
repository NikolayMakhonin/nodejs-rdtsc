import { calcMinifiedSize } from '@flemist/simple-utils/node'
import { describe, expect, it } from 'vitest'

describe('rdtscNative', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./rdtscNative.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(227)
  })
})
