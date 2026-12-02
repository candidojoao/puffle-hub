// puffle-hub: configuração do bot de um puffle (F6): trocar provedor, papel e diretório sem readotar.
import { toLinuxPath } from './wslPath' // puffle-hub
import { el, overlay } from './ui'
import { HATS } from './PetHat'

const LABELS = { 'claude-code': 'Claude Code', codex: 'Codex', grok: 'Grok bot' }

export default function openBotSettings(game, { petId, name, network }) {
    let close = () => {}
    const provider = el('select', { style: 'width:100%;padding:7px;border-radius:7px;border:2px solid #4aa3ff' },
        ...Object.entries(LABELS).map(([value, label]) => el('option', { value }, label)))
    const nameInput = el('input', { maxlength: '12', value: name })
    const hat = el('select', { style: 'width:100%;padding:7px;border-radius:7px;border:2px solid #4aa3ff' },
        el('option', { value: '' }, 'Sem chapéu'), ...Object.entries(HATS).map(([value, label]) => el('option', { value }, label)))
    const role = el('input', { maxlength: '120' })
    const workdir = el('input', { maxlength: '500', placeholder: '/home/usuario/meu-projeto' })
    const msg = el('div', { class: 'ph-msg' }, 'Carregando…')

    // Aposentar: irreversível (apaga o puffle e o bot), então exige um segundo clique em até 5 s
    let armed = null
    const retireBtn = el('button', { class: 'ph-btn', style: 'margin-right:auto;border-color:#ff9a8f', onclick: () => {
        if (!armed) {
            retireBtn.textContent = 'Confirmar: apagar puffle'
            armed = setTimeout(() => { armed = null; retireBtn.textContent = 'Aposentar' }, 5000)
            return
        }
        clearTimeout(armed)
        msg.textContent = 'Aposentando…'
        network.send('bot_retire', { petId }) // o plugin do cliente fecha os painéis ao receber a confirmação
    } }, 'Aposentar')

    const card = el('div', { class: 'ph-card' },
        el('h2', {}, `Bot de ${name}`),
        el('p', { class: 'ph-sub' }, 'Ao salvar, a sessão atual é encerrada e a próxima mensagem abre uma nova com esta configuração.'),
        el('label', {}, 'Nome do puffle (até 12 letras)'), nameInput,
        el('label', {}, 'Chapéu (vale na hora)'), hat,
        el('label', {}, 'Provedor'), provider,
        el('label', {}, 'Papel'), role,
        el('label', {}, 'Diretório de trabalho'), workdir,
        msg,
        el('div', { class: 'ph-row' },
            retireBtn,
            el('button', { class: 'ph-btn', onclick: () => close() }, 'Cancelar'),
            el('button', { class: 'ph-btn pri', onclick: () => save() }, 'Salvar')))

    close = overlay(game, card)

    network.events.once('bot_get', args => {
        if (args.error) { msg.textContent = args.error; return }
        provider.value = args.provider
        role.value = args.role || ''
        workdir.value = args.workdir || ''
        hat.value = args.hat || ''
        msg.textContent = ''
    })
    network.send('bot_get', { petId })

    hat.addEventListener('change', () => network.send('bot_hat', { petId, hat: hat.value || null }))

    function save() {
        const bot = { provider: provider.value, role: role.value.trim() }
        if (provider.value !== 'grok') bot.workdir = toLinuxPath(workdir.value)
        msg.textContent = 'Salvando…'
        network.events.once('bot_update', args => {
            if (args.error) { msg.textContent = args.error; return }

            // atualiza o nome no jogo sem recarregar
            const pet = game.scene.getScene('WorldController').room?.pets?.[petId]
            if (pet && args.name) {
                pet.name = args.name
                if (pet.petCard && pet.petCard.pet === pet) pet.petCard.name.text = args.name
            }
            close()
        })
        network.send('bot_update', { petId, bot, name: nameInput.value.trim() })
    }
}
