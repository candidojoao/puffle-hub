// puffle-hub: modal "Qual bot este puffle será?" (F2). Cancelar = nenhuma adoção é enviada.
import { el, overlay } from './ui'
import openTerminal from './TerminalOverlay'

const LABELS = { 'claude-code': 'Claude Code', codex: 'Codex', grok: 'Grok bot' }
const CLI = ['claude-code', 'codex']

function store(key, value) {
    try {
        if (value === undefined) return localStorage.getItem(key) || ''
        localStorage.setItem(key, value)
    } catch { return '' }
}

export default function openAdoptBotModal(game, { typeId, name, network }) {
    let providers = []
    let selected = null
    let close = () => {}

    const list = el('div', { class: 'ph-providers' })
    const role = el('input', { maxlength: '120', placeholder: 'ex.: revisor de código', value: store('ph_role') })
    const workdir = el('input', { maxlength: '500', placeholder: '/home/usuario/meu-projeto', value: store('ph_workdir') })
    const msg = el('div', { class: 'ph-msg' })
    const adopt = el('button', { class: 'ph-btn pri', onclick: () => submit() }, 'Adotar')
    const refresh = el('button', { class: 'ph-btn small', onclick: () => load() }, 'Atualizar')

    const card = el('div', { class: 'ph-card' },
        el('h2', {}, 'Qual bot este puffle será?'),
        el('p', { class: 'ph-sub' }, `O puffle "${name}" vai ser um agente de IA. Só provedores conectados podem ser escolhidos.`),
        list,
        el('label', {}, 'Papel'), role,
        el('label', {}, 'Diretório de trabalho (caminho absoluto)'), workdir,
        msg,
        el('div', { class: 'ph-row' }, refresh, el('button', { class: 'ph-btn', onclick: () => close() }, 'Cancelar'), adopt))

    close = overlay(game, card)

    function ready(p) { return p && p.status === 'conectado' }

    function validate() {
        const p = providers.find(x => x.provider === selected)
        adopt.disabled = !(ready(p) && role.value.trim() && (selected === 'grok' || workdir.value.trim().startsWith('/')))
    }
    role.addEventListener('input', validate)
    workdir.addEventListener('input', validate)

    function render() {
        list.replaceChildren(...providers.map(p => {
            const ok = ready(p)
            const badge = el('span', { class: `ph-badge ${ok ? 'ok' : p.status === 'erro' ? 'err' : ''}` },
                ok ? 'conectado' : p.status === 'erro' ? 'erro' : 'não configurado')
            const row = el('div', { class: `ph-prov${selected === p.provider ? ' sel' : ''}${ok ? '' : ' off'}`, title: p.detail || '',
                onclick: () => { if (ok) { selected = p.provider; render(); validate() } } },
            el('b', {}, LABELS[p.provider] || p.provider), badge)
            if (!ok && CLI.includes(p.provider) && p.implemented) {
                row.append(el('button', { class: 'ph-btn small', onclick: e => { e.stopPropagation(); connect(p.provider) } }, 'Conectar'))
            }
            if (!ok && p.provider === 'grok') row.append(el('span', { class: 'ph-badge' }, 'chave no Hub'))
            return row
        }))
        const p = providers.find(x => x.provider === selected)
        if (p && !ready(p)) selected = null
        validate()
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

    function connect(provider) {
        msg.textContent = `Abrindo o login do ${LABELS[provider]}…`
        network.events.once('provider_login', args => {
            if (args.error) { msg.textContent = args.error; return }
            msg.textContent = ''
            openTerminal(game, { title: `Login: ${LABELS[provider]}`, url: args.url, token: args.token, onClose: load })
        })
        network.send('provider_login', { provider })
    }

    function submit() {
        if (adopt.disabled) return
        const bot = { provider: selected, role: role.value.trim() }
        if (selected !== 'grok') bot.workdir = workdir.value.trim()
        store('ph_role', role.value.trim())
        store('ph_workdir', workdir.value.trim())
        network.send('adopt_pet', { typeId, name, bot })
        close()
    }

    load()
}
