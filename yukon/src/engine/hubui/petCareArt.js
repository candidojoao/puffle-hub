// puffle-hub: ficha do puffle no formato do jogo atual (atlas "pufflecare" do jogo atual, baixado para assets/media/interface/game/pufflecare):
// moldura 464x648, painel azul com o retrato, 3 barras, barra de nível, 6 botões redondos e o inventário lateral sempre aberto.
// Reaproveita os objetos do PetCard (retexturiza/reposiciona) para manter arrastar, nome e callbacks. Sem o atlas, não faz nada
// e a ficha antiga continua funcionando.
const KEY = 'pufflecare'

const BUTTONS = [
    { x: -148, icon: 'btn-beach', hint: 'play' },
    { x: -89, icon: 'btn-sleep', hint: 'rest' },
    { x: -30, icon: 'btn-cookie', hint: 'feed' },
    { x: 29, icon: 'btn-walk', hint: 'walk' },
    { x: 88, icon: 'btn-returntowild', hint: null },
    { x: 147, icon: 'backyard_button0001', hint: null }
]

const SLOTS = [
    { x: 308, y: -192, item: 'inv_gum' }, { x: 440, y: -192, item: 'inv_cookie' },
    { x: 308, y: -63, item: 'inv_food' }, { x: 440, y: -63, item: 'inv_bath' },
    { x: 308, y: 66 }, { x: 440, y: 66 },
    { x: 308, y: 195 }, { x: 440, y: 195 }
]

export default function applyCareArt(card, scene, o) {
    if (!scene.textures.exists(KEY)) return null

    const care = { fills: [], created: [] }
    const add = (obj) => { care.created.push(obj); return obj }

    // moldura e painel (os objetos antigos viram a nova arte; cardBg continua sendo a alça de arrastar)
    o.cardBg.setTexture(KEY, 'frame')
    o.petBg.setTexture(KEY, 'bg').setOrigin(0.5).setPosition(0, -10)

    // inventário lateral sempre aberto, atrás da ficha (substitui o PetInventory antigo)
    o.inventory.visible = false
    const popout = add(scene.add.image(159, 15, KEY, 'popout'))
    card.addAt(popout, 0)
    for (const slot of SLOTS) {
        const box = add(scene.add.image(slot.x, slot.y, KEY, 'inv_btn'))
        card.addAt(box, 1)
        if (slot.item) card.addAt(add(scene.add.image(slot.x, slot.y, KEY, slot.item)), 2)
    }

    // retrato do puffle: troca o papel antigo e a sombra
    o.shadow.visible = false
    o.paper.setOrigin(0.5).setPosition(0, -20)

    // barras: moldura + preenchimento (health_progress_bar 91x14)
    const bars = [
        { img: o.energyBar, frame: 'food_bar', x: -135, stat: 'energy' },
        { img: o.healthBar, frame: 'health_bar', x: 0, stat: 'health' },
        { img: o.restBar, frame: 'rest_bar', x: 135, stat: 'rest' }
    ]
    for (const bar of bars) {
        bar.img.setTexture(KEY, bar.frame).setOrigin(0.5).setPosition(bar.x, 120)
        const fill = add(scene.add.image(bar.x - 65.5 + 36, 120 - 7, KEY, 'health_progress_bar/health_progress_bar0020'))
        fill.setOrigin(0, 0)
        card.add(fill)
        care.fills.push({ fill, stat: bar.stat })
    }
    for (const t of [o.restText, o.healthText, o.energyText]) t.visible = false

    // barra de nível (bots não têm nível: fica no começo) e texto
    const level = add(scene.add.image(0, 165, KEY, 'level_progress_bar0001'))
    card.add(level)
    const levelText = add(scene.add.text(14, 165, 'NÍVEL 0', { fontFamily: 'Arial', fontSize: '22px', fontStyle: 'bold', color: '#ffffff' }))
    levelText.setOrigin(0.5)
    card.add(levelText)

    // botões: os 4 antigos viram os 4 primeiros dos 6 novos (mesmos callbacks); os outros 2 são decorativos (decisão #5)
    const old = [o.playButton, o.restButton, o.feedButton, o.walkButton]
    const oldIcons = [o.play, o.rest, o.feed, o.walk]
    old.forEach((btn, i) => { btn.setPosition(BUTTONS[i].x, 240); btn.setScale(1.06) })
    oldIcons.forEach((icon, i) => {
        icon.setTexture(KEY, BUTTONS[i].icon)
        icon.setOrigin(0.5)
        icon.setPosition(BUTTONS[i].x, 240)
    })
    for (const extra of BUTTONS.slice(4)) {
        const btn = add(scene.add.image(extra.x, 240, 'main', 'blue-button').setScale(1.06))
        const icon = add(scene.add.image(extra.x, 240, KEY, extra.icon))
        card.add(btn); card.add(icon)
    }

    // nome, fechar e ajuda
    o.name.setPosition(0, -248)
    o.name.setStyle({ align: 'center', color: '#000000', fixedWidth: 300, fontFamily: 'Arial', fontSize: '34px', fontStyle: 'bold' })
    o.xButton.setPosition(179, -245)
    o.xIcon.setPosition(179, -247)
    const help = add(scene.add.image(179, -185, 'main', 'blue-button'))
    const helpMark = add(scene.add.text(179, -187, '?', { fontFamily: 'Arial', fontSize: '30px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5))
    card.add(help); card.add(helpMark)

    o.tab.visible = false // seta antiga do inventário

    care.refresh = () => {
        const pet = card.pet
        if (!pet) return
        const mood = pet.happiness > 75 ? 1 : pet.happiness > 50 ? 2 : pet.happiness > 25 ? 3 : 4
        const portrait = `puffle/${pet.typeId}/${mood}`
        if (scene.textures.getFrame(KEY, portrait)) o.paper.setTexture(KEY, portrait)
        for (const { fill, stat } of care.fills) {
            const n = Math.max(1, Math.min(20, Math.round((pet[stat] ?? 100) / 5)))
            fill.setFrame(`health_progress_bar/health_progress_bar${String(n).padStart(4, '0')}`)
        }
    }

    return care
}
