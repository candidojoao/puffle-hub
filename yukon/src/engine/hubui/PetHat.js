// puffle-hub: chapéus de puffle desenhados em código (Graphics), sem arte do jogo (a mídia convertida não tem chapéus de puffle).
export const HATS = {
    cartola: 'Cartola',
    bone: 'Boné',
    coroa: 'Coroa',
    capacete: 'Capacete',
    festa: 'Chapéu de festa',
    pirata: 'Chapéu de pirata'
}

const CROWN = [{ x: -30, y: 0 }, { x: -30, y: -30 }, { x: -15, y: -14 }, { x: 0, y: -36 }, { x: 15, y: -14 }, { x: 30, y: -30 }, { x: 30, y: 0 }]
const PIRATE = [{ x: -44, y: 0 }, { x: -30, y: -24 }, { x: 0, y: -32 }, { x: 30, y: -24 }, { x: 44, y: 0 }]

function draw(g, hat) {
    g.lineStyle(3, 0x10243f, 1)

    switch (hat) {
        case 'cartola':
            g.fillStyle(0x1b1b1f, 1); g.fillRoundedRect(-24, -40, 48, 40, 4); g.strokeRoundedRect(-24, -40, 48, 40, 4)
            g.fillStyle(0xc0392b, 1); g.fillRect(-24, -12, 48, 8)
            g.fillStyle(0x1b1b1f, 1); g.fillRoundedRect(-40, 0, 80, 9, 4); g.strokeRoundedRect(-40, 0, 80, 9, 4)
            break
        case 'bone':
            g.fillStyle(0x2f80ed, 1); g.slice(0, 0, 34, Math.PI, 0, false); g.fillPath(); g.strokePath()
            g.fillStyle(0x1c5fb8, 1); g.fillRoundedRect(8, -4, 38, 9, 4); g.strokeRoundedRect(8, -4, 38, 9, 4)
            break
        case 'coroa':
            g.fillStyle(0xf5c542, 1); g.fillPoints(CROWN, true); g.strokePoints(CROWN, true)
            g.fillStyle(0xe74c3c, 1); g.fillCircle(0, -10, 5)
            break
        case 'capacete':
            g.fillStyle(0xf1c40f, 1); g.slice(0, 0, 36, Math.PI, 0, false); g.fillPath(); g.strokePath()
            g.fillStyle(0xd4a90c, 1); g.fillRoundedRect(-42, -3, 84, 9, 4); g.strokeRoundedRect(-42, -3, 84, 9, 4)
            g.fillStyle(0xffffff, 0.9); g.fillCircle(0, -20, 6)
            break
        case 'festa':
            g.fillStyle(0xe84393, 1); g.fillTriangle(-24, 0, 24, 0, 0, -52); g.strokeTriangle(-24, 0, 24, 0, 0, -52)
            g.fillStyle(0xfdcb6e, 1); g.fillRect(-16, -16, 32, 6)
            g.fillStyle(0xffffff, 1); g.fillCircle(0, -54, 6); g.strokeCircle(0, -54, 6)
            break
        case 'pirata':
            g.fillStyle(0x1b1b1f, 1); g.fillPoints(PIRATE, true); g.strokePoints(PIRATE, true)
            g.fillStyle(0xffffff, 1); g.fillCircle(0, -14, 6)
            break
        default:
            return false
    }

    return true
}

/** Coloca (ou troca/remove, com hat = null) o chapéu sobre o puffle; acompanha o puffle enquanto ele anda. */
export default function setPetHat(pet, hat) {
    const room = pet.room
    if (!room || !pet.active) return

    if (pet.phHat) {
        pet.phHat.destroy()
        pet.phHat = null
    }

    pet.phHatName = hat || null

    if (!hat) return

    const g = room.add.graphics()

    if (!draw(g, hat)) {
        g.destroy()
        return
    }

    const container = room.add.container(pet.x, pet.y - 34, [g])
    container.setDepth(pet.depth + 1)
    pet.phHat = container

    const follow = () => {
        container.setPosition(pet.x, pet.y - 34)
        container.setVisible(pet.visible) // puffle passeando com o pinguim: some do iglu e o chapéu junto
        container.setDepth(pet.depth + 1)
    }
    room.events.on('update', follow)
    container.once('destroy', () => room.events.off('update', follow))
}
