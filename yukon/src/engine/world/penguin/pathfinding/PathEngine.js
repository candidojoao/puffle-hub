import { iglooSpawn } from '@engine/hubui/iglooPhysics' // puffle-hub

export default class PathEngine {

    static speed = 4

    // Valid screen region
    static minX = 30
    static maxX = 1490
    static minY = 30
    static maxY = 870

    /**
     * Sets a random position for spawning into a room, around the room's default spawn point.
     * If the generated position is blocked, then a different one will be tried up to 25 times.
     * If a correct position is unable to be generated then the room's default spawn point will be used.
     *
     * @param {object} penguin - Penguin object
     */
    static setStartPos(penguin) {
        // puffle-hub: (0,0) é o valor "sem posição" (join_igloo e salas sem spawn); nunca é aceito como ponto de nascimento.
        // Testado ANTES do clamp: clampX/clampY transformam (0,0) em (30,30), que numa sala sem física parecia válido.
        const unset = this.isUnset(penguin)

        penguin.x = this.clampX(penguin.x)
        penguin.y = this.clampY(penguin.y)

        if (!unset && !this.isBlocked(penguin)) return

        const room = this.getSpawn(penguin)

        for (let i = 0; i < 25; i++) {
            let random = this.getRandomPos(room.x, room.y, 80)

            if (!this.isBlocked(penguin, random.x, random.y)) {
                return penguin.setPos(random.x, random.y)
            }
        }

        penguin.setPos(room.x, room.y)
    }

    // puffle-hub: ponto de nascimento da sala. Iglus: x/y do crumb se existirem, senão o spawn do iglu desenhado por nós, senão o centro.
    static getSpawn(penguin) {
        const room = (penguin.room.isIgloo)
            ? penguin.crumbs.igloos[penguin.room.args.type]
            : penguin.crumbs.rooms[penguin.room.id]

        if (room && Number.isFinite(room.x) && Number.isFinite(room.y) && !(room.x === 0 && room.y === 0)) {
            return { x: room.x, y: room.y }
        }

        const own = penguin.room.isIgloo ? iglooSpawn(penguin.room.key.toLowerCase()) : null

        return own || { x: 760, y: 700 }
    }

    static isUnset(penguin) {
        return !Number.isFinite(penguin.x) || !Number.isFinite(penguin.y) || (penguin.x === 0 && penguin.y === 0)
    }

    /**
     * Returns a correct path and duration, used for a penguin movement tween.
     * This will also set the respective direction to the penguin object.
     *
     * @param {object} penguin - Penguin object
     * @param {object} target - Target position
     * @returns {object} Path
     */
    static getPath(penguin, target) {
        let pos = penguin.pos
        let safe = this.getSafeTarget(penguin, pos, target)
        let distance = Phaser.Math.Distance.BetweenPoints(pos, safe)

        if (distance > 10) {
            let duration = this.getFrameBasedDuration(distance, this.speed * 2)
            let angle = this.getAngle(pos, safe)

            penguin.direction = this.getDirection(angle)

            return {
                target: safe,
                duration: duration
            }
        }
    }

    /**
     * Returns the safe target position, ensuring it is not inside the block.
     * This will loop over the distance between the current position and the target position
     * until the position is inside the block, or the distance ends.
     *
     * @param {object} penguin - Penguin object
     * @param {object} pos - Current position
     * @param {object} target - Target position
     * @returns {object} Safe target
     */
    static getSafeTarget(penguin, pos, target) {
        target = this.clampPos(target)

        let distance = Math.round(Phaser.Math.Distance.BetweenPoints(pos, target))
        let moveX = (target.x - pos.x) / distance
        let moveY = (target.y - pos.y) / distance
        let safe = { ...pos }

        while (distance > 0) {
            if (this.isBlocked(penguin, safe.x + moveX, safe.y + moveY)) {
                break
            }

            safe.x += moveX
            safe.y += moveY
            distance--
        }

        safe.x = Math.round(safe.x)
        safe.y = Math.round(safe.y)

        return safe
    }

    static getFrameBasedDuration(distance, speed, fps = 24)  {
        const frames = distance / speed
        const seconds = frames / fps

        return seconds * 1000
    }

    static getAngle(pos, target) {
        let dx = target.x - pos.x
        let dy = target.y - pos.y
        let angle = Math.floor((Math.atan2(dy, dx) * (180 / Math.PI)) - 90)

        return (angle < 0) ? angle + 360 : angle
    }

    static getDirection(angle) {
        let direction = Math.round(angle / 45) + 1
        return (direction > 8) ? 1 : direction
    }

    static clampPos(pos) {
        pos.x = this.clampX(pos.x)
        pos.y = this.clampY(pos.y)

        return pos
    }

    static clampX(x) {
        let clamped = Math.max(this.minX, Math.min(x, this.maxX))
        return Math.round(clamped)
    }

    static clampY(y) {
        let clamped = Math.max(this.minY, Math.min(y, this.maxY))
        return Math.round(clamped)
    }

    static getRandomPos(x, y, range) {
        let randX = this.clampX(x + Phaser.Math.Between(-range, range))
        let randY = this.clampY(y + Phaser.Math.Between(-range, range))

        return { x: randX, y: randY }
    }

    static isBlocked(penguin, x = penguin.x, y = penguin.y) {
        if (!penguin.room.block) return false // puffle-hub: sala sem física

        return penguin.room.matter.containsPoint(penguin.room.block, x, y)
    }

}
