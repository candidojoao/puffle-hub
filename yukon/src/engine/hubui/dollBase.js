// puffle-hub (UI-16): o pinguim-base do player card e do login era o quadro "paperdoll" do atlas convertido, que sai como um
// pinguim de gelo gigante com espinhos (conversão errada). Desenhamos um pinguim-base próprio com Graphics, no mesmo
// quadro de 460x460: "ph-doll-body" é branco (recebe a cor do jogador por tint) e "ph-doll-front" traz barriga, rosto,
// bico, pés e contorno (sem tint). As roupas continuam por cima, como antes.
const SIZE = 460
const OUTLINE = 0x10243f

function body(g) {
    g.fillStyle(0xffffff, 1)
    g.fillEllipse(142, 262, 54, 130) // nadadeira esquerda
    g.fillEllipse(318, 262, 54, 130) // nadadeira direita
    g.fillEllipse(230, 252, 220, 250) // corpo
    g.fillCircle(230, 150, 78) // cabeça
}

/** Contorno só da parte visível da elipse/círculo (y dentro de [y0, y1]), para a cabeça e o corpo não se cruzarem. */
function arc(g, cx, cy, rx, ry, y0, y1) {
    const pts = []
    for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * Math.PI * 2
        const y = cy + Math.sin(a) * ry
        if (y >= y0 && y <= y1) pts.push({ x: cx + Math.cos(a) * rx, y })
        else if (pts.length) { g.strokePoints(pts, false); pts.length = 0 }
    }
    if (pts.length) g.strokePoints(pts, false)
}

function front(g) {
    g.lineStyle(5, OUTLINE, 1)
    g.strokeEllipse(142, 262, 54, 130)
    g.strokeEllipse(318, 262, 54, 130)
    g.fillStyle(0xffa63d, 1)
    g.fillEllipse(192, 392, 74, 30); g.strokeEllipse(192, 392, 74, 30)
    g.fillEllipse(268, 392, 74, 30); g.strokeEllipse(268, 392, 74, 30)
    g.fillStyle(0xffffff, 1)
    g.fillEllipse(230, 292, 150, 170) // barriga
    g.fillCircle(230, 160, 52) // rosto claro
    g.lineStyle(5, OUTLINE, 0.9)
    arc(g, 230, 252, 110, 125, 190, 400)
    arc(g, 230, 150, 78, 78, 0, 190)
    g.fillStyle(0xffffff, 1); g.fillCircle(207, 148, 12); g.fillCircle(253, 148, 12)
    g.lineStyle(3, OUTLINE, 1); g.strokeCircle(207, 148, 12); g.strokeCircle(253, 148, 12)
    g.fillStyle(OUTLINE, 1); g.fillCircle(209, 150, 5); g.fillCircle(251, 150, 5)
    g.fillStyle(0xffa63d, 1); g.fillEllipse(230, 176, 56, 28)
    g.lineStyle(3, OUTLINE, 1); g.strokeEllipse(230, 176, 56, 28)
}

/** Cria (uma vez por jogo) as duas texturas do pinguim-base e devolve as chaves a usar: a arte local (se carregou) ou o desenho em código. */
export default function ensureDollBase(scene) {
    // atlas real do jogo atual (paperdoll 600x600, o pinguim clássico): usa direto, sem as nossas versões
    const real = scene.textures.getFrame('main', 'paperdoll/body')
    if (real && real.realWidth === 600) {
        return { key: 'main', body: 'paperdoll/body', front: 'paperdoll/paperdoll' }
    }
    if (scene.textures.exists('ph-doll-art-body') && scene.textures.exists('ph-doll-art-front')) {
        return { key: 'ph-doll-art-body', body: undefined, front: undefined, art: true, bodyKey: 'ph-doll-art-body', frontKey: 'ph-doll-art-front' }
    }
    for (const [key, draw] of [['ph-doll-body', body], ['ph-doll-front', front]]) {
        if (scene.textures.exists(key)) continue
        const g = scene.make.graphics({ x: 0, y: 0, add: false })
        draw(g)
        g.generateTexture(key, SIZE, SIZE)
        g.destroy()
    }
    return { key: 'ph-doll-body', body: undefined, front: undefined, art: true, bodyKey: 'ph-doll-body', frontKey: 'ph-doll-front' }
}
