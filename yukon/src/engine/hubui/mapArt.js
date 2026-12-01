// puffle-hub (UI-11): correções do mapa da ilha sobre a mídia convertida, só em código.
// 1) O quadro "mountains" saiu com o fundo azul-escuro opaco (um retângulo atrás das montanhas). keyOutBackground cria uma cópia
//    em canvas em que o fundo ligado às bordas fica transparente.
// 2) A nota amarela "CLICK AN IGLOO TO VISIT" é arte com texto em inglês: stickyNote desenha uma nota própria, em português.

/** Cria a textura `newKey` a partir de um quadro, tornando transparente o fundo (cor `rgb`, tolerância `tol`) ligado às bordas. */
export function keyOutBackground(scene, atlas, frameName, newKey, rgb, tol = 48, against = null) {
    if (scene.textures.exists(newKey)) return newKey

    const frame = scene.textures.getFrame(atlas, frameName)
    const w = frame.cutWidth
    const h = frame.cutHeight
    const tex = scene.textures.createCanvas(newKey, w, h)
    const ctx = tex.getContext()

    ctx.drawImage(frame.source.image, frame.cutX, frame.cutY, w, h, 0, 0, w, h)

    const data = ctx.getImageData(0, 0, w, h)
    const px = data.data
    const seen = new Uint8Array(w * h)
    const stack = []
    const near = i => Math.abs(px[i] - rgb[0]) + Math.abs(px[i + 1] - rgb[1]) + Math.abs(px[i + 2] - rgb[2]) <= tol && px[i + 3] > 0

    const push = (x, y) => {
        if (x < 0 || y < 0 || x >= w || y >= h) return
        const p = y * w + x
        if (seen[p] || !near(p * 4)) return
        seen[p] = 1
        stack.push(p)
    }

    for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1) }
    for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y) }

    while (stack.length) {
        const p = stack.pop()
        const x = p % w
        const y = (p - x) / w

        px[p * 4 + 3] = 0
        push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1)
    }

    if (against) clearDuplicatedBackground(scene, px, w, h, against)

    ctx.putImageData(data, 0, 0)
    tex.refresh()

    return newKey
}

/** Torna transparentes os pixels iguais ao fundo (`against = { atlas, frame, dx, dy }`) na posição dx,dy (a melhor em ±3 px). */
function clearDuplicatedBackground(scene, px, w, h, against) {
    const bg = scene.textures.getFrame(against.atlas, against.frame)
    const canvas = document.createElement('canvas')
    canvas.width = bg.cutWidth
    canvas.height = bg.cutHeight

    const bctx = canvas.getContext('2d')
    bctx.drawImage(bg.source.image, bg.cutX, bg.cutY, bg.cutWidth, bg.cutHeight, 0, 0, bg.cutWidth, bg.cutHeight)

    const b = bctx.getImageData(0, 0, canvas.width, canvas.height).data
    const diffAt = (x, y, dx, dy) => {
        const bx = x + dx
        const by = y + dy
        if (bx < 0 || by < 0 || bx >= canvas.width || by >= canvas.height) return 999
        const i = (y * w + x) * 4
        const j = (by * canvas.width + bx) * 4
        return Math.abs(px[i] - b[j]) + Math.abs(px[i + 1] - b[j + 1]) + Math.abs(px[i + 2] - b[j + 2])
    }

    // escolhe o deslocamento que mais pixels amostrados iguala
    let best = { dx: against.dx, dy: against.dy, score: -1 }
    for (let oy = -3; oy <= 3; oy++) {
        for (let ox = -3; ox <= 3; ox++) {
            let score = 0
            for (let y = 4; y < h; y += 9) for (let x = 4; x < w; x += 9) if (px[(y * w + x) * 4 + 3] && diffAt(x, y, against.dx + ox, against.dy + oy) <= 12) score++
            if (score > best.score) best = { dx: against.dx + ox, dy: against.dy + oy, score }
        }
    }

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4
            if (px[i + 3] && diffAt(x, y, best.dx, best.dy) <= 12) px[i + 3] = 0
        }
    }
}

/** Nota amarela desenhada em código (contêiner com o texto). `x`, `y` em coordenadas do pai. */
export function stickyNote(scene, x, y, text) {
    const note = scene.add.container(x, y)
    const g = scene.add.graphics()

    g.fillStyle(0x000000, 0.18); g.fillRoundedRect(-118, -92, 244, 190, 6)
    g.fillStyle(0xfdd835, 1); g.fillRoundedRect(-124, -100, 244, 190, 6)
    g.fillStyle(0xfff176, 1); g.fillRoundedRect(-124, -100, 244, 34, { tl: 6, tr: 6, bl: 0, br: 0 })
    g.lineStyle(4, 0xb8860b, 1); g.strokeRoundedRect(-124, -100, 244, 190, 6)

    const label = scene.add.text(0, -2, text, {
        fontFamily: "'Comic Sans MS', 'Trebuchet MS', Arial, sans-serif",
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#3a2a00',
        align: 'center',
        wordWrap: { width: 210 }
    })

    label.setOrigin(0.5, 0.5)
    note.add([g, label])
    note.angle = -8

    return note
}

/**
 * O quadro "bg" do mapa traz formas translúcidas de montanhas/prédios fantasmas (retângulo claro acima do horizonte e dois
 * retângulos menores sobre a ilha). Cria uma cópia em canvas em que essas áreas são refeitas com cores vizinhas
 * (céu: a linha logo acima; ilha: a faixa logo abaixo). Coordenadas em pixels do quadro 1563x1001.
 */
export function cleanMapBackground(scene, atlas, frameName, newKey) {
    if (scene.textures.exists(newKey)) return newKey

    const frame = scene.textures.getFrame(atlas, frameName)
    const w = frame.cutWidth
    const h = frame.cutHeight
    const tex = scene.textures.createCanvas(newKey, w, h)
    const ctx = tex.getContext()

    ctx.drawImage(frame.source.image, frame.cutX, frame.cutY, w, h, 0, 0, w, h)

    const copyRows = (x0, x1, y0, y1, fromY) => {
        // preenche a faixa y0..y1 com a linha fromY (ou fromY + deslocamento relativo, se fromY for função)
        for (let y = y0; y < y1; y++) {
            const sy = typeof fromY === 'function' ? fromY(y) : fromY
            ctx.drawImage(tex.getSourceImage(), x0, sy, x1 - x0, 1, x0, y, x1 - x0, 1)
        }
    }

    copyRows(420, 610, 436, 500, y => y + 70) // retângulo pálido ao lado do farol
    copyRows(1290, 1450, 470, 550, y => y + 85) // retângulo marrom na borda direita
    tex.refresh()

    return newKey
}

/** Cópia do quadro com as bordas esmaecidas (alfa 0 -> 1 em `l`,`r`,`t`,`b` px), para a faixa de montanhas se fundir ao fundo. */
export function featherEdges(scene, atlas, frameName, newKey, { l = 0, r = 0, t = 0, b = 0 } = {}) {
    if (scene.textures.exists(newKey)) return newKey

    const frame = scene.textures.getFrame(atlas, frameName)
    const w = frame.cutWidth
    const h = frame.cutHeight
    const tex = scene.textures.createCanvas(newKey, w, h)
    const ctx = tex.getContext()

    ctx.drawImage(frame.source.image, frame.cutX, frame.cutY, w, h, 0, 0, w, h)
    ctx.globalCompositeOperation = 'destination-in'

    const ramp = (x0, y0, x1, y1, rect) => {
        const g = ctx.createLinearGradient(x0, y0, x1, y1)
        g.addColorStop(0, 'rgba(0,0,0,0)')
        g.addColorStop(1, 'rgba(0,0,0,1)')
        ctx.fillStyle = g
        ctx.fillRect(...rect)
    }

    // fora da rampa o alfa continua 1 (preenche o resto com preto opaco antes de aplicar a rampa seguinte)
    const solid = rect => { ctx.fillStyle = 'rgba(0,0,0,1)'; ctx.fillRect(...rect) }

    if (l) { ramp(0, 0, l, 0, [0, 0, l, h]); solid([l, 0, w - l, h]) }
    if (r) { ramp(w, 0, w - r, 0, [w - r, 0, r, h]); solid([0, 0, w - r, h]) }
    if (t) { ramp(0, 0, 0, t, [0, 0, w, t]); solid([0, t, w, h - t]) }
    if (b) { ramp(0, h, 0, h - b, [0, h - b, w, b]); solid([0, 0, w, h - b]) }

    ctx.globalCompositeOperation = 'source-over'
    tex.refresh()

    return newKey
}
