import manifestText from '../public/manifest.webmanifest?raw'
import swText from '../public/sw.js?raw'
import indexHtml from '../index.html?raw'

const manifest = JSON.parse(manifestText)
const publicFiles = Object.keys(import.meta.glob('../public/*', { query: '?url' }))

describe('PWA install files', () => {
  it('is a standalone app starting at /', () => {
    expect(manifest.display).toBe('standalone')
    expect(manifest.start_url).toBe('/')
    expect(manifest.name).toBe('Snapgizi')
  })

  it('has the 192 and 512 px PNG icons Chrome on Android requires, plus a maskable one', () => {
    const icons: { src: string; sizes: string; type: string; purpose?: string }[] = manifest.icons
    for (const size of ['192x192', '512x512']) {
      expect(icons.some((i) => i.sizes === size && i.type === 'image/png')).toBe(true)
    }
    expect(icons.some((i) => i.purpose === 'maskable')).toBe(true)
    for (const i of icons) expect(publicFiles).toContain('../public' + i.src)
  })

  it('links the manifest from index.html and ships a service worker with a fetch handler', () => {
    expect(indexHtml).toContain('rel="manifest"')
    expect(swText).toContain("addEventListener('fetch'")
  })
})
