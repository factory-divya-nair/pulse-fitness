import { describe, expect, it } from 'vitest'
import triage from '../../.github/workflows/ci-failure-triage.yml?raw'

const workflows = import.meta.glob<string>('../../.github/workflows/*.yml', {
  query: '?raw',
  import: 'default',
  eager: true,
})

function topLevelBlock(yaml: string, key: string) {
  const lines = yaml.split('\n')
  const start = lines.indexOf(`${key}:`)
  const body = []
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue
    if (!line.startsWith(' ')) break
    body.push(line.trim())
  }
  return body
}

describe('CI Failure Triage workflow', () => {
  it('watches workflows that exist, by their exact names', () => {
    const watched = JSON.parse(triage.match(/workflows: (\[.*\])/)![1]) as string[]
    const names = Object.values(workflows).map((yaml) => yaml.match(/^name: (.+)$/m)?.[1].trim())
    expect(watched).toEqual(['CI', 'QA', 'Droid Auto Review'])
    for (const name of watched) expect(names).toContain(name)
  })

  it('runs only for failed same-repo pull request runs', () => {
    expect(triage).toContain("github.event.workflow_run.event == 'pull_request'")
    expect(triage).toContain('github.event.workflow_run.head_repository.full_name == github.repository')
    expect(triage).toContain("github.event.workflow_run.conclusion == 'failure'")
    expect(triage).toContain("github.event.workflow_run.conclusion == 'timed_out'")
    expect(triage).not.toMatch(/conclusion != /)
  })

  it('can comment but cannot push, rerun jobs or mint an app token', () => {
    expect(topLevelBlock(triage, 'permissions').sort()).toEqual([
      'actions: read',
      'contents: read',
      'pull-requests: write',
    ])
    expect(triage).toContain('github_token: ${{ github.token }}')
    expect(triage).toContain('auto_fix: "false"')
    expect(triage).toContain('retry_mode: "off"')
  })

  it("does not load the pull request's Droid config or keep git credentials", () => {
    expect(triage).toContain('persist-credentials: false')
    expect(triage).toContain('run: rm -rf .factory')
  })
})
