// puffle-hub: textos fixos das cenas de menu em pt-BR. As cenas geradas pelo Phaser Editor trazem o texto no código; em vez de editar
// cada literal, esta tabela é aplicada depois de criar a cena (só onde o texto bate exatamente).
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
    'Okay': 'Ok',
    'Remember me on this computer': 'Lembrar de mim neste computador',
    'Remember my password': 'Lembrar minha senha'
}

export default function translateTexts(root) {
    const list = root.children ? (root.children.list || root.list) : root.list

    for (const child of list || []) {
        if (typeof child.text === 'string' && PT[child.text]) child.setText(PT[child.text])
        if (child.list) translateTexts(child) // containers (ex.: o grupo de "lembrar de mim")
    }
}
