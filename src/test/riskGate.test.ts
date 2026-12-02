// @vitest-environment node
/// <reference types="node" />
import { spawnSync } from 'node:child_process'
import { appendFileSync, chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Runs the real step scripts from .github/workflows/risk-gate.yml against a
// stubbed `gh` that serves fixtures and records every call, so no GitHub
// request or write happens.

const workflow = readFileSync(new URL('../../.github/workflows/risk-gate.yml', import.meta.url), 'utf8')
const maxLines = Number(/MAX_CHANGED_LINES: (\d+)/.exec(workflow)?.[1])

function stepScript(id: string): string {
  const lines = workflow.split('\n')
  const idLine = lines.findIndex((line) => line.trim() === `id: ${id}`)
  const runLine = lines.findIndex((line, i) => i > idLine && line.trim() === 'run: |')
  const indent = lines[runLine].indexOf('run:')
  const body: string[] = []
  for (const line of lines.slice(runLine + 1)) {
    if (line.trim() !== '' && line.search(/\S/) <= indent) break
    body.push(line)
  }
  const pad = Math.min(...body.filter((l) => l.trim()).map((l) => l.search(/\S/)))
  return body.map((l) => l.slice(pad)).join('\n')
}

const GH_STUB = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FIXTURES/calls.log"
if [ "$1" = api ]; then
  shift; endpoint=""; expr=""
  while [ $# -gt 0 ]; do
    case "$1" in --jq) expr="$2"; shift ;; -*) ;; *) endpoint="$1" ;; esac
    shift
  done
  endpoint="\${endpoint%%\\?*}"
  case "$endpoint" in
    */pulls/*/files) f=files.json ;;
    */pulls/*/reviews) f=reviews.json ;;
    */pulls/*) f=pr.json ;;
    */rules/branches/*) f=rules.json ;;
    *) echo "unexpected endpoint $endpoint" >&2; exit 1 ;;
  esac
  if [ -n "$expr" ]; then jq -r "$expr" "$FIXTURES/$f"; else cat "$FIXTURES/$f"; fi
elif [ "$1 $2" = "pr view" ]; then
  cat "$FIXTURES/prview.json"
fi
`

const HEAD = 'head-sha'
const AUTHOR = 'author'

type Fixtures = Record<string, unknown>

function run(id: string, env: Record<string, string>, fixtures: Fixtures) {
  const dir = mkdtempSync(join(tmpdir(), 'risk-gate-'))
  writeFileSync(join(dir, 'gh'), GH_STUB)
  chmodSync(join(dir, 'gh'), 0o755)
  for (const [name, value] of Object.entries(fixtures)) {
    writeFileSync(join(dir, name), JSON.stringify(value))
  }
  appendFileSync(join(dir, 'calls.log'), '')
  const result = spawnSync('bash', ['-c', stepScript(id)], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      FIXTURES: dir,
      GITHUB_REPOSITORY: 'owner/repo',
      GITHUB_OUTPUT: join(dir, 'output'),
      GITHUB_STEP_SUMMARY: join(dir, 'summary'),
      MAX_CHANGED_LINES: String(maxLines),
      PR_NUMBER: '5',
      HEAD_SHA: HEAD,
      DEFAULT_BRANCH: 'main',
      ...env,
    },
  })
  const read = (name: string) => {
    try {
      return readFileSync(join(dir, name), 'utf8')
    } catch {
      return ''
    }
  }
  return {
    status: result.status,
    log: result.stdout + result.stderr,
    output: read('output'),
    calls: read('calls.log').trim().split('\n').filter(Boolean),
  }
}

const merges = (calls: string[]) => calls.filter((c) => c.startsWith('pr merge'))

function pr({ lines = 10, files = 1, base = 'main', autoMergeBy = '' } = {}) {
  return {
    additions: lines,
    deletions: 0,
    changed_files: files,
    base: { ref: base },
    auto_merge: autoMergeBy ? { enabled_by: { login: autoMergeBy } } : null,
  }
}

function review(login: string, state: string, commit = HEAD, extra: Record<string, unknown> = {}) {
  return { user: { login, type: 'User' }, author_association: 'COLLABORATOR', state, commit_id: commit, ...extra }
}

function classify({
  prData = pr(),
  files = [{ filename: 'src/App.tsx' }] as Array<Record<string, string>>,
  reviews = [] as unknown[],
} = {}) {
  return run('classify', { PR_AUTHOR: AUTHOR }, { 'pr.json': prData, 'files.json': files, 'reviews.json': reviews })
}

describe('risk-gate classification', () => {
  it('passes a PR at the line limit and fails one line over it', () => {
    expect(maxLines).toBe(400)
    const atLimit = classify({ prData: pr({ lines: 400 }) })
    expect(atLimit.status).toBe(0)
    expect(atLimit.output).toContain('low_risk=true')

    const over = classify({ prData: pr({ lines: 401 }) })
    expect(over.status).toBe(1)
    expect(over.output).toContain('low_risk=false')
    expect(over.log).toContain('changes 401 lines')
  })

  it.each([
    '.github/workflows/ci.yml',
    '.factory/skills/qa/SKILL.md',
    'package.json',
    'web/package-lock.json',
    '.github/CODEOWNERS',
    'CODEOWNERS',
  ])('treats %s as sensitive', (filename) => {
    const result = classify({ files: [{ filename }] })
    expect(result.status).toBe(1)
    expect(result.log).toContain(`touches sensitive paths: ${filename}`)
  })

  it('does not treat look-alike paths as sensitive', () => {
    const result = classify({ files: [{ filename: 'src/package.json.ts' }, { filename: '.github/dependabot.yml' }] })
    expect(result.status).toBe(0)
  })

  it('catches a file renamed out of a sensitive path', () => {
    const result = classify({ files: [{ filename: 'docs/ci.yml', previous_filename: '.github/workflows/ci.yml' }] })
    expect(result.status).toBe(1)
  })

  it('treats a file list longer than the API can return as high risk', () => {
    expect(classify({ prData: pr({ lines: 0, files: 3001 }) }).status).toBe(1)
  })

  it('passes a high-risk PR once a collaborator approves the head commit', () => {
    const result = classify({ prData: pr({ lines: 900 }), reviews: [review('alice', 'APPROVED')] })
    expect(result.status).toBe(0)
    expect(result.output).toContain('low_risk=false')
    expect(result.log).toContain('approved by alice')
  })

  it.each([
    ['an approval of an older commit', [review('alice', 'APPROVED', 'old-sha')]],
    ['an approval later replaced by changes requested', [review('alice', 'APPROVED'), review('alice', 'CHANGES_REQUESTED')]],
    ['a dismissed approval', [review('alice', 'APPROVED'), review('alice', 'DISMISSED')]],
    ['the author approving', [review(AUTHOR, 'APPROVED', HEAD, { author_association: 'OWNER' })]],
    ['a bot approving', [review('bot[bot]', 'APPROVED', HEAD, { user: { login: 'bot[bot]', type: 'Bot' } })]],
    ['a reviewer without write access', [review('dave', 'APPROVED', HEAD, { author_association: 'NONE' })]],
  ])('keeps a high-risk PR blocked with %s', (_name, reviews) => {
    expect(classify({ prData: pr({ lines: 900 }), reviews }).status).toBe(1)
  })

  it('keeps an approval when the same reviewer later only comments', () => {
    const reviews = [review('alice', 'APPROVED'), review('alice', 'COMMENTED')]
    expect(classify({ prData: pr({ lines: 900 }), reviews }).status).toBe(0)
  })

  it('turns off its own auto-merge before passing an approved high-risk PR', () => {
    const result = classify({
      prData: pr({ lines: 900, autoMergeBy: 'github-actions[bot]' }),
      reviews: [review('alice', 'APPROVED')],
    })
    expect(result.status).toBe(0)
    expect(merges(result.calls)).toEqual(['pr merge 5 -R owner/repo --disable-auto'])
  })

  it('turns off its own auto-merge when a PR is retargeted away from the default branch', () => {
    const result = classify({ prData: pr({ base: 'release', autoMergeBy: 'github-actions[bot]' }) })
    expect(merges(result.calls)).toEqual(['pr merge 5 -R owner/repo --disable-auto'])
  })

  it('leaves auto-merge that a person turned on alone', () => {
    const result = classify({ prData: pr({ lines: 900, autoMergeBy: 'someone' }) })
    expect(merges(result.calls)).toEqual([])
  })
})

const ALL_REQUIRED = [
  {
    type: 'required_status_checks',
    parameters: {
      required_status_checks: ['checks', 'QA', 'Droid Review', 'risk-gate'].map((context) => ({ context })),
    },
  },
]

function enable({
  env = {} as Record<string, string>,
  view = {} as Record<string, unknown>,
  rules = ALL_REQUIRED as unknown,
} = {}) {
  return run(
    'enable',
    { BASE_REF: 'main', IS_FORK: 'false', LOW_RISK: 'true', GATE_RESULT: 'success', ...env },
    {
      'prview.json': { state: 'OPEN', isDraft: false, headRefOid: HEAD, baseRefName: 'main', autoMergeRequest: null, ...view },
      'rules.json': rules,
    },
  )
}

describe('risk-gate auto-merge', () => {
  it('turns on squash auto-merge for the checked commit once all four checks are required', () => {
    expect(merges(enable().calls)).toEqual([`pr merge 5 -R owner/repo --auto --squash --match-head-commit ${HEAD}`])
  })

  it('does nothing until the base branch requires every check', () => {
    const none = enable({ rules: [] })
    expect(merges(none.calls)).toEqual([])
    expect(none.log).toContain('does not require these checks yet: checks,QA,Droid Review,risk-gate')

    const partial = enable({ rules: [{ ...ALL_REQUIRED[0], parameters: { required_status_checks: [{ context: 'checks' }] } }] })
    expect(merges(partial.calls)).toEqual([])
  })

  it.each([
    ['a high-risk PR', { env: { LOW_RISK: 'false' } }],
    ['a failed gate', { env: { GATE_RESULT: 'failure' } }],
    ['a fork PR', { env: { IS_FORK: 'true' } }],
    ['a PR into another branch', { env: { BASE_REF: 'release' } }],
    ['a closed PR', { view: { state: 'MERGED' } }],
    ['a draft', { view: { isDraft: true } }],
    ['a superseded commit', { view: { headRefOid: 'newer-sha' } }],
    ['a retargeted PR', { view: { baseRefName: 'release' } }],
    ['auto-merge that is already on', { view: { autoMergeRequest: { enabledBy: { login: 'github-actions' } } } }],
  ])('leaves %s alone', (_name, args) => {
    expect(merges(enable(args).calls)).toEqual([])
  })

  it('URL-encodes the branch name in the rules lookup', () => {
    const result = enable({ env: { BASE_REF: 'main#topic', DEFAULT_BRANCH: 'main#topic' }, view: { baseRefName: 'main#topic' } })
    expect(result.calls).toContain(
      "api repos/owner/repo/rules/branches/main%23topic --jq .[] | select(.type == \"required_status_checks\") | .parameters.required_status_checks[].context",
    )
  })
})
