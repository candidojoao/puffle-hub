// puffle-hub: seção "Conexões" do pinguim (F1): status de cada provedor, entrar (login do CLI), testar e chave do Grok.
import { el, overlay } from './ui'
import openTerminal from './TerminalOverlay'

const LABELS = { 'claude-code': 'Claude Code', codex: 'Codex', grok: 'Grok bot' }
const CLI = ['claude-code', 'codex']

export default function openConnectionsPanel(game, network) {
    let providers = []
    let editingKey = false // Grok: mostra o campo da chave só quando não há chave salva ou ao trocar
    let close = () => {}
    const list = el('div', { class: 'ph-providers' })
    const msg = el('div', { class: 'ph-msg' })

    const card = el('div', { class: 'ph-card' },
        el('h2', {}, 'Conexões'),
        el('p', { class: 'ph-sub' }, 'Cada provedor usa o login do próprio CLI (Claude Code e Codex). O Grok usa uma chave da API da xAI, guardada só no Hub.'),
        list, msg,
        el('div', { class: 'ph-row' },
            el('button', { class: 'ph-btn', onclick: () => load() }, 'Atualizar'),
            el('button', { class: 'ph-btn', onclick: () => close() }, 'Fechar')))

    close = overlay(game, card)

    const badge = p => {
        const ok = p.status === 'conectado'
        return el('span', { class: `ph-badge ${ok ? 'ok' : p.status === 'erro' ? 'err' : ''}` },
            ok ? 'conectado' : p.status === 'erro' ? 'erro' : 'não configurado')
    }

    function render() {
        list.replaceChildren(...providers.map(p => {
            const row = el('div', { class: 'ph-prov', title: p.detail || '' },
                el('b', {}, LABELS[p.provider] || p.provider), badge(p))
            if (CLI.includes(p.provider) && p.implemented) {
                row.append(
                    el('button', { class: 'ph-btn small', onclick: () => login(p.provider) }, 'Entrar'),
                    el('button', { class: 'ph-btn small', onclick: () => test(p.provider) }, 'Testar'))
            }
            if (p.provider === 'grok') {
                if (p.status === 'conectado' && !editingKey) {
                    // chave já salva: mesma aparência dos outros provedores, sem o campo de senha
                    row.append(
                        el('button', { class: 'ph-btn small', onclick: () => { editingKey = true; render() } }, 'Trocar chave'),
                        el('button', { class: 'ph-btn small', onclick: () => test(p.provider) }, 'Testar'))
                } else {
                    const key = el('input', { type: 'password', placeholder: 'chave da API da xAI', style: 'width:170px;padding:3px 6px' })
                    row.append(key, el('button', { class: 'ph-btn small', onclick: () => saveKey(key) }, 'Salvar'))
                    if (editingKey) row.append(el('button', { class: 'ph-btn small', onclick: () => { editingKey = false; render() } }, 'Cancelar'))
                }
            }
            const detail = el('div', { class: 'ph-sub', style: 'flex-basis:100%;margin:0;font-size:12px' }, p.detail || '')
            row.style.flexWrap = 'wrap'
            row.append(detail)
            return row
        }))
    }

    function load() {
        msg.textContent = 'Consultando o Hub…'
        network.events.once('providers', args => {
            if (args.error) { msg.textContent = args.error; providers = []; return render() }
            msg.textContent = ''
            providers = args.providers
            render()
        })
        network.send('get_providers')
    }

    function login(provider) {
        msg.textContent = `Abrindo o login do ${LABELS[provider]}…`
        network.events.once('provider_login', args => {
            if (args.error) { msg.textContent = args.error; return }
            msg.textContent = ''
            openTerminal(game, { title: `Login: ${LABELS[provider]}`, url: args.url, token: args.token, onClose: load })
        })
        network.send('provider_login', { provider })
    }

    function test(provider) {
        msg.textContent = `Testando ${LABELS[provider]}… (o Codex faz uma chamada de modelo e pode demorar)`
        network.events.once('provider_status', status => {
            msg.textContent = status.error || ''
            if (!status.error) {
                providers = providers.map(p => (p.provider === status.provider ? status : p))
                render()
            }
        })
        network.send('provider_test', { provider })
    }

    function saveKey(input) {
        const apiKey = input.value.trim()
        if (apiKey.length < 8) { msg.textContent = 'Chave inválida.'; return }
        msg.textContent = 'Salvando no Hub…'
        network.events.once('provider_key', args => {
            input.value = ''
            msg.textContent = args.error || 'Chave salva no Hub.'
            if (!args.error) editingKey = false
            load()
        })
        network.send('provider_key', { provider: 'grok', apiKey })
    }

    load()
}
