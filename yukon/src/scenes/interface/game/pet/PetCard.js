/* START OF COMPILED CODE */

import BaseWidget from "../../../base/BaseWidget";
import DraggableContainer from "../../../components/DraggableContainer";
import PetInventory from "./inventory/PetInventory";
import Button from "../../../components/Button";
import ShowHint from "../../../components/ShowHint";
import SimpleButton from "../../../components/SimpleButton";
/* START-USER-IMPORTS */

import openTerminal from '@engine/hubui/TerminalOverlay' // puffle-hub
import applyCareArt from '@engine/hubui/petCareArt' // puffle-hub
/* END-USER-IMPORTS */

export default class PetCard extends BaseWidget {

    constructor(scene, x, y) {
        super(scene, x ?? 760, y ?? 480);

        /** @type {PetInventory} */
        this.inventory;
        /** @type {Phaser.GameObjects.Image} */
        this.restBar;
        /** @type {Phaser.GameObjects.Image} */
        this.healthBar;
        /** @type {Phaser.GameObjects.Image} */
        this.energyBar;
        /** @type {Phaser.GameObjects.Text} */
        this.name;
        /** @type {Phaser.GameObjects.Text} */
        this.restText;
        /** @type {Phaser.GameObjects.Text} */
        this.healthText;
        /** @type {Phaser.GameObjects.Text} */
        this.energyText;
        /** @type {Phaser.GameObjects.Image} */
        this.paper;
        /** @type {Phaser.GameObjects.Image} */
        this.arrow;
        /** @type {Phaser.GameObjects.Container} */
        this.tab;


        // inventory
        const inventory = new PetInventory(scene, 187, 16);
        inventory.visible = true;
        this.add(inventory);

        // cardBg
        const cardBg = scene.add.image(0, 0, "main", "card-bg");
        this.add(cardBg);

        // petBg
        const petBg = scene.add.image(0, 0, "main", "pet/card_bg");
        petBg.setOrigin(0.5, 0.5012285012285013);
        this.add(petBg);

        // restBar
        const restBar = scene.add.image(73, 166, "main", "pet/bar/1");
        this.add(restBar);

        // healthBar
        const healthBar = scene.add.image(73, 122, "main", "pet/bar/1");
        this.add(healthBar);

        // energyBar
        const energyBar = scene.add.image(73, 78, "main", "pet/bar/1");
        this.add(energyBar);

        // walkButton
        const walkButton = scene.add.image(99, 258, "main", "blue-button");
        this.add(walkButton);

        // feedButton
        const feedButton = scene.add.image(37, 258, "main", "blue-button");
        this.add(feedButton);

        // restButton
        const restButton = scene.add.image(-23, 258, "main", "blue-button");
        this.add(restButton);

        // playButton
        const playButton = scene.add.image(-83, 258, "main", "blue-button");
        this.add(playButton);

        // walk
        const walk = scene.add.image(100, 257, "main", "pet/walk");
        this.add(walk);

        // feed
        const feed = scene.add.image(38, 256, "main", "pet/feed");
        feed.setOrigin(0.5185185185185185, 0.5);
        this.add(feed);

        // rest
        const rest = scene.add.image(-24, 257, "main", "pet/rest");
        rest.setOrigin(0.5, 0.52);
        this.add(rest);

        // play
        const play = scene.add.image(-84, 255, "main", "pet/play");
        this.add(play);

        // name
        const name = scene.add.text(0, -237, "", {});
        name.setOrigin(0.5, 0.5);
        name.setStyle({ "align": "center", "color": "#000000ff", "fixedWidth":360,"fontFamily": "Arial", "fontSize": "32px", "fontStyle": "bold" });
        this.add(name);

        // xButton
        const xButton = scene.add.image(176, -236, "main", "blue-button");
        this.add(xButton);

        // xIcon
        const xIcon = scene.add.image(176, -238, "main", "blue-x");
        this.add(xIcon);

        // restText
        const restText = scene.add.text(-210, 168, "", {});
        restText.setOrigin(0, 0.5);
        restText.text = "REST";
        restText.setStyle({ "align": "right", "fixedWidth":160,"fontFamily": "CCFaceFront", "fontSize": "28px", "stroke": "#003366", "strokeThickness":8,"shadow.color": "#003366", "shadow.blur":3,"shadow.stroke":true});
        this.add(restText);

        // healthText
        const healthText = scene.add.text(-210, 120, "", {});
        healthText.setOrigin(0, 0.5);
        healthText.text = "HEALTH";
        healthText.setStyle({ "align": "right", "fixedWidth":160,"fontFamily": "CCFaceFront", "fontSize": "28px", "stroke": "#003366", "strokeThickness":8,"shadow.color": "#003366", "shadow.blur":3,"shadow.stroke":true});
        this.add(healthText);

        // energyText
        const energyText = scene.add.text(-210, 77, "", {});
        energyText.setOrigin(0, 0.5);
        energyText.text = "ENERGY";
        energyText.setStyle({ "align": "right", "fixedWidth":160,"fontFamily": "CCFaceFront", "fontSize": "28px", "stroke": "#003366", "strokeThickness":8,"shadow.color": "#003366", "shadow.blur":3,"shadow.stroke":true});
        this.add(energyText);

        // shadow
        const shadow = scene.add.image(10, 22, "main", "pet/paper/shadow");
        shadow.setOrigin(0.5026737967914439, 0.5116279069767442);
        this.add(shadow);

        // paper
        const paper = scene.add.image(10, -65, "main", "pet/paper/blue/1");
        this.add(paper);

        // tab
        const tab = scene.add.container(234, -126);
        tab.visible = false;
        this.add(tab);

        // tabHandle
        const tabHandle = scene.add.image(8, 2, "main", "tab");
        tabHandle.angle = -90;
        tab.add(tabHandle);

        // arrow
        const arrow = scene.add.image(0, 0, "main", "tab-arrow");
        arrow.angle = -90;
        tab.add(arrow);

        // this (components)
        const thisDraggableContainer = new DraggableContainer(this);
        thisDraggableContainer.handle = cardBg;

        // walkButton (components)
        const walkButtonButton = new Button(walkButton);
        walkButtonButton.spriteName = "blue-button";
        walkButtonButton.callback = () => this.onWalkClick();
        const walkButtonShowHint = new ShowHint(walkButton);
        walkButtonShowHint.text = "walk_pet_hint";

        // feedButton (components)
        const feedButtonButton = new Button(feedButton);
        feedButtonButton.spriteName = "blue-button";
        feedButtonButton.callback = () => this.onFeedClick();
        const feedButtonShowHint = new ShowHint(feedButton);
        feedButtonShowHint.text = "feed_pet_hint";

        // restButton (components)
        const restButtonButton = new Button(restButton);
        restButtonButton.spriteName = "blue-button";
        restButtonButton.callback = () => this.onRestClick();
        const restButtonShowHint = new ShowHint(restButton);
        restButtonShowHint.text = "rest_pet_hint";

        // playButton (components)
        const playButtonButton = new Button(playButton);
        playButtonButton.spriteName = "blue-button";
        playButtonButton.callback = () => this.onPlayClick();
        const playButtonShowHint = new ShowHint(playButton);
        playButtonShowHint.text = "play_pet_hint";

        // xButton (components)
        const xButtonButton = new Button(xButton);
        xButtonButton.spriteName = "blue-button";
        xButtonButton.callback = () => this.close();

        // tabHandle (components)
        const tabHandleSimpleButton = new SimpleButton(tabHandle);
        tabHandleSimpleButton.callback = () => this.onTabClick();

        this.inventory = inventory;
        this.restBar = restBar;
        this.healthBar = healthBar;
        this.energyBar = energyBar;
        this.name = name;
        this.restText = restText;
        this.healthText = healthText;
        this.energyText = energyText;
        this.paper = paper;
        this.arrow = arrow;
        this.tab = tab;

        /* START-USER-CTR-CODE */

        this.pet = null

        // puffle-hub: aba </> (terminal do bot), ao lado da alça listrada
        this.botTab = this.createBotTab(scene)

        // puffle-hub: ficha no formato do jogo atual (atlas pufflecare), se a arte existir
        this.care = applyCareArt(this, scene, { cardBg, petBg, restBar, healthBar, energyBar, walkButton, feedButton, restButton, playButton, walk, feed, rest, play, restText, healthText, energyText, shadow, xButton, xIcon, tab, inventory, name, paper })

        /* END-USER-CTR-CODE */
    }


    /* START-USER-CODE */

    show(pet) {
        this.pet = pet
        this.name.text = pet.name

        this.closeInventory()
        this.updateStats()

        super.show()
    }

    updateStats() {
        if (!this.care) { // puffle-hub: com a ficha nova as barras são desenhadas por petCareArt
            this.energyBar.setFrame(`pet/bar/${this.getStatFrame(this.pet.energy)}`)
            this.healthBar.setFrame(`pet/bar/${this.getStatFrame(this.pet.health)}`)
            this.restBar.setFrame(`pet/bar/${this.getStatFrame(this.pet.rest)}`)
        }

        this.updatePaper()

        if (this.care) this.care.refresh()
    }

    updatePaper() {
        const name = this.crumbs.pets[this.pet.typeId].name.toLowerCase()

        const happiness = this.pet.happiness
        const frame = happiness > 75 ? 1 : happiness > 50 ? 2 : happiness > 25 ? 3 : 4

        this.paper.setFrame(`pet/paper/${name}/${frame}`)
    }

    getStatFrame(stat) {
        return Math.max(1, Math.round(stat / 10))
    }

    onPlayClick() {
        this.close()

        this.pet.requestPlay()
    }

    onRestClick() {
        this.close()

        this.pet.requestRest()
    }

    onFeedClick() {
        this.openInventory()
    }

    onWalkClick() {
        this.close()

        this.pet.requestWalk()
    }

    onTabClick() {
        this.openInventory()
    }

    // puffle-hub: aba </> ----------------------------------------------------------------------------
    createBotTab(scene) {
        // aba </> no topo da ficha, à direita da alça listrada (referência: refpuffle.png). Desenhada com Graphics: não
        // depende de arte convertida.
        const tab = scene.add.container(178, -318)
        tab.visible = false
        this.add(tab)

        const rect = { x: -104, y: -4, w: 208, h: 44 }
        if (scene.textures.exists('pufflecare')) {
            // aba da arte real (208x44), com o rótulo claro como na ficha do jogo atual
            const art = scene.add.image(0, 18, 'pufflecare', 'tab')
            tab.add(art)
            const label = scene.add.text(0, 20, '</>', { fontFamily: 'Arial', fontSize: '28px', fontStyle: 'bold', color: '#ffffff' })
            label.setOrigin(0.5)
            tab.add(label)
        } else {
            const radius = { tl: 16, tr: 16, bl: 0, br: 0 }
            const shape = scene.add.graphics()
            shape.fillStyle(0x0b78c8, 1)
            shape.fillRoundedRect(rect.x, rect.y, rect.w, rect.h, radius)
            shape.lineStyle(5, 0xffffff, 1)
            shape.strokeRoundedRect(rect.x, rect.y, rect.w, rect.h, radius)
            tab.add(shape)

            const label = scene.add.text(0, 18, '</>', { fontFamily: 'Arial', fontSize: '28px', fontStyle: 'bold', color: '#ffd23f' })
            label.setOrigin(0.5)
            tab.add(label)
        }

        tab.setInteractive(new Phaser.Geom.Rectangle(rect.x, rect.y, rect.w, rect.h), Phaser.Geom.Rectangle.Contains)
        tab.input.cursor = 'pointer'
        tab.on('pointerup', () => this.openBotTerminal())

        return tab
    }

    openBotTerminal() {
        if (!this.pet) return

        const pet = this.pet
        const game = this.scene.game
        const network = this.network

        network.events.once('bot_terminal', args => {
            if (args.error) {
                this.interface.prompt.showError(args.error)
                return
            }

            openTerminal(game, { title: `${pet.name}  </>`, url: args.url, token: args.token, petId: pet.id, network })
        })
        network.send('bot_terminal', { petId: pet.id })
    }

    openInventory() {
        if (this.care) return // inventário lateral sempre aberto na ficha nova
        this.tab.visible = false
        this.botTab.visible = false
        this.inventory.show()
    }

    closeInventory() {
        if (this.care) { if (this.botTab) this.botTab.visible = true; return }
        this.inventory.close()
        this.tab.visible = true
        if (this.botTab) this.botTab.visible = true
    }

    /* END-USER-CODE */
}

/* END OF COMPILED CODE */
