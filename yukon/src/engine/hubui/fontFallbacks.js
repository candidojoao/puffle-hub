// puffle-hub: fontes de reserva. As fontes do jogo (assets/fonts/*.woff2) não fazem parte do repositório; sem elas o
// navegador fica SEM a família declarada no fonts.css (não cai na Arial do sistema) e o texto sai largo demais,
// estourando os layouts. Se o arquivo não existe, declara famílias de mesmo nome apontando para fontes do sistema,
// com `size-adjust` nas estreitas. Se o usuário adicionar as fontes reais, nada disto é aplicado.

const FACES = [
    // [família, peso, estilo, fontes locais, size-adjust]
    ['Arial', 'normal', 'normal', ["Arial", "Liberation Sans", "Helvetica"], 100],
    ['Arial', 'bold', 'normal', ["Arial Bold", "Arial-BoldMT", "Liberation Sans Bold", "Arial"], 100],
    ['Arial Narrow', 'normal', 'normal', ["Arial Narrow", "ArialNarrow", "Liberation Sans Narrow", "Arial"], 84],
    ['Arial Narrow', 'bold', 'normal', ["Arial Narrow Bold", "ArialNarrow-Bold", "Arial Bold", "Arial"], 84],
    ['Asterisk', 'normal', 'normal', ["Arial"], 100],
    ['Burbank Big Regular', 'bold', 'normal', ["Arial Rounded MT Bold", "Arial Black", "Arial Bold", "Arial"], 90],
    ['Burbank Small', 'normal', 'normal', ["Arial"], 94],
    ['Burbank Small', 'bold', 'normal', ["Arial Bold", "Arial"], 94],
    ['CCComiccrazy', 'normal', 'normal', ["Comic Sans MS", "Arial"], 90],
    ['CCComiccrazy Bold', 'bold', 'normal', ["Comic Sans MS Bold", "Comic Sans MS", "Arial Bold"], 90],
    ['CCFaceFront', 'bold', 'italic', ["Arial Bold Italic", "Arial"], 96],
    ['CPLCD', 'normal', 'normal', ["Courier New", "Consolas", "monospace"], 100]
]

export default async function ensureFontFallbacks() {
    try {
        const res = await fetch('assets/fonts/Arial.woff2', { method: 'HEAD' })
        if (res.ok && !/text\/html/.test(res.headers.get('content-type') || '')) return // fontes reais presentes
    } catch {
        // sem rede para o arquivo: usa as de reserva
    }

    const css = FACES.map(([family, weight, style, locals, adjust]) =>
        `@font-face{font-family:'${family}';font-weight:${weight};font-style:${style};` +
        `src:${locals.map(l => `local('${l}')`).join(',')};size-adjust:${adjust}%;}`
    ).join('\n')

    const el = document.createElement('style')
    el.id = 'ph-font-fallbacks'
    el.textContent = css
    document.head.appendChild(el)

    // carrega as faces já, para o Phaser medir o texto com a fonte certa quando criar as cenas
    await Promise.allSettled(FACES.map(([family, weight, style]) => document.fonts.load(`${style} ${weight} 16px "${family}"`)))
}
