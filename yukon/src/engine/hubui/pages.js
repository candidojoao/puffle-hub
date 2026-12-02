// puffle-hub: divide um texto longo em páginas curtas para os balões (puffle e pinguim), cortando em fim de frase ou de palavra.
export function splitPages(text, size = 170) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim()
    if (clean.length <= size) return clean ? [clean] : []

    const pages = []
    let rest = clean

    while (rest.length > size) {
        // prefere o último fim de frase dentro do limite; senão a última palavra
        let cut = Math.max(rest.lastIndexOf('. ', size), rest.lastIndexOf('! ', size), rest.lastIndexOf('? ', size), rest.lastIndexOf('; ', size))
        if (cut < size * 0.5) cut = rest.lastIndexOf(' ', size)
        if (cut <= 0) cut = size
        else if (rest[cut] !== ' ') cut += 1

        pages.push(rest.slice(0, cut + (rest[cut] === ' ' ? 0 : 0)).trim())
        rest = rest.slice(cut).trim()
    }

    if (rest) pages.push(rest)

    return pages
}

/** Tempo de leitura de uma página, em ms. */
export const readMs = (text, min = 3500, max = 9000) => Math.max(min, Math.min(max, 2200 + String(text).length * 55))
