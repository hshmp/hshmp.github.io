import * as THREE from 'three'

/**
 * jQuery style function for convenience
 * @param {string} q CSS selector
 * @returns {HTMLElement}
 */
const $ = (q) => document.querySelector(q)

/**
 * jQuery style function for convenience
 * @param {string} q CSS selector
 * @param {ParentNode} root element to search inside
 * @returns {HTMLElement[]} `Array` instead of `NodeListOf`
 */
const $$ = (q, root = document) => [...root.querySelectorAll(q)]

const clamp = (v, min, max) => Math.min(max, Math.max(min, v))
const lerp = (a, b, t) => a + (b - a) * t

const FINE_POINTER = window.matchMedia(
  '(hover: hover) and (pointer: fine)',
).matches

// reveals only hide content once this runs, so a failed load still shows the page
document.documentElement.classList.add('motion')

/** scroll position and smoothed velocity in px per frame, updated by loop() */
const scroll = { y: window.scrollY, velocity: 0 }

/** callbacks run once per frame by loop(), after scroll is updated */
const frameTasks = []

let lenis = null
let heroVisible = true

function cursor() {
  const RING_EASE = 0.3

  const dot = $('#cursor')
  const ring = $('#cursor-ring')
  if (!dot || !ring || !FINE_POINTER) return

  // native cursor is hidden only from here on
  const root = document.documentElement
  root.classList.add('custom-cursor')
  const label = ring.querySelector('.cursor-label')

  let mx = -200,
    my = -200
  let rx = mx,
    ry = my

  window.addEventListener('pointermove', (e) => {
    mx = e.clientX
    my = e.clientY
    dot.style.transform = `translate3d(${mx}px, ${my}px, 0)`
  })
  root.addEventListener('mouseleave', () => root.classList.add('cursor-away'))
  root.addEventListener('mouseenter', () => root.classList.remove('cursor-away'))

  function setMode(mode, text) {
    dot.dataset.mode = mode
    ring.dataset.mode = mode
    if (text) label.textContent = text // kept on exit so the label fades out intact
  }

  function modeFor(target) {
    const labelled = target?.closest('[data-cursor]')
    if (labelled) setMode('label', labelled.dataset.cursor)
    else if (target?.closest('a, button, .skill-card')) setMode('hover')
    else setMode('')
  }
  document.addEventListener('pointerover', (e) => modeFor(e.target))

  // the page moves under a still pointer while scrolling, so pointerover never fires
  frameTasks.push(() => {
    if (Math.abs(scroll.velocity) < 0.1) return
    modeFor(document.elementFromPoint(mx, my))
  })

  function tick() {
    rx = lerp(rx, mx, RING_EASE)
    ry = lerp(ry, my, RING_EASE)
    ring.style.transform = `translate3d(${rx}px, ${ry}px, 0)`
    requestAnimationFrame(tick)
  }
  tick()
}

function mobile() {
  const btn = $('#hamburger')
  const menu = $('#mobileMenu')
  if (!btn || !menu) return

  function open() {
    menu.classList.add('is-open')
    menu.removeAttribute('aria-hidden')
    btn.setAttribute('aria-expanded', 'true')
    lenis?.stop()
    document.body.style.overflow = 'hidden'
  }

  function close() {
    menu.classList.remove('is-open')
    menu.setAttribute('aria-hidden', 'true')
    btn.setAttribute('aria-expanded', 'false')
    lenis?.start()
    document.body.style.overflow = ''
  }

  btn.addEventListener('click', () => {
    const isOpen = btn.getAttribute('aria-expanded') === 'true'
    isOpen ? close() : open()
  })

  $$('[data-close]', menu).forEach((link) => {
    link.addEventListener('click', close)
  })

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close()
  })
}

async function smoothScroll() {
  try {
    const { default: Lenis } = await import('lenis')
    // lenis turns itself off under reduced motion by default, the site wants motion for all
    lenis = new Lenis({ autoRaf: true, lerp: 0.09, respectReducedMotion: false })
  } catch {
    // CDN unreachable, native scrolling still works
  }
}

function anchors() {
  const SCROLL_DURATION = 1.6

  $$('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (e) => {
      const id = anchor.getAttribute('href')
      const target = id === '#' ? 0 : $(id)
      if (target === null) return
      e.preventDefault()
      if (lenis) lenis.scrollTo(target, { duration: SCROLL_DURATION })
      else if (target === 0) window.scrollTo({ top: 0, behavior: 'smooth' })
      else target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  })
}

function reveal() {
  const REVEAL_THRESHOLD = 0.1
  const REVEAL_BOTTOM_MARGIN = 48

  $$('[data-split="rise"]').forEach(splitWords)
  const els = $$('.reveal, [data-split="rise"]')
  if (!els.length) return

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible')
          observer.unobserve(entry.target)
        }
      })
    },
    {
      threshold: REVEAL_THRESHOLD,
      rootMargin: `0px 0px -${REVEAL_BOTTOM_MARGIN}px 0px`,
    },
  )

  els.forEach((el) => observer.observe(el))
}

/**
 * Wraps every word of an element in `.word > .word-inner`, descending into nested
 * elements like `.accent` so their styling is kept.
 * @param {HTMLElement} el element to split in place
 * @returns {HTMLElement[]} word wrappers in reading order
 */
function splitWords(el) {
  const words = []
  const walk = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        walk(child)
        continue
      }
      if (child.nodeType !== Node.TEXT_NODE) continue
      const frag = document.createDocumentFragment()
      for (const part of child.textContent.split(/(\s+)/)) {
        if (!part) continue
        if (!part.trim()) {
          frag.append(' ')
          continue
        }
        const word = document.createElement('span')
        const inner = document.createElement('span')
        word.className = 'word'
        inner.className = 'word-inner'
        inner.textContent = part
        inner.style.setProperty('--i', words.length) // stagger index
        word.append(inner)
        frag.append(word)
        words.push(word)
      }
      child.replaceWith(frag)
    }
  }
  walk(el)
  return words
}

/**
 * Splits the hero title into masked lines of characters for the intro.
 * @returns {HTMLElement[]} character spans in reading order
 */
function heroTitle() {
  const title = $('.hero-title')
  if (!title) return []

  // screen readers get the name once instead of letter by letter
  title.setAttribute('aria-label', title.textContent.replace(/\s+/g, ' ').trim())

  const lines = [[]]
  for (const node of [...title.childNodes]) {
    if (node.nodeName === 'BR') lines.push([])
    else lines.at(-1).push(node)
  }

  const chars = []
  const splitChars = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        splitChars(child)
        continue
      }
      const text = child.textContent.trim()
      const frag = document.createDocumentFragment()
      for (const letter of text) {
        const span = document.createElement('span')
        span.className = 'char'
        span.textContent = letter
        span.style.setProperty('--i', chars.length) // stagger index
        frag.append(span)
        chars.push(span)
      }
      child.replaceWith(frag)
    }
  }

  title.textContent = ''
  for (const nodes of lines) {
    const line = document.createElement('span')
    line.className = 'line'
    line.setAttribute('aria-hidden', 'true')
    line.append(...nodes)
    splitChars(line)
    title.append(line)
  }
  title.classList.add('is-split')
  return chars
}

/**
 * Letters near the pointer swell in weight, using the variable font's wght axis.
 * @param {HTMLElement[]} chars hero title characters
 */
function heroWeight(chars) {
  const BASE_WEIGHT = 400
  const MAX_WEIGHT = 820
  const RADIUS = 300 // px from a letter's centre where it starts to swell
  const WEIGHT_EASE = 0.14
  const INTRO_MS = 2200 // letters are still rising before this

  if (!FINE_POINTER || !chars.length) return

  const weights = chars.map(() => BASE_WEIGHT)
  let centres = []
  let px = -9999,
    py = -9999

  // centres in page coordinates so scrolling does not need a remeasure
  const measure = () => {
    centres = chars.map((c) => {
      const r = c.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 + scroll.y }
    })
  }
  setTimeout(measure, INTRO_MS)
  window.addEventListener('resize', measure)
  window.addEventListener('pointermove', (e) => {
    px = e.clientX
    py = e.clientY + scroll.y
  })

  frameTasks.push(() => {
    if (!heroVisible || !centres.length) return
    chars.forEach((c, i) => {
      const d = Math.hypot(px - centres[i].x, py - centres[i].y)
      const falloff = Math.max(0, 1 - d / RADIUS) ** 2
      const target = BASE_WEIGHT + (MAX_WEIGHT - BASE_WEIGHT) * falloff
      const next = lerp(weights[i], target, WEIGHT_EASE)
      if (Math.abs(next - weights[i]) < 0.5) return
      weights[i] = next
      c.style.fontWeight = Math.round(next)
    })
  })
}

/** About statement words brighten one by one as it scrolls up the viewport. */
function scrubStatement() {
  const MIN_OPACITY = 0.18
  const START = 0.85 // viewport fraction where the first word starts to light
  const SPAN = 0.5 // viewport fraction scrolled until the last word is lit

  const el = $('[data-split="scrub"]')
  if (!el) return
  const words = splitWords(el)

  let top = 0
  let height = 0
  const measure = () => {
    const r = el.getBoundingClientRect()
    top = r.top + scroll.y
    height = r.height
  }
  measure()
  window.addEventListener('resize', measure)
  window.addEventListener('load', measure)

  let last = -1
  frameTasks.push(() => {
    const vh = window.innerHeight
    const viewTop = top - scroll.y
    if (viewTop > vh || viewTop + height < 0) return
    const p = clamp((vh * START - viewTop) / (vh * SPAN), 0, 1)
    if (p === last) return
    last = p
    words.forEach((w, i) => {
      const o = clamp(MIN_OPACITY + (p * words.length - i) * (1 - MIN_OPACITY), MIN_OPACITY, 1)
      w.style.setProperty('--o', o.toFixed(3))
    })
  })
}

/**
 * Material ink ripple from the press point, grows while held and fades on release.
 * Styling comes from `.ripple` in index.css.
 */
function ripple() {
  const FADE_MS = 600 // a little over --dur-base

  for (const host of $$('.hero-cta, .contact-btn, .hero-panel-links a')) {
    host.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      const box = host.getBoundingClientRect()
      // reaches the farthest corner so the press covers the whole button
      const radius = Math.hypot(
        Math.max(e.clientX - box.left, box.right - e.clientX),
        Math.max(e.clientY - box.top, box.bottom - e.clientY),
      )
      const ink = document.createElement('span')
      ink.className = 'ripple'
      ink.setAttribute('aria-hidden', 'true')
      Object.assign(ink.style, {
        width: `${radius * 2}px`,
        height: `${radius * 2}px`,
        left: `${e.clientX - box.left - radius}px`,
        top: `${e.clientY - box.top - radius}px`,
      })
      host.append(ink)

      const release = () => {
        ink.classList.add('fading')
        setTimeout(() => ink.remove(), FADE_MS)
        window.removeEventListener('pointerup', release)
        window.removeEventListener('pointercancel', release)
      }
      window.addEventListener('pointerup', release)
      window.addEventListener('pointercancel', release)
    })
  }
}

function spotlight() {
  for (const el of $$('.spotlight')) {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect()
      el.style.setProperty('--mx', `${e.clientX - r.left}px`)
      el.style.setProperty('--my', `${e.clientY - r.top}px`)
    })
  }
}

/** Project rows wipe their panel in from the edge the pointer entered and out the edge it left. */
function projectRows() {
  for (const link of $$('.project-link')) {
    const edge = (e) => {
      const r = link.getBoundingClientRect()
      return e.clientY < r.top + r.height / 2 ? 'top' : 'bottom'
    }

    link.addEventListener('pointerenter', (e) => {
      // snap the collapsed panel to the entry edge before animating it open
      link.style.setProperty('--wipe', '0s')
      link.dataset.edge = edge(e)
      getComputedStyle(link, '::before').clipPath // flush styles
      link.style.removeProperty('--wipe')
      link.classList.add('is-active')
    })
    link.addEventListener('pointerleave', (e) => {
      link.dataset.edge = edge(e)
      link.classList.remove('is-active')
    })
    link.addEventListener('focus', () => link.classList.add('is-active'))
    link.addEventListener('blur', () => link.classList.remove('is-active'))
  }
}

/** Logo letters shuffle then settle left to right on hover. */
function scramble() {
  const GLYPHS = 'abcdefghijklmnopqrstuvwxyz'
  const FRAMES_PER_LETTER = 3

  const logo = $('.nav-logo')
  const text = logo?.firstChild
  if (!text || text.nodeType !== Node.TEXT_NODE) return
  const FINAL = text.textContent

  let frame = null
  logo.addEventListener('pointerenter', () => {
    cancelAnimationFrame(frame)
    let step = 0
    const run = () => {
      const settled = step++ / FRAMES_PER_LETTER
      text.textContent = [...FINAL]
        .map((c, i) =>
          i < settled ? c : GLYPHS[Math.floor(Math.random() * GLYPHS.length)],
        )
        .join('')
      if (settled < FINAL.length) frame = requestAnimationFrame(run)
      else text.textContent = FINAL
    }
    run()
  })
}

function marquee() {
  const BASE_SPEED = 0.6 // px per 60hz frame
  const SCROLL_PUSH = 0.3 // extra speed per px of scroll velocity
  const HOVER_SPEED = 0.15 // fraction of speed kept while hovered
  const SPEED_EASE = 0.08
  const FRAME_MS = 1000 / 60

  const wrap = $('.marquee-wrap')
  const track = $('.marquee-track')
  if (!wrap || !track) return

  const items = [
    'Rust',
    'C++',
    'Python',
    'Dart',
    'TypeScript',
    'SvelteKit',
    'Databricks',
    'PySpark',
    'Power BI',
    'SQL',
    'R',
  ]

  function buildSet() {
    return items
      .map(
        (item) =>
          `<span class="marquee-item">${item}</span><span class="marquee-sep">·</span>`,
      )
      .join('')
  }

  track.innerHTML = buildSet() + buildSet()

  let half = track.scrollWidth / 2
  window.addEventListener('resize', () => (half = track.scrollWidth / 2))
  document.fonts?.ready.then(() => (half = track.scrollWidth / 2))

  let visible = false
  new IntersectionObserver(([entry]) => (visible = entry.isIntersecting)).observe(wrap)

  let hovered = false
  wrap.addEventListener('pointerenter', () => (hovered = true))
  wrap.addEventListener('pointerleave', () => (hovered = false))

  let x = 0
  let dir = -1
  let speed = BASE_SPEED
  let last = performance.now()

  frameTasks.push(() => {
    const now = performance.now()
    const dt = (now - last) / FRAME_MS
    last = now
    if (!visible) return

    // scrolling up runs the belt backwards
    if (Math.abs(scroll.velocity) > 0.5) dir = scroll.velocity > 0 ? -1 : 1
    const target =
      (BASE_SPEED + Math.abs(scroll.velocity) * SCROLL_PUSH) *
      (hovered ? HOVER_SPEED : 1)
    speed = lerp(speed, target, SPEED_EASE)

    x += dir * speed * dt
    if (x <= -half) x += half
    if (x > 0) x -= half
    track.style.transform = `translate3d(${x}px, 0, 0)`
  })
}

/** One frame loop for everything tied to scroll position. */
function loop() {
  const VELOCITY_EASE = 0.2
  const NAV_SHOW_Y = 120 // nav always shows above this scroll position
  const NAV_DELTA = 2 // px moved in a frame before the nav reacts
  const PARALLAX = 0.35
  const CANVAS_ZOOM = 0.15

  const bar = $('#scroll-progress')
  const nav = $('#main-nav')
  const hero = $('.hero')
  const heroContent = $('.hero-content')
  const canvas = $('#hero-canvas')

  let heroHeight = hero?.offsetHeight ?? 0
  let maxScroll = document.documentElement.scrollHeight - window.innerHeight
  const measure = () => {
    heroHeight = hero?.offsetHeight ?? 0
    maxScroll = document.documentElement.scrollHeight - window.innerHeight
  }
  window.addEventListener('resize', measure)
  window.addEventListener('load', measure)

  let lastY = window.scrollY
  let drawnY = -1

  function frame() {
    const y = window.scrollY
    const delta = y - lastY
    lastY = y
    scroll.y = y
    scroll.velocity = lerp(scroll.velocity, delta, VELOCITY_EASE)

    if (y !== drawnY) {
      drawnY = y
      bar.style.transform = `scaleX(${maxScroll > 0 ? y / maxScroll : 0})`

      if (y <= NAV_SHOW_Y || delta < -NAV_DELTA) nav.classList.remove('nav-hidden')
      else if (delta > NAV_DELTA) nav.classList.add('nav-hidden')

      // hero drifts down and fades while the canvas pushes in
      if (heroHeight && y <= heroHeight) {
        const p = y / heroHeight
        heroContent.style.transform = `translate3d(0, ${y * PARALLAX}px, 0)`
        heroContent.style.opacity = String(clamp(1 - p * 1.4, 0, 1))
        canvas.style.transform = `scale(${1 + p * CANVAS_ZOOM})`
        canvas.style.opacity = String(1 - p * 0.6)
      }
    }

    for (const task of frameTasks) task()
    requestAnimationFrame(frame)
  }
  frame()
}

function hero() {
  if (typeof THREE === 'undefined') return

  const canvas = $('#hero-canvas')
  if (!canvas) return

  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setClearColor(0x000000, 0)
  renderer.shadowMap.enabled = false

  const scene = new THREE.Scene()
  const CAMERA_FOV = 60
  const CAMERA_NEAR = 0.1
  const CAMERA_FAR = 2000
  const CAMERA_Z_OFFSET = 80

  const camera = new THREE.PerspectiveCamera(
    CAMERA_FOV,
    1,
    CAMERA_NEAR,
    CAMERA_FAR,
  )
  camera.position.set(0, 0, CAMERA_Z_OFFSET)

  function resize() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  resize()
  window.addEventListener('resize', resize)

  function rand(min, max) {
    return Math.random() * (max - min) + min
  }

  const IS_MOBILE = window.innerWidth < 640
  const COMET_COUNT = IS_MOBILE ? 30 : 60

  const BELT_INNER = 30
  const BELT_OUTER = 85
  const BELT_HEIGHT = 18

  const PALETTE = [0x4d8ef0, 0x6faeff, 0x2563c9, 0x8ec4ff, 0x1a3566, 0xa0cfff]

  const icoGeo = new THREE.TetrahedronGeometry(1, 0)

  function makeLogoTexture(draw, size = 160) {
    const c = document.createElement('canvas')
    c.width = size
    c.height = size
    const ctx = c.getContext('2d')
    draw(ctx, size)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }

  // Monochrome brand marks sourced from Simple Icons (simpleicons.org),
  // recolored to the site's blue palette instead of each brand's own colors.
  const ICON_PATHS = [
    {
      name: 'python',
      d: 'M14.25.18l.9.2.73.26.59.3.45.32.34.34.25.34.16.33.1.3.04.26.02.2-.01.13V8.5l-.05.63-.13.55-.21.46-.26.38-.3.31-.33.25-.35.19-.35.14-.33.1-.3.07-.26.04-.21.02H8.77l-.69.05-.59.14-.5.22-.41.27-.33.32-.27.35-.2.36-.15.37-.1.35-.07.32-.04.27-.02.21v3.06H3.17l-.21-.03-.28-.07-.32-.12-.35-.18-.36-.26-.36-.36-.35-.46-.32-.59-.28-.73-.21-.88-.14-1.05-.05-1.23.06-1.22.16-1.04.24-.87.32-.71.36-.57.4-.44.42-.33.42-.24.4-.16.36-.1.32-.05.24-.01h.16l.06.01h8.16v-.83H6.18l-.01-2.75-.02-.37.05-.34.11-.31.17-.28.25-.26.31-.23.38-.2.44-.18.51-.15.58-.12.64-.1.71-.06.77-.04.84-.02 1.27.05zm-6.3 1.98l-.23.33-.08.41.08.41.23.34.33.22.41.09.41-.09.33-.22.23-.34.08-.41-.08-.41-.23-.33-.33-.22-.41-.09-.41.09zm13.09 3.95l.28.06.32.12.35.18.36.27.36.35.35.47.32.59.28.73.21.88.14 1.04.05 1.23-.06 1.23-.16 1.04-.24.86-.32.71-.36.57-.4.45-.42.33-.42.24-.4.16-.36.09-.32.05-.24.02-.16-.01h-8.22v.82h5.84l.01 2.76.02.36-.05.34-.11.31-.17.29-.25.25-.31.24-.38.2-.44.17-.51.15-.58.13-.64.09-.71.07-.77.04-.84.01-1.27-.04-1.07-.14-.9-.2-.73-.25-.59-.3-.45-.33-.34-.34-.25-.34-.16-.33-.1-.3-.04-.25-.02-.2.01-.13v-5.34l.05-.64.13-.54.21-.46.26-.38.3-.32.33-.24.35-.2.35-.14.33-.1.3-.06.26-.04.21-.02.13-.01h5.84l.69-.05.59-.14.5-.21.41-.28.33-.32.27-.35.2-.36.15-.36.1-.35.07-.32.04-.28.02-.21V6.07h2.09l.14.01zm-6.47 14.25l-.23.33-.08.41.08.41.23.33.33.23.41.08.41-.08.33-.23.23-.33.08-.41-.08-.41-.23-.33-.33-.23-.41-.08-.41.08z',
    },
    {
      name: 'powerbi',
      d: 'M10 12a1 1 0 0 1 1 1v11H4a1 1 0 0 1-1-1V13a1 1 0 0 1 1-1h6Zm-2-.5V7a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v17h-4.5V13a1.5 1.5 0 0 0-1.5-1.5H8Zm5-6V1a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v22a1 1 0 0 1-1 1h-3.5V7A1.5 1.5 0 0 0 15 5.5h-2Z',
    },
    {
      name: 'databricks',
      d: 'M.95 14.184L12 20.403l9.919-5.55v2.21L12 22.662l-10.484-5.96-.565.308v.77L12 24l11.05-6.218v-4.317l-.515-.309L12 19.118l-9.867-5.653v-2.21L12 16.805l11.05-6.218V6.32l-.515-.308L12 11.974 2.647 6.681 12 1.388l7.76 4.368.668-.411v-.566L12 0 .95 6.27v.72L12 13.207l9.919-5.55v2.26L12 15.52 1.516 9.56l-.565.308Z',
    },
    {
      name: 'rust',
      d: 'M23.8346 11.7033l-1.0073-.6236a13.7268 13.7268 0 00-.0283-.2936l.8656-.8069a.3483.3483 0 00-.1154-.578l-1.1066-.414a8.4958 8.4958 0 00-.087-.2856l.6904-.9587a.3462.3462 0 00-.2257-.5446l-1.1663-.1894a9.3574 9.3574 0 00-.1407-.2622l.49-1.0761a.3437.3437 0 00-.0274-.3361.3486.3486 0 00-.3006-.154l-1.1845.0416a6.7444 6.7444 0 00-.1873-.2268l.2723-1.153a.3472.3472 0 00-.417-.4172l-1.1532.2724a14.0183 14.0183 0 00-.2278-.1873l.0415-1.1845a.3442.3442 0 00-.49-.328l-1.076.491c-.0872-.0476-.1742-.0952-.2623-.1407l-.1903-1.1673A.3483.3483 0 0016.256.955l-.9597.6905a8.4867 8.4867 0 00-.2855-.086l-.414-1.1066a.3483.3483 0 00-.5781-.1154l-.8069.8666a9.2936 9.2936 0 00-.2936-.0284L12.2946.1683a.3462.3462 0 00-.5892 0l-.6236 1.0073a13.7383 13.7383 0 00-.2936.0284L9.9803.3374a.3462.3462 0 00-.578.1154l-.4141 1.1065c-.0962.0274-.1903.0567-.2855.086L7.744.955a.3483.3483 0 00-.5447.2258L7.009 2.348a9.3574 9.3574 0 00-.2622.1407l-1.0762-.491a.3462.3462 0 00-.49.328l.0416 1.1845a7.9826 7.9826 0 00-.2278.1873L3.8413 3.425a.3472.3472 0 00-.4171.4171l.2713 1.1531c-.0628.075-.1255.1509-.1863.2268l-1.1845-.0415a.3462.3462 0 00-.328.49l.491 1.0761a9.167 9.167 0 00-.1407.2622l-1.1662.1894a.3483.3483 0 00-.2258.5446l.6904.9587a13.303 13.303 0 00-.087.2855l-1.1065.414a.3483.3483 0 00-.1155.5781l.8656.807a9.2936 9.2936 0 00-.0283.2935l-1.0073.6236a.3442.3442 0 000 .5892l1.0073.6236c.008.0982.0182.1964.0283.2936l-.8656.8079a.3462.3462 0 00.1155.578l1.1065.4141c.0273.0962.0567.1914.087.2855l-.6904.9587a.3452.3452 0 00.2268.5447l1.1662.1893c.0456.088.0922.1751.1408.2622l-.491 1.0762a.3462.3462 0 00.328.49l1.1834-.0415c.0618.0769.1235.1528.1873.2277l-.2713 1.1541a.3462.3462 0 00.4171.4161l1.153-.2713c.075.0638.151.1255.2279.1863l-.0415 1.1845a.3442.3442 0 00.49.327l1.0761-.49c.087.0486.1741.0951.2622.1407l.1903 1.1662a.3483.3483 0 00.5447.2268l.9587-.6904a9.299 9.299 0 00.2855.087l.414 1.1066a.3452.3452 0 00.5781.1154l.8079-.8656c.0972.0111.1954.0203.2936.0294l.6236 1.0073a.3472.3472 0 00.5892 0l.6236-1.0073c.0982-.0091.1964-.0183.2936-.0294l.8069.8656a.3483.3483 0 00.578-.1154l.4141-1.1066a8.4626 8.4626 0 00.2855-.087l.9587.6904a.3452.3452 0 00.5447-.2268l.1903-1.1662c.088-.0456.1751-.0931.2622-.1407l1.0762.49a.3472.3472 0 00.49-.327l-.0415-1.1845a6.7267 6.7267 0 00.2267-.1863l1.1531.2713a.3472.3472 0 00.4171-.416l-.2713-1.1542c.0628-.0749.1255-.1508.1863-.2278l1.1845.0415a.3442.3442 0 00.328-.49l-.49-1.076c.0475-.0872.0951-.1742.1407-.2623l1.1662-.1893a.3483.3483 0 00.2258-.5447l-.6904-.9587.087-.2855 1.1066-.414a.3462.3462 0 00.1154-.5781l-.8656-.8079c.0101-.0972.0202-.1954.0283-.2936l1.0073-.6236a.3442.3442 0 000-.5892zm-6.7413 8.3551a.7138.7138 0 01.2986-1.396.714.714 0 11-.2997 1.396zm-.3422-2.3142a.649.649 0 00-.7715.5l-.3573 1.6685c-1.1035.501-2.3285.7795-3.6193.7795a8.7368 8.7368 0 01-3.6951-.814l-.3574-1.6684a.648.648 0 00-.7714-.499l-1.473.3158a8.7216 8.7216 0 01-.7613-.898h7.1676c.081 0 .1356-.0141.1356-.088v-2.536c0-.074-.0536-.0881-.1356-.0881h-2.0966v-1.6077h2.2677c.2065 0 1.1065.0587 1.394 1.2088.0901.3533.2875 1.5044.4232 1.8729.1346.413.6833 1.2381 1.2685 1.2381h3.5716a.7492.7492 0 00.1296-.0131 8.7874 8.7874 0 01-.8119.9526zM6.8369 20.024a.714.714 0 11-.2997-1.396.714.714 0 01.2997 1.396zM4.1177 8.9972a.7137.7137 0 11-1.304.5791.7137.7137 0 011.304-.579zm-.8352 1.9813l1.5347-.6824a.65.65 0 00.33-.8585l-.3158-.7147h1.2432v5.6025H3.5669a8.7753 8.7753 0 01-.2834-3.348zm6.7343-.5437V8.7836h2.9601c.153 0 1.0792.1772 1.0792.8697 0 .575-.7107.7815-1.2948.7815zm10.7574 1.4862c0 .2187-.008.4363-.0243.651h-.9c-.09 0-.1265.0586-.1265.1477v.413c0 .973-.5487 1.1846-1.0296 1.2382-.4576.0517-.9648-.1913-1.0275-.4717-.2704-1.5186-.7198-1.8436-1.4305-2.4034.8817-.5599 1.799-1.386 1.799-2.4915 0-1.1936-.819-1.9458-1.3769-2.3153-.7825-.5163-1.6491-.6195-1.883-.6195H5.4682a8.7651 8.7651 0 014.907-2.7699l1.0974 1.151a.648.648 0 00.9182.0213l1.227-1.1743a8.7753 8.7753 0 016.0044 4.2762l-.8403 1.8982a.652.652 0 00.33.8585l1.6178.7188c.0283.2875.0425.577.0425.8717zm-9.3006-9.5993a.7128.7128 0 11.984 1.0316.7137.7137 0 01-.984-1.0316zm8.3389 6.71a.7107.7107 0 01.9395-.3625.7137.7137 0 11-.9405.3635z',
    },
    {
      name: 'typescript',
      d: 'M1.125 0C.502 0 0 .502 0 1.125v21.75C0 23.498.502 24 1.125 24h21.75c.623 0 1.125-.502 1.125-1.125V1.125C24 .502 23.498 0 22.875 0zm17.363 9.75c.612 0 1.154.037 1.627.111a6.38 6.38 0 0 1 1.306.34v2.458a3.95 3.95 0 0 0-.643-.361 5.093 5.093 0 0 0-.717-.26 5.453 5.453 0 0 0-1.426-.2c-.3 0-.573.028-.819.086a2.1 2.1 0 0 0-.623.242c-.17.104-.3.229-.393.374a.888.888 0 0 0-.14.49c0 .196.053.373.156.529.104.156.252.304.443.444s.423.276.696.41c.273.135.582.274.926.416.47.197.892.407 1.266.628.374.222.695.473.963.753.268.279.472.598.614.957.142.359.214.776.214 1.253 0 .657-.125 1.21-.373 1.656a3.033 3.033 0 0 1-1.012 1.085 4.38 4.38 0 0 1-1.487.596c-.566.12-1.163.18-1.79.18a9.916 9.916 0 0 1-1.84-.164 5.544 5.544 0 0 1-1.512-.493v-2.63a5.033 5.033 0 0 0 3.237 1.2c.333 0 .624-.03.872-.09.249-.06.456-.144.623-.25.166-.108.29-.234.373-.38a1.023 1.023 0 0 0-.074-1.089 2.12 2.12 0 0 0-.537-.5 5.597 5.597 0 0 0-.807-.444 27.72 27.72 0 0 0-1.007-.436c-.918-.383-1.602-.852-2.053-1.405-.45-.553-.676-1.222-.676-2.005 0-.614.123-1.141.369-1.582.246-.441.58-.804 1.004-1.089a4.494 4.494 0 0 1 1.47-.629 7.536 7.536 0 0 1 1.77-.201zm-15.113.188h9.563v2.166H9.506v9.646H6.789v-9.646H3.375z',
    },
    {
      name: 'postgresql',
      d: 'M23.5594 14.7228a.5269.5269 0 0 0-.0563-.1191c-.139-.2632-.4768-.3418-1.0074-.2321-1.6533.3411-2.2935.1312-2.5256-.0191 1.342-2.0482 2.445-4.522 3.0411-6.8297.2714-1.0507.7982-3.5237.1222-4.7316a1.5641 1.5641 0 0 0-.1509-.235C21.6931.9086 19.8007.0248 17.5099.0005c-1.4947-.0158-2.7705.3461-3.1161.4794a9.449 9.449 0 0 0-.5159-.0816 8.044 8.044 0 0 0-1.3114-.1278c-1.1822-.0184-2.2038.2642-3.0498.8406-.8573-.3211-4.7888-1.645-7.2219.0788C.9359 2.1526.3086 3.8733.4302 6.3043c.0409.818.5069 3.334 1.2423 5.7436.4598 1.5065.9387 2.7019 1.4334 3.582.553.9942 1.1259 1.5933 1.7143 1.7895.4474.1491 1.1327.1441 1.8581-.7279.8012-.9635 1.5903-1.8258 1.9446-2.2069.4351.2355.9064.3625 1.39.3772a.0569.0569 0 0 0 .0004.0041 11.0312 11.0312 0 0 0-.2472.3054c-.3389.4302-.4094.5197-1.5002.7443-.3102.064-1.1344.2339-1.1464.8115-.0025.1224.0329.2309.0919.3268.2269.4231.9216.6097 1.015.6331 1.3345.3335 2.5044.092 3.3714-.6787-.017 2.231.0775 4.4174.3454 5.0874.2212.5529.7618 1.9045 2.4692 1.9043.2505 0 .5263-.0291.8296-.0941 1.7819-.3821 2.5557-1.1696 2.855-2.9059.1503-.8707.4016-2.8753.5388-4.1012.0169-.0703.0357-.1207.057-.1362.0007-.0005.0697-.0471.4272.0307a.3673.3673 0 0 0 .0443.0068l.2539.0223.0149.001c.8468.0384 1.9114-.1426 2.5312-.4308.6438-.2988 1.8057-1.0323 1.5951-1.6698zM2.371 11.8765c-.7435-2.4358-1.1779-4.8851-1.2123-5.5719-.1086-2.1714.4171-3.6829 1.5623-4.4927 1.8367-1.2986 4.8398-.5408 6.108-.13-.0032.0032-.0066.0061-.0098.0094-2.0238 2.044-1.9758 5.536-1.9708 5.7495-.0002.0823.0066.1989.0162.3593.0348.5873.0996 1.6804-.0735 2.9184-.1609 1.1504.1937 2.2764.9728 3.0892.0806.0841.1648.1631.2518.2374-.3468.3714-1.1004 1.1926-1.9025 2.1576-.5677.6825-.9597.5517-1.0886.5087-.3919-.1307-.813-.5871-1.2381-1.3223-.4796-.839-.9635-2.0317-1.4155-3.5126zm6.0072 5.0871c-.1711-.0428-.3271-.1132-.4322-.1772.0889-.0394.2374-.0902.4833-.1409 1.2833-.2641 1.4815-.4506 1.9143-1.0002.0992-.126.2116-.2687.3673-.4426a.3549.3549 0 0 0 .0737-.1298c.1708-.1513.2724-.1099.4369-.0417.156.0646.3078.26.3695.4752.0291.1016.0619.2945-.0452.4444-.9043 1.2658-2.2216 1.2494-3.1676 1.0128zm2.094-3.988-.0525.141c-.133.3566-.2567.6881-.3334 1.003-.6674-.0021-1.3168-.2872-1.8105-.8024-.6279-.6551-.9131-1.5664-.7825-2.5004.1828-1.3079.1153-2.4468.079-3.0586-.005-.0857-.0095-.1607-.0122-.2199.2957-.2621 1.6659-.9962 2.6429-.7724.4459.1022.7176.4057.8305.928.5846 2.7038.0774 3.8307-.3302 4.7363-.084.1866-.1633.3629-.2311.5454zm7.3637 4.5725c-.0169.1768-.0358.376-.0618.5959l-.146.4383a.3547.3547 0 0 0-.0182.1077c-.0059.4747-.054.6489-.115.8693-.0634.2292-.1353.4891-.1794 1.0575-.11 1.4143-.8782 2.2267-2.4172 2.5565-1.5155.3251-1.7843-.4968-2.0212-1.2217a6.5824 6.5824 0 0 0-.0769-.2266c-.2154-.5858-.1911-1.4119-.1574-2.5551.0165-.5612-.0249-1.9013-.3302-2.6462.0044-.2932.0106-.5909.019-.8918a.3529.3529 0 0 0-.0153-.1126 1.4927 1.4927 0 0 0-.0439-.208c-.1226-.4283-.4213-.7866-.7797-.9351-.1424-.059-.4038-.1672-.7178-.0869.067-.276.1831-.5875.309-.9249l.0529-.142c.0595-.16.134-.3257.213-.5012.4265-.9476 1.0106-2.2453.3766-5.1772-.2374-1.0981-1.0304-1.6343-2.2324-1.5098-.7207.0746-1.3799.3654-1.7088.5321a5.6716 5.6716 0 0 0-.1958.1041c.0918-1.1064.4386-3.1741 1.7357-4.4823a4.0306 4.0306 0 0 1 .3033-.276.3532.3532 0 0 0 .1447-.0644c.7524-.5706 1.6945-.8506 2.802-.8325.4091.0067.8017.0339 1.1742.081 1.939.3544 3.2439 1.4468 4.0359 2.3827.8143.9623 1.2552 1.9315 1.4312 2.4543-1.3232-.1346-2.2234.1268-2.6797.779-.9926 1.4189.543 4.1729 1.2811 5.4964.1353.2426.2522.4522.2889.5413.2403.5825.5515.9713.7787 1.2552.0696.087.1372.1714.1885.245-.4008.1155-1.1208.3825-1.0552 1.717-.0123.1563-.0423.4469-.0834.8148-.0461.2077-.0702.4603-.0994.7662zm.8905-1.6211c-.0405-.8316.2691-.9185.5967-1.0105a2.8566 2.8566 0 0 0 .135-.0406 1.202 1.202 0 0 0 .1342.103c.5703.3765 1.5823.4213 3.0068.1344-.2016.1769-.5189.3994-.9533.6011-.4098.1903-1.0957.333-1.7473.3636-.7197.0336-1.0859-.0807-1.1721-.151zm.5695-9.2712c-.0059.3508-.0542.6692-.1054 1.0017-.055.3576-.112.7274-.1264 1.1762-.0142.4368.0404.8909.0932 1.3301.1066.887.216 1.8003-.2075 2.7014a3.5272 3.5272 0 0 1-.1876-.3856c-.0527-.1276-.1669-.3326-.3251-.6162-.6156-1.1041-2.0574-3.6896-1.3193-4.7446.3795-.5427 1.3408-.5661 2.1781-.463zm.2284 7.0137a12.3762 12.3762 0 0 0-.0853-.1074l-.0355-.0444c.7262-1.1995.5842-2.3862.4578-3.4385-.0519-.4318-.1009-.8396-.0885-1.2226.0129-.4061.0666-.7543.1185-1.0911.0639-.415.1288-.8443.1109-1.3505.0134-.0531.0188-.1158.0118-.1902-.0457-.4855-.5999-1.938-1.7294-3.253-.6076-.7073-1.4896-1.4972-2.6889-2.0395.5251-.1066 1.2328-.2035 2.0244-.1859 2.0515.0456 3.6746.8135 4.8242 2.2824a.908.908 0 0 1 .0667.1002c.7231 1.3556-.2762 6.2751-2.9867 10.5405zm-8.8166-6.1162c-.025.1794-.3089.4225-.6211.4225a.5821.5821 0 0 1-.0809-.0056c-.1873-.026-.3765-.144-.5059-.3156-.0458-.0605-.1203-.178-.1055-.2844.0055-.0401.0261-.0985.0925-.1488.1182-.0894.3518-.1226.6096-.0867.3163.0441.6426.1938.6113.4186zm7.9305-.4114c.0111.0792-.049.201-.1531.3102-.0683.0717-.212.1961-.4079.2232a.5456.5456 0 0 1-.075.0052c-.2935 0-.5414-.2344-.5607-.3717-.024-.1765.2641-.3106.5611-.352.297-.0414.6111.0088.6356.1851z',
    },
    {
      name: 'javascript',
      d: 'M0 0h24v24H0V0zm22.034 18.276c-.175-1.095-.888-2.015-3.003-2.873-.736-.345-1.554-.585-1.797-1.14-.091-.33-.105-.51-.046-.705.15-.646.915-.84 1.515-.66.39.12.75.42.976.9 1.034-.676 1.034-.676 1.755-1.125-.27-.42-.404-.601-.586-.78-.63-.705-1.469-1.065-2.834-1.034l-.705.089c-.676.165-1.32.525-1.71 1.005-1.14 1.291-.811 3.541.569 4.471 1.365 1.02 3.361 1.244 3.616 2.205.24 1.17-.87 1.545-1.966 1.41-.811-.18-1.26-.586-1.755-1.336l-1.83 1.051c.21.48.45.689.81 1.109 1.74 1.756 6.09 1.666 6.871-1.004.029-.09.24-.705.074-1.65l.046.067zm-8.983-7.245h-2.248c0 1.938-.009 3.864-.009 5.805 0 1.232.063 2.363-.138 2.711-.33.689-1.18.601-1.566.48-.396-.196-.597-.466-.83-.855-.063-.105-.11-.196-.127-.196l-1.825 1.125c.305.63.75 1.172 1.324 1.517.855.51 2.004.675 3.207.405.783-.226 1.458-.691 1.811-1.411.51-.93.402-2.07.397-3.346.012-2.054 0-4.109 0-6.179l.004-.056z',
    },
    {
      name: 'c',
      d: 'M16.5921 9.1962s-.354-3.298-3.627-3.39c-3.2741-.09-4.9552 2.474-4.9552 6.14 0 3.6651 1.858 6.5972 5.0451 6.5972 3.184 0 3.5381-3.665 3.5381-3.665l6.1041.365s.36 3.31-2.196 5.836c-2.552 2.5241-5.6901 2.9371-7.8762 2.9201-2.19-.017-5.2261.034-8.1602-2.97-2.938-3.0101-3.436-5.9302-3.436-8.8002 0-2.8701.556-6.6702 4.047-9.5502C7.444.72 9.849 0 12.254 0c10.0422 0 10.7172 9.2602 10.7172 9.2602z',
    },
    {
      name: 'linux',
      d: 'M12.504 0c-.155 0-.315.008-.48.021-4.226.333-3.105 4.807-3.17 6.298-.076 1.092-.3 1.953-1.05 3.02-.885 1.051-2.127 2.75-2.716 4.521-.278.832-.41 1.684-.287 2.489a.424.424 0 00-.11.135c-.26.268-.45.6-.663.839-.199.199-.485.267-.797.4-.313.136-.658.269-.864.68-.09.189-.136.394-.132.602 0 .199.027.4.055.536.058.399.116.728.04.97-.249.68-.28 1.145-.106 1.484.174.334.535.47.94.601.81.2 1.91.135 2.774.6.926.466 1.866.67 2.616.47.526-.116.97-.464 1.208-.946.587-.003 1.23-.269 2.26-.334.699-.058 1.574.267 2.577.2.025.134.063.198.114.333l.003.003c.391.778 1.113 1.132 1.884 1.071.771-.06 1.592-.536 2.257-1.306.631-.765 1.683-1.084 2.378-1.503.348-.199.629-.469.649-.853.023-.4-.2-.811-.714-1.376v-.097l-.003-.003c-.17-.2-.25-.535-.338-.926-.085-.401-.182-.786-.492-1.046h-.003c-.059-.054-.123-.067-.188-.135a.357.357 0 00-.19-.064c.431-1.278.264-2.55-.173-3.694-.533-1.41-1.465-2.638-2.175-3.483-.796-1.005-1.576-1.957-1.56-3.368.026-2.152.236-6.133-3.544-6.139zm.529 3.405h.013c.213 0 .396.062.584.198.19.135.33.332.438.533.105.259.158.459.166.724 0-.02.006-.04.006-.06v.105a.086.086 0 01-.004-.021l-.004-.024a1.807 1.807 0 01-.15.706.953.953 0 01-.213.335.71.71 0 00-.088-.042c-.104-.045-.198-.064-.284-.133a1.312 1.312 0 00-.22-.066c.05-.06.146-.133.183-.198.053-.128.082-.264.088-.402v-.02a1.21 1.21 0 00-.061-.4c-.045-.134-.101-.2-.183-.333-.084-.066-.167-.132-.267-.132h-.016c-.093 0-.176.03-.262.132a.8.8 0 00-.205.334 1.18 1.18 0 00-.09.4v.019c.002.089.008.179.02.267-.193-.067-.438-.135-.607-.202a1.635 1.635 0 01-.018-.2v-.02a1.772 1.772 0 01.15-.768c.082-.22.232-.406.43-.533a.985.985 0 01.594-.2zm-2.962.059h.036c.142 0 .27.048.399.135.146.129.264.288.344.465.09.199.14.4.153.667v.004c.007.134.006.2-.002.266v.08c-.03.007-.056.018-.083.024-.152.055-.274.135-.393.2.012-.09.013-.18.003-.267v-.015c-.012-.133-.04-.2-.082-.333a.613.613 0 00-.166-.267.248.248 0 00-.183-.064h-.021c-.071.006-.13.04-.186.132a.552.552 0 00-.12.27.944.944 0 00-.023.33v.015c.012.135.037.2.08.334.046.134.098.2.166.268.01.009.02.018.034.024-.07.057-.117.07-.176.136a.304.304 0 01-.131.068 2.62 2.62 0 01-.275-.402 1.772 1.772 0 01-.155-.667 1.759 1.759 0 01.08-.668 1.43 1.43 0 01.283-.535c.128-.133.26-.2.418-.2zm1.37 1.706c.332 0 .733.065 1.216.399.293.2.523.269 1.052.468h.003c.255.136.405.266.478.399v-.131a.571.571 0 01.016.47c-.123.31-.516.643-1.063.842v.002c-.268.135-.501.333-.775.465-.276.135-.588.292-1.012.267a1.139 1.139 0 01-.448-.067 3.566 3.566 0 01-.322-.198c-.195-.135-.363-.332-.612-.465v-.005h-.005c-.4-.246-.616-.512-.686-.71-.07-.268-.005-.47.193-.6.224-.135.38-.271.483-.336.104-.074.143-.102.176-.131h.002v-.003c.169-.202.436-.47.839-.601.139-.036.294-.065.466-.065zm2.8 2.142c.358 1.417 1.196 3.475 1.735 4.473.286.534.855 1.659 1.102 3.024.156-.005.33.018.513.064.646-1.671-.546-3.467-1.089-3.966-.22-.2-.232-.335-.123-.335.59.534 1.365 1.572 1.646 2.757.13.535.16 1.104.021 1.67.067.028.135.06.205.067 1.032.534 1.413.938 1.23 1.537v-.043c-.06-.003-.12 0-.18 0h-.016c.151-.467-.182-.825-1.065-1.224-.915-.4-1.646-.336-1.77.465-.008.043-.013.066-.018.135-.068.023-.139.053-.209.064-.43.268-.662.669-.793 1.187-.13.533-.17 1.156-.205 1.869v.003c-.02.334-.17.838-.319 1.35-1.5 1.072-3.58 1.538-5.348.334a2.645 2.645 0 00-.402-.533 1.45 1.45 0 00-.275-.333c.182 0 .338-.03.465-.067a.615.615 0 00.314-.334c.108-.267 0-.697-.345-1.163-.345-.467-.931-.995-1.788-1.521-.63-.4-.986-.87-1.15-1.396-.165-.534-.143-1.085-.015-1.645.245-1.07.873-2.11 1.274-2.763.107-.065.037.135-.408.974-.396.751-1.14 2.497-.122 3.854a8.123 8.123 0 01.647-2.876c.564-1.278 1.743-3.504 1.836-5.268.048.036.217.135.289.202.218.133.38.333.59.465.21.201.477.335.876.335.039.003.075.006.11.006.412 0 .73-.134.997-.268.29-.134.52-.334.74-.4h.005c.467-.135.835-.402 1.044-.7zm2.185 8.958c.037.6.343 1.245.882 1.377.588.134 1.434-.333 1.791-.765l.211-.01c.315-.007.577.01.847.268l.003.003c.208.199.305.53.391.876.085.4.154.78.409 1.066.486.527.645.906.636 1.14l.003-.007v.018l-.003-.012c-.015.262-.185.396-.498.595-.63.401-1.746.712-2.457 1.57-.618.737-1.37 1.14-2.036 1.191-.664.053-1.237-.2-1.574-.898l-.005-.003c-.21-.4-.12-1.025.056-1.69.176-.668.428-1.344.463-1.897.037-.714.076-1.335.195-1.814.12-.465.308-.797.641-.984l.045-.022zm-10.814.049h.01c.053 0 .105.005.157.014.376.055.706.333 1.023.752l.91 1.664.003.003c.243.533.754 1.064 1.189 1.637.434.598.77 1.131.729 1.57v.006c-.057.744-.48 1.148-1.125 1.294-.645.135-1.52.002-2.395-.464-.968-.536-2.118-.469-2.857-.602-.369-.066-.61-.2-.723-.4-.11-.2-.113-.602.123-1.23v-.004l.002-.003c.117-.334.03-.752-.027-1.118-.055-.401-.083-.71.043-.94.16-.334.396-.4.69-.533.294-.135.64-.202.915-.47h.002v-.002c.256-.268.445-.601.668-.838.19-.201.38-.336.663-.336zm7.159-9.074c-.435.201-.945.535-1.488.535-.542 0-.97-.267-1.28-.466-.154-.134-.28-.268-.373-.335-.164-.134-.144-.333-.074-.333.109.016.129.134.199.2.096.066.215.2.36.333.292.2.68.467 1.167.467.485 0 1.053-.267 1.398-.466.195-.135.445-.334.648-.467.156-.136.149-.267.279-.267.128.016.034.134-.147.332a8.097 8.097 0 01-.69.468zm-1.082-1.583V5.64c-.006-.02.013-.042.029-.05.074-.043.18-.027.26.004.063 0 .16.067.15.135-.006.049-.085.066-.135.066-.055 0-.092-.043-.141-.068-.052-.018-.146-.008-.163-.065zm-.551 0c-.02.058-.113.049-.166.066-.047.025-.086.068-.14.068-.05 0-.13-.02-.136-.068-.01-.066.088-.133.15-.133.08-.031.184-.047.259-.005.019.009.036.03.03.05v.02h.003z',
    },
  ]

  const LOGO_COLORS = PALETTE.map((c) => `#${c.toString(16).padStart(6, '0')}`)

  const LOGOS = ICON_PATHS.map((icon, i) => ({
    name: icon.name,
    draw(ctx, s) {
      const scale = s / 24
      ctx.save()
      ctx.scale(scale, scale)
      ctx.fillStyle = LOGO_COLORS[i % LOGO_COLORS.length]
      ctx.fill(new Path2D(icon.d))
      ctx.restore()
    },
  }))

  // Build each icon's texture once and reuse it across every sprite instance
  // instead of re-rasterizing the same handful of logos dozens of times.
  const LOGO_TEXTURES = LOGOS.map((logo) => makeLogoTexture(logo.draw))

  // 1:1 split between tetrahedrons and logo sprites.
  const LOGO_COUNT = Math.floor(COMET_COUNT / 2)
  const logoIndices = new Set()
  while (logoIndices.size < LOGO_COUNT) {
    logoIndices.add(Math.floor(rand(0, COMET_COUNT)))
  }
  let logoCursor = 0

  const comets = []

  for (let i = 0; i < COMET_COUNT; i++) {
    const beltAngle = rand(0, Math.PI * 2)
    const radius = rand(BELT_INNER, BELT_OUTER)
    const bx = Math.cos(beltAngle) * radius
    const bz = Math.sin(beltAngle) * radius
    const by = rand(-BELT_HEIGHT, BELT_HEIGHT)

    const scale = rand(0.4, 1.6)

    const orbitalSpeed = rand(0.04, 0.16) * (Math.random() > 0.5 ? 1 : -1)
    const maxSpin = 0.6
    const spinSpeed = new THREE.Vector3(
      rand(-maxSpin, maxSpin),
      rand(-maxSpin, maxSpin),
      rand(-maxSpin, maxSpin),
    )

    const inclination = rand(-maxSpin / 2, maxSpin / 2)

    let mesh
    let isLogo = false

    if (logoIndices.has(i)) {
      isLogo = true
      const texture = LOGO_TEXTURES[logoCursor % LOGO_TEXTURES.length]
      logoCursor++
      const mat = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        opacity: rand(0.5, 0.8),
        rotation: 0,
      })
      mesh = new THREE.Sprite(mat)
      const logoScale = Math.max(scale, 0.85) * 2
      mesh.scale.set(logoScale, logoScale, 1)
    } else {
      const color = PALETTE[Math.floor(rand(0, PALETTE.length))]
      const P_WIRE = 0.5

      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.35,
        roughness: 0.55,
        metalness: 0.7,
        wireframe: Math.random() < P_WIRE,
        transparent: true,
        opacity: rand(0.55, 0.95),
      })

      mesh = new THREE.Mesh(icoGeo, mat)
      mesh.scale.setScalar(scale)
    }

    mesh.position.set(bx, by, bz)
    scene.add(mesh)

    comets.push({
      mesh,
      isLogo,
      beltAngle,
      radius,
      by,
      inclination,
      orbitalSpeed,
      spinSpeed,
      scale,
    })
  }

  const AMBIENT_LIGHT_INTENSITY = 2.5
  const PL1_INTENSITY = 4
  const PL1_DISTANCE = 300
  const PL2_INTENSITY = 2.5
  const PL2_DISTANCE = 250

  const ambientLight = new THREE.AmbientLight(0x0a1430, AMBIENT_LIGHT_INTENSITY)
  scene.add(ambientLight)

  const pointLight1 = new THREE.PointLight(
    0x4d8ef0,
    PL1_INTENSITY,
    PL1_DISTANCE,
  )
  pointLight1.position.set(60, 40, 60)
  scene.add(pointLight1)

  const pointLight2 = new THREE.PointLight(
    0x1a3566,
    PL2_INTENSITY,
    PL2_DISTANCE,
  )
  pointLight2.position.set(-60, -30, -60)
  scene.add(pointLight2)

  function stars() {
    const STAR_MOBILE_COUNT = 600
    const STAR_DESKTOP_COUNT = 1400
    const STAR_DISTANCE_MIN = 120
    const STAR_DISTANCE_MAX = 500
    const STAR_COUNT = IS_MOBILE ? STAR_MOBILE_COUNT : STAR_DESKTOP_COUNT
    const positions = new Float32Array(STAR_COUNT * 3)
    const colors = new Float32Array(STAR_COUNT * 3)

    const c1 = new THREE.Color(0x6faeff)
    const c2 = new THREE.Color(0xe8eaf2)
    const c3 = new THREE.Color(0x2563c9)

    for (let i = 0; i < STAR_COUNT; i++) {
      const i3 = i * 3
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      const r = rand(STAR_DISTANCE_MIN, STAR_DISTANCE_MAX)
      positions[i3] = r * Math.sin(phi) * Math.cos(theta)
      positions[i3 + 1] = r * Math.sin(phi) * Math.sin(theta)
      positions[i3 + 2] = r * Math.cos(phi)

      const col = [c1, c2, c3][Math.floor(rand(0, 3))]
      colors[i3] = col.r
      colors[i3 + 1] = col.g
      colors[i3 + 2] = col.b
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))

    const STAR_SIZE = 0.55
    const STAR_OPACITY = 0.7

    const mat = new THREE.PointsMaterial({
      size: STAR_SIZE,
      vertexColors: true,
      transparent: true,
      opacity: STAR_OPACITY,
      sizeAttenuation: true,
    })

    scene.add(new THREE.Points(geo, mat))
  }
  stars()

  const DELTA = 0.008
  const CAM_SPEED = 0.03
  const CAM_X_RANGE = 12
  const CAM_Y_RANGE = 6
  const ANGLE_SCALE = 45
  const ANG_VEL = 0.018
  const TILT_SPEED = 0.07
  const MAX_TILT_ANGLE = 0.04
  const TIME_SCALE = 0.016

  const mouse = new THREE.Vector2(0, 0)
  let targetCamX = 0,
    targetCamY = 0

  window.addEventListener('mousemove', (e) => {
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1
    mouse.y = (e.clientY / window.innerHeight) * 2 - 1
  })

  if (window.DeviceOrientationEvent) {
    window.addEventListener('deviceorientation', (e) => {
      if (e.gamma !== null) mouse.x = e.gamma / ANGLE_SCALE
      if (e.beta !== null) mouse.y = (e.beta - ANGLE_SCALE) / ANGLE_SCALE
    })
  }

  const SCROLL_SPIN = 0.0015 // extra time per px of scroll velocity
  const MAX_SPIN_BOOST = 0.04

  let time = 0
  let running = false

  function tick() {
    if (!heroVisible) {
      running = false // resumed by the observer below
      return
    }
    requestAnimationFrame(tick)
    // belt spins up while the page is scrolled
    time += DELTA + Math.min(Math.abs(scroll.velocity) * SCROLL_SPIN, MAX_SPIN_BOOST)

    targetCamX += (mouse.x * CAM_X_RANGE - targetCamX) * CAM_SPEED
    targetCamY += (-mouse.y * CAM_Y_RANGE - targetCamY) * CAM_SPEED
    camera.position.x = targetCamX
    camera.position.y = targetCamY
    camera.lookAt(scene.position)

    scene.rotation.y = time * ANG_VEL
    scene.rotation.x = Math.sin(time * TILT_SPEED) * MAX_TILT_ANGLE

    comets.forEach((c) => {
      c.beltAngle += c.orbitalSpeed * TIME_SCALE

      const x = Math.cos(c.beltAngle) * c.radius
      const z = Math.sin(c.beltAngle) * c.radius
      const y = c.by + Math.sin(c.beltAngle + c.inclination) * BELT_HEIGHT * 0.3

      c.mesh.position.set(x, y, z)

      // sprites always face the camera so only meshes spin
      if (!c.isLogo) {
        c.mesh.rotation.x += c.spinSpeed.x * TIME_SCALE
        c.mesh.rotation.y += c.spinSpeed.y * TIME_SCALE
        c.mesh.rotation.z += c.spinSpeed.z * TIME_SCALE

        const EMISSIVE_BASE = 0.3
        const EMISSIVE_OSCILLATION = 0.15
        const EMISSIVE_TIME_FREQ = 2
        const EMISSIVE_ANGLE_FREQ = 3
        if (!c.mesh.material.wireframe) {
          c.mesh.material.emissiveIntensity =
            EMISSIVE_BASE +
            Math.sin(
              time * EMISSIVE_TIME_FREQ + c.beltAngle * EMISSIVE_ANGLE_FREQ,
            ) *
              EMISSIVE_OSCILLATION
        }
      }
    })

    renderer.render(scene, camera)
  }

  // stop rendering while the hero is scrolled out of view
  new IntersectionObserver(([entry]) => {
    heroVisible = entry.isIntersecting
    if (heroVisible && !running) {
      running = true
      tick()
    }
  }).observe(canvas)
}


cursor()
mobile()
anchors()
reveal()
scrubStatement()
heroWeight(heroTitle())
ripple()
spotlight()
projectRows()
scramble()
marquee()
loop()
hero()
smoothScroll()

// I once had a dream to be a web developer...
