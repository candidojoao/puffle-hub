#!/usr/bin/env node
// TUI falso do Codex: lê o argumento `-c notify=[...]` de verdade (TOML/JSON), imprime o que recebe no
// terminal e, no fim de cada turno, executa o programa notify com o JSON do evento como ÚLTIMO argumento.
import { execFile } from 'node:child_process'

const argv = process.argv.slice(2)
const cfg = Object.fromEntries(argv.flatMap((a, i) => a === '-c' ? [[argv[i + 1].split('=')[0], argv[i + 1].slice(argv[i + 1].indexOf('=') + 1)]] : []))
const notify = JSON.parse(cfg.notify)
let n = 0
const out = s => process.stdout.write(s)

out(`fake-codex pronto | notify=${cfg.notify} | mcp=${cfg['mcp_servers.puffle-hub.url'] ?? '-'} | HUB_SECRET=${process.env.HUB_SECRET ? 'VAZOU' : 'ausente'} | HUB_MCP_TOKEN=${process.env.HUB_MCP_TOKEN ? 'presente' : 'ausente'}\r\n`)

let buf = ''
let chain = Promise.resolve()
async function handle(raw) {
    const text = raw.replace(/\x1b\[20[01]~/g, '')
    out(`\r\n> ${text}\r\n`)
    await new Promise(r => setTimeout(r, 100))
    const answer = `codex eco: ${text}`
    out(`• ${answer}\r\n`)
    const event = JSON.stringify({ type: 'agent-turn-complete', 'turn-id': `t${++n}`, 'last-assistant-message': answer })
    await new Promise(resolve => execFile(notify[0], [...notify.slice(1), event], { env: process.env }, () => resolve()))
}

process.stdin.setRawMode?.(true)
process.stdin.on('data', chunk => {
    buf += chunk.toString('utf8')
    let i
    while ((i = buf.indexOf('\r')) >= 0) {
        const line = buf.slice(0, i)
        buf = buf.slice(i + 1)
        chain = chain.then(() => handle(line))
    }
})
