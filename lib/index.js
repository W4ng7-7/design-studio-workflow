// design-studio-workflow · DeepSeek Harness 插件（Host 半边）
// 把插件自带的 skills/<name>/SKILL.md 注册进 DSH 的 skill 目录（ctx.skills）：
// 模型可按 description 自动触发，用户也能手动调用。
// 本包不含前端半边，因此 package.json 里只声明 dsh.bundle，没有 dsh.client。
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SKILLS_DIR = join(ROOT, 'skills')
const PROVIDER = 'design-studio-workflow'
// 随包提供的 rank 排在用户自装 skill 之后：同名时优先用用户自己的那份
const RANK = 600
const INVOCATION = { modelInvocable: true, userInvocable: true }

// 极简 YAML frontmatter 解析：够用即可，支持 `key: value`、`key: >-` / `|` 折叠块和多行续写
function frontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!m) return null
  const attrs = {}
  const lines = m[1].split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const kv = lines[i].match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
    if (!kv) continue
    const key = kv[1]
    let value = kv[2].trim()
    if (/^[>|][+-]?$/.test(value)) {
      const fold = value.startsWith('>')
      const buf = []
      while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || lines[i + 1].trim() === '')) {
        i += 1
        buf.push(lines[i].trim())
      }
      value = fold ? buf.join(' ').replace(/\s+/g, ' ').trim() : buf.join('\n').trim()
    } else {
      while (i + 1 < lines.length && /^\s{2,}\S/.test(lines[i + 1])) {
        i += 1
        value += ' ' + lines[i].trim()
      }
      value = value.replace(/^(["'])([\s\S]*)\1$/, '$2')
    }
    attrs[key] = value
  }
  return { attrs, body: text.slice(m[0].length) }
}

function readSkills() {
  if (!existsSync(SKILLS_DIR)) return []
  return readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => {
      const dir = join(SKILLS_DIR, e.name)
      const file = join(dir, 'SKILL.md')
      if (!existsSync(file)) return null
      const fm = frontmatter(readFileSync(file, 'utf8'))
      if (!fm || !fm.attrs.name || !fm.attrs.description) return null
      return { dir, file, name: fm.attrs.name, description: fm.attrs.description, body: fm.body }
    })
    .filter(Boolean)
}

const candidate = (s) => ({
  name: s.name,
  description: s.description,
  path: s.file,
  invocation: INVOCATION,
  source: 'bundled',
  provider: PROVIDER,
  rank: RANK,
  locator: s.dir,
  resourceBase: { kind: 'directory', path: s.dir },
})

export const name = PROVIDER
export const inject = ['skills']

export function apply(ctx) {
  ctx.effect(() =>
    ctx.skills.registerProvider({
      name: PROVIDER,
      async list() {
        return readSkills().map(candidate)
      },
      async get(c) {
        const s = readSkills().find((x) => x.dir === c.locator && x.name === c.name)
        if (!s) return undefined
        const content = s.body.replaceAll('<SKILL_ROOT>', s.dir)
        const { rank, locator, ...summary } = candidate(s)
        return { ...summary, content }
      },
    }),
  )
}
