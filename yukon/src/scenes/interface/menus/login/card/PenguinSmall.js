import BaseContainer from '@scenes/base/BaseContainer'

import { Button, NineSlice } from '@components/components'

import PaperDoll from '@scenes/interface/game/playercard/paperdoll/PaperDoll'


/* START OF COMPILED CODE */

export default class PenguinSmall extends BaseContainer {

    constructor(scene, x, y) {
        super(scene, x ?? 760, y ?? 480);

        /** @type {Phaser.GameObjects.Rectangle} */
        this.bg;
        /** @type {Phaser.GameObjects.Image} */
        this.penguinSmall;
        /** @type {PaperDoll} */
        this.paperDoll;
        /** @type {Phaser.GameObjects.Text} */
        this.username;


        // bg
        const bg = scene.add.rectangle(0, 0, 688, 288);
        bg.isFilled = true;
        bg.fillColor = 164045;
        this.add(bg);

        // penguinSmall
        const penguinSmall = scene.add.image(0, 0, "login", "player_small");
        this.add(penguinSmall);

        // paperDoll
        const paperDoll = new PaperDoll(scene, -212, 60);
        paperDoll.visible = true;
        this.add(paperDoll);

        // username
        const username = scene.add.text(90, 0, "", {});
        username.setOrigin(0.5, 0.5);
        username.setStyle({ "align": "center", "fixedWidth":420,"fontFamily": "CCFaceFront", "fontSize": "48px", "fontStyle": "bold italic", "stroke": "#003366", "strokeThickness":10,"shadow.color": "#000000ff" });
        this.add(username);

        // bg (components)
        const bgNineSlice = new NineSlice(bg);
        bgNineSlice.corner = 50;

        // penguinSmall (components)
        const penguinSmallButton = new Button(penguinSmall);
        penguinSmallButton.spriteName = "player_small";
        penguinSmallButton.activeFrame = false;

        // paperDoll (prefab fields)
        paperDoll.fadeIn = false;

        this.bg = bg;
        this.penguinSmall = penguinSmall;
        this.paperDoll = paperDoll;
        this.username = username;

        /* START-USER-CTR-CODE */

        this.button = penguinSmallButton

        // puffle-hub (UI-02): a mídia convertida usa a mesma silhueta (741x624) nos cards grande e pequeno e ela vaza do card.
        // O sprite vira só a área clicável (do tamanho do card, invisível) e o destaque ao passar o mouse é desenhado em código.
        this.fitHit(penguinSmall, 600, 196, 20) // mesmo tamanho da máscara do paperDoll (600x196)

        let shape = scene.make.graphics()
        shape.fillRoundedRect(0, 0, 600, 196, 20)

        let mask = shape.createGeometryMask()
        paperDoll.mask = mask

        /* END-USER-CTR-CODE */
    }


    /* START-USER-CODE */

    fitHit(image, width, height, radius) {
        image.setDisplaySize(width, height)
        image.setAlpha(0.001)

        const glow = this.scene.add.graphics()
        glow.fillStyle(0xffffff, 0.18)
        glow.fillRoundedRect(-width / 2 + 4, -height / 2 + 4, width - 8, height - 8, radius)
        glow.visible = false
        this.add(glow)
        this.moveTo(glow, this.getIndex(image))

        image.on('pointerover', () => { glow.visible = true })
        image.on('pointerout', () => { glow.visible = false })
    }
    /* END-USER-CODE */
}

/* END OF COMPILED CODE */
