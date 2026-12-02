import BaseScene from '@scenes/base/BaseScene'

import Start from '@scenes/interface/menus/start/Start'
import Login from '@scenes/interface/menus/login/Login'
import PenguinSelect from '@scenes/interface/menus/login/penguin_select/PenguinSelect'
import PenguinLogin from '@scenes/interface/menus/login/penguin_login/PenguinLogin'
import Servers from '@scenes/interface/menus/servers/Servers'
import Main from '@scenes/interface/game/main/Main'
import IglooEdit from '@scenes/interface/game/iglooedit/IglooEdit'

import generateItemsToFrames from '@engine/world/penguin/frames/generateItemsToFrames'


export default class Preload extends BaseScene {

    preload() {
        this.load.cacheBuster = TIMESTAMP

        this.load.on('progress', this.onProgress, this)

        WebFont.load(this.crumbs.fonts)

        this.load.pack('preload', 'assets/media/preload/preload-pack.json')

        // puffle-hub (UI-16): pinguim-base do player card (arte local em assets/media/ph, fora do git); se faltar, vale o desenho em código
        // identidade do Puffle Hub (tela inicial): fundo e logo, versionados em assets/branding
        this.load.image('ph-start-bg', 'assets/branding/start-bg.jpg')
        this.load.image('ph-logo', 'assets/branding/logo.png')

        // ficha do puffle no formato do jogo atual (arte local fora do git; sem ela vale a ficha antiga)
        this.load.multiatlas('pufflecare', 'assets/media/interface/game/pufflecare/pufflecare.json', 'assets/media/interface/game/pufflecare')
        this.load.image('ph-doll-art-body', 'assets/media/ph/doll-body.png')
        this.load.image('ph-doll-art-front', 'assets/media/ph/doll-front.png')

        this.scene.add('Start', Start)
        this.scene.add('Login', Login)
        this.scene.add('PenguinSelect', PenguinSelect)
        this.scene.add('PenguinLogin', PenguinLogin)
        this.scene.add('Servers', Servers)
        this.scene.add('Main', Main)
        this.scene.add('IglooEdit', IglooEdit)
    }

    create() {
        // Set crumbs
        let crumbs = this.cache.json.get('crumbs')

        this.game.crumbs = {
            ...this.game.crumbs,
            ...crumbs
        }

        this.game.crumbs.itemsToFrames = generateItemsToFrames(crumbs.secret_frames)

        // Start
        this.interface.hideLoading()

        this.scene.start('InterfaceController')
        this.scene.start('MemoryManager')
        this.scene.start('Start')

        this.interface.bringToTop()
    }

    onProgress(progress) {
        this.interface.loading.progress.scaleX = progress
    }

}
