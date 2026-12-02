// puffle-hub (UI-16): o fundo "card-bg-player" convertido é azul liso; no card original o pinguim fica num painel interno mais escuro com
// cantos arredondados (referência: Typical_playercard). Desenhado em código: 411x381, centrado no card, atrás do boneco.
export const PANEL = { w: 411, h: 381, x: -207, y: -190 }

export default function ensureCardPanel(scene) {
    const key = 'ph-card-panel'
    if (scene.textures.exists(key)) return key
    const g = scene.make.graphics({ x: 0, y: 0, add: false })
    const { w, h } = PANEL
    g.fillStyle(0x003a73, 1); g.fillRoundedRect(0, 0, w, h, 38) // sombra/borda interna
    g.fillStyle(0x00529b, 1); g.fillRoundedRect(3, 4, w - 6, h - 6, 35)
    g.fillStyle(0x1c6db3, 0.55); g.fillRoundedRect(3, h - 7, w - 6, 3, 2) // reflexo inferior leve
    g.generateTexture(key, w, h)
    g.destroy()
    return key
}

/** Ícone de carimbo (círculo azul com selo branco dentado), 40x40, desenhado em código (o atlas convertido não tem "stamp-icon"). */
export function ensureStampIcon(scene) {
    const key = 'ph-stamp-icon'
    if (scene.textures.exists(key)) return key
    const g = scene.make.graphics({ x: 0, y: 0, add: false })
    g.fillStyle(0x003366, 1); g.fillCircle(20, 20, 20)
    g.fillStyle(0x00ccff, 1); g.fillCircle(20, 20, 17.5)
    g.fillStyle(0x0280cd, 1); g.fillCircle(20, 21, 16)
    g.fillStyle(0xffffff, 1)
    for (let i = 0; i < 12; i++) { // borda dentada do selo
        const a = (i / 12) * Math.PI * 2
        g.fillCircle(20 + Math.cos(a) * 9.5, 20 + Math.sin(a) * 9.5, 2.6)
    }
    g.fillCircle(20, 20, 9.5)
    g.fillStyle(0x0280cd, 1); g.fillCircle(20, 20, 6.5)
    g.fillStyle(0xffffff, 1); g.fillCircle(20, 20, 3.2)
    g.generateTexture(key, 40, 40)
    g.destroy()
    return key
}
