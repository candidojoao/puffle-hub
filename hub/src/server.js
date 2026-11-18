import { config, assertConfig } from './config.js'
import { createHub } from './app.js'

assertConfig()
const hub = createHub()
await hub.listen()
console.log(`[hub] escutando em http://${config.host}:${config.port} (somente loopback)`)

let closing = false
async function shutdown() {
    if (closing) return
    closing = true
    await hub.close()
    process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
