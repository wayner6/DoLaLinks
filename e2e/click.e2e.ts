import { clickAndGetNewTabs, expect, test } from './fixtures'

const background = { enableOpenNewTabInBackground: true }

/** Records that the site itself handled the click */
const siteHandler = (selector: string, extra = '') => `<script>
  document.querySelector('${selector}').addEventListener('click', (event) => {
    ${extra}
    document.body.dataset.handled = 'yes'
  })
</script>`

const nestedButton = `
  <a id="card" href="http://external.test/video">
    <span id="title">A video title</span>
    <button id="later" type="button">Later</button>
  </a>
  ${siteHandler('#later', 'event.preventDefault(); event.stopPropagation()')}`

for (const [mode, settings] of [
  ['foreground', {}],
  ['background', background],
] as const) {
  test.describe(`${mode} mode`, () => {
    // Douyin works list (utags/links-helper#29), Bing expand button (#27)
    test('leaves links without href to the site', async ({ openSite }) => {
      const page = await openSite(
        `<div id="item"><a target="_blank" rel="noopener"><span id="text">Expand</span></a></div>
        ${siteHandler('#item')}`,
        settings
      )
      expect(await clickAndGetNewTabs(page, '#text')).toEqual([])
      await expect(page.locator('body')).toHaveAttribute('data-handled', 'yes')
    })

    // Bilibili "watch later" (utags/links-helper#17)
    test('leaves buttons inside a link to the site', async ({ openSite }) => {
      const page = await openSite(nestedButton, settings)
      expect(await clickAndGetNewTabs(page, '#later')).toEqual([])
      await expect(page.locator('body')).toHaveAttribute('data-handled', 'yes')
    })

    test('opens the link around a button in a new tab', async ({
      openSite,
    }) => {
      const page = await openSite(nestedButton, settings)
      expect(await clickAndGetNewTabs(page, '#title')).toEqual([
        'http://external.test/video',
      ])
      expect(page.url()).toBe('http://site.test/')
    })

    test('treats a button that fills the link as the link', async ({
      openSite,
    }) => {
      const page = await openSite(
        `<a id="card" href="http://external.test/go"><button id="go">Go</button></a>
        ${siteHandler('#card', 'event.preventDefault()')}`,
        settings
      )
      expect(await clickAndGetNewTabs(page, '#go')).toEqual([
        'http://external.test/go',
      ])
    })

    // YouTube and other single-page apps navigate in their own click handlers
    test('overrides single-page app handlers on matched links', async ({
      openSite,
    }) => {
      const page = await openSite(
        `<a id="watch" href="/watch">Watch</a>
        ${siteHandler('#watch', 'event.preventDefault()')}`,
        {
          ...settings,
          'enableCustomRulesForCurrentSite_site.test': true,
          'customRulesForCurrentSite_site.test': '/watch',
        }
      )
      expect(await clickAndGetNewTabs(page, '#watch')).toEqual([
        'http://site.test/watch',
      ])
      await expect(page.locator('body')).not.toHaveAttribute('data-handled')
    })

    test('opens the site’s own target=_blank links', async ({ openSite }) => {
      const page = await openSite(
        '<a id="own" href="/own" target="_blank">Own</a>',
        settings
      )
      expect(await clickAndGetNewTabs(page, '#own')).toEqual([
        'http://site.test/own',
      ])
    })
  })
}

// Douyin avatar: a target=_blank link that opens a side panel instead
test('keeps the site’s handler on its own target=_blank links', async ({
  openSite,
}) => {
  const page = await openSite(
    `<a id="avatar" href="/user/1" target="_blank">Avatar</a>
    ${siteHandler('#avatar', 'event.preventDefault()')}`
  )
  expect(await clickAndGetNewTabs(page, '#avatar')).toEqual([])
  await expect(page.locator('body')).toHaveAttribute('data-handled', 'yes')
})

test('leaves buttons inside a link in shadow DOM to the site', async ({
  openSite,
}) => {
  const page = await openSite(`<div id="host"></div><script>
    const root = document.querySelector('#host').attachShadow({ mode: 'open' })
    root.innerHTML = '<a href="http://external.test/"><b>Title</b><span role="button" id="like">Like</span></a>'
    root.querySelector('#like').addEventListener('click', (event) => {
      event.preventDefault()
      document.body.dataset.handled = 'yes'
    })
  </script>`)
  expect(await clickAndGetNewTabs(page, '#like')).toEqual([])
  await expect(page.locator('body')).toHaveAttribute('data-handled', 'yes')
})
