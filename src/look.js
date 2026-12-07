// +yaw turns toward the right, +pitch looks up. Browser Y grows downward.
export function turn(view, dx, dy, radiansPerPixel) {
  view.yaw += dx * radiansPerPixel
  view.pitch = Math.max(-1.42, Math.min(1.42, view.pitch - dy * radiansPerPixel))
}

export function bindLook(canvas, { onTurn, onLook }) {
  const doc = canvas.ownerDocument
  const locked = () => doc.pointerLockElement === canvas
  let drag = null, pending = null, free = null

  function reset() { drag = null }
  function release() {
    reset()
    pending = null
    if (locked()) doc.exitPointerLock()
    if (free) {
      free = null
      onLook(false)
    }
  }

  // Without the browser's relative input API, ordinary cursor motion within
  // the canvas still works. The cursor remains visible and can leave the page.
  function fallback() {
    if (!pending || locked()) return
    free = pending
    pending = null
    onLook(true)
  }
  doc.addEventListener('pointerlockerror', fallback)
  doc.addEventListener('pointerlockchange', () => {
    if (locked() && !pending && !free) return doc.exitPointerLock()
    reset()
    pending = free = null
    onLook(locked())
  })
  doc.addEventListener('mousemove', event => {
    if (locked()) onTurn(event.movementX, event.movementY)
  })
  canvas.onpointerleave = event => {
    if (free && event.pointerType === 'mouse') release()
  }
  canvas.onpointerdown = event => {
    if (drag || event.button !== 0) return
    if (locked() || free || pending) return release()
    canvas.focus({preventScroll:true})
    canvas.setPointerCapture(event.pointerId)
    drag = { id:event.pointerId, x:event.clientX, y:event.clientY, moved:false }
  }
  canvas.onpointermove = event => {
    if (locked()) return
    const point = free || drag
    if (point?.id !== event.pointerId) return
    const dx = event.clientX - point.x, dy = event.clientY - point.y
    // Small involuntary mouse movements should not turn a click into a drag.
    if (drag && !drag.moved && event.pointerType === 'mouse' && Math.hypot(dx,dy) < 4) return
    point.moved = true
    point.x = event.clientX
    point.y = event.clientY
    onTurn(dx,dy)
  }
  canvas.onpointerup = async event => {
    if (drag?.id !== event.pointerId) return
    const click = !drag.moved && event.pointerType === 'mouse' && event.button === 0
      && Math.hypot(event.clientX - drag.x,event.clientY - drag.y) < 4
    reset()
    if (!click) return
    if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
    const origin = { id:event.pointerId, x:event.clientX, y:event.clientY }
    pending = origin
    if (!canvas.requestPointerLock) return fallback()
    try {
      await canvas.requestPointerLock()
    } catch {
      if (pending === origin) fallback()
    }
  }
  canvas.onlostpointercapture = canvas.onpointercancel = event => {
    if (drag?.id === event.pointerId) reset()
  }
  return { reset, release }
}
