import BaseScene from '@scenes/base/BaseScene'

import { Button, SimpleButton } from '@components/components'


/* START OF COMPILED CODE */

export default class Start extends BaseScene {

    constructor() {
        super("Start");

        /* START-USER-CTR-CODE */
        /* END-USER-CTR-CODE */
    }

    /** @returns {void} */
    create() {

        // bg
        const bg = this.add.image(0, 0, "load", "bg");
        bg.setOrigin(0, 0);

        // startscreen
        this.add.image(760, 420, "start", "startscreen");

        // bottom
        this.add.image(760, 766, "start", "bottom");

        // blog-text
        this.add.image(364, 884, "start", "blog-text");

        // blogButton
        const blogButton = this.add.image(364, 812, "start", "blog");

        // createButton
        const createButton = this.add.image(1115, 777, "start", "create-button");

        // memberButton
        const memberButton = this.add.image(1115, 861, "start", "member-button");

        // penguin_1
        this.add.image(1281, 771, "start", "penguin-1");

        // penguin_2
        this.add.image(1274, 855, "start", "penguin-2");

        // startButton
        const startButton = this.add.sprite(760, 826, "start", "start-button");

        // startText
        this.add.image(760, 826, "start", "start-text");

        // logo
        this.add.image(760, 682, "start", "logo");

        // blogButton (components)
        const blogButtonSimpleButton = new SimpleButton(blogButton);
        blogButtonSimpleButton.callback = () => this.onBlogClick();

        // createButton (components)
        const createButtonButton = new Button(createButton);
        createButtonButton.spriteName = "create-button";
        createButtonButton.callback = () => this.onCreateClick();
        createButtonButton.activeFrame = false;

        // memberButton (components)
        const memberButtonButton = new Button(memberButton);
        memberButtonButton.spriteName = "member-button";
        memberButtonButton.activeFrame = false;

        // startButton (components)
        const startButtonButton = new Button(startButton);
        startButtonButton.spriteName = "start-button";
        startButtonButton.callback = () => this.onStartClick();

        this.events.emit("scene-awake");
    }

    /* START-USER-CODE */

    // puffle-hub: ferramenta local de um usuário só. Esconde blog, "criar conta", "seja membro" e os pinguins de
    // placeholder (arte aproximada, specs/00-assets.md): a tela inicial fica só com o logo e o botão START.
    // (No construtor o Phaser ainda não criou this.events; init() roda com a cena pronta.)
    init(...args) {
        super.init(...args) // BaseScene.init liga network/world/interface: sem isto o botão START quebra

        this.events.once('scene-awake', () => {
            const hide = ['blog', 'blog-text', 'create-button', 'member-button', 'penguin-1', 'penguin-2']

            for (const child of this.children.list) {
                if (child.texture && child.texture.key === 'start' && child.frame && hide.includes(child.frame.name)) {
                    child.visible = false
                }
            }

            this.applyBranding()
        })
    }

    /**
     * Identidade do Puffle Hub: troca o fundo e o logo do Club Penguin pela arte do projeto (assets/branding). O botão START
     * continua o do jogo. Sem as imagens (não carregaram), a tela original permanece.
     */
    applyBranding() {
        if (!this.textures.exists('ph-start-bg') || !this.textures.exists('ph-logo')) return

        const original = ['startscreen', 'bottom', 'logo']
        for (const child of this.children.list) {
            if (child.texture && child.texture.key === 'start' && child.frame && original.includes(child.frame.name)) child.visible = false
            if (child.texture && child.texture.key === 'load' && child.frame && child.frame.name === 'bg') child.visible = false
        }

        // fundo cobre a tela inteira (1520x960) sem distorcer, centralizado
        const bg = this.add.image(760, 480, 'ph-start-bg')
        bg.setScale(Math.max(1520 / bg.width, 960 / bg.height))
        this.children.sendToBack(bg)

        // véu escuro leve no rodapé para o botão START ler bem sobre a arte
        const veil = this.add.graphics()
        veil.fillGradientStyle(0x000a1e, 0x000a1e, 0x000a1e, 0x000a1e, 0, 0, 0.55, 0.55)
        veil.fillRect(0, 560, 1520, 400)
        this.children.moveTo(veil, 1)

        const logo = this.add.image(760, 300, 'ph-logo')
        logo.setScale(Math.min(760 / logo.width, 1))
    }

    onBlogClick() {

    }

    onStartClick() {
        if (this.network.isSavedPenguins) return this.scene.start('PenguinSelect')

        this.scene.start('Login')
    }

    onCreateClick() {
        window.location.href = '/create'
    }

    /* END-USER-CODE */
}

/* END OF COMPILED CODE */
