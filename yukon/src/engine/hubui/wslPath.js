// puffle-hub: o Hub roda dentro do WSL e só entende caminhos Linux. Quem cola um caminho copiado do Windows (Explorer) recebe a conversão:
//   \\wsl.localhost\Ubuntu-24.04\home\usuario\projeto  ->  /home/usuario/projeto
//   \\wsl$\Ubuntu\home\usuario\projeto                 ->  /home/usuario/projeto
//   C:\Users\usuario\projeto                           ->  /mnt/c/Users/usuario/projeto
export function toLinuxPath(input) {
    let p = String(input || '').trim().replace(/^["']|["']$/g, '')

    let m = p.match(/^\\\\wsl(?:\.localhost|\$)\\[^\\]+\\?(.*)$/i)
    if (m) return '/' + m[1].replace(/\\/g, '/')

    m = p.match(/^([a-zA-Z]):[\\/]?(.*)$/)
    if (m) return `/mnt/${m[1].toLowerCase()}/` + m[2].replace(/\\/g, '/')

    return p
}

export const isLinuxAbsolute = p => typeof p === 'string' && p.startsWith('/') && !p.includes('\0')
