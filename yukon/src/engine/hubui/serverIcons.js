// puffle-hub (UI-04): ícones da tela de servidores desenhados em código. A mídia convertida só traz quadrados vazios
// (quadros do atlas "servers" com tamanho de botão); aqui geramos texturas pequenas com Graphics, sem arte do jogo.
const SIZE = 44
const OUTLINE = 0x0b2c55

const DRAW = {
    'ph-bar-full': g => {
        g.fillStyle(0x59d35a, 1); g.fillRoundedRect(6, 5, 32, 34, 7)
        g.fillStyle(0xa8f0a0, 0.55); g.fillRoundedRect(10, 8, 24, 9, 4)
        g.lineStyle(3, OUTLINE, 1); g.strokeRoundedRect(6, 5, 32, 34, 7)
    },
    'ph-bar-empty': g => {
        g.fillStyle(0x0b4c8c, 0.55); g.fillRoundedRect(6, 5, 32, 34, 7)
        g.lineStyle(3, OUTLINE, 0.9); g.strokeRoundedRect(6, 5, 32, 34, 7)
    },
    'ph-friends': g => {
        g.fillStyle(0xffffff, 1); g.lineStyle(3, OUTLINE, 1)
        g.fillCircle(16, 15, 6); g.strokeCircle(16, 15, 6)
        g.fillCircle(30, 17, 5); g.strokeCircle(30, 17, 5)
        g.fillRoundedRect(6, 24, 20, 13, 6); g.strokeRoundedRect(6, 24, 20, 13, 6)
        g.fillRoundedRect(22, 26, 16, 11, 5); g.strokeRoundedRect(22, 26, 16, 11, 5)
    },
    'ph-safe': g => {
        const shield = [{ x: 22, y: 4 }, { x: 38, y: 10 }, { x: 36, y: 26 }, { x: 22, y: 40 }, { x: 8, y: 26 }, { x: 6, y: 10 }]
        g.fillStyle(0xffd23f, 1); g.fillPoints(shield, true)
        g.lineStyle(3, OUTLINE, 1); g.strokePoints(shield, true)
        g.lineStyle(4, 0x1b6b2b, 1); g.beginPath(); g.moveTo(14, 21); g.lineTo(20, 28); g.lineTo(31, 14); g.strokePath()
    },
    'ph-full': g => {
        g.fillStyle(0xe74c3c, 1); g.fillCircle(22, 22, 17)
        g.lineStyle(3, OUTLINE, 1); g.strokeCircle(22, 22, 17)
        g.fillStyle(0xffffff, 1); g.fillRoundedRect(11, 19, 22, 6, 3)
    }
}

/** Cria (uma vez por jogo) as texturas dos ícones; devolve as chaves. */
export default function ensureServerIcons(scene) {
    for (const [key, draw] of Object.entries(DRAW)) {
        if (scene.textures.exists(key)) continue
        const g = scene.make.graphics({ x: 0, y: 0, add: false })
        draw(g)
        g.generateTexture(key, SIZE, SIZE)
        g.destroy()
    }
}
