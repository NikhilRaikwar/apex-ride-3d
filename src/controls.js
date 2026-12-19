// Keep the view clear. Touching the pedals should never wake the toolbar.
export function installToolbar(isRiding) {
  const body = document.body
  const tools = '#tools, #viewControls'
  let timer
  function wake() {
    body.classList.remove('tools-asleep')
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (document.querySelector('#tools :focus-visible, #viewControls :focus-visible')) return
      body.classList.add('tools-asleep')
    }, isRiding() ? 2300 : 5000)
  }
  document.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' && !e.buttons) wake()
  }, { passive: true })
  document.addEventListener('pointerdown', e => {
    if (e.target.id === 'game' || e.target.closest(tools)) wake()
  }, { passive: true })
  document.addEventListener('focusin', e => {
    if (e.target.closest(tools)) wake()
  })
  document.addEventListener('focusout', e => {
    if (e.target.closest(tools)) wake()
  })
  window.addEventListener('resize', wake)
  return wake
}

// Track fingers separately so a rider can change direction or brake while
// keeping another thumb on the throttle. Sliding between buttons rebinds
// only that pointer. Losing capture, pausing or rotating releases it.
export function bindTouch(pointers) {
  const buttons = Array.from(document.querySelectorAll('[data-control]'))
  const touch = document.getElementById('touch')
  const light = () => {
    const held = new Set(pointers.values())
    for (const b of buttons) b.classList.toggle('held', held.has(b.dataset.control))
  }
  const release = e => { if (pointers.delete(e.pointerId)) light() }
  const clear = () => { pointers.clear(); light() }
  for (const b of buttons) {
    b.onpointerdown = e => {
      e.preventDefault()
      b.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, b.dataset.control)
      light()
    }
    b.onpointermove = e => {
      if (!pointers.has(e.pointerId)) return
      const next = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-control]')
      if (next && next.parentElement === b.parentElement) {
        if (pointers.get(e.pointerId) !== next.dataset.control) {
          pointers.set(e.pointerId, next.dataset.control)
          light()
        }
      } else {
        const rect = b.parentElement.getBoundingClientRect()
        if (e.clientX < rect.left - 20 || e.clientX > rect.right + 20 ||
            e.clientY < rect.top - 20 || e.clientY > rect.bottom + 20) {
          pointers.set(e.pointerId, '')
          light()
        }
      }
    }
    b.onlostpointercapture = b.onpointerup = b.onpointercancel = release
  }
  touch.oncontextmenu = e => e.preventDefault()
  window.addEventListener('orientationchange', clear)
  return clear
}
