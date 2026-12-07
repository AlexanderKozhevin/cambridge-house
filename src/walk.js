// World units are metres. +Z is up, yaw 0 looks toward the rear of the house.
export const EYE = 1.60
export const STARTS = [0, 6, 10]
const X = 4.105, Y = 5.66, LANDING = 4.24, R = 0.155
const { sin, cos, abs, atan2, hypot, max, min, ceil, PI } = Math
export const floorAt = z => z < 1.59 ? 0 : z < 4.77 ? 1 : 2

export function pose(tour, index) {
  const [, floor, x, y, u, v, h] = tour.views[index]
  return { x, y, z: tour.levels[floor], yaw: atan2(u - x, v - y), pitch: atan2(h - EYE, hypot(u - x, v - y)) }
}

export function area({ x, y, z }) {
  const f = floorAt(z)
  if (abs(f * 3.18 - z) > 0.20) return z < 3.18 ? 'Лестница 1 – 2' : 'Лестница 2 – 3'
  if (f === 0) {
    if (y < -.37) return 'Крыльцо'
    if (x > 5.17) return y > 3.75 ? 'Гостевой санузел' : 'Прихожая'
    if (x > 3.04 && x < 4.10 && y > 4.145) return 'Кладовая'
    return y > 3.10 && x < 3.045 ? 'Кухня' : 'Гостиная'
  }
  if (f === 1) {
    if (x < 3.045) return y > 4.475 ? 'Гардеробная' : 'Основная спальня'
    if (y < 2.895) return 'Гостевая'
    return x > 5.17 ? 'Душевая' : 'Лестничный холл'
  }
  if (x > 5.17) return y > 3.065 ? 'Ванная' : 'Гардеробная'
  return y > 2.81 && x < min(3.045, 2.305 + .74 * (y - 2.81) / 1.36) ? 'Кабинет' : 'Комната отдыха'
}

const start = f => f === 0 ? 3.67 : LANDING
function flight(f, x, y, levels) {
  const a = f === 0 ? 7 : 5, s = start(f)
  const t = y > Y ? a + atan2(y - Y, x - X) * 6 / PI
    : x > X ? a * max(0, (y - s) / (Y - s))
    : a + 6 + 5 * min(1, (Y - y) / (Y - LANDING))
  return levels[f] + (levels[f + 1] - levels[f]) * min(1, max(0, (t + .5) / (a + 12)))
}

export class Walk {
  constructor({ levels, colliders }) {
    this.levels = levels
    this.blocks = colliders.map(f => f.map(([x,y,w,d,a]) => [x,y,w/2,d/2,cos(a),sin(a)]))
  }
  height(x,y,old) {
    const levels = this.levels, r = R
    if (!(x > r && x < 6.98 - r && y > r && y < 6.65 - r)) {
      if (!(old < .26 && x > 5.12 + r && x < 6.95 - r && y > -1.5 + r && y <= r)) return null
    }
    // Two U-shaped flights overlap on plan. Follow only the one at the current height.
    const span = x > 3.11 && x < 5.1, inside = span && y >= LANDING
    const candidates = inside ? [] : levels.slice(1)
    if (!(span && y >= (x > X ? 3.67 : 5.41) && (x > X || y > 5.41))) candidates.push(0)
    for (let f = 0; f < 2; f++) {
      if (!span || y < (x > X ? start(f) : LANDING)) continue
      if (abs(x - X) < r + .05 && y < Y + r + .045) continue
      candidates.push(flight(f,x,y,levels))
    }
    if (!candidates.length) return null
    const z = candidates.reduce((a,b) => abs(a-old) <= abs(b-old) ? a : b)
    if (abs(z - old) > .255) return null
    if (inside && z > .12 && (x < 3.11 + r || x > 5.1 - r || (abs(x - X) < r + .055 && y < Y + r + .045))) return null
    if (span && y > 3.65 && y < Y + .17 && z < levels[1] - .14 && x > X && x < X + .04 + r) return null
    if (span && y > LANDING - .04 && y < Y + .17 && z > levels[1] - .22 && z < levels[2] - .14 && abs(x-X) < r + .045) return null
    const f = floorAt(z)
    if (abs(z - levels[f]) < .28) {
      for (const [ox,oy,hw,hd,c,s] of this.blocks[f]) {
        const dx=x-ox, dy=y-oy, tx=max(0,abs(dx*c+dy*s)-hw), ty=max(0,abs(-dx*s+dy*c)-hd)
        if (tx*tx+ty*ty < r*r) return null
      }
    }
    return z
  }
  move(p,dx,dy) {
    // Short substeps prevent tunnelling. Retry on individual axes to slide along a wall.
    const count = max(1,ceil(hypot(dx,dy)/.033))
    dx/=count
    dy/=count
    for (let i=0; i<count; i++) {
      for (const [u,v] of [[dx,dy],[dx,0],[0,dy]]) {
        if (abs(u)+abs(v) < 1e-6) continue
        const height = this.height(p.x+u,p.y+v,p.z)
        if (height === null) continue
        p.x+=u
        p.y+=v
        p.z=height
        break
      }
    }
    return p
  }
}
