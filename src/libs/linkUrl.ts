// 只给可辨认的域名补协议，避免把相对路径、邮箱或其他协议解释为网站。
export const normalizeLinkUrl = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  const input = value.trim()
  if (!input || /[\u0000-\u001f\u007f\\]/.test(input)) return null

  const explicit = /^https?:\/\//i.test(input)
  const authority = (explicit ? input.replace(/^https?:\/\//i, '') : input).split(/[/?#]/, 1)[0]
  if (!authority || /\s/.test(authority)) return null
  if (!explicit && !/^[^:@%]+(?::\d+)?$/.test(authority)) return null

  const url = explicit ? input : `https://${input}`
  try {
    const { hostname } = new URL(url)
    if (!hostname || hostname === '.' || hostname.startsWith('.') || hostname.includes('..')) return null
    if (!explicit) {
      const labels = hostname.replace(/\.$/, '').split('.')
      if (labels.length < 2 || hostname.length > 254 || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) {
        return null
      }
      // URL 会将纯数字等输入转换成 IPv4 地址，不能据此推断用户输入的是域名。
      if (/^\d+$/.test(labels[labels.length - 1])) return null
    }
    return url
  } catch {
    return null
  }
}
