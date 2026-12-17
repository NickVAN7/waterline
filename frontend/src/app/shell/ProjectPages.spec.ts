import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import type { components } from '@/api/schema'
import { expectNoA11yViolations } from '@/test/a11y'
import { project } from '@/test/projects'
import { testRouter } from '@/test/router'

import ProjectPages from './ProjectPages.vue'

type Action = components['schemas']['Action']

async function mountWith(allowed: Action[] = ['project.view'], at = '/') {
  const router = await testRouter(at)
  const wrapper = mount(ProjectPages, {
    props: { project: project({ allowed_actions: allowed }), orgSlug: 'acme' },
    global: { plugins: [router] },
  })
  await flushPromises()
  return wrapper
}

describe('ProjectPages', () => {
  it('has no Members or Activity link; Settings goes to Members for a member', async () => {
    const wrapper = await mountWith(['project.view', 'project.view_activity'])

    expect(wrapper.findAll('a').map((a) => [a.text(), a.attributes('href')])).toEqual([
      ['Home', '/acme/projects/ERP'],
      ['Settings', '/acme/projects/ERP/members'],
    ])
    await expectNoA11yViolations(wrapper)
  })

  it.each<Action>([
    'project.update',
    'project.raise_restriction',
    'project.archive',
    'project.unarchive',
  ])('Settings goes to General for whoever it offers anything: %s', async (action) => {
    const wrapper = await mountWith(['project.view', action])

    expect(wrapper.findAll('a').map((a) => [a.text(), a.attributes('href')])).toEqual([
      ['Home', '/acme/projects/ERP'],
      ['Settings', '/acme/projects/ERP/settings'],
    ])
  })

  it.each(['settings', 'members', 'activity', 'trash', 'access'])(
    'marks Settings as the current page on %s',
    async (page) => {
      const wrapper = await mountWith(
        ['project.view', 'project.update'],
        `/acme/projects/ERP/${page}`,
      )

      expect(wrapper.findAll('a[aria-current=page]').map((a) => a.text())).toEqual(['Settings'])
    },
  )

  it('links no Settings without project.view', async () => {
    const wrapper = await mountWith([])

    expect(wrapper.findAll('a').map((a) => a.text())).toEqual(['Home'])
  })

  it('links Requirements, Tasks, Timeline, and Workstreams, after Home, for whoever may read them, and no Trash (DL-350)', async () => {
    const wrapper = await mountWith([
      'project.view',
      'requirement.view',
      'task.view',
      'phase.view',
      'workstream.view',
      'project.view_activity',
      'project.update',
    ])

    expect(wrapper.findAll('a').map((a) => [a.text(), a.attributes('href')])).toEqual([
      ['Home', '/acme/projects/ERP'],
      ['Requirements', '/acme/projects/ERP/requirements'],
      ['Tasks', '/acme/projects/ERP/tasks/backlog'],
      ['Timeline', '/acme/projects/ERP/timeline'],
      ['Workstreams', '/acme/projects/ERP/workstreams'],
      ['Settings', '/acme/projects/ERP/settings'],
    ])
    await expectNoA11yViolations(wrapper)
  })
})
