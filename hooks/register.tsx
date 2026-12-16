import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Draft } from '../types'
import { CATALOG } from './catalog'
import { TABLE } from './table'

// The built-in buddy rolls its look from (account id + season salt). This mod
// hands the buddy plugin, and only it, a stand-in account id that rolls the
// species asked for, so every frame and animation it draws is that species' own.
// Its hatch record stays filed under the real id on disk.

const BUDDY = 'cc-plugin-buddy'
const SALT = 'friend-2026-1201-11294'
const SEARCH_LIMIT = 3_000_000
// A press hook must answer within 10 s; keep the search well inside that.
const SEARCH_MS = 5_000
const PANE = 'buddy-skin'
const ANY = '*'

const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const
type Rarity = (typeof RARITIES)[number]
const WEIGHTS: Record<Rarity, number> = { common: 60, uncommon: 25, rare: 10, epic: 4, legendary: 1 }
const FLOOR: Record<Rarity, number> = { common: 5, uncommon: 15, rare: 25, epic: 35, legendary: 50 }
const RARITY_ZH: Record<Rarity, string> = {
  common: '普通',
  uncommon: '少见',
  rare: '稀有',
  epic: '史诗',
  legendary: '传说',
}
const STATS = ['debugging', 'patience', 'chaos', 'wisdom', 'snark'] as const
const HAT_ORDER = ['none', 'earmuffs', 'ushanka', 'icecrown', 'snowcap', 'goggles', 'cocoa', 'tinypenguin']

const SPECIES = CATALOG.species as unknown as readonly string[]
const EYES = CATALOG.eyes as unknown as readonly string[]
const ZH = CATALOG.zh as unknown as Record<string, string>
const BODIES = CATALOG.bodies as unknown as Record<string, readonly (readonly string[])[]>

type Roll = {
  rarity: Rarity
  species: string
  eye: string
  hat: string
  shiny: boolean
  stats: number[]
}
type Target = {
  species: string
  rarity: Rarity | null
  shiny: boolean
  eye: string | null
  hat: string | null
}
type Choice = { fakeId: string; roll: Roll }

const DEFAULT_DRAFT: Draft = { species: 'snowy owl', rarity: ANY, shiny: 'no', eye: ANY, hat: ANY }

const draft = atom({ plugin: 'buddy-skin', key: 'draft' } as const, DEFAULT_DRAFT)
const status = atom({ plugin: 'buddy-skin', key: 'status' } as const, '')
const current = atom({ plugin: 'buddy-skin', key: 'current' } as const, '')

let realId: string | null = null
let choice: Choice | null = null
let isLoaded = false
// Stand-in ids handed out before, beyond the precomputed ones (search's finds).
const usedFakes = new Set<string>()
let tableFakes: Set<string> | null = null

// Takes in what an earlier session saved. At startup the buddy may ask for the
// account before session.start has run, so the hooks call this too.
function applySaved(savedReal: unknown, savedChoice: unknown, savedFakes: unknown): void {
  isLoaded = true
  try {
    if (typeof savedFakes === 'string') {
      for (const id of JSON.parse(savedFakes) as unknown[]) {
        if (typeof id === 'string') {
          usedFakes.add(id)
        }
      }
    }
    if (typeof savedChoice === 'string') {
      choice = JSON.parse(savedChoice) as Choice | null
      if (choice !== null) {
        usedFakes.add(choice.fakeId)
      }
    }
    if (typeof savedReal === 'string' && realId === null && !isFake(savedReal)) {
      realId = savedReal
    }
  } catch {
    // A broken saved value means no choice.
  }
}

// Whether an id is one of ours: every precomputed stand-in, and any handed out.
function isFake(id: string): boolean {
  if (usedFakes.has(id)) {
    return true
  }
  if (tableFakes === null) {
    tableFakes = new Set()
    for (const index of TABLE) {
      if (index >= 0) {
        tableFakes.add(candidate(index))
      }
    }
  }
  return tableFakes.has(id)
}

function fnv1a(text: string): number {
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(rng: () => number, values: readonly T[]): T {
  return values[Math.floor(rng() * values.length)] as T
}

// The same draws, in the same order, as the buddy's own winter roll.
function roll(id: string): Roll {
  const rng = mulberry32(fnv1a(id + SALT))
  let left = rng() * 100
  let rarity: Rarity = 'common'
  for (const name of RARITIES) {
    left -= WEIGHTS[name]
    if (left < 0) {
      rarity = name
      break
    }
  }
  const species = pick(rng, SPECIES)
  const eye = pick(rng, EYES)
  const hat = rarity === 'common' ? 'none' : pick(rng, HAT_ORDER)
  const shiny = rng() < 0.01
  const floor = FLOOR[rarity]
  const peak = pick(rng, STATS)
  let dump = pick(rng, STATS)
  while (dump === peak) {
    dump = pick(rng, STATS)
  }
  const stats = STATS.map(name =>
    name === peak
      ? Math.min(100, floor + 50 + Math.floor(rng() * 30))
      : name === dump
        ? Math.max(1, floor - 10 + Math.floor(rng() * 15))
        : floor + Math.floor(rng() * 40),
  )
  return { rarity, species, eye, hat, shiny, stats }
}

// A well-formed v4-style id, the same for the same index.
function candidate(index: number): string {
  const rng = mulberry32(fnv1a(`buddy-skin:${index}`))
  let hex = ''
  while (hex.length < 32) {
    hex += Math.floor(rng() * 4294967296).toString(16).padStart(8, '0')
  }
  const variant = '89ab'[parseInt(hex[16] ?? '0', 16) & 3]
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

function matches(got: Roll, want: Target): boolean {
  return (
    got.species === want.species &&
    (want.rarity === null || got.rarity === want.rarity) &&
    got.shiny === want.shiny &&
    (want.eye === null || got.eye === want.eye) &&
    (want.hat === null || got.hat === want.hat)
  )
}

// The precomputed candidate indices of every combination the target allows.
function slotsFor(want: Target): number[] {
  const si = SPECIES.indexOf(want.species)
  const out: number[] = []
  if (si < 0) {
    return out
  }
  for (let ri = 0; ri < RARITIES.length; ri += 1) {
    if (want.rarity !== null && RARITIES[ri] !== want.rarity) {
      continue
    }
    const sh = want.shiny ? 1 : 0
    for (let ei = 0; ei < EYES.length; ei += 1) {
      if (want.eye !== null && EYES[ei] !== want.eye) {
        continue
      }
      for (let hi = 0; hi < HAT_ORDER.length; hi += 1) {
        if (want.hat !== null && HAT_ORDER[hi] !== want.hat) {
          continue
        }
        const index = TABLE[(((si * RARITIES.length + ri) * 2 + sh) * EYES.length + ei) * HAT_ORDER.length + hi]
        if (index !== undefined && index >= 0) {
          out.push(index)
        }
      }
    }
  }
  return out
}

// Instant: one of the precomputed ids at random, checked by rolling it again.
function lookup(want: Target): Choice | null {
  const indices = slotsFor(want)
  for (let tries = 0; tries < 8 && indices.length > 0; tries += 1) {
    const id = candidate(indices[Math.floor(Math.random() * indices.length)] as number)
    const got = roll(id)
    if (matches(got, want)) {
      return { fakeId: id, roll: got }
    }
  }
  return null
}

function search(want: Target): Choice | null {
  const deadline = Date.now() + SEARCH_MS
  // A fresh stretch of ids each time, so pressing again searches further.
  const start = Math.floor(Math.random() * 2 ** 40)
  for (let i = 0; i < SEARCH_LIMIT; i += 1) {
    const id = candidate(start + i)
    const got = roll(id)
    if (matches(got, want)) {
      return { fakeId: id, roll: got }
    }
    if ((i & 4095) === 0 && Date.now() > deadline) {
      return null
    }
  }
  return null
}

function find(want: Target): Choice | null {
  return lookup(want) ?? search(want)
}

function isBuddyFile(path: string): 'config' | 'collection' | null {
  const p = path.replace(/\\/g, '/').toLowerCase()
  if (p.endsWith('/.claude.json')) {
    return 'config'
  }
  if (p.endsWith('/cc-plugin-buddy/buddies.json')) {
    return 'collection'
  }
  return null
}

type Base64Bytes = Uint8Array & { toBase64(): string }
const Bytes = Uint8Array as unknown as { fromBase64(text: string): Base64Bytes }

// Same-length ASCII swap, so sizes and byte ranges stay as they were.
function swapBytes(base64: string, from: string, to: string): string {
  const bytes = Bytes.fromBase64(base64)
  const a = Array.from(from, ch => ch.charCodeAt(0))
  const b = Array.from(to, ch => ch.charCodeAt(0))
  for (let i = 0; i + a.length <= bytes.length; i += 1) {
    let hit = true
    for (let j = 0; j < a.length; j += 1) {
      if (bytes[i + j] !== a[j]) {
        hit = false
        break
      }
    }
    if (hit) {
      for (let j = 0; j < b.length; j += 1) {
        bytes[i + j] = b[j] as number
      }
      i += a.length - 1
    }
  }
  return bytes.toBase64()
}

type Json = Record<string, unknown>
type Collection = Json & { accounts: Record<string, unknown> }

function isJson(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseCollection(text: string): Collection | null {
  try {
    const parsed: unknown = JSON.parse(text)
    return isJson(parsed) && isJson(parsed.accounts) ? (parsed as Collection) : null
  } catch {
    return null
  }
}

// The one account in the collection that is not a stand-in.
function idFromCollection(text: string): string | null {
  const parsed = parseCollection(text)
  const ids = Object.keys(parsed?.accounts ?? {}).filter(id => !isFake(id))
  return ids.length === 1 ? (ids[0] ?? null) : null
}

// What the buddy reads: the real account's record under the stand-in id, and no
// other stand-in's record, so two entries can never share the id it looks up.
function collectionForBuddy(text: string, real: string, fake: string): string | null {
  const parsed = parseCollection(text)
  if (parsed === null) {
    return null
  }
  const accounts: Record<string, unknown> = {}
  for (const [id, record] of Object.entries(parsed.accounts)) {
    if (id !== real && !isFake(id)) {
      accounts[id] = record
    }
  }
  if (parsed.accounts[real] !== undefined) {
    accounts[fake] = parsed.accounts[real]
  }
  return JSON.stringify({ ...parsed, accounts })
}

// A hatch is never lost: those on disk stay, whatever the buddy wrote.
function mergeRecord(onDisk: unknown, written: unknown): unknown {
  if (!isJson(written)) {
    return onDisk
  }
  if (!isJson(onDisk)) {
    return written
  }
  const out: Json = {
    ...onDisk,
    ...written,
    hatches: { ...(isJson(onDisk.hatches) ? onDisk.hatches : {}), ...(isJson(written.hatches) ? written.hatches : {}) },
  }
  if (written.active === undefined && onDisk.active !== undefined) {
    out.active = onDisk.active
  }
  // Seeded from the account id: the real account's stays.
  if (onDisk.april !== undefined) {
    out.april = onDisk.april
  }
  return out
}

// What goes to disk: every record the buddy filed under a stand-in, the current
// one first, goes back under the real id, merged with what the disk holds.
function collectionForDisk(text: string, disk: string | null, real: string, fake: string | null): string | null {
  const parsed = parseCollection(text)
  if (parsed === null) {
    return null
  }
  const accounts: Record<string, unknown> = {}
  let mine: unknown
  for (const [id, record] of Object.entries(parsed.accounts)) {
    if (id === fake) {
      mine = record
    } else if (id === real || isFake(id)) {
      mine ??= record
    } else {
      accounts[id] = record
    }
  }
  const onDisk = disk === null ? undefined : parseCollection(disk)?.accounts[real]
  const merged = mergeRecord(onDisk, mine)
  if (merged !== undefined) {
    accounts[real] = merged
  }
  return JSON.stringify({ ...parsed, accounts })
}

function targetOf(d: Draft): Target | string {
  if (!SPECIES.includes(d.species)) {
    return `没有这个物种：${d.species}`
  }
  const rarity = d.rarity === ANY ? null : (RARITIES.find(name => name === d.rarity) ?? null)
  const hat = d.hat === ANY ? null : d.hat
  if (hat !== null && hat !== 'none' && rarity === 'common') {
    return '普通稀有度不戴帽子：换个稀有度，或者帽子选“任意”'
  }
  return { species: d.species, rarity, shiny: d.shiny === 'yes', eye: d.eye === ANY ? null : d.eye, hat }
}

function parseWords(words: string): Draft | string {
  let rest = words.trim()
  let species: string | undefined
  const lower = rest.toLowerCase()
  const byName = [...SPECIES]
    .sort((x, y) => y.length - x.length)
    .find(name => lower === name || lower.startsWith(name + ' '))
  if (byName !== undefined) {
    species = byName
    rest = rest.slice(byName.length)
  } else {
    const [first = '', ...others] = rest.split(/\s+/)
    const index = Number(first)
    species =
      Number.isInteger(index) && index >= 1 && index <= SPECIES.length
        ? SPECIES[index - 1]
        : SPECIES.find(name => ZH[name] === first)
    rest = others.join(' ')
  }
  if (species === undefined) {
    return `没认出物种：${words}`
  }
  const d: Draft = { ...DEFAULT_DRAFT, species }
  const tokens = rest.split(/\s+/).filter(Boolean)
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i] as string
    const rarity = RARITIES.find(name => name === token.toLowerCase() || RARITY_ZH[name] === token)
    if (rarity !== undefined) {
      d.rarity = rarity
    } else if (token === 'shiny' || token === '闪光') {
      d.shiny = 'yes'
    } else if (token === 'eye' || token === '眼睛') {
      const eye = tokens[++i]
      if (eye === undefined || !EYES.includes(eye)) {
        return `眼睛只能是：${EYES.join(' ')}`
      }
      d.eye = eye
    } else if (token === 'hat' || token === '帽子') {
      const hat = tokens[++i]
      if (hat === undefined || !HAT_ORDER.includes(hat)) {
        return `帽子只能是：${HAT_ORDER.join(' ')}`
      }
      d.hat = hat
    } else {
      return `看不懂：${token}`
    }
  }
  return d
}

type Option = { value: string; label: string }

function chunks<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) {
    out.push(list.slice(i, i + size))
  }
  return out
}

function artOf(species: string, eye: string): string[] {
  const frames = BODIES[species]?.[0] ?? []
  return frames.slice(1).map(row => row.split('{E}').join(eye))
}

function summary(got: Roll): string {
  return `${ZH[got.species] ?? got.species}（${RARITY_ZH[got.rarity]}，眼睛 ${got.eye}，帽子 ${got.hat}${got.shiny ? '，闪光' : ''}）`
}

function describe(got: Roll): string {
  const stats = STATS.map((name, i) => `${name} ${got.stats[i]}`).join(' / ')
  return [summary(got), `属性：${stats}`, ...artOf(got.species, got.eye).map(row => '  ' + row)].join('\n')
}

const currentLine = (): string =>
  choice === null ? '当前：你账号本来的那只' : `当前：${summary(choice.roll)}`

const AFTER = '宠物马上会换过来，名字和性格也会跟着变。'

const STATUS = 'status'
// Running a command takes the session busy and back to idle, which is when the
// buddy reads the account again: the pane's buttons run this one to show the
// change at once. A command of its own, since a command a hook runs skips that
// hook, and the pane belongs to the /buddy-skin hook that opened it.
const REFRESH = 'buddy-skin-status'

const HELP = [
  '不带参数运行会打开选择面板。也可以直接写：',
  '  /buddy-skin <编号|英文名|中文名> [普通|少见|稀有|史诗|传说] [闪光] [eye <眼睛>] [hat <帽子>]',
  '  /buddy-skin off      恢复你账号本来的那只',
  '  /buddy-skin status   看看现在是哪只',
].join('\n')

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'buddy-skin',
      description: '换 /buddy 宠物的物种（原生外观和动画），可挑稀有度、闪光、眼睛、帽子',
      argumentHint: '[物种 稀有度 闪光…，留空打开面板]',
    })
    await $.command.register({ name: REFRESH, description: '看看 buddy-skin 现在是哪只', isHidden: true })
    try {
      if (!isLoaded) {
        applySaved(await $.store.get('realId'), await $.store.get('choice'), await $.store.get('fakes'))
      }
    } catch {
      // A broken saved value means no choice.
    }
    await update($, current, () => currentLine())
    return next(e)
  })

  on('command.run', { command: REFRESH }, async () => ({ text: currentLine() }))

  on('command.run', { command: 'buddy-skin' }, async ($, e) => {
    const words = e.args.trim()
    if (words === '') {
      await update($, status, () => '')
      await $.ui.open({ id: PANE, title: 'buddy 换物种', focus: true, closeOnEscape: true, placement: 'full' })
      return { text: '已打开 buddy 换物种面板（Esc 关闭）。' }
    }
    if (words === 'help') {
      return { text: HELP }
    }
    if (words === STATUS) {
      return { text: currentLine() }
    }
    if (words === 'off') {
      choice = null
      await $.store.set('choice', JSON.stringify(null))
      await update($, current, () => currentLine())
      return { text: '已恢复你账号本来的那只。' + AFTER }
    }
    const parsed = parseWords(words)
    const want = typeof parsed === 'string' ? parsed : targetOf(parsed)
    if (typeof want === 'string') {
      return { text: `${want}\n\n${HELP}` }
    }
    const found = find(want)
    if (found === null) {
      return { text: '没找到这个组合，换一个条件再试。' }
    }
    choice = found
    usedFakes.add(found.fakeId)
    await $.store.set('fakes', JSON.stringify([...usedFakes]))
    await $.store.set('choice', JSON.stringify(found))
    await update($, current, () => currentLine())
    return { text: `已选：${describe(found.roll)}\n\n${AFTER}` }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const d = await read($, draft)
    const now = await read($, current)
    const message = await read($, status)
    const art = artOf(d.species, d.eye === ANY ? '°' : d.eye)
    const want = targetOf(d)
    const odds =
      typeof want === 'string'
        ? want
        : `符合条件的组合有 ${slotsFor(want).length} 种；按「应用」随机挑一只，不满意可以再按。`

    const row = (field: keyof Draft, title: string, options: readonly Option[]) => (
      <Box gap="sm">
        <Text dimColor>{title}</Text>
        {options.map(option => {
          const isOn = d[field] === option.value
          return (
            <Button
              key={`${field}:${option.value}`}
              label={isOn ? `● ${option.label}` : option.label}
              variant={isOn ? 'primary' : 'secondary'}
              onPress={() => update($, draft, x => ({ ...x, [field]: option.value }))}
            />
          )
        })}
      </Box>
    )

    return (
      <Box flexDirection="column" gap="sm">
        <Text dimColor>{now}</Text>
        <Text dimColor>鼠标直接点选；键盘用 Tab 或方向键移动、Enter 按下。选好后按「应用」，Esc 关闭。</Text>
        <Text dimColor>物种</Text>
        {chunks(SPECIES, 7).map(group => (
          <Box gap="sm">
            {group.map(name => {
              const isOn = d.species === name
              return (
                <Button
                  key={`species:${name}`}
                  label={isOn ? `● ${ZH[name]}` : (ZH[name] ?? name)}
                  variant={isOn ? 'primary' : 'secondary'}
                  onPress={() => update($, draft, x => ({ ...x, species: name }))}
                />
              )
            })}
          </Box>
        ))}
        {row('rarity', '稀有度', [
          { value: ANY, label: '任意' },
          ...RARITIES.map(name => ({ value: name, label: RARITY_ZH[name] })),
        ])}
        {row('shiny', '闪光  ', [
          { value: 'no', label: '不闪光' },
          { value: 'yes', label: '闪光' },
        ])}
        {row('eye', '眼睛  ', [{ value: ANY, label: '任意' }, ...EYES.map(eye => ({ value: eye, label: eye }))])}
        {row('hat', '帽子  ', [{ value: ANY, label: '任意' }, ...HAT_ORDER.map(hat => ({ value: hat, label: hat }))])}
        <Box mono flexDirection="column">
          {art.map(line => (
            <Text>{line}</Text>
          ))}
        </Box>
        <Text dimColor>{odds}</Text>
        <Box gap="sm">
          <Button
            key="apply"
            label="应用"
            variant="primary"
            onPress={async () => {
              const target = targetOf(await read($, draft))
              if (typeof target === 'string') {
                await update($, status, () => target)
                return
              }
              const found = find(target)
              if (found === null) {
                await update($, status, () => '没找到这个组合，换一个条件再试。')
                return
              }
              choice = found
              usedFakes.add(found.fakeId)
              await $.store.set('fakes', JSON.stringify([...usedFakes]))
              await $.store.set('choice', JSON.stringify(found))
              await update($, current, () => currentLine())
              await update($, status, () => `已选：${summary(found.roll)}。${AFTER}`)
              // Queued until the session is idle, so not awaited here.
              $.command.run({ command: REFRESH }).catch(() => undefined)
            }}
          />
          <Button
            key="off"
            label="恢复原样"
            onPress={async () => {
              choice = null
              await $.store.set('choice', JSON.stringify(null))
              await update($, current, () => currentLine())
              await update($, status, () => `已恢复你账号本来的那只。${AFTER}`)
              $.command.run({ command: REFRESH }).catch(() => undefined)
            }}
          />
        </Box>
        {message !== '' && <Text>{message}</Text>}
      </Box>
    )
  })

  // The buddy's own identity read: hand it the stand-in id.
  on('session.identity', async ($, e, next) => {
    const answer = await next(e)
    if (next.origin.plugin !== BUDDY || answer.deny !== undefined) {
      return answer
    }
    try {
      if (!isLoaded) {
        applySaved(await $.store.get('realId'), await $.store.get('choice'), await $.store.get('fakes'))
      }
      const id = answer.value.accountId
      // A stand-in is never taken for the real account, even one another
      // copy of this mod handed out.
      if (typeof id === 'string' && id !== realId && !isFake(id)) {
        realId = id
        await $.store.set('realId', id)
      }
      return choice !== null && typeof id === 'string'
        ? { value: { ...answer.value, accountId: choice.fakeId } }
        : answer
    } catch {
      return answer
    }
  })

  // The buddy's reads of the login record and its hatch collection.
  on('fs.read', async ($, e, next) => {
    const answer = await next(e)
    const kind = isBuddyFile(e.path)
    if (next.origin.plugin !== BUDDY || kind === null || answer.deny !== undefined) {
      return answer
    }
    try {
      if (!isLoaded) {
        applySaved(await $.store.get('realId'), await $.store.get('choice'), await $.store.get('fakes'))
      }
      const got = answer.value
      if (realId === null && kind === 'collection' && typeof got === 'string') {
        realId = idFromCollection(got)
      }
      if (choice === null || realId === null) {
        return answer
      }
      if (typeof got === 'string') {
        if (kind === 'collection') {
          return { value: collectionForBuddy(got, realId, choice.fakeId) ?? got.split(realId).join(choice.fakeId) }
        }
        return { value: got.split(realId).join(choice.fakeId) }
      }
      return { value: { ...got, base64: swapBytes(got.base64, realId, choice.fakeId) } }
    } catch {
      return answer
    }
  })

  // The buddy saving its hatch collection: file it under the real id, its
  // hatches kept. Also with no stand-in in use, so one written earlier under a
  // stand-in is folded back.
  on('fs.write', async ($, e, next) => {
    if (next.origin.plugin !== BUDDY || isBuddyFile(e.path) !== 'collection' || typeof e.text !== 'string') {
      return next(e)
    }
    try {
      if (!isLoaded) {
        applySaved(await $.store.get('realId'), await $.store.get('choice'), await $.store.get('fakes'))
      }
      if (realId === null) {
        return next(e)
      }
      let disk: string | null = null
      try {
        disk = await $.fs.read(e.path)
      } catch {
        // No file yet: nothing to keep.
      }
      const text = collectionForDisk(e.text, disk, realId, choice?.fakeId ?? null)
      if (text !== null) {
        return next({ ...e, text })
      }
      return choice === null ? next(e) : next({ ...e, text: e.text.split(choice.fakeId).join(realId) })
    } catch {
      return next(e)
    }
  })
}
