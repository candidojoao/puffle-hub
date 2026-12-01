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

/** Rótulo sob o puffle (ex.: "conversando com Maestro"). `null` remove. */
export function setPetStatus(pet, text) {
    const room = pet.room
    if (!room || !pet.active) return

    if (pet.phStatus) {
        pet.phStatus.destroy()
        pet.phStatus = null
    }

    if (!text) return

    const label = room.add.text(pet.x, pet.y + 86, text, {
        fontFamily: 'Arial', fontSize: '18px', color: '#ffffff', backgroundColor: '#0a4b91', padding: { x: 8, y: 3 }
    })
    label.setOrigin(0.5, 0)
    label.setDepth(100000)
    pet.phStatus = label

    const follow = () => label.setPosition(pet.x, pet.y + 86)
    room.events.on('update', follow)
    label.once('destroy', () => room.events.off('update', follow))
}

/** Rótulo fixo sob o puffle: provedor e papel do bot (ex.: "Claude Code · revisor"). */
export function setPetLabel(pet, text) {
    const room = pet.room
    if (!room || !pet.active) return

    if (pet.phLabel) {
        pet.phLabel.destroy()
        pet.phLabel = null
    }

    if (!text) return

    // puffle-hub (UI-13): mesmo estilo do nome do pinguim (PenguinLoader.nameStyle): Arial 24, preto, centralizado, sem fundo.
    const label = room.add.text(pet.x, pet.y + 28, text, {
        fontFamily: 'Arial', fontSize: '22px', color: '#000000', align: 'center'
    })
    label.setOrigin(0.5, 0)
    label.setDepth(99999)
    pet.phLabel = label

    const follow = () => label.setPosition(pet.x, pet.y + 28)
    room.events.on('update', follow)
    label.once('destroy', () => room.events.off('update', follow))
}
