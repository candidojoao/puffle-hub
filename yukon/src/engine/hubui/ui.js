// puffle-hub: UI HTML nova (modal de adoção, terminal do bot/login). Sem sprites do jogo (R-A3).

const CSS = `
.ph-overlay{position:fixed;inset:0;background:rgba(0,20,50,.62);z-index:10000;display:flex;align-items:center;justify-content:center;font:14px/1.4 Arial,Helvetica,sans-serif;color:#fff}
.ph-card{background:#0a4b91;border:3px solid #fff;border-radius:16px;box-shadow:0 8px 40px rgba(0,0,0,.5);padding:18px 22px;width:min(560px,94vw);max-height:92vh;overflow:auto}
.ph-card h2{margin:0 0 4px;font-size:20px}.ph-card .ph-sub{opacity:.8;margin:0 0 12px}
.ph-providers{display:grid;gap:8px;margin:10px 0}
.ph-prov{display:flex;align-items:center;gap:10px;padding:9px 12px;border:2px solid #4aa3ff;border-radius:10px;background:#0b5cad;cursor:pointer}
.ph-prov.sel{border-color:#ffd23f;background:#1368c4}.ph-prov.off{opacity:.65;cursor:default}
.ph-prov b{flex:1}.ph-badge{font-size:12px;padding:2px 8px;border-radius:9px;background:#07305e}
.ph-badge.ok{background:#1e8e3e}.ph-badge.err{background:#b3261e}
.ph-card label{display:block;margin:8px 0 3px;font-weight:bold}
.ph-card input{width:100%;box-sizing:border-box;padding:7px 9px;border-radius:7px;border:2px solid #4aa3ff;background:#fff;color:#000;font-size:14px}
.ph-row{display:flex;gap:8px;justify-content:flex-end;margin-top:14px}
.ph-btn{padding:8px 16px;border-radius:9px;border:2px solid #fff;background:#1368c4;color:#fff;font-weight:bold;cursor:pointer;font-size:14px}
.ph-btn:disabled{opacity:.45;cursor:not-allowed}.ph-btn.pri{background:#e3a008;border-color:#ffe08a;color:#2b1d00}
.ph-btn.small{padding:3px 10px;font-size:12px}.ph-msg{min-height:18px;font-size:13px;color:#ffd6d2;margin-top:6px}
.ph-term{width:min(900px,96vw);height:min(560px,84vh);display:flex;flex-direction:column;padding:0;overflow:hidden}
.ph-term header{display:flex;align-items:center;gap:10px;padding:8px 12px;background:#07305e}.ph-term header b{flex:1}
.ph-term .ph-body{flex:1;background:#000;padding:6px;min-height:0}
`

export function injectStyles() {
    if (document.getElementById('ph-styles')) return
    const style = document.createElement('style')
    style.id = 'ph-styles'
    style.textContent = CSS
    document.head.appendChild(style)
}

/** Enquanto um painel HTML está aberto, o jogo (Phaser) não pode reagir ao teclado nem engolir teclas. */
export function captureKeyboard(game, capture) {
    for (const scene of game.scene.scenes) {
        const keyboard = scene.input && scene.input.keyboard
        if (keyboard) keyboard.enabled = !capture
    }
}

export function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag)
    for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') node.className = v
        else if (k.startsWith('on')) node.addEventListener(k.slice(2), v)
        else node.setAttribute(k, v)
    }
    for (const child of children) node.append(child)
    return node
}

export function overlay(game, card, onClose) {
    injectStyles()
    const root = el('div', { class: 'ph-overlay' }, card)
    // teclas digitadas no painel não vão para o jogo
    for (const type of ['keydown', 'keyup', 'keypress']) root.addEventListener(type, e => e.stopPropagation())
    document.body.appendChild(root)
    captureKeyboard(game, true)

    return () => {
        root.remove()
        captureKeyboard(game, false)
        if (onClose) onClose()
    }
}
