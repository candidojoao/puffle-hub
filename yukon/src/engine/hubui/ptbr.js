// puffle-hub: textos fixos das cenas de menu em pt-BR. As cenas geradas pelo Phaser Editor trazem o texto no código; em vez de editar
// cada literal, esta tabela é aplicada depois de criar a cena (só onde o texto bate exatamente).
// puffle-hub: textos por id que o crumbs convertido não traz (dicas do mapa). Valem como reserva quando o crumbs não tem o id.
export const HUB_STRINGS = {
    dojoext_hint: 'Dojo',
    mtn_hint: 'Montanha',
    village_hint: 'Vila de Esqui',
    beach_hint: 'Praia',
    dock_hint: 'Cais',
    town_hint: 'Centro',
    forts_hint: 'Fortes de Neve',
    igloos_hint: 'Iglus',
    plaza_hint: 'Praça',
    rink_hint: 'Pista de Gelo',
    forest_hint: 'Floresta',
    cove_hint: 'Enseada',
    shack_hint: 'Cabana da Mina',
    lodge_hint: 'Cabana de Esqui',
    berg_hint: 'Iceberg',
    courtyard_hint: 'Pátio do Dojo',
    welcome_hint: 'Boas-vindas'
}

const PT = {
    'Penguin Name:': 'Nome do pinguim:',
    'Password:': 'Senha:',
    'Login': 'Entrar',
    'Back': 'Voltar',
    "Don't have a penguin?": 'Ainda não tem um pinguim?',
    'Create a free account now': 'Criar uma conta grátis',
    'Forgot your password?': 'Esqueceu a senha?',
    'Ultimate safe chat': 'Chat seguro',
    'Amount of penguins online': 'Pinguins online',
    'Buddies online': 'Amigos online',
    'YOUR SUGGESTED SERVERS': 'SERVIDORES SUGERIDOS',
    'All Items': 'Todos os itens',
    'Awards': 'Prêmios',
    'Backgrounds': 'Planos de fundo',
    'Become a Secret Agent': 'Torne-se um agente secreto',
    'Body Items': 'Corpo',
    'Face Items': 'Rosto',
    'Feet Items': 'Pés',
    'Hand Items': 'Mãos',
    'Head Items': 'Cabeça',
    'Neck Items': 'Pescoço',
    'Other Items': 'Outros',
    'Colors': 'Cores',
    'Pins/Flags': 'Broches/Bandeiras',
    'Postcards': 'Cartões-postais',
    'Featured Postcards': 'Cartões em destaque',
    'Buy and send\npostcards for': 'Compre e envie\ncartões-postais por',
    'CLICK A TITLE ON THE LEFT TO\nCHOOSE A MISSION': 'ESCOLHA UMA MISSÃO\nNA LISTA À ESQUERDA',
    'CURRENT': 'ATUAL',
    'TRAINING': 'TREINAMENTO',
    'launch mission': 'iniciar missão',
    "Don't Save\nPassword": 'Não salvar\na senha',
    'Save Password': 'Salvar senha',
    'WAIT!\nDo other people use this\ncomputer?': 'ESPERE!\nOutras pessoas usam\neste computador?',
    'Forget my penguin': 'Esquecer meu pinguim',
    'Login as a different penguin': 'Entrar com outro pinguim',
    'Manage Account': 'Gerenciar conta',
    'Learn More': 'Saiba mais',
    'ENERGY': 'ENERGIA',
    'HEALTH': 'SAÚDE',
    'REST': 'DESCANSO',
    'INFO': 'INFO',
    'MODERATOR ONLINE': 'MODERADOR ONLINE',
    'Music List': 'Lista de músicas',
    'Mute Music': 'Silenciar música',
    'Open Igloos': 'Iglus abertos',
    'Connection was lost.\nPlease click to learn more': 'A conexão foi perdida.\nClique para saber mais',
    'Please click a player to Ignore or\nReport the player to a moderator.': 'Clique em um jogador para ignorar ou\ndenunciar a um moderador.',
    'SETTINGS': 'CONFIGURAÇÕES',
    'Send to:': 'Enviar para:',
    'Teleport': 'Teleportar',
    'Visit HQ': 'Visitar o QG',
    'Yes': 'Sim',
    'No': 'Não',
    'Ok': 'Ok',
    'YOUR COINS:': 'SUAS MOEDAS:',
    'Your Coins: 000000': 'Suas moedas: 000000',
    'Your Friends': 'Seus amigos',
    'You Have No\nMessages': 'Você não tem\nmensagens',
    'You have found a party hat.\nWould you like to pick it up?': 'Você encontrou um chapéu de festa.\nQuer pegá-lo?',
    "You're on Server Name": 'Você está no servidor',
    'Your penguin is 0 days old': 'Seu pinguim tem 0 dias',
    'Okay': 'Ok',
    'Remember me on this computer': 'Lembrar de mim neste computador',
    'Remember my password': 'Lembrar minha senha'
}

/** puffle-hub: `localStorage['ph-lang'] = 'en'` desliga a tradução (para conferir os layouts em inglês). */
function translationOff() {
    try {
        return window.localStorage.getItem('ph-lang') === 'en'
    } catch {
        return false
    }
}

export default function translateTexts(root) {
    if (translationOff()) return

    const list = root.children ? (root.children.list || root.list) : root.list

    for (const child of list || []) {
        if (typeof child.text === 'string' && PT[child.text]) child.setText(PT[child.text])
        if (child.list) translateTexts(child) // containers (ex.: o grupo de "lembrar de mim")
    }
}

/** Instala a tradução em TODOS os textos do Phaser (setText), para cobrir cenas, painéis e contêineres sem tocar em cada um. */
export function installTextTranslation() {
    const proto = Phaser.GameObjects.Text.prototype

    if (proto.__phPtbr || translationOff()) return

    const original = proto.setText

    proto.setText = function (value) {
        const key = Array.isArray(value) ? null : String(value)

        return original.call(this, key !== null && Object.prototype.hasOwnProperty.call(PT, key) ? PT[key] : value)
    }
    proto.__phPtbr = true
}
