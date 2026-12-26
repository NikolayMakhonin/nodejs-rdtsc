// @ai ChatGPT
// TODO: use pool from @flemist/simple-utils to limit concurrent fetches
// TODO: extract to separate CLI module

import * as fs from 'fs'
import * as path from 'path'
// import { pool } from '@flemist/simple-utils'

type Options = {
  maxAgeDays: number
  updateAll: boolean
}

type PackageJson = {
  dependencies?: null | Record<string, string>
  devDependencies?: null | Record<string, string>
  peerDependencies?: null | Record<string, string>
  optionalDependencies?: null | Record<string, string>
  [key: string]: unknown
}

type NpmMetadata = {
  time: Record<string, string>
}

type FixedDependencies = Record<string, string>

const PACKAGE_JSON_PATH: string = path.join(process.cwd(), 'package.json')
const WORKSPACE_PATH: string = path.join(process.cwd(), 'pnpm-workspace.yaml')

function parseArguments(): Options {
  const [daysArgument, flag] = process.argv.slice(2)
  const maxAgeDays = daysArgument == null ? 365 : Number(daysArgument)
  if (!(Number.isFinite(maxAgeDays) && maxAgeDays >= 0)) {
    throw new Error(
      `[dep-fix][parseArguments] the number of days (${daysArgument}) must be a number of 0 or more`,
    )
  }
  if (flag != null && flag !== 'all') {
    throw new Error(
      `[dep-fix][parseArguments] the second argument (${flag}) can be exclusively all`,
    )
  }
  const updateAll = flag === 'all'
  console.log(
    `[dep-fix][parseArguments] options of the run; maxAgeDays: ${maxAgeDays}; updateAll: ${updateAll}`,
  )
  return { maxAgeDays, updateAll }
}

async function readJson(filePath: string): Promise<PackageJson> {
  const text = await fs.promises.readFile(filePath, 'utf8')
  return JSON.parse(text) as PackageJson
}

async function writeJson(filePath: string, data: PackageJson): Promise<void> {
  const text = JSON.stringify(data, null, 2) + '\n'
  await fs.promises.writeFile(filePath, text)
}

async function fetchMetadata(name: string): Promise<NpmMetadata> {
  const response = await fetch(`https://registry.npmjs.org/${name}`)
  if (!response.ok) {
    throw new Error(
      `[dep-fix][fetchMetadata] the registry returned status ${response.status} ${response.statusText}` +
        ` for package (${name})`,
    )
  }
  return (await response.json()) as NpmMetadata
}

function isOlderThan(date: string, days: number): boolean {
  return new Date(date).getTime() < Date.now() - days * 86_400_000
}

function isStableVersion(version: string): boolean {
  // A pre-release has a part after a dash, such as 1.0.0-beta.1
  return !version.includes('-')
}

function latestOlderThan(metadata: NpmMetadata, days: number): null | string {
  let latest: null | string = null
  const versions = Object.keys(metadata.time)
  for (let i = 0, len = versions.length; i < len; i++) {
    const version = versions[i]
    if (
      version !== 'created' &&
      version !== 'modified' &&
      isStableVersion(version) &&
      isOlderThan(metadata.time[version], days) &&
      (latest == null || compareVersions(version, latest) > 0)
    ) {
      latest = version
    }
  }
  return latest
}

/**
 * Compares two stable versions by their numbers, part by part,
 * because a comparison of the texts puts 1.10.0 below 1.9.0
 */
function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const partsA = a.split('.')
  const partsB = b.split('.')
  for (let i = 0; i < 3; i++) {
    const numberA = Number(partsA[i])
    const numberB = Number(partsB[i])
    if (numberA !== numberB) {
      return numberA > numberB ? 1 : -1
    }
  }
  return 0
}

async function fixDependenciesGroup(
  dependencies: Record<string, string>,
  options: Options,
  exclusions: string[],
): Promise<FixedDependencies> {
  const fixed: FixedDependencies = {}
  const keys = Object.keys(dependencies)

  for (let i = 0, len = keys.length; i < len; i++) {
    const name = keys[i]
    const versionSpec = dependencies[name]
    // An alias installs another package under the name, such as npm:typescript@7.0.2 under @typescript/native
    const alias = /^npm:(.+)@([^@]+)$/.exec(versionSpec)
    const packageName = alias ? alias[1] : name
    if (isExcludedFromAge(packageName, exclusions)) {
      console.log(
        `[dep-fix][fixDependenciesGroup] ${packageName} is in minimumReleaseAgeExclude` +
          ' of pnpm-workspace.yaml, so it keeps its version',
      )
      continue
    }
    const current = (alias ? alias[2] : versionSpec).replace(/^[^\d]*/, '')
    const metadata = await fetchMetadata(packageName)
    const dateRelease = metadata.time[current]

    const isTooNew =
      dateRelease == null || !isOlderThan(dateRelease, options.maxAgeDays)
    const isUpdateNeeded = options.updateAll || isTooNew
    if (!isUpdateNeeded) {
      console.log(
        `[dep-fix][fixDependenciesGroup] ${name}@${current} was released` +
          ` ${options.maxAgeDays} or more days ago, so it keeps its version`,
      )
      continue
    }

    const latest = latestOlderThan(metadata, options.maxAgeDays)
    if (latest != null) {
      fixed[name] = alias ? `npm:${packageName}@${latest}` : latest
      console.log(
        `[dep-fix][fixDependenciesGroup] ${name}: ${current} → ${latest}`,
      )
    } else {
      console.log(
        `[dep-fix][fixDependenciesGroup] no stable version of ${name} was released` +
          ` ${options.maxAgeDays} or more days ago`,
      )
    }
  }

  return fixed
}

async function main(): Promise<void> {
  const options = parseArguments()
  const packageJson = await readJson(PACKAGE_JSON_PATH)
  const exclusions = await readAgeExclusions()

  // peerDependencies hold the ranges that the users of the package must satisfy,
  // never a version that this project installs, so the script leaves them as they are
  const groups = [
    'dependencies',
    'devDependencies',
    'optionalDependencies',
  ] as const
  const totalFixed: Record<string, FixedDependencies> = {}
  let changed = false
  for (let i = 0, len = groups.length; i < len; i++) {
    const group = groups[i]
    const dependencies = packageJson[group]
    if (dependencies == null) {
      continue
    }
    const fixed = await fixDependenciesGroup(dependencies, options, exclusions)
    if (Object.keys(fixed).length) {
      packageJson[group] = { ...dependencies, ...fixed }
      totalFixed[group] = fixed
      changed = true
    }
  }

  if (changed) {
    await writeJson(PACKAGE_JSON_PATH, packageJson)
    console.log(
      '[dep-fix][main] package.json updated' +
        `\nchanges: ${JSON.stringify(totalFixed, null, 2)}\n`,
    )
  } else {
    console.log(
      '[dep-fix][main] package.json unchanged, no dependency needs a change',
    )
  }
}

/**
 * Reads the patterns of minimumReleaseAgeExclude of pnpm-workspace.yaml,
 * the packages that pnpm installs at their newest versions at once,
 * so that the script leaves them as they are
 */
async function readAgeExclusions(): Promise<string[]> {
  const text = await fs.promises.readFile(WORKSPACE_PATH, 'utf8')
  const lines = text.split(/\r?\n/)
  const index = lines.findIndex(o => o.startsWith('minimumReleaseAgeExclude:'))
  if (index < 0) {
    return []
  }
  if (lines[index] !== 'minimumReleaseAgeExclude:') {
    throw new Error(
      `[dep-fix][readAgeExclusions] minimumReleaseAgeExclude of ${WORKSPACE_PATH}` +
        ' must be a list with one pattern on each line',
    )
  }
  const exclusions: string[] = []
  for (let i = index + 1, len = lines.length; i < len; i++) {
    if (/^\s*#/.test(lines[i])) {
      continue
    }
    const match = /^\s+- (.+)$/.exec(lines[i])
    if (!match) {
      break
    }
    exclusions.push(match[1].trim().replace(/^'(.*)'$|^"(.*)"$/, '$1$2'))
  }
  return exclusions
}

/**
 * Whether a pattern of minimumReleaseAgeExclude matches the name of a package.
 * A pattern is a name, or a name with * for any text, such as @flemist/*
 */
function isExcludedFromAge(name: string, exclusions: string[]): boolean {
  for (let i = 0, len = exclusions.length; i < len; i++) {
    const pattern = exclusions[i]
    // pnpm also takes a name with versions, such as nx@21.6.5, which exempts
    // exclusively those versions, while this script decides for a whole package
    const versionIndex = pattern.indexOf('@', 1)
    if (versionIndex >= 0) {
      if (pattern.substring(0, versionIndex) === name) {
        throw new Error(
          `[dep-fix][isExcludedFromAge] the pattern (${pattern}) of minimumReleaseAgeExclude` +
            ' names versions, which this script does not support',
        )
      }
      continue
    }
    const regExp = new RegExp(
      '^' +
        pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') +
        '$',
    )
    if (regExp.test(name)) {
      return true
    }
  }
  return false
}

main().catch((error: unknown) => {
  console.error('[dep-fix] failed', error)
  process.exit(1)
})
