// puffle-hub: balão de fala ancorado no PUFFLE (F5). Desenhado com Graphics + Text (sem sprites do jogo).

const MAX_CHARS = 220

export default function showPetBalloon(pet, text, { error = false, ms = 9000 } = {}) {
    const room = pet.room
    if (!room || !pet.active) return

    if (pet.phBalloon) pet.phBalloon.destroy()

    const clean = String(text).replace(/\s+/g, ' ').trim()
    const shown = clean.length > MAX_CHARS ? clean.slice(0, MAX_CHARS).trimEnd() + '…' : clean

    const label = room.add.text(0, 0, shown, {
        fontFamily: 'Arial', fontSize: '22px', color: error ? '#7a0b0b' : '#10243f', align: 'center', wordWrap: { width: 340 }
    })
    label.setOrigin(0.5, 1)

    const padX = 14
    const padY = 10
    const w = label.width + padX * 2
    const h = label.height + padY * 2
    const bg = room.add.graphics()
    bg.fillStyle(error ? 0xffe3e0 : 0xffffff, 0.96)
    bg.lineStyle(3, 0x10243f, 1)
    bg.fillRoundedRect(-w / 2, -h - 14, w, h, 14)
    bg.strokeRoundedRect(-w / 2, -h - 14, w, h, 14)
    bg.fillTriangle(-10, -14, 10, -14, 0, 2)
    label.setPosition(0, -14 - padY)

    const container = room.add.container(pet.x, pet.y - 70, [bg, label])
    container.setDepth(100000)
    pet.phBalloon = container

    const follow = () => container.setPosition(pet.x, pet.y - 70)
    room.events.on('update', follow)

    const cleanup = () => {
        room.events.off('update', follow)
        if (pet.phBalloon === container) pet.phBalloon = null
    }
    container.once('destroy', cleanup)
    room.time.delayedCall(ms, () => container.destroy())
}
