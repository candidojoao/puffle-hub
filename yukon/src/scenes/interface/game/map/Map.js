// puffle-hub: mapa da ilha no layout do jogo atual (atlas "map" do jogo atual): moldura de papel branca, iceberg e praia clicáveis,
// botão de fechar no canto superior direito. Escrito à mão a partir das posições medidas (não vem do Phaser Editor; o antigo
// Map.scene deste diretório ficou desatualizado). Os hotspots usam o próprio quadro com hit pixel-perfect e o quadro "-hover".
import BaseDynamicWidget from "../../../base/BaseDynamicWidget";
import Interactive from "../../../components/Interactive";
import Button from "../../../components/Button";
import SimpleButton from "../../../components/SimpleButton";
import ShowHint from "../../../components/ShowHint";
import IglooMap from "./igloo_map/IglooMap";

export default class Map extends BaseDynamicWidget {

    constructor(scene, x, y) {
        super(scene, x ?? 760, y ?? 480);

        /** @type {IglooMap} */
        this.iglooMap;

        const add = (obj, parent = this) => { parent.add(obj); return obj }
        const image = (x, y, frame, parent) => add(scene.add.image(x, y, 'map', frame), parent)
        const sprite = (x, y, frame, parent) => add(scene.add.sprite(x, y, 'map', frame), parent)

        // fundo escurecido que bloqueia cliques no jogo
        const block = add(scene.add.rectangle(0, 0, 1520, 960))
        block.setOrigin(0.5)
        block.isFilled = true
        block.fillColor = 0
        block.fillAlpha = 0.2
        new Interactive(block)

        const bg = image(4, -8, 'bg')
        new Interactive(bg)

        // camadas de cenário (animações em laço)
        const waterfall = sprite(33, -173, 'waterfall0001')
        const bergSprite = sprite(654, -41, 'berg0001')
        image(254, 9, 'island2')
        image(-185, 57, 'island7')

        // montanha (hotspot) + teleférico
        const mtnBox = add(scene.add.container(-408, -138))
        const mtn = image(0, 0, 'mtn/mtn', mtnBox)
        const skilift = sprite(-32, 12, 'mtn/skilift0001', mtnBox)

        image(-601, 40, 'island6')
        image(-441, 112, 'island5')
        image(-524, 233, 'island4')
        image(230, 51, 'island3')
        image(531, 187, 'covestairs')
        image(159, 249, 'island1')
        const courtyard = image(153, -185, 'courtyard')
        const shack = image(412, -6, 'shack')
        const village = image(-364, -35, 'village')
        village.setOrigin(0.5, 0.31541190082154064)
        const dock = sprite(-416, 291, 'dock0001')

        // pista de gelo (variação de futebol)
        const rinkBox = add(scene.add.container(-129, -42))
        const rink = image(0, 0, 'rinkVariations/soccer/button', rinkBox)
        const rinkAnim = sprite(-2, 21, 'rinkVariations/soccer/anim0001', rinkBox)

        // fortes de neve
        const fortsBox = add(scene.add.container(7, 49))
        const blueFlag = sprite(20, -32, 'forts/blueflag0001', fortsBox)
        const forts = image(0, 0, 'forts/forts', fortsBox)
        const redFlag = sprite(-30, -1, 'forts/redflag0001', fortsBox)

        // centro
        const townBox = add(scene.add.container(-194, 93))
        const town = image(0, 0, 'town/town', townBox)
        const lights = sprite(-1, -30, 'town/lights0001', townBox)

        const plaza = image(239, 70, 'plaza')
        const forest = image(400, 131, 'forest')
        const beach = image(-673, 125, 'beach')
        beach.setOrigin(0.41495930790544905, 0.330102686573007)
        image(-186, 31, 'rink-trees')
        const cove = image(636, 180, 'cove')
        image(602, 216, 'logs')
        const campfire = sprite(602, 223, 'campfire0001')
        const igloos = image(-142, 261, 'igloos')
        const welcome = image(65, 170, 'welcome')
        image(83, 244, 'welcome-trees')

        // moldura de papel branca em volta do mapa
        const frame = add(scene.add.container(-722, 440))
        for (const [x, y, w, h] of [[0, 0, 11, 880], [1463, 0, 11, 880], [1463, -876, 1474, 11], [1463, 0, 1474, 11]]) {
            const bar = scene.add.rectangle(x, y, w, h)
            bar.setOrigin(1, 1)
            bar.isFilled = true
            frame.add(bar)
        }

        // fechar: canto superior direito do papel
        const closeButton = add(scene.add.image(691, -400, 'main', 'grey-button'))
        add(scene.add.image(691, -402, 'main', 'grey-x'))

        const iglooMap = new IglooMap(scene, 0, 0)
        iglooMap.visible = false
        this.add(iglooMap)

        // ---- comportamentos ----
        const hotspot = (obj, spriteName, callback, hint, extra = {}) => {
            const btn = new Button(obj)
            btn.spriteName = spriteName
            btn.callback = callback
            btn.pixelPerfect = true
            if (extra.over) btn.hoverCallback = extra.over
            if (extra.out) btn.hoverOutCallback = extra.out
            if (hint) new ShowHint(obj).text = hint
            return btn
        }

        // animações em laço: [sprite, prefixo, último quadro, taxa]
        const loops = [[waterfall, 'waterfall', 30, 24], [bergSprite, 'berg', 75, 24], [campfire, 'campfire', 12, 12], [skilift, 'mtn/skilift', 494, 24],
            [rinkAnim, 'rinkVariations/soccer/anim', 30, 24]]
        for (const [obj, key, end, frameRate] of loops) this.loopAnim(scene, obj, key, end, frameRate)

        // animações ao passar o mouse
        const hover = (obj, key, end, frameRate = 24) => {
            const anim = this.makeAnim(scene, key, end, frameRate)
            return {
                over: () => obj.play(anim),
                out: () => { obj.anims.stop(); obj.setFrame(`${key}0001`) }
            }
        }
        const lightsHover = hover(lights, 'town/lights', 270)
        const blueHover = hover(blueFlag, 'forts/blueflag', 28)
        const redHover = hover(redFlag, 'forts/redflag', 28)
        const dockHover = hover(dock, 'dock', 96)

        hotspot(mtn, 'mtn/mtn', () => this.onRoomClick(230), 'mtn_hint')
        hotspot(courtyard, 'courtyard', () => this.onRoomClick(321), 'courtyard_hint')
        hotspot(shack, 'shack', () => this.onRoomClick(807), 'shack_hint')
        hotspot(village, 'village', () => this.onRoomClick(200), 'village_hint')
        hotspot(rink, 'rinkVariations/soccer/button', () => this.onRoomClick(802), 'rink_hint')
        hotspot(forts, 'forts/forts', () => this.onRoomClick(801), 'forts_hint', {
            over: () => { blueHover.over(); redHover.over() }, out: () => { blueHover.out(); redHover.out() }
        })
        hotspot(town, 'town/town', () => this.onRoomClick(100), 'town_hint', { over: lightsHover.over, out: lightsHover.out })
        hotspot(plaza, 'plaza', () => this.onRoomClick(300), 'plaza_hint')
        hotspot(forest, 'forest', () => this.onRoomClick(809), 'forest_hint')
        hotspot(beach, 'beach', () => this.onRoomClick(400), 'beach_hint')
        hotspot(cove, 'cove', () => this.onRoomClick(810), 'cove_hint')
        hotspot(igloos, 'igloos', () => this.iglooMap.show(), 'igloos_hint')
        hotspot(welcome, 'welcome', () => {}, 'welcome_hint')

        // doca (sem quadro de hover): só a animação e o clique
        const dockButton = new SimpleButton(dock)
        dockButton.pixelPerfect = true
        dockButton.callback = () => this.onRoomClick(800)
        dockButton.hoverCallback = dockHover.over
        dockButton.hoverOutCallback = dockHover.out
        new ShowHint(dock).text = 'dock_hint'

        // iceberg (sem quadro de hover)
        const bergButton = new SimpleButton(bergSprite)
        bergButton.pixelPerfect = true
        bergButton.callback = () => this.onRoomClick(805)
        new ShowHint(bergSprite).text = 'berg_hint'

        const closeBtn = new Button(closeButton)
        closeBtn.spriteName = 'grey-button'
        closeBtn.callback = () => this.close()
        closeBtn.activeFrame = true

        this.iglooMap = iglooMap
    }

    makeAnim(scene, key, end, frameRate) {
        const animKey = `map/${key}`

        if (!scene.anims.exists(animKey)) {
            const frames = []
            const pad = Phaser.Utils.String.Pad

            for (let i = 1; i <= end; i++) {
                const name = `${key}${pad(i, 4, '0', 1)}`
                if (scene.textures.getFrame('map', name)) frames.push({ key: 'map', frame: name })
            }

            scene.anims.create({ key: animKey, frames, frameRate, repeat: -1 })
        }

        return animKey
    }

    loopAnim(scene, obj, key, end, frameRate) {
        obj.play(this.makeAnim(scene, key, end, frameRate))
    }

    onRoomClick(id) {
        const room = this.crumbs.rooms[id]

        if (!room || this.world.room.key === room.key) {
            return
        }

        this.world.client.sendJoinRoom(id, room.key, room.x, room.y, 80)
    }
}
