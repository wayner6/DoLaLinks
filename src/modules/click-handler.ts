import { getAttribute, hasClass } from 'browser-extension-utils'

import { openInBackgroundTab } from '../modules/open-in-background-tab'
import { removeLinkTargetBlank, setLinkTargetToBlank } from './link-attributes'

export type ClickHandlerDeps = {
  enableBackground: boolean
  enableOpenInternalLinksInCurrentTab: boolean
  hostname: string
  shouldOpenInNewTab: (el: HTMLAnchorElement) => boolean | undefined
}

const STOP_PROPAGATION_SITES = ['.zhihu.com']
const BLACKLIST_CLASSES = ['bili-watch-later']
const BLACKLIST_TEXT_REGEX =
  /稍后再看|已添加|Save to Watch later|Added|稍後觀看|已新增|陣間至睇/

const CONTROL_SELECTOR =
  'button, input, select, textarea, label, summary, [role="button"], [role="checkbox"], [role="switch"], [role="menuitem"]'
const MEDIA_SELECTOR = 'img, picture, video, canvas, svg'

/**
 * Whether the element is a control with its own action inside the link, such as
 * a "watch later" button on a video card. A control that is the whole content of
 * the link (`<a><button>Go</button></a>`) is just the link itself.
 */
const isNestedControl = (el: Element, anchor: Element) => {
  if (!el.matches(CONTROL_SELECTOR)) {
    return false
  }

  return (
    el.textContent?.trim() !== anchor.textContent?.trim() ||
    [...anchor.querySelectorAll(MEDIA_SELECTOR)].some(
      (media) => !el.contains(media)
    )
  )
}

const isNestedControlClicked = (event: Event, anchor: Element) => {
  let node = (event.composedPath?.()[0] ?? event.target) as Node | undefined
  while (node && node !== anchor) {
    if (node instanceof Element && isNestedControl(node, anchor)) {
      return true
    }

    node = node.parentNode ?? undefined
  }

  return false
}

/** Links without a real URL only work through the site's own click handlers */
const hasNavigableUrl = (anchor: HTMLAnchorElement) =>
  /^https?:/.test(anchor.href) &&
  !anchor.getAttribute('href')?.trim().startsWith('#')

export const isBlacklisted = (el: HTMLElement) => {
  if (BLACKLIST_CLASSES.some((cls) => hasClass(el, cls))) {
    return true
  }

  const text = el.textContent
  if (
    text &&
    text.length < 50 &&
    hasClass(el, 'b-tooltip-wrapper') &&
    BLACKLIST_TEXT_REGEX.test(text)
  ) {
    return true
  }

  return false
}

export const handleLinkClick = (
  event: MouseEvent | Event,
  deps: ClickHandlerDeps
): void => {
  if (
    event instanceof MouseEvent &&
    (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
  ) {
    return
  }

  let anchorElement: HTMLElement | undefined

  if (event.composedPath) {
    const path = event.composedPath()
    for (const target of path) {
      if (target instanceof HTMLElement && isBlacklisted(target)) {
        return
      }

      if ((target as HTMLElement).tagName === 'A') {
        anchorElement = target as HTMLElement
        break
      }
    }
  }

  if (!anchorElement) {
    anchorElement = event.target as HTMLElement | undefined
    while (anchorElement && anchorElement.tagName !== 'A') {
      if (isBlacklisted(anchorElement)) {
        return
      }

      anchorElement = anchorElement.parentNode as HTMLElement | undefined
    }
  }

  if (anchorElement) {
    // Let the site handle clicks on buttons inside the link
    if (isNestedControlClicked(event, anchorElement)) {
      return
    }

    const shouldOpen = deps.shouldOpenInNewTab(
      anchorElement as HTMLAnchorElement
    )
    if (shouldOpen) {
      setLinkTargetToBlank(anchorElement as HTMLAnchorElement)
    }

    // The target attribute might be from the original webpage source, not set by setLinkTargetToBlank above.
    // Only take over these links to open them in the background. Otherwise the browser already opens a new tab,
    // and the site may handle the click itself, e.g. to show a side panel.
    const isNewTab =
      shouldOpen ||
      (deps.enableBackground &&
        !deps.enableOpenInternalLinksInCurrentTab &&
        getAttribute(anchorElement, 'target') === '_blank' &&
        hasNavigableUrl(anchorElement as HTMLAnchorElement))

    if (isNewTab) {
      // Stop the event from bubbling up to other handlers.
      // Some websites (e.g. YouTube) ignore the target attribute and have their own click handlers that intercept clicks.
      // This logic runs before their internal handlers (due to capture phase) to ensure we handle the new tab behavior.
      event.stopImmediatePropagation()
      event.stopPropagation()

      if (deps.enableBackground) {
        event.preventDefault()
        openInBackgroundTab((anchorElement as HTMLAnchorElement).href)
      }
    } else if (deps.enableOpenInternalLinksInCurrentTab) {
      if (STOP_PROPAGATION_SITES.some((site) => deps.hostname.includes(site))) {
        event.stopImmediatePropagation()
        // event.stopPropagation()
      }

      removeLinkTargetBlank(anchorElement as HTMLAnchorElement)
    }
  }
}
