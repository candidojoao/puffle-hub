// puffle-hub: log de conversas do bot (F8): respostas ao chat e conversas com outros bots nesta sessão do jogo.
import { el, overlay } from './ui'

const time = at => new Date(at).toLocaleTimeString('pt-BR')

export default function openBotLog(game, { petId, name, network }) {
    let close = () => {}
    const entries = (network.botLog && network.botLog[petId]) || []
    const body = el('div', { style: 'max-height:55vh;overflow:auto;font-size:13px;display:grid;gap:8px' })

    if (!entries.length) body.append(el('p', { class: 'ph-sub' }, 'Ainda não há conversas nesta sessão.'))

    for (const e of [...entries].reverse()) {
        const who = e.kind === 'talk'
            ? `${e.direction === 'enviou' ? '→' : '←'} outro bot (${e.tipo})`
            : `${name} respondeu ao chat`
        body.append(el('div', { style: 'background:#07305e;border-radius:8px;padding:7px 10px' },
            el('div', { style: 'opacity:.7;font-size:12px' }, `${time(e.at)} · ${who}`),
            el('div', { style: 'white-space:pre-wrap' }, e.full || e.short || '')))
    }

    const card = el('div', { class: 'ph-card' },
        el('h2', {}, `Conversas de ${name}`), body,
        el('div', { class: 'ph-row' }, el('button', { class: 'ph-btn', onclick: () => close() }, 'Fechar')))

    close = overlay(game, card)
}
