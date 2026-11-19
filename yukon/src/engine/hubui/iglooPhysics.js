// puffle-hub: física padrão dos iglus, desenhada por nós (só coordenadas, sem mídia).
// A mídia convertida não traz o JSON "<sala>-physics"; sem ele o pinguim nascia em (0,0) e andava por toda a tela.
// O formato é o que RoomScene.addBody / matter.add.fromPhysicsEditor esperam (export do PhysicsEditor para Phaser).
//
// Corpos gerados:
//   block : tudo que NÃO é chão (a tela inteira menos o polígono andável) -> PathEngine.isBlocked
//   pet   : chão encolhido (zona segura dos puffles, IglooPet.safeZone)
//   room  : o chão andável (área de móveis)

const WIDTH = 1520
const HEIGHT = 960

// Chão andável do iglu "basic" (pés do pinguim, já com folga em relação à borda desenhada da imagem), em sentido horário na tela.
const WALK = {
    basic: [
        [500, 640], [560, 580], [640, 545], [800, 530], [980, 535], [1050, 580], [1085, 640],
        [1100, 690], [1030, 735], [900, 765], [780, 772], [660, 758], [550, 725], [440, 675]
    ]
}

/** Ponto de nascimento padrão de cada iglu (dentro do chão, perto do centro). */
const SPAWN = {
    basic: [760, 680]
}

const BODY = {
    type: 'fromPhysicsEditor',
    isStatic: true,
    density: 0.1,
    restitution: 0,
    friction: 0.1,
    frictionAir: 0.01,
    frictionStatic: 0,
    collisionFilter: { group: 0, category: 1, mask: 255 }
}

function centroid(poly) {
    const sum = poly.reduce((a, p) => [a[0] + p[0], a[1] + p[1]], [0, 0])

    return [sum[0] / poly.length, sum[1] / poly.length]
}

function shrink(poly, factor) {
    const c = centroid(poly)

    return poly.map(p => [c[0] + (p[0] - c[0]) * factor, c[1] + (p[1] - c[1]) * factor])
}

/** Posição ao longo do perímetro da tela, em sentido horário a partir do canto superior esquerdo. */
function perimeterT(p) {
    const [x, y] = p

    if (y <= 0) return x
    if (x >= WIDTH) return WIDTH + y
    if (y >= HEIGHT) return WIDTH + HEIGHT + (WIDTH - x)

    return 2 * WIDTH + HEIGHT + (HEIGHT - y)
}

const CORNERS = [[0, 0], [WIDTH, 0], [WIDTH, HEIGHT], [0, HEIGHT]]

/** Onde o raio do centro através de v sai da tela. */
function rayToEdge(c, v) {
    const dx = v[0] - c[0]
    const dy = v[1] - c[1]
    const tx = dx > 0 ? (WIDTH - c[0]) / dx : dx < 0 ? (0 - c[0]) / dx : Infinity
    const ty = dy > 0 ? (HEIGHT - c[1]) / dy : dy < 0 ? (0 - c[1]) / dy : Infinity
    const t = Math.min(tx, ty)

    return [c[0] + dx * t, c[1] + dy * t]
}

/** Cantos da tela estritamente entre duas posições do perímetro (sentido horário). */
function cornersBetween(t0, t1) {
    const total = 2 * (WIDTH + HEIGHT)
    const corners = []

    CORNERS.forEach((k, i) => {
        const tk = [0, WIDTH, WIDTH + HEIGHT, 2 * WIDTH + HEIGHT][i]
        const span = (t1 - t0 + total) % total
        const at = (tk - t0 + total) % total

        if (at > 0 && at < span) corners.push({ k, at })
    })

    return corners.sort((a, b) => a.at - b.at).map(c => c.k)
}

/** Complemento do polígono (convexo ou em estrela em torno do centroide) dentro da tela, como triângulos convexos. */
function complement(poly) {
    const c = centroid(poly)
    const edges = poly.map(v => rayToEdge(c, v))
    const triangles = []

    for (let i = 0; i < poly.length; i++) {
        const j = (i + 1) % poly.length
        const ring = [poly[i], poly[j], edges[j], ...cornersBetween(perimeterT(edges[i]), perimeterT(edges[j])).reverse(), edges[i]]

        for (let k = 1; k < ring.length - 1; k++) triangles.push([ring[0], ring[k], ring[k + 1]])
    }

    return triangles
}

function toVertices(points) {
    return points.map(p => ({ x: Math.round(p[0] * 100) / 100, y: Math.round(p[1] * 100) / 100 }))
}

function body(label, polygons) {
    return {
        ...BODY,
        label,
        fixtures: polygons.map(poly => ({ label: '', isSensor: false, vertices: [toVertices(poly)] }))
    }
}

/** Física padrão (formato PhysicsEditor) de um iglu, ou null se não houver desenho para ele. */
const cache = {}

export function defaultIglooPhysics(key) {
    const walk = WALK[key]

    if (!walk) return null

    if (!cache[key]) {
        cache[key] = {
            block: body('block', complement(walk)),
            pet: body('pet', [shrink(walk, 0.92)]),
            room: body('room', [walk])
        }
    }

    return cache[key]
}

/** Spawn padrão do iglu (coordenadas do jogo). */
export function iglooSpawn(key) {
    const spawn = SPAWN[key]

    return spawn ? { x: spawn[0], y: spawn[1] } : null
}

/** Ponto dentro de um polígono (raio horizontal); usado nos testes e como defesa. */
export function insidePolygon(poly, x, y) {
    let inside = false

    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i]
        const [xj, yj] = poly[j]

        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
    }

    return inside
}

export const walkPolygon = key => WALK[key] || null
