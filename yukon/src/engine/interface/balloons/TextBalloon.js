import Balloon from './Balloon'


const width = 256
const paddingX = 28
const paddingY = 16
const textWidth = width - paddingX
const minBalloon = 128

export default class TextBalloon extends Balloon {

    constructor(penguin) {
        super(penguin)

        this.textStyle = {
            fontFamily: 'Burbank Small',
            fontSize: 24,
            color: '#000000',
            align: 'center',
            fixedWidth: textWidth,
            wordWrap: { width: textWidth, useAdvancedWrap: true },
            lineSpacing: -5
        }

        this.text = this.addText()

        this.textParts = []

        this.addBalloon(width, this.text.height + paddingY)
        this.addPointer(width, 'balloon-text')
        this.add(this.text)
    }

    get isDone() {
        return !this.textParts.length
    }

    show(text) {
        // Split with delimeter for multi part message
        this.textParts = text.split('|')

        this.setText()
    }

    addText() {
        let textSprite = this.scene.add.text(0, 0, '', this.textStyle)

        textSprite.setOrigin(0.5, 1)

        return textSprite
    }

    setText() {
        const nextMessage = this.textParts.shift()

        // puffle-hub: a largura do balão acompanha a mensagem (entre o mínimo e 256), em vez de ficar sempre em 256
        const fitted = this.fitWidth(nextMessage)
        this.text.setFixedSize(fitted - paddingX, 0)
        this.text.setWordWrapWidth(fitted - paddingX, true)
        this.timerConfig.delay = Math.max(4500, Math.min(9000, 2200 + nextMessage.length * 55)) // puffle-hub: tempo de leitura por parte
        this.text.text = nextMessage
        this.resizeBalloon(fitted, this.text.height + paddingY)
        if (this.pointer) this.pointer.resize(fitted, 40)

        super.show()
    }

    /** Largura do balão para esta mensagem: texto numa linha (medido) + margens, limitada a [minBalloon, width]. */
    fitWidth(message) {
        const probe = this.scene.add.text(0, 0, message, {
            fontFamily: this.textStyle.fontFamily, fontSize: this.textStyle.fontSize, lineSpacing: this.textStyle.lineSpacing
        })
        const natural = probe.width
        probe.destroy()

        return Math.round(Math.max(minBalloon, Math.min(width, natural + paddingX + 8)))
    }

    onTimerComplete() {
        if (!this.isDone) {
            this.setText()
        } else {
            super.onTimerComplete()
        }
    }

}
