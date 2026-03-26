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
 * @returns {HTMLElement[]} `Array` instead of `NodeListOf`
 */
const $$ = (q) => [...document.querySelectorAll(q)]

function cursor() {
  const CURSOR_FACTOR = 0.1

  const dot = $('#cursor')
  const ring = $('#cursor-ring')
  if (!dot || !ring) return

  let hasPointer = false
  window.addEventListener(
    'pointermove',
    () => {
      hasPointer = true
    },
    { once: true },
  )

  let mx = -200,
    my = -200
  let rx = -200,
    ry = -200

  const offset = `translate(-50%, -50%)` // top left -> center

  window.addEventListener('mousemove', (e) => {
    mx = e.clientX
    my = e.clientY
    dot.style.transform = `translate(${mx}px, ${my}px) ${offset}`
  })

  function tick() {
    rx += (mx - rx) * CURSOR_FACTOR
    ry += (my - ry) * CURSOR_FACTOR
    ring.style.transform = `translate(${rx}px, ${ry}px) ${offset}`
    requestAnimationFrame(tick)
  }
  tick()

  const hoverables = $$('a, button, .skill-card, .project-link')
  hoverables.forEach((el) => {
    el.addEventListener('mouseenter', () => {
      dot.classList.add('cursor_hover')
      ring.classList.add('ring_hover')
    })
    el.addEventListener('mouseleave', () => {
      dot.classList.remove('cursor_hover')
      ring.classList.remove('ring_hover')
    })
  })
}

function mobile() {
  const btn = $('#hamburger')
  const menu = $('#mobileMenu')
  if (!btn || !menu) return

  function open() {
    menu.classList.add('is-open')
    menu.removeAttribute('aria-hidden')
    btn.setAttribute('aria-expanded', 'true')
    document.body.style.overflow = 'hidden'
  }

  function close() {
    menu.classList.remove('is-open')
    menu.setAttribute('aria-hidden', 'true')
    btn.setAttribute('aria-expanded', 'false')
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

function smooth() {
  $$('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (e) => {
      const id = anchor.getAttribute('href')
      if (id === '#') return
      const target = $(id)
      if (!target) return
      e.preventDefault()
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  })
}

function reveal() {
  const REVEAL_THRESHOLD = 0.1
  const REVEAL_BOTTOM_MARGIN = 48

  const els = $$('.reveal')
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

  const comets = []

  for (let i = 0; i < COMET_COUNT; i++) {
    const beltAngle = rand(0, Math.PI * 2)
    const radius = rand(BELT_INNER, BELT_OUTER)
    const bx = Math.cos(beltAngle) * radius
    const bz = Math.sin(beltAngle) * radius
    const by = rand(-BELT_HEIGHT, BELT_HEIGHT)

    const scale = rand(0.4, 1.6)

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

    const mesh = new THREE.Mesh(icoGeo, mat)
    mesh.scale.setScalar(scale)
    mesh.position.set(bx, by, bz)

    const orbitalSpeed = rand(0.04, 0.16) * (Math.random() > 0.5 ? 1 : -1)
    const maxSpin = 0.6
    const spinSpeed = new THREE.Vector3(
      rand(-maxSpin, maxSpin),
      rand(-maxSpin, maxSpin),
      rand(-maxSpin, maxSpin),
    )

    const inclination = rand(-maxSpin / 2, maxSpin / 2)

    scene.add(mesh)

    comets.push({
      mesh,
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

  let time = 0
  const vec3 = new THREE.Vector3()

  function tick() {
    requestAnimationFrame(tick)
    time += DELTA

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

      c.mesh.rotation.x += c.spinSpeed.x * TIME_SCALE
      c.mesh.rotation.y += c.spinSpeed.y * TIME_SCALE
      c.mesh.rotation.z += c.spinSpeed.z * TIME_SCALE

      const vx = -Math.sin(c.beltAngle) * c.orbitalSpeed
      const vz = Math.cos(c.beltAngle) * c.orbitalSpeed
      vec3.set(vx, 0, vz).normalize()

      const EMISSIVE_BASE = 0.3
      const EMISSIVE_OSCILLATION = 0.15
      const EMISSIVE_TIME_FREQ = 2
      const EMISSIVE_ANGLE_FREQ = 3
      if (c.mesh.material && !c.mesh.material.wireframe) {
        c.mesh.material.emissiveIntensity =
          EMISSIVE_BASE +
          Math.sin(
            time * EMISSIVE_TIME_FREQ + c.beltAngle * EMISSIVE_ANGLE_FREQ,
          ) *
            EMISSIVE_OSCILLATION
      }
    })

    renderer.render(scene, camera)
  }

  tick()
}

function marquee() {
  const track = $('.marquee-track')
  if (!track) return

  const items = [
    'Rust',
    'TypeScript',
    'Python',
    'Power BI',
    'SQL',
    'HTML',
    'CSS',
    'C++',
    'C#',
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
}

cursor()
mobile()
smooth()
reveal()
hero()
marquee()

// I once had a dream to be a web developer...