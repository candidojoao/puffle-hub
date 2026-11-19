#!/usr/bin/env node
// CLI falso que imita o Claude Code interativo para testar o pipeline D1 de ponta a ponta:
// lê o pty (bracketed paste + Enter), dispara os hooks REAIS (hooks/claude-hook.mjs) com o mesmo JSON
// do Claude (SessionStart, UserPromptSubmit com prompt_id, Stop com last_assistant_message) e, se for
// pedido, chama a ferramenta MCP do Hub como cliente MCP de verdade.
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const hookScript = fileURLToPath(new URL('../../hooks/claude-hook.mjs', import.meta.url))
const argv = process.argv.slice(2)
const mcpFile = argv[argv.indexOf('--mcp-config') + 1]
let n = 0

function hook(event, payload = {}) {
    return new Promise(resolve => {
        const child = execFile(process.execPath, [hookScript], { env: process.env }, () => resolve())
        child.stdin.end(JSON.stringify({ hook_event_name: event, session_id: 'fake', ...payload }))
    })
}

async function mcpCall(name, args) {
    const { mcpServers } = JSON.parse(readFileSync(mcpFile, 'utf8'))
    const { url, headers } = mcpServers['puffle-hub']
    const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })
    })
    return (await r.json()).result
}

const out = s => process.stdout.write(s)
out(`fake-claude pronto | HUB_SECRET=${process.env.HUB_SECRET ? 'VAZOU' : 'ausente'} | args=${argv.join(' ')}\r\n`)
if (!process.env.FAKE_NO_READY) setTimeout(() => hook('SessionStart', { source: 'startup' }), 300)

let buf = ''
let chain = Promise.resolve()

async function handle(raw) {
    const pasted = raw.includes('\x1b[200~')
    const text = raw.replace(/\x1b\[20[01]~/g, '')
    const prompt_id = `fake-${++n}`
    await hook('UserPromptSubmit', { prompt_id, prompt: text })
    out(`\r\n> ${pasted ? '[paste] ' : '[digitado] '}${text}\r\n`)
    const slow = /@@lento:(\d+)/.exec(text)
    await new Promise(r => setTimeout(r, slow ? Number(slow[1]) : Number(process.env.FAKE_WORK_MS || 150)))
    let answer = `eco: ${text}`
    const m = /@@delegar:(\w+):(.+)/s.exec(text)
    if (m) {
        const result = await mcpCall('enviar_para_bot', { nome: m[1], mensagem: m[2] })
        answer = `${m[1]} respondeu: ${result.content[0].text}`
        out(`● ferramenta MCP retornou: ${result.content[0].text}\r\n`)
    }
    out(`● ${answer}\r\n`)
    await hook('Stop', { prompt_id, last_assistant_message: answer })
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
