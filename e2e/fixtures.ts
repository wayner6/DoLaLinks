import path from 'node:path'
import {
  test as base,
  chromium,
  expect,
  type BrowserContext,
  type Page,
} from '@playwright/test'

const extensionPath = path.resolve('build/chrome-mv3-prod')

type Settings = Record<string, boolean | string>

type Fixtures = {
  context: BrowserContext
  /** Open `http://site.test/` with the given body, once the extension is active */
  openSite: (body: string, settings?: Settings) => Promise<Page>
}

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  async context({}, use) {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
      ],
    })
    await use(context)
    await context.close()
  },
  async openSite({ context }, use) {
    await use(async (body, settings = {}) => {
      const worker =
        context.serviceWorkers()[0] ??
        (await context.waitForEvent('serviceworker'))
      await worker.evaluate(
        async (value) => chrome.storage.local.set({ settings: value }),
        JSON.stringify(settings)
      )

      await context.route('**/*', async (route) => {
        const isSite = route.request().url() === 'http://site.test/'
        await route.fulfill({
          contentType: 'text/html',
          body: isSite
            ? `<!doctype html><body>${body}<p><a id="ready" href="http://external.test/ready">ready</a></p></body>`
            : '<!doctype html><title>opened</title>',
        })
      })

      const page = await context.newPage()
      await page.goto('http://site.test/')
      // The extension marks external links once its click listener is in place
      await expect(page.locator('#ready')).toHaveAttribute('target', '_blank')
      return page
    })
  },
})

/** Click, then return the URLs of the tabs opened by the click */
export const clickAndGetNewTabs = async (page: Page, selector: string) => {
  // Ask the browser: Playwright reports tabs opened by the extension late
  const worker = page.context().serviceWorkers()[0]
  const getTabs = async () =>
    worker.evaluate(async () => {
      const tabs = await chrome.tabs.query({})
      return tabs.map(({ id, url, pendingUrl }) => ({
        id,
        url: pendingUrl ?? url,
      }))
    })
  const before = await getTabs()
  await page.locator(selector).click()
  await page.waitForTimeout(500)
  const after = await getTabs()
  return after
    .filter((tab) => !before.some(({ id }) => id === tab.id))
    .map(({ url }) => url)
}

export { expect } from '@playwright/test'
