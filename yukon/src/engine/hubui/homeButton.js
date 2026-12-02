// puffle-hub: botão "Início" (volta para a tela inicial do Puffle Hub) para telas de menu que não tinham como voltar.
// Desenhado em código: pílula azul com borda branca no canto superior esquerdo.
export default function addHomeButton(scene, { x = 70, y = 56, target = 'Start' } = {}) {
    const w = 170
    const h = 54
    const g = scene.add.graphics()

    const draw = hover => {
        g.clear()
        g.fillStyle(0x003366, 1); g.fillRoundedRect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6, 28)
        g.fillStyle(hover ? 0x1c8fe0 : 0x0280cd, 1); g.fillRoundedRect(-w / 2, -h / 2, w, h, 25)
        g.lineStyle(3, 0x00ccff, 1); g.strokeRoundedRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 22)
    }
    draw(false)

    const label = scene.add.text(0, -1, '‹  Início', { fontFamily: 'Arial', fontSize: '26px', fontStyle: 'bold', color: '#ffffff' })
    label.setOrigin(0.5)

    const button = scene.add.container(x + w / 2, y, [g, label])
    button.setSize(w, h)
    button.setInteractive({ cursor: 'pointer' })
    button.on('pointerover', () => draw(true))
    button.on('pointerout', () => draw(false))
    button.on('pointerup', pointer => { if (pointer.button === 0) scene.scene.start(target) })

    return button
}
