// puffle-hub: terminal xterm.js ligado ao WebSocket do Hub (login dos provedores e aba </> do bot).
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

import { el, overlay } from './ui'
import openBotSettings from './BotSettingsModal'
import openBotLog from './BotLogModal'


/**
 * Abre um terminal em tela cheia (overlay). `url` + `token` vêm do servidor do jogo (token de uso único).
 * Protocolo do Hub: envia {type:'input',data} e {type:'resize',cols,rows}; recebe {type:'output'|'error'}.
 */
export default function openTerminal(game, { title, url, token, onClose, petId, network }) {
    const body = el('div', { class: 'ph-body' })
    const status = el('span', { class: 'ph-badge' }, 'conectando…')
    let close = () => {}
    let metricsTimer = null
    const metricsBadge = el('span', { class: 'ph-badge', title: 'Uso de contexto, turnos e duração do último turno' }, '')
    const closeBtn = el('button', { class: 'ph-btn small', onclick: () => close() }, 'Fechar')

    // puffle-hub (F6): controle da sessão do bot (só na aba </>, não no login)
    const actions = []
    if (petId && network) {
        const act = action => () => network.send('bot_action', { petId, action })
        const petName = title.replace(/\s*<\/>\s*$/, '')
        actions.push(
            el('button', { class: 'ph-btn small', onclick: () => openBotLog(game, { petId, name: petName, network }) }, 'Conversas'),
            el('button', { class: 'ph-btn small', onclick: () => openBotSettings(game, { petId, name: title.replace(/\s*<\/>\s*$/, ''), network }) }, 'Configurar'),
            el('button', { class: 'ph-btn small', onclick: act('restart') }, 'Reiniciar'),
            el('button', { class: 'ph-btn small', onclick: act('stop') }, 'Parar'))
    }

    const card = el('div', { class: 'ph-card ph-term' },
        el('header', {}, el('b', {}, title), metricsBadge, status, ...actions, closeBtn),
        body)

    close = overlay(game, card, () => { clearInterval(metricsTimer); ws.close(); term.dispose(); if (onClose) onClose() })

    const term = new Terminal({ cursorBlink: true, fontSize: 14, convertEol: false, theme: { background: '#000000' } })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(body)

    const ws = new WebSocket(`${url}?token=${encodeURIComponent(token)}&cols=100&rows=30`)
    const sendResize = () => {
        fit.fit()
        if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }))
    }

    ws.onopen = () => { status.textContent = 'conectado'; status.className = 'ph-badge ok'; sendResize(); term.focus() }
    ws.onmessage = event => {
        const msg = JSON.parse(event.data)
        if (msg.type === 'output') term.write(msg.data)
        else if (msg.type === 'error') term.write(`\r\n[erro] ${msg.message}\r\n`)
    }
    ws.onclose = () => { status.textContent = 'desconectado'; status.className = 'ph-badge err' }
    ws.onerror = () => { status.textContent = 'Hub indisponível'; status.className = 'ph-badge err' }
    term.onData(data => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'input', data })) })

    // Fase 3: métricas do bot no cabeçalho (só na aba </>), atualizadas a cada 8 s enquanto o painel está aberto
    if (petId && network) {
        const refresh = () => {
            network.events.once('bot_metrics', m => {
                if (m.error || m.petId !== petId) return
                const ctx = m.contextPct == null ? 'contexto —' : `contexto ${m.contextPct}%`
                const last = m.lastMs == null ? '' : ` · último ${(m.lastMs / 1000).toFixed(1)}s`
                const errs = m.errors ? ` · ${m.errors} erro(s)` : ''
                metricsBadge.textContent = `${ctx} · ${m.turns} turno(s)${last}${errs}`
                metricsBadge.className = `ph-badge${m.contextPct >= 80 ? ' err' : ''}`
            })
            network.send('bot_metrics', { petId })
        }
        refresh()
        metricsTimer = setInterval(refresh, 8000)
    }

    window.addEventListener('resize', sendResize)
    const resizeObserver = new ResizeObserver(sendResize)
    resizeObserver.observe(body)
    setTimeout(sendResize, 50)

    return close
}
