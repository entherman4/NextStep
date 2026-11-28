import { describe, expect, it } from 'vitest'
import { readSources } from './research'

describe('interview research', () => {
  it('keeps HTTP sources, removes duplicates and strips executable URL schemes', () => {
    expect(readSources({ results: [
      { title: 'Careers', url: 'https://company.example/careers#interviews', text: 'A  candidate\n resource.' },
      { title: 'Duplicate', url: 'https://company.example/careers' },
      { title: 'Bad', url: 'javascript:alert(1)' },
      { title: 'Credentials', url: 'https://secret@example.com/' },
    ] })).toEqual([{ title: 'Careers', url: 'https://company.example/careers', domain: 'company.example', excerpt: 'A candidate resource.' }])
  })

  it('distinguishes no search results from an invalid provider response', () => {
    expect(readSources({ results: [] })).toEqual([])
    expect(readSources({ results: [{ title: 'No preview', url: 'https://company.example/', text: null }] }))
      .toMatchObject([{ excerpt: '', domain: 'company.example' }])
    expect(readSources({ result: [] })).toBeNull()
  })
})
